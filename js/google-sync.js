// ============================================================
// Google Sheets synchronization
// Each sheet tab = organization name.
// Default columns: A name, B packaging name, D GTIN, F shelf life, G TNVED,
// H declaration, I declaration date, K composition, L label name.

import { getAppSettings } from "./settings.js?v=700";
// ============================================================

import {
    getAllOrganizations,
    getAllProducts,
    addProduct,
    updateProduct,
    updateOrganization,
    clearProductCompositionsByOrganization
} from "./directory.js?v=700";

const CONFIG_KEY = "markirovkaweb_google_sheets_v1";
const DEFAULT_SPREADSHEET_ID = "1Tkk0IyAzfJBWlA7Gog0162QBIdDy2jUqSe3eyYRlEB4";
const DEFAULT_PUBLISHED_URL = "https://docs.google.com/spreadsheets/d/e/2PACX-1vSMfTQapvuD0TcVvPEFYuC8X2_28ZknxUa5QXYvoLwoAe0HU08SlhTe8GV67y0wM9mtLVV88w-bwl2X/pubhtml";

function clone(value) {
    return JSON.parse(JSON.stringify(value));
}

function normalize(value) {
    return String(value ?? "").trim();
}

const DEFAULT_GOOGLE_COLUMNS = Object.freeze({
    name: "A",
    packagingName: "B",
    gtin: "D",
    shelfLife: "F",
    tnved: "G",
    declaration: "H",
    declarationDate: "I",
    composition: "K",
    labelName: "L"
});

function resolveGoogleColumns(organization = {}) {
    const source = organization?.googleColumns;
    const columns = {
        ...DEFAULT_GOOGLE_COLUMNS,
        ...(source && typeof source === "object" ? source : {})
    };

    // Settings are stored per organization. Normalize them once here so
    // values entered as " k " work identically to values entered as "K".
    Object.keys(columns).forEach(key => {
        columns[key] = normalize(columns[key]).toUpperCase().replace(/[^A-Z]/g, "");
        if (!columns[key]) columns[key] = DEFAULT_GOOGLE_COLUMNS[key];
    });

    // В старых данных состав мог остаться привязанным к M. Для текущей
    // структуры таблицы это устаревшее значение, его нужно читать из K.
    if (columns.composition === "M") columns.composition = "K";

    return columns;
}

function getSheetId(value) {
    const raw = normalize(value);
    const match = raw.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
    return match ? match[1] : raw;
}

function getEditableSheetId(value) {
    const raw = normalize(value);
    const match = raw.match(/\/spreadsheets\/d\/(?!e(?:\/|$))([a-zA-Z0-9-_]+)/);
    if (match) return match[1];
    return /^[a-zA-Z0-9_-]{20,}$/.test(raw) ? raw : "";
}

function localGoogleProxyUrl(target) {
    return `/api/google-public?url=${encodeURIComponent(target)}`;
}

export function loadGoogleSheetsConfig() {
    try {
        const saved = JSON.parse(localStorage.getItem(CONFIG_KEY) || "{}") || {};
        return { ...saved, spreadsheetId: getSheetId(saved.spreadsheetId || DEFAULT_SPREADSHEET_ID), publishedUrl: saved.publishedUrl || DEFAULT_PUBLISHED_URL };
    } catch {
        return {};
    }
}

export function saveGoogleSheetsConfig(config = {}) {
    const normalized = {
        spreadsheetId: getSheetId(config.spreadsheetId || config.url || ""),
        apiKey: normalize(config.apiKey),
        publishedUrl: normalize(config.publishedUrl || DEFAULT_PUBLISHED_URL),
        tabNames: Array.isArray(config.tabNames)
            ? config.tabNames.map(normalize).filter(Boolean)
            : []
    };
    localStorage.setItem(CONFIG_KEY, JSON.stringify(normalized));
    return normalized;
}

function apiUrl(path, params = {}) {
    const url = new URL(`https://sheets.googleapis.com/v4/${path}`);
    Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined && value !== null && value !== "") {
            url.searchParams.set(key, value);
        }
    });
    return url.toString();
}

async function fetchJson(url) {
    const response = await fetch(localGoogleProxyUrl(url), { cache: "no-store" });
    if (!response.ok) {
        let payload = null;
        try { payload = await response.json(); } catch {}
        const apiError = payload?.error || {};
        const detail = apiError.message || "";
        const reason = apiError.errors?.[0]?.reason || "";
        const status = apiError.status || "";

        if (response.status === 400 && /Office file/i.test(detail)) {
            throw new Error("GOOGLE_OFFICE_FILE: Google сообщает, что документ является Office-файлом. Используйте именно Google Таблицу, созданную через «Файл → Сохранить как Google Таблицу».");
        }

        if (response.status === 403) {
            const suffix = [reason, status].filter(Boolean).join(" / ");
            throw new Error(`GOOGLE_403${suffix ? ` [${suffix}]` : ""}: ${detail || "Google Sheets API отклонил запрос."}`);
        }

        if (response.status === 400) {
            throw new Error(`GOOGLE_400${reason ? ` [${reason}]` : ""}: ${detail || "Некорректный запрос."}`);
        }

        throw new Error(`${response.status}${reason ? ` [${reason}]` : ""}: ${detail || response.statusText}`);
    }
    return response.json();
}

/**
 * Диагностика подключения без изменения локального справочника.
 * Проверяет API key, Google Sheets API и доступ к конкретной таблице.
 */
async function discoverPublishedTabs(publishedUrl) {
    const url = normalize(publishedUrl || DEFAULT_PUBLISHED_URL);
    if (!url) throw new Error("Укажите опубликованную ссылку Google Таблицы.");
    const fetchUrl = new URL(url);
    fetchUrl.searchParams.set("_ts", String(Date.now()));
    const response = await fetch(localGoogleProxyUrl(fetchUrl.toString()), { cache: "no-store" });
    if (!response.ok) throw new Error(`${response.status}: Не удалось открыть опубликованную Google Таблицу.`);
    const html = await response.text();

    const found = new Map();
    const patterns = [
        /href=["']([^"']*?[?&]gid=(\d+)[^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi,
        /gid=(\d+)[^>]*>\s*([^<]{1,200})\s*<\/a>/gi
    ];
    for (const re of patterns) {
        let m;
        while ((m = re.exec(html))) {
            const gid = m[2] || m[1];
            const rawTitle = m[3] || m[2] || "";
            const title = rawTitle.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"').trim();
            if (gid && title && !found.has(title)) found.set(title, { gid, title });
        }
    }

    // Some published pages expose sheet metadata in JavaScript rather than anchors.
    const metaRegex = /(?:sheetId|gid)["']?\s*[:=]\s*["']?(\d+)["']?[^\n]{0,300}?(?:title|name)["']?\s*[:=]\s*["']([^"']+)["']/gi;
    let m;
    while ((m = metaRegex.exec(html))) {
        const gid = m[1];
        const title = m[2].trim();
        if (gid && title && !found.has(title)) found.set(title, { gid, title });
    }

    const tabs = [...found.values()];
    if (!tabs.length) {
        throw new Error("GOOGLE_PUBLIC_TABS_NOT_FOUND: опубликованная страница доступна, но названия вкладок не удалось определить автоматически. Укажите названия вкладок вручную в поле «Названия вкладок»." );
    }
    return tabs;
}

export async function checkGoogleConnection(config = loadGoogleSheetsConfig()) {
    const spreadsheetId = getSheetId(config.spreadsheetId || DEFAULT_SPREADSHEET_ID);
    const publishedUrl = normalize(config.publishedUrl || DEFAULT_PUBLISHED_URL);
    if (!spreadsheetId) throw new Error("Укажите ID Google Таблицы.");

    // Public mode is the primary mode. It does not call spreadsheets.get, because
    // Sheets API v4 requires authorization for that metadata endpoint even when a
    // spreadsheet has been published to the web.
    const tabs = await discoverPublishedTabs(publishedUrl);
    return {
        ok: true,
        spreadsheetId,
        title: "Опубликованная Google Таблица",
        publishedUrl,
        tabs,
        firstRows: 0
    };
}

export async function discoverSheetTabs(config = loadGoogleSheetsConfig()) {
    if (config.publishedUrl) return discoverPublishedTabs(config.publishedUrl);
    if (config.tabNames?.length) return config.tabNames.map(title => ({ title }));
    throw new Error("Укажите опубликованную ссылку Google Таблицы или названия вкладок.");
}

function extractGidFromTabUrl(value) {
    const raw = normalize(value);
    if (!raw) return "";
    try {
        const u = new URL(raw);
        const gid = u.searchParams.get("gid");
        if (gid) return gid;
        const hashMatch = u.hash.match(/(?:^#|[?&])gid=(\d+)/);
        return hashMatch ? hashMatch[1] : "";
    } catch {
        const match = raw.match(/(?:[?&#])gid=(\d+)/);
        return match ? match[1] : "";
    }
}

function buildPublishedTabUrl(orgTabUrl, fallbackPublishedUrl, gid) {
    const source = normalize(orgTabUrl);
    if (source && /\/pub(?:html)?(?:[/?#]|$)/i.test(source)) {
        return source;
    }
    const base = normalize(fallbackPublishedUrl || DEFAULT_PUBLISHED_URL);
    if (!base) return "";
    return base;
}

async function fetchCsvRows(url, tabName, gid) {
    const target = new URL(url);
    target.searchParams.set("_markirovka_nocache", `${Date.now()}-${Math.random().toString(36).slice(2)}`);
    let response;
    try {
        response = await fetch(localGoogleProxyUrl(target.toString()), { cache: "no-store" });
    } catch (error) {
        throw new Error("Не удалось подключиться к локальному серверу MarkirovkaWeb (127.0.0.1:8000). Запустите start.bat и повторите «Загрузить из Google».");
    }
    if (!response.ok) {
        let detail = "";
        try { detail = (await response.text()).slice(0, 300); } catch {}
        throw new Error(`${response.status}: вкладка «${tabName}» (gid ${gid || "не указан"}). ${detail}`.trim());
    }
    const rows = parseCsv(await response.text());
    const headers = rows[0] || [];
    if (!headers.some(header => headerMatchesField(header, "name"))) {
        throw new Error("Ответ Google не содержит ожидаемую строку заголовков. Возможно, вернулась старая публикация, страница доступа или другой лист.");
    }
    return rows;
}

async function fetchTabValues(spreadsheetId, tabName, apiKey, gid = "", publishedUrl = "", orgTabUrl = "") {
    const sourceGid = gid || extractGidFromTabUrl(orgTabUrl);
    const sheetId = getEditableSheetId(orgTabUrl) || getEditableSheetId(spreadsheetId);
    let liveError = null;

    // Сначала читаем именно исходную живую Google Таблицу. URL публикации
    // может содержать отдельный снимок, который не обновлялся после правок.
    if (sheetId && sourceGid) {
        const liveUrl = new URL(`https://docs.google.com/spreadsheets/d/${encodeURIComponent(sheetId)}/export`);
        liveUrl.searchParams.set("format", "csv");
        liveUrl.searchParams.set("gid", sourceGid);
        try {
            return { rows: await fetchCsvRows(liveUrl.toString(), tabName, sourceGid), sourceMode: "live" };
        } catch (error) {
            liveError = error;
        }
    }

    // Публичный CSV — резервный источник. Он может оказаться опубликованным
    // снимком, поэтому режим источника возвращается вызывающему коду и явно
    // показывается пользователю после синхронизации.
    const base = buildPublishedTabUrl(orgTabUrl, publishedUrl, sourceGid);
    if (base && sourceGid) {
        const published = new URL(base);
        published.searchParams.delete("gid");
        published.searchParams.delete("single");
        published.searchParams.delete("output");
        published.pathname = published.pathname.replace(/\/pubhtml\/?$/i, "/pub");
        published.searchParams.set("single", "true");
        published.searchParams.set("output", "csv");
        published.searchParams.set("gid", sourceGid);
        try {
            return {
                rows: await fetchCsvRows(published.toString(), tabName, sourceGid),
                sourceMode: "published",
                liveError: liveError?.message || "Прямая ссылка на таблицу недоступна."
            };
        } catch (publishedError) {
            const liveDetail = liveError ? ` Исходная таблица: ${liveError.message}.` : "";
            throw new Error(`Опубликованную копию вкладки «${tabName}» тоже не удалось прочитать: ${publishedError.message}.${liveDetail} Проверьте доступ и актуальность публикации.`);
        }
    }

    throw new Error(liveError?.message || `Не удалось определить ID исходной таблицы и вкладки «${tabName}». Проверьте ссылку Google с gid.`);
}

function parseCsv(text) {
    // RFC4180-ish CSV parser: handles commas, quotes and embedded newlines.
    const rows = [];
    let row = [];
    let cell = "";
    let quoted = false;
    for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (quoted) {
            if (ch === '"') {
                if (text[i + 1] === '"') { cell += '"'; i++; }
                else quoted = false;
            } else cell += ch;
        } else if (ch === '"') {
            quoted = true;
        } else if (ch === ',') {
            row.push(cell); cell = "";
        } else if (ch === '\n') {
            row.push(cell); cell = "";
            if (row.some(v => v !== "")) rows.push(row);
            row = [];
        } else if (ch === '\r') {
            if (text[i + 1] !== '\n') {
                row.push(cell); cell = "";
                if (row.some(v => v !== "")) rows.push(row);
                row = [];
            }
        } else cell += ch;
    }
    if (cell !== "" || row.length) {
        row.push(cell);
        if (row.some(v => v !== "")) rows.push(row);
    }
    return rows;
}

function columnIndex(letter) {
    const raw = normalize(letter).toUpperCase();
    if (!/^[A-Z]+$/.test(raw)) return -1;
    let n = 0;
    for (const ch of raw) n = n * 26 + ch.charCodeAt(0) - 64;
    return n - 1;
}
function getColumnValue(row, letter) {
    const index = columnIndex(letter);
    return index >= 0 ? normalize(row[index]) : "";
}

function normalizeHeader(value) {
    return normalize(value)
        .toLowerCase()
        .replace(/ё/g, "е")
        .replace(/\s+/g, " ");
}

function headerMatchesField(header, field) {
    const value = normalizeHeader(header);
    if (!value) return false;
    if (field === "name") {
        return value === "товар" ||
            value === "наименование" ||
            (value.includes("наименование") && !value.includes("этикет"));
    }
    if (field === "packagingName") return value.includes("упаков");
    if (field === "gtin") return value.includes("gtin") || value.includes("штрихкод");
    if (field === "shelfLife") return value.includes("срок") && value.includes("годност");
    if (field === "tnved") return value.includes("gs1") || (value.includes("тн") && value.includes("вэд"));
    if (field === "declaration") return value.includes("деклараци") && !value.includes("дата");
    if (field === "declarationDate") return value.includes("дата") && value.includes("деклараци");
    if (field === "composition") return value.includes("состав");
    if (field === "labelName") return value.includes("наименование") && value.includes("этикет");
    return false;
}

function resolveColumnIndex(headers, letter, field) {
    const configuredIndex = columnIndex(letter);
    if (configuredIndex < 0) return -1;

    // Обычно индекс буквы совпадает с позицией в CSV. Если Google
    // опустил скрытый/служебный столбец, проверяем заголовок и находим
    // нужное поле по его названию, не меняя пользовательскую настройку.
    const configuredHeader = headers[configuredIndex];
    if (!configuredHeader || headerMatchesField(configuredHeader, field)) {
        return configuredIndex;
    }

    const detectedIndex = headers.findIndex(header => headerMatchesField(header, field));
    return detectedIndex >= 0 ? detectedIndex : configuredIndex;
}

function normalizeGtinValue(value) {
    const raw = normalize(value).replace(/[\s-]/g, "");
    if (!raw) return "";
    return /^\d{8,14}$/.test(raw) ? raw : raw;
}

function gtinMatchKey(value) {
    const raw = normalizeGtinValue(value);
    if (!raw) return "";
    // GTIN-13 и GTIN-14 с добавленным ведущим нулём считаем одним кодом.
    return raw.replace(/^0+(?=\d)/, "");
}

function getIconSetIdForPackaging(packagingName) {
    const key = normalize(packagingName).toLowerCase().replace(/ё/g, "е");
    if (!key) return "";
    const branding = getAppSettings().labelBranding || {};
    const bindings = Array.isArray(branding.iconBindings) ? branding.iconBindings : [];
    const found = bindings.find(item => normalize(item?.packagingName).toLowerCase().replace(/ё/g, "е") === key);
    return found?.iconSetId || "";
}

function parseRows(values, organization = {}) {
    const rows = Array.isArray(values) ? values : [];
    if (!rows.length) return [];
    const mapping = resolveGoogleColumns(organization);
    const headers = Array.isArray(rows[0]) ? rows[0] : [];
    const indexes = Object.fromEntries(
        Object.keys(mapping).map(field => [
            field,
            resolveColumnIndex(headers, mapping[field], field)
        ])
    );
    const customColumns = Array.isArray(organization.customColumns) ? organization.customColumns : [];
    // Первая строка Google Таблицы всегда является заголовком.
    // Вторая строка — первая номенклатура. Скрытые строки Google также
    // приходят в CSV и намеренно не отбрасываются.
    const dataRows = rows.slice(1);
    const settings = getAppSettings();
    return dataRows.map((row, rowIndex) => {
        const customFields = {};
        customColumns.forEach(column => { if (column?.key) customFields[column.key] = getColumnValue(row, column.googleColumn); });
        const valueFor = field => indexes[field] >= 0 ? normalize(row[indexes[field]]) : "";
        const gtin = normalizeGtinValue(valueFor("gtin"));
        const validGtin = !gtin || (gtin.length >= Number(settings.gtinMinLength || 8) && gtin.length <= Number(settings.gtinMaxLength || 14));
        return { name: valueFor("name"), packagingName: valueFor("packagingName"), composition: valueFor("composition"), labelName: valueFor("labelName"), gtin: validGtin ? gtin : "", shelfLife: valueFor("shelfLife"), tnved: valueFor("tnved"), declaration: valueFor("declaration"), declarationDate: valueFor("declarationDate"), customFields, googleOrder: rowIndex };
    }).filter(row => row.name);
}

function makeOrganizationId(name) {
    const base = normalize(name).toLowerCase()
        .replace(/[^a-zа-яё0-9]+/gi, "-")
        .replace(/^-+|-+$/g, "") || "organization";
    return `google-${base}`;
}

function makeProductId(organizationId, name, gtin) {
    const key = `${organizationId}|${name}|${gtin}`.toLowerCase();
    let hash = 0;
    for (let i = 0; i < key.length; i++) hash = ((hash << 5) - hash + key.charCodeAt(i)) | 0;
    return `google-${Math.abs(hash)}`;
}


export async function checkGoogleChangesOnStart(options = {}) {
    const config = loadGoogleSheetsConfig();
    const spreadsheetId = config.spreadsheetId;
    if (!spreadsheetId) throw new Error("Не настроена Google Таблица.");

    const organizations = getAllOrganizations();
    const linkedOrganizations = organizations.filter(org => normalize(org.googleSheetUrl));
    if (!linkedOrganizations.length) {
        return { organizationsChecked: 0, organizationsWithChanges: 0, totalChanges: 0, details: [], skipped: 0 };
    }

    const details = [];
    for (const organization of linkedOrganizations) {
        const orgUrl = normalize(organization.googleSheetUrl);
        const gid = extractGidFromTabUrl(orgUrl);
        if (!gid) {
            details.push({ organizationId: organization.id, organizationName: organization.name, error: "Не удалось определить gid из ссылки Google Таблицы." });
            continue;
        }

        try {
            const fetched = await fetchTabValues(spreadsheetId, organization.name, config.apiKey, gid, config.publishedUrl, orgUrl);
            const rows = parseRows(fetched.rows, organization);
            const snapshot = organization.googleSync?.snapshot && typeof organization.googleSync.snapshot === "object"
                ? organization.googleSync.snapshot : {};

            if (!Object.keys(snapshot).length) {
                details.push({
                    organizationId: organization.id,
                    organizationName: organization.name,
                    rows: rows.length,
                    sourceMode: fetched.sourceMode,
                    added: rows.map(row => row.name).filter(Boolean),
                    changed: [],
                    deleted: [],
                    needsInitialSync: rows.length > 0,
                    total: rows.length
                });
                updateOrganization(organization.id, {
                    googleSync: {
                        ...(organization.googleSync || {}),
                        lastCheckAt: new Date().toISOString(),
                        lastCheckResult: { status: rows.length ? "initial-sync-required" : "up-to-date", total: rows.length }
                    }
                });
                continue;
            }

            const current = {};
            for (const row of rows) {
                if (!row.gtin && !row.name) continue;
                const gtin = gtinMatchKey(row.gtin);
                const nameKey = normalize(row.name).toLowerCase();
                const key = gtin ? `gtin:${gtin}` : `name:${nameKey}`;
                current[key] = {
                    name: row.name, packagingName: row.packagingName, composition: row.composition, labelName: row.labelName, gtin: row.gtin, shelfLife: row.shelfLife,
                    tnved: row.tnved, declaration: row.declaration,
                    declarationDate: row.declarationDate,
                    googleOrder: row.googleOrder
                };
            }

            const added = [];
            const changed = [];
            const deleted = [];
            Object.entries(current).forEach(([key, row]) => {
                const old = snapshot[key];
                if (!old) {
                    added.push(row.name);
                    return;
                }
                const fields = ["name","packagingName","composition","labelName","gtin","shelfLife","tnved","declaration","declarationDate"]
                    .filter(field => String(old[field] ?? "") !== String(row[field] ?? ""));
                if (fields.length) changed.push({ name: row.name || old.name || "", fields });
            });
            Object.entries(snapshot).forEach(([key, old]) => {
                if (!current[key]) deleted.push(old?.name || key);
            });

            const total = added.length + changed.length + deleted.length;
            details.push({ organizationId: organization.id, organizationName: organization.name, rows: rows.length, sourceMode: fetched.sourceMode, added, changed, deleted, total, needsInitialSync: false });
            updateOrganization(organization.id, {
                googleSync: {
                    ...(organization.googleSync || {}),
                    lastCheckAt: new Date().toISOString(),
                    lastCheckResult: { status: total ? "changes" : "up-to-date", total, added: added.length, changed: changed.length, deleted: deleted.length }
                }
            });
        } catch (error) {
            details.push({ organizationId: organization.id, organizationName: organization.name, error: error.message || String(error), total: 0 });
        }
    }

    return {
        organizationsChecked: linkedOrganizations.length,
        organizationsWithChanges: details.filter(d => d.total > 0).length,
        totalChanges: details.reduce((sum, d) => sum + (d.total || 0), 0),
        details,
        skipped: organizations.length - linkedOrganizations.length
    };
}

export async function syncGoogleSheet(options = {}) {
    const config = saveGoogleSheetsConfig(options.config || loadGoogleSheetsConfig());
    const spreadsheetId = config.spreadsheetId;
    if (!spreadsheetId) throw new Error("Укажите ссылку или ID Google Таблицы.");

    const organizations = getAllOrganizations();
    const products = getAllProducts();
    // Основной ключ для импорта — организация + GTIN.
    // Название товара может отличаться в Google, но одинаковый GTIN не должен
    // создавать второй товар в той же организации.
    const productByGtin = new Map();
    const productByName = new Map();
    products.forEach(product => {
        const orgKey = `${product.organizationId}|`;
        const gtin = gtinMatchKey(product.gtin);
        if (gtin && !productByGtin.has(`${orgKey}${gtin}`)) productByGtin.set(`${orgKey}${gtin}`, product);
        const name = normalize(product.name).toLowerCase();
        if (name && !productByName.has(`${orgKey}${name}`)) productByName.set(`${orgKey}${name}`, product);
    });

    const linkedOrganizations = organizations.filter(org => normalize(org.googleSheetUrl));
    const targetOrganizationId = options.organizationId ? String(options.organizationId) : "";
    const organizationsToProcess = targetOrganizationId
        ? linkedOrganizations.filter(org => org.id === targetOrganizationId)
        : linkedOrganizations;
    if (!organizationsToProcess.length) {
        if (targetOrganizationId) {
            throw new Error("У этой организации не привязана ссылка на вкладку Google Таблицы.");
        }
        throw new Error("В справочнике нет организаций с привязанными ссылками на вкладки Google Таблицы. Откройте организацию → Изменить → укажите ссылку на её вкладку Google.");
    }

    const result = {
        tabs: 0,
        organizationsProcessed: 0,
        organizationsSkipped: organizations.length - organizationsToProcess.length,
        organizationsCreated: 0,
        productsCreated: 0,
        productsUpdated: 0,
        rows: 0,
        details: []
    };

    for (const organization of organizationsToProcess) {
        const orgUrl = normalize(organization.googleSheetUrl);
        const gid = extractGidFromTabUrl(orgUrl);
        if (!gid) {
            throw new Error(`У организации «${organization.name}» не удалось определить gid из ссылки Google Таблицы. Используйте ссылку вида .../edit#gid=123456789.`);
        }

        // Имя вкладки в Google намеренно НЕ используется для поиска организации.
        // Организация определяется только локальным справочником + привязанной ссылкой.
        const fetched = await fetchTabValues(spreadsheetId, organization.name, config.apiKey, gid, config.publishedUrl, orgUrl);
        const rows = parseRows(fetched.rows, organization);
        result.tabs++;
        result.organizationsProcessed++;
        result.rows += rows.length;
        // Google является источником состава. Сначала очищаем старые
        // локальные значения, но только после успешного получения непустой
        // таблицы, чтобы ошибка/пустой ответ не уничтожили данные.
        const compositionsCleared = rows.length
            ? clearProductCompositionsByOrganization(organization.id)
            : 0;
        const previousSnapshot = organization.googleSync?.snapshot || {};
        const previousKeys = new Set(Object.keys(previousSnapshot));
        const currentSnapshot = {};
        const detail = {
            organizationId: organization.id,
            organizationName: organization.name,
            gid,
            sourceMode: fetched.sourceMode,
            rows: rows.length,
            compositionsCleared,
            loaded: 0,
            created: 0,
            updated: 0,
            added: [],
            changed: [],
            deleted: []
        };
        result.details.push(detail);

        for (const row of rows) {
            if (!row.gtin && !row.name) continue;
            const orgKey = `${organization.id}|`;
            const gtin = gtinMatchKey(row.gtin);
            const nameKey = normalize(row.name).toLowerCase();
            const existing = (gtin && productByGtin.get(`${orgKey}${gtin}`)) || productByName.get(`${orgKey}${nameKey}`);
            const snapshotKey = gtin ? `gtin:${gtin}` : `name:${nameKey}`;
            const previous = previousSnapshot[snapshotKey];
            currentSnapshot[snapshotKey] = {
                name: row.name,
                packagingName: row.packagingName,
                composition: row.composition,
                labelName: row.labelName,
                gtin: row.gtin,
                shelfLife: row.shelfLife,
                tnved: row.tnved,
                declaration: row.declaration,
                declarationDate: row.declarationDate,
                googleOrder: row.googleOrder
            };
            if (!previous) detail.added.push(row.name);
            else {
                const changedFields = ["name","packagingName","composition","labelName","gtin","shelfLife","tnved","declaration","declarationDate"].filter(k => String(previous[k] ?? "") !== String(currentSnapshot[snapshotKey][k] ?? ""));
                if (changedFields.length) detail.changed.push({name: row.name, fields: changedFields, old: previous, new: currentSnapshot[snapshotKey]});
            }

            previousKeys.delete(snapshotKey);

            const canonicalGtin = row.gtin;
            const mapped = {
                name: row.name,
                packagingName: row.packagingName,
                composition: row.composition,
                labelName: row.labelName,
                gtin: canonicalGtin,
                shelfLife: row.shelfLife,
                tnved: row.tnved,
                declaration: row.declaration,
                declarationDate: row.declarationDate,
                customFields: row.customFields || {},
                organizationId: organization.id,
                googleOrder: row.googleOrder,
                iconPresetId: getIconSetIdForPackaging(row.packagingName) || existing?.iconPresetId || "",
                status: existing?.status || "active"
            };

            if (existing) {
                // Обновляем только поля, которые приходят из Google.
                // Поля, привязанные к Google, полностью синхронизируются, включая пустые значения.
                const updated = updateProduct(existing.id, mapped);
                // Do not leave an old GTIN in the in-memory indexes when the
                // value was removed from Google. Otherwise a later row in the
                // same synchronization can still resolve through a stale key.
                for (const [key, indexedProduct] of productByGtin.entries()) {
                    if (indexedProduct?.id === existing.id) {
                        productByGtin.delete(key);
                    }
                }
                if (gtin) productByGtin.set(`${orgKey}${gtin}`, updated);
                if (nameKey) productByName.set(`${orgKey}${nameKey}`, updated);
                result.productsUpdated++;
                detail.updated++;
                detail.loaded++;
            } else {
                const created = addProduct({
                    ...mapped,
                    id: makeProductId(organization.id, row.name, row.gtin),
                    netWeight: "",
                    customFields: row.customFields || {},
                    icons: []
                });
                if (gtin) productByGtin.set(`${orgKey}${gtin}`, created);
                if (nameKey) productByName.set(`${orgKey}${nameKey}`, created);
                result.productsCreated++;
                detail.created++;
                detail.loaded++;
            }
        }

        previousKeys.forEach(key => {
            const old = previousSnapshot[key];
            detail.deleted.push(old?.name || key);
        });

        const latestOrg = getAllOrganizations().find(item => item.id === organization.id);
        if (latestOrg) {
            updateOrganization(organization.id, {
                googleSync: {
                    lastSyncAt: new Date().toISOString(),
                    snapshot: currentSnapshot,
                    lastResult: {
                        added: detail.added.length,
                        changed: detail.changed.length,
                        deleted: detail.deleted.length,
                        sourceMode: fetched.sourceMode,
                        fetchedAt: new Date().toISOString()
                    }
                }
            });
        }
    }

    return clone(result);
}
