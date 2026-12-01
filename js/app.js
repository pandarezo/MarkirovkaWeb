import { addComputerNamePrefix } from "./computer-name.js?v=700";
// ============================================================
// MarkirovkaWeb v0.1
// js/app.js
//
// Основное приложение.
// ============================================================

import {
    readCsvFile,
    getUniqueCodes,
    countDuplicates,
    countInvalid,
    getCsvSummary,
    validateRowsForPrinting
} from "./csv.js?v=700";

import {
    getOrganizations,
    getOrganizationById,
    setOrganizationOptions,

    getProductsByOrganization,
    searchProducts,
    getProductById,
    getProductByGtin,

    setProductData,
    getProductName,
    getGtin,
    getTnved,
    getDeclaration,
    getDeclarationDate,
    getShelfLife,
    fillProductFromRows,
    findProductByGtinAcrossOrganizations,
    clearProductData
} from "./products.js?v=700";

import {
    buildLabels,
    renderLabels,
    printLabels,
} from "./labels.js?v=700";

import {
    saveData as saveStorageData,
    loadDataToForm,
    exportData as exportStorageData,
    importData as importStorageData
} from "./storage.js?v=700";

import {
    initializeDirectory,
    getAllOrganizations,
    getActiveOrganizations,
    getAllProducts,
    getProductsByOrganization as getDirectoryProductsByOrganization,

    addOrganization,
    updateOrganization,
    deleteOrganization,
    setOrganizationStatus,

    addProduct,
    updateProduct,
    deleteProduct,
    setProductStatus,

    resetDirectory,
    exportDirectory,
    importDirectory
} from "./directory.js?v=700";

import {
    loadGoogleSheetsConfig,
    saveGoogleSheetsConfig,
    discoverSheetTabs,
    checkGoogleConnection,
    checkGoogleChangesOnStart,
    syncGoogleSheet
} from "./google-sync.js?v=700";

import {
    getAppSettings,
    saveAppSettings,
    resetAppSettings,
    exportApplicationBackup,
    importApplicationBackup,
    exportTransferProfile,
    importTransferProfile,
    getLabelBranding,
    saveLabelBranding,
    chooseBackupFolder,
    getBackupFolderStatus,
    createAutomaticBackup,
    chooseCsvMonitorFolder,
    getCsvMonitorFolderStatus,
    scanCsvMonitorFolder,
    loadCsvMonitorFile,
    renameCsvMonitorFile
} from "./settings.js?v=703";


// ============================================================
// СОСТОЯНИЕ
// ============================================================

const selectedProductIds = new Set();
let showInactiveDirectoryProducts = false;
let showAllCodes = false;
let directorySort = { key: "googleOrder", direction: "asc" };
let csvMonitorTimer = null;
let csvMonitorCountdownTimer = null;
let csvMonitorNextRefreshAt = 0;
let csvMonitorFiles = [];
let activePrintLogId = "";
let mainFormDirty = false;
let lastSavedMainFormSnapshot = null;

const state = {

    rows: [],

    labels: [],
    labelsTotal: 0,
    labelBuildOptions: null,

    selectedProduct: null,

    currentCsvFileMeta: null

};


// ============================================================
// DOM
// ============================================================

const $ = id =>
    document.getElementById(id);


// ============================================================
// СООБЩЕНИЯ
// ============================================================

function showMessage(
    text,
    type = "success"
) {

    const element =
        $("message");

    if (!element) {
        return;
    }

    element.textContent =
        text;

    element.className =
        `message ${type}`;

    element.style.display =
        "block";

    clearTimeout(
        showMessage.timer
    );

    showMessage.timer =
        setTimeout(() => {

            element.style.display =
                "none";

        }, 3000);
}


// ============================================================
// ДАННЫЕ ДЛЯ ЭТИКЕТКИ
// ============================================================

function extractNetWeightFromName(name) {
    const text = String(name || "");
    const match = text.match(/(?:^|\s)(\d+(?:[.,]\d+)?)\s*(кг|kg|г|гр)(?=\s|$|[),.;:])/i);
    if (!match) return "";
    const value = match[1].replace(",", ".");
    const unit = match[2].toLowerCase() === "kg" ? "кг" : (match[2].toLowerCase() === "гр" ? "гр" : match[2].toLowerCase());
    return `${value} ${unit}`;
}

function updateLabelDataFields({ preserveManualWeight = true } = {}) {
    const productName = $("productName")?.value || "";
    const weight = extractNetWeightFromName(productName);
    const weightInput = $("labelNetWeight");
    const wasAuto = weightInput?.dataset.autoWeight === "1";
    if (weightInput && (!preserveManualWeight || !weightInput.value.trim() || wasAuto)) {
        weightInput.value = weight;
        weightInput.dataset.autoWeight = weight ? "1" : "0";
    }
    const tooltip = $("labelNetWeightLabel");
    if (tooltip) {
        const currentValue = weightInput?.value?.trim() || "";
        tooltip.title = (weight && weightInput?.dataset.autoWeight === "1" && currentValue)
            ? `Автоматически найдено в названии: ${currentValue}. При необходимости можно изменить вручную.`
            : "В названии не найдено значение массы. Введите массу вручную.";
    }
}

// ============================================================
// ОЧИСТКА ПОЛЕЙ ТОВАРА
// ============================================================

function clearProductFields() {

    const empty =
        clearProductData();

    $("productId").value =
        empty.id;

    $("productName").value =
        empty.name;

    $("gtin").value =
        empty.gtin;

    $("tnved").value =
        empty.tnved;

    $("shelfLife").value =
        empty.shelfLife;

    $("declaration").value =
        empty.declaration;

    $("declarationDate").value =
        empty.declarationDate;

    state.selectedProduct =
        null;

    if ($("labelNetWeight")) $("labelNetWeight").value = "";
    updateLabelDataFields({ preserveManualWeight: false });
}


// ============================================================
// ЗАПОЛНЕНИЕ ТОВАРА
// ============================================================

function fillProductFields(
    product
) {

    if (!product) {

        clearProductFields();

        return;
    }

    const data =
        setProductData(
            product
        );

    $("productId").value =
        data.id;

    $("productName").value =
        data.name;

    $("gtin").value =
        data.gtin;

    $("tnved").value =
        data.tnved;

    $("shelfLife").value =
        data.shelfLife;

    $("declaration").value =
        data.declaration;

    $("declarationDate").value =
        data.declarationDate;

    state.selectedProduct =
        product;

    updateLabelDataFields({ preserveManualWeight: true });
}


// ============================================================
// ОРГАНИЗАЦИИ В ОСНОВНОЙ ФОРМЕ
// ============================================================

function loadOrganizations(
    selectedId = ""
) {

    const select =
        $("organization");

    if (!select) {
        return;
    }

    setOrganizationOptions(
        select,
        selectedId
    );

    if (
        !select.value
    ) {

        clearProductFields();

        return;
    }

    loadProductsForOrganization(
        select.value
    );
}


// ============================================================
// ТОВАРЫ
// ============================================================

function loadProductsForOrganization(
    organizationId
) {

    clearProductFields();

    if (!organizationId) {
        return;
    }

    const products =
        getProductsByOrganization(
            organizationId
        );

    if (
        products.length === 1
    ) {

        fillProductFields(
            products[0]
        );
    }
}


// ============================================================
// AUTOCOMPLETE
// ============================================================

function hideProductSuggestions() {

    const box =
        $("productSuggestions");

    if (!box) {
        return;
    }

    box.innerHTML = "";

    box.style.display =
        "none";
}


function renderProductSuggestions(
    products
) {

    const box =
        $("productSuggestions");

    if (!box) {
        return;
    }

    box.innerHTML = "";

    if (
        !products.length
    ) {

        box.style.display =
            "none";

        return;
    }

    products.forEach(
        product => {

            const item =
                document.createElement(
                    "div"
                );

            item.className =
                "suggestion-item";

            item.textContent =
                product.name;

            item.dataset.productId =
                product.id;

            item.addEventListener(
                "mousedown",
                event => {

                    event.preventDefault();

                    selectProduct(
                        product
                    );
                }
            );

            box.appendChild(
                item
            );
        }
    );

    box.style.display =
        "block";
}


function selectProduct(
    product
) {

    fillProductFields(
        product
    );

    hideProductSuggestions();
}


function handleProductSearch() {

    const organizationId =
        $("organization")?.value;

    const query =
        $("productName")?.value || "";

    if (!organizationId) {

        hideProductSuggestions();

        return;
    }

    const products =
        searchProducts(
            organizationId,
            query
        );

    renderProductSuggestions(
        products
    );
}


function handleProductInput() {

    const value =
        $("productName")?.value || "";

    const organizationId =
        $("organization")?.value;

    if (!organizationId) {
        return;
    }

    const exact =
        getProductsByOrganization(
            organizationId
        ).find(product =>
            product.name === value
        );

    if (exact) {

        fillProductFields(
            exact
        );

        hideProductSuggestions();

        return;
    }

    handleProductSearch();
}


// ============================================================
// CSV
// ============================================================

async function processCsvFile(
    file
) {

    if (!file) {
        return;
    }

    try {

        const rows =
            await readCsvFile(
                file
            );

        state.rows =
            Array.isArray(rows)
                ? rows
                : [];

        // При каждой успешной загрузке нового CSV сбрасываем данные предыдущей партии.
        // Не очищаем их до успешного чтения, чтобы при ошибке не потерять введённые значения.
        if ($("labelProductionDate")) {
            initializeLabelDateParts();
        }
        if ($("labelBatchNumber")) {
            $("labelBatchNumber").value = "";
        }
        showAllCodes = false;
    const matchingMonitoredFile = csvMonitorFiles.find(item =>
        item.name === file.name && Number(item.size) === Number(file.size) &&
        (!Number(file.lastModified) || Number(item.lastModified) === Number(file.lastModified))
    );
    state.currentCsvFileMeta = {
        name: file.name,
        size: file.size,
        lastModified: file.lastModified,
        fingerprint: file.__csvFingerprint || matchingMonitoredFile?.fingerprint || "",
        source: file.__csvMonitorSource === true || !!matchingMonitoredFile ? "monitor" : "local"
    };
    markCsvMonitorStatus(state.currentCsvFileMeta, "loaded", {
        loadedAt: new Date().toISOString(),
        printedCount: 0,
        printingCount: 0
    });

        updateCodeTable();

        updateStats();


        autoDetectProductFromCsv();

        showMessage(
            `CSV загружен. Получено кодов: ${state.rows.length}`
        );

    } catch (error) {

        console.error(
            error
        );

        showMessage(
            error.message ||
            "Ошибка загрузки CSV.",
            "error"
        );
    }
}


function applyCsvNetWeight(rows) {

    const weight = Array.isArray(rows)
        ? rows.find(row => String(row?.netWeight || "").trim())?.netWeight
        : "";

    const input = $("labelNetWeight");
    if (!input || !weight) {
        return;
    }

    input.value = String(weight).trim();
    input.dataset.autoWeight = "1";

    const tooltip = $("labelNetWeightLabel");
    if (tooltip) {
        tooltip.title = `Масса нетто загружена из CSV: ${input.value}. При необходимости можно изменить вручную.`;
    }
}


function autoDetectProductFromCsv() {

    const firstGtinRow =
        state.rows.find(row => row?.gtin);

    if (!firstGtinRow?.gtin) {
        return;
    }

    // Главный источник организации — справочник.
    // GTIN из CSV ищем сразу среди всех организаций, поэтому
    // пользователю больше не нужно вручную выбирать организацию.
    const found =
        findProductByGtinAcrossOrganizations(firstGtinRow.gtin);

    if (found?.organization?.id && found?.product) {

        const organizationSelect = $("organization");
        if (organizationSelect) {
            organizationSelect.value = found.organization.id;
        }

        // Загружаем товары выбранной организации и затем
        // заполняем именно найденный по GTIN товар.
        loadProductsForOrganization(found.organization.id);
        fillProductFields(found.product);
        applyCsvNetWeight(state.rows);
        return;
    }

    // Обратная совместимость: если GTIN отсутствует в справочнике,
    // сохраняем старый сценарий поиска в уже выбранной организации.
    const organizationId =
        $("organization")?.value;

    if (organizationId) {
        const product =
            fillProductFromRows(
                state.rows,
                organizationId
            );

        if (product) {
            fillProductFields(product);
            applyCsvNetWeight(state.rows);
            return;
        }
    }

    // Если товар не найден по GTIN, но CSV содержит название —
    // оставляем старый поиск по названию.
    const first =
        state.rows.find(row => row?.name);

    if (!first?.name || !organizationId) {
        applyCsvNetWeight(state.rows);
        return;
    }

    const normalized =
        String(first.name)
            .toLowerCase()
            .trim();

    const products =
        getProductsByOrganization(organizationId);

    const match =
        products.find(
            product =>
                String(product.name || "")
                    .toLowerCase()
                    .trim()
                    === normalized
        );

    if (match) {
        fillProductFields(match);
    }

    applyCsvNetWeight(state.rows);
}


// ============================================================
// ТАБЛИЦА CSV
// ============================================================

function updateCodeTable() {

    const body =
        $("codesTableBody");

    if (!body) {
        return;
    }

    body.innerHTML = "";

    if (
        !state.rows.length
    ) {

        const row =
            document.createElement(
                "tr"
            );

        row.innerHTML = `
            <td
                colspan="5"
                class="empty-table">
                Коды пока не загружены
            </td>
        `;

        body.appendChild(
            row
        );

        return;
    }

    const visibleRows = showAllCodes ? state.rows : state.rows.slice(0, 10);

    visibleRows.forEach(
        (row, index) => {

            const tr =
                document.createElement(
                    "tr"
                );

            const status =
                row.error
                    ? "Ошибка"
                    : "OK";

            tr.innerHTML = `
                <td>${index + 1}</td>
                <td>${escapeHtml(
                    row.code || ""
                )}</td>
                <td>${escapeHtml(
                    row.gtin || ""
                )}</td>
                <td>${escapeHtml(
                    row.name || ""
                )}</td>
                <td class="${row.error ? "code-row-error" : "code-row-ok"}" title="${escapeHtml(row.error || "Проверка пройдена")}">${status}${row.error ? `: ${escapeHtml(row.error)}` : ""}</td>
            `;

            body.appendChild(
                tr
            );
        }
    );

    const showMore = $("showMoreCodes");
    if (showMore) {
        if (state.rows.length > 10) {
            showMore.style.display = "inline-flex";
            showMore.textContent = showAllCodes
                ? `Скрыть остальные (показать первые 10)`
                : `Показать остальные ${state.rows.length - 10}`;
        } else {
            showMore.style.display = "none";
        }
    }
}


// ============================================================
// ЭКРАНИРОВАНИЕ
// ============================================================

function escapeHtml(
    value
) {

    return String(value ?? "")
        .replace(
            /&/g,
            "&amp;"
        )
        .replace(
            /</g,
            "&lt;"
        )
        .replace(
            />/g,
            "&gt;"
        )
        .replace(
            /"/g,
            "&quot;"
        )
        .replace(
            /'/g,
            "&#039;"
        );
}


// ============================================================
// СТАТИСТИКА
// ============================================================

function updateStats() {

    const rows =
        state.rows;

    let duplicates = 0;
    let invalid = 0;

    try {

        duplicates =
            countDuplicates(
                rows
            );

    } catch (error) {

        console.warn(
            "countDuplicates:",
            error
        );
    }

    try {

        invalid =
            countInvalid(
                rows
            );

    } catch (error) {

        console.warn(
            "countInvalid:",
            error
        );

        invalid =
            rows.filter(
                row => row?.error
            ).length;
    }

    $("codeCount").textContent =
        rows.length;

    $("duplicateCount").textContent =
        duplicates;

    $("invalidCount").textContent =
        invalid;
}


// ============================================================
// ПОЛУЧЕНИЕ ДАННЫХ ДЛЯ ЭТИКЕТКИ
// ============================================================

function getSelectedOrganization() {

    const organizationId =
        $("organization")?.value || "";

    if (!organizationId) {
        return null;
    }

    return getOrganizationById(
        organizationId
    );
}


function getSelectedProduct() {

    // После синхронизации с Google локальная запись товара могла обновиться,
    // а state.selectedProduct оставался старым объектом в памяти.
    // Каждый раз перечитываем товар по ID из актуального справочника.
    if (state.selectedProduct && state.selectedProduct.id) {
        const refreshed = getProductById(state.selectedProduct.organizationId || $("organization")?.value || "", state.selectedProduct.id);
        if (refreshed) {
            state.selectedProduct = refreshed;
            return refreshed;
        }
    }

    const organizationId =
        $("organization")?.value || "";

    if (!organizationId) {
        return null;
    }

    const productId =
        $("productId")?.value || "";

    if (productId) {

        const product =
            getProductById(
                organizationId,
                productId
            );

        if (product) {
            return product;
        }
    }

    // Если по какой-то причине ID нет,
    // пробуем найти товар по GTIN.
    const gtin =
        $("gtin")?.value || "";

    if (gtin) {

        try {

            const product =
                getProductByGtin(
                    organizationId,
                    gtin
                );

            if (product) {
                return product;
            }

        } catch (error) {

            console.warn(
                "Не удалось найти товар по GTIN:",
                error
            );
        }
    }

    return null;
}


// ============================================================
// СОЗДАНИЕ ЭТИКЕТОК
// ============================================================

function normalizePackagingRuleKey(value) {
    return String(value || "").trim().toLowerCase().replace(/ё/g, "е");
}

function getPackagingLabelForProduct(product) {
    const value = String(product?.packagingName || "").trim();
    const rules = getAppSettings().packagingLabelRules || [];
    const found = rules.find(rule => normalizePackagingRuleKey(rule.googleValue) === normalizePackagingRuleKey(value) && normalizePackagingRuleKey(rule.googleValue));
    return { sourceValue: value, label: found?.programValue || "", valid: !!found && !!String(found.programValue || "").trim() };
}

function showPackagingWarning(product, onContinue) {
    const old = document.getElementById("packagingLabelWarningOverlay");
    old?.remove();
    const overlay = document.createElement("div");
    overlay.id = "packagingLabelWarningOverlay";
    Object.assign(overlay.style, { position:"fixed", inset:"0", zIndex:"100000", background:"rgba(0,0,0,.55)", display:"flex", alignItems:"center", justifyContent:"center", padding:"20px" });
    const dialog = document.createElement("div");
    Object.assign(dialog.style, { background:"var(--card-bg, #fff)", color:"var(--text-color, #222)", borderRadius:"12px", padding:"22px", maxWidth:"520px", width:"100%", boxShadow:"0 12px 40px rgba(0,0,0,.3)" });
    const title = document.createElement("h3"); title.textContent = "Проверьте упаковку в Google Таблице";
    const message = document.createElement("p"); message.textContent = product?.packagingName ? `Значение «${product.packagingName}» в ячейке «Упаковка» не найдено в настройках соответствий.` : "Ячейка «Упаковка» в Google Таблице пустая. Возможно, она заполнена неправильно.";
    const hint = document.createElement("p"); hint.textContent = "Вы можете исправить значение вручную или продолжить с подписью «Ящик №».";
    const actions = document.createElement("div"); Object.assign(actions.style, { display:"flex", gap:"10px", justifyContent:"flex-end", flexWrap:"wrap", marginTop:"18px" });
    const edit = document.createElement("button"); edit.type="button"; edit.className="button secondary"; edit.textContent="Редактировать вручную";
    const proceed = document.createElement("button"); proceed.type="button"; proceed.className="button primary"; proceed.textContent="Продолжить со значением «Ящик №»";
    const close = () => overlay.remove();
    edit.addEventListener("click", () => { close(); const directoryButton = document.querySelector('[data-tab="directoryTab"]'); if (directoryButton) directoryButton.click(); openProductForm(product); setTimeout(() => $("directoryProductPackagingName")?.focus(), 100); });
    proceed.addEventListener("click", () => { close(); onContinue(); });
    actions.append(edit, proceed); dialog.append(title, message, hint, actions); overlay.appendChild(dialog); overlay.addEventListener("click", event => { if (event.target === overlay) close(); }); document.body.appendChild(overlay);
}

function createLabels(forceDefaultBoxLabel = false) {
    // При обычном клике браузер передаёт сюда Event; только явный true
    // означает согласие продолжить с подписью «Ящик №».
    forceDefaultBoxLabel = forceDefaultBoxLabel === true;

    if (
        !state.rows.length
    ) {

        showMessage(
            "Сначала загрузите CSV-файл.",
            "error"
        );

        return;
    }

    const organization =
        getSelectedOrganization();

    if (!organization) {

        showMessage(
            "Сначала выберите организацию.",
            "error"
        );

        return;
    }

    const product =
        getSelectedProduct();

    if (!product) {

        showMessage(
            "Не удалось определить товар из справочника. Выберите товар.",
            "error"
        );

        return;
    }

    const qrOnly18mmMode = $("printQrOnly18mm")?.checked === true;
    const packaging = getPackagingLabelForProduct(product);
    // В компактной этикетке выводятся только DataMatrix и дата,
    // поэтому соответствие упаковки из Google Таблицы не требуется.
    if (!qrOnly18mmMode && !packaging.valid && !forceDefaultBoxLabel) {
        showPackagingWarning(product, () => createLabels(true));
        return;
    }
    const boxLabel = forceDefaultBoxLabel ? "Ящик №" : packaging.label;

    const productName =
        product.name ||
        $("productName")?.value ||
        "";

    const boxStart =
        Math.max(
            1,
            Number(
                $("labelBoxNumber")?.value
            ) || 1
        );

    // Дата выработки берётся ТОЛЬКО из поля «Дата выработки».
    // HTML date отдаёт 2026-10-05 — на этикетку выводим 05.10.2026.
    const productionDateRaw = $("labelProductionDate")?.value || "";

    const productionDate = /^\d{4}-\d{2}-\d{2}$/.test(productionDateRaw)
        ? productionDateRaw.split("-").reverse().join(".")
        : productionDateRaw.trim();

    // Партия № — только ручное поле. Без подстановок из CSV/Google/GS1.
    const batchNumber = $("labelBatchNumber")?.value?.trim() || "";
    const manualNetWeight = $("labelNetWeight")?.value?.trim() || "";
    const autoNetWeight = extractNetWeightFromName(productName);
    const netWeight = manualNetWeight || autoNetWeight || "";

    if (!netWeight) {
        showMessage('В этикетке не заполнена строка "Масса нетто". Введите массу вручную.', "error");
    }

    try {

        // ----------------------------------------------------
        // Теперь в labels.js передаются:
        //
        // product
        // organization
        //
        // Благодаря этому этикетка получает все данные
        // из локального справочника.
        // ----------------------------------------------------

        state.labelBuildOptions = {
            productName,
            product,
            organization,
            labelsPerBox: 1,
            boxStart,
            productionDate,
            batchNumber,
            netWeight,
            addWeightInProductName: $("addWeightInProductName")?.checked === true,
            boxLabel
        };

        // В предварительном просмотре создаём только первые 5 DOM-этикеток.
        // Все строки CSV остаются в state.rows и будут полностью подготовлены
        // только непосредственно перед печатью. Это резко ускоряет загрузку больших CSV.
        state.labelsTotal = state.rows.length;
        state.labels = buildLabels(
            state.rows.slice(0, 5),
            state.labelBuildOptions
        );

        renderLabelsPreviewForSelectedMode();

        $("labelsStatus").textContent =
            `Создано этикеток: ${state.labelsTotal}`;

        showMessage(
            `Этикетки подготовлены: ${state.labelsTotal}. В предварительном просмотре показаны первые 5.`
        );

        console.log(
            "Данные организации для этикетки:",
            organization
        );

        console.log(
            "Данные товара для этикетки:",
            product
        );

    } catch (error) {

        console.error(
            error
        );

        showMessage(
            error.message ||
            "Ошибка создания этикеток.",
            "error"
        );
    }
}


// ============================================================
// ПРЕДПРОСМОТР ВЫБРАННОГО ФОРМАТА ЭТИКЕТКИ
// ============================================================
function renderConstructorReadyLabelsPreview(labels) {
    const target = $("constructorReadyLabelsPreview");
    if (!target) return;
    target.replaceChildren();
    (Array.isArray(labels) ? labels : []).forEach(sourceLabel => {
        if (!sourceLabel) return;
        const clone = sourceLabel.cloneNode(true);
        // cloneNode не копирует bitmap canvas — переносим изображение DataMatrix.
        const sourceCanvases = sourceLabel.querySelectorAll("canvas");
        const cloneCanvases = clone.querySelectorAll("canvas");
        cloneCanvases.forEach((canvas, index) => {
            const original = sourceCanvases[index];
            if (!original) return;
            try {
                canvas.width = original.width;
                canvas.height = original.height;
                canvas.getContext("2d")?.drawImage(original, 0, 0);
            } catch (error) {
                console.warn("Не удалось скопировать DataMatrix в предпросмотр конструктора:", error);
            }
        });
        target.appendChild(clone);
    });
}

function renderLabelsPreviewForSelectedMode() {
    const container = $("labelsPreview");
    const labels = Array.isArray(state.labels) ? state.labels.slice(0, 5) : [];
    const mainPreviewLabels = labels.slice(0, 1);
    if (!container) return;
    if (!labels.length) {
        container.replaceChildren();
        $("constructorReadyLabelsPreview")?.replaceChildren();
        return;
    }
    const qrOnly = $("printQrOnly18mm")?.checked === true;
    const offset = (id, fallback) => {
        const saved = localStorage.getItem("markirovkaweb_" + id);
        const input = $(id);
        const value = Number(saved !== null ? saved : (input?.value ?? fallback));
        return Number.isFinite(value) ? value : fallback;
    };
    if (!qrOnly) {
        renderLabels(container, mainPreviewLabels);
        renderConstructorReadyLabelsPreview(labels.slice(0, 1));
        fitMainReadyLabelPreview();
        return;
    }
    const left = offset("qrOffsetLeft", 4.45);
    const top = Math.max(0, offset("qrOffsetTop", 2));
    const size = Math.max(4, Math.min(14.5, 18 - top - 3.2));
    const rawDate = String($("labelProductionDate")?.value || "").trim();
    const dateParts = rawDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const dateText = dateParts ? `${dateParts[3]}.${dateParts[2]}.${dateParts[1].slice(-2)}` : rawDate;
    const previews = state.labels.slice(0, 5).map(label => {
        const page = document.createElement("div");
        page.className = "label-template qr-only-18mm-preview";
        page.style.cssText = "position:relative!important;display:block!important;width:25.4mm!important;height:18mm!important;min-width:25.4mm!important;max-width:25.4mm!important;min-height:18mm!important;max-height:18mm!important;box-sizing:border-box!important;overflow:hidden!important;margin:0 8px 8px 0!important;padding:0!important;background:#fff!important;border:1px solid #bbb!important;color:#000!important;";
        const source = label.querySelector(".label-datamatrix-wrap");
        if (source) {
            const dm = source.cloneNode(true);
            dm.style.cssText = `display:block!important;position:absolute!important;left:${left}mm!important;top:${top}mm!important;width:${size}mm!important;height:${size}mm!important;overflow:visible!important;transform:none!important;margin:0!important;padding:0!important;box-sizing:border-box!important;`;
            dm.querySelectorAll("canvas").forEach((canvas, i) => {
                const original = source.querySelectorAll("canvas")[i];
                if (original) { try { canvas.width=original.width; canvas.height=original.height; canvas.getContext("2d").drawImage(original,0,0); } catch (_) {} }
            });
            page.appendChild(dm);
        }
        const date = document.createElement("div");
        date.textContent = dateText;
        date.style.cssText = `position:absolute!important;left:${left}mm!important;top:${top+size+0.15}mm!important;width:${size}mm!important;text-align:center!important;font:5.5pt Arial,sans-serif!important;line-height:2.5mm!important;white-space:nowrap!important;`;
        page.appendChild(date);
        return page;
    });
    renderLabels(container, previews.slice(0, 1));
    renderConstructorReadyLabelsPreview(previews.slice(0, 1));
    fitMainReadyLabelPreview();
}

// Масштабирование только экранного предпросмотра — размеры для печати не меняются.
function bindReadyLabelPreviewZoom(prefix, storageKey, containerId, valueId) {
    const container = $(containerId);
    const value = $(valueId);
    if (!container) return;
    let scale = Math.max(0.5, Math.min(2.5, Number(localStorage.getItem(storageKey)) || 1));
    const apply = () => {
        container.style.setProperty("--ready-label-zoom", String(scale));
        if (value) value.textContent = `${Math.round(scale * 100)}%`;
    };
    $(prefix + "ZoomOut")?.addEventListener("click", () => {
        scale = Math.max(0.5, Math.round((scale - 0.1) * 10) / 10);
        localStorage.setItem(storageKey, String(scale));
        apply();
        if (containerId === "labelsPreview") fitMainReadyLabelPreview();
    });
    $(prefix + "ZoomIn")?.addEventListener("click", () => {
        scale = Math.min(2.5, Math.round((scale + 0.1) * 10) / 10);
        localStorage.setItem(storageKey, String(scale));
        apply();
        if (containerId === "labelsPreview") fitMainReadyLabelPreview();
    });
    $(prefix + "ZoomReset")?.addEventListener("click", () => {
        scale = 1;
        localStorage.setItem(storageKey, "1");
        apply();
        if (containerId === "labelsPreview") fitMainReadyLabelPreview();
    });
    apply();
}
bindReadyLabelPreviewZoom("labelsPreview", "markirovkaweb_labels_preview_zoom_v1", "labelsPreview", "labelsPreviewZoomValue");
bindReadyLabelPreviewZoom("constructorReady", "markirovkaweb_constructor_ready_labels_zoom_v1", "constructorReadyLabelsPreview", "constructorReadyZoomValue");


// Подгоняем единственную этикетку в правом предпросмотре по высоте и ширине области.
// Это только экранный масштаб: физический размер печати и данные очереди не меняются.
function fitMainReadyLabelPreview() {
    const container = $("labelsPreview");
    const label = container?.querySelector(".label");
    if (!container || !label) return;
    const width = label.offsetWidth || label.getBoundingClientRect().width;
    const height = label.offsetHeight || label.getBoundingClientRect().height;
    if (!width || !height) return;
    const availableWidth = Math.max(40, container.clientWidth - 20);
    const availableHeight = Math.max(40, container.clientHeight - 20);
    const fit = Math.min(availableWidth / width, availableHeight / height, 1.8);
    container.style.setProperty("--preview-fit-scale", String(fit));
}
if (typeof ResizeObserver !== "undefined") {
    const mainPreviewResizeObserver = new ResizeObserver(fitMainReadyLabelPreview);
    const mainPreviewElement = $("labelsPreview");
    if (mainPreviewElement) mainPreviewResizeObserver.observe(mainPreviewElement);
}
window.addEventListener("resize", fitMainReadyLabelPreview);
// ============================================================
// ПЕЧАТЬ
// ============================================================

// Правила печати 25,4 × 18 мм действуют только на время компактной печати.
// После закрытия системного диалога убираем их, чтобы формат 58 × 58 мм
// всегда использовал собственные настройки из css/style.css.
if (!window.__qrOnly18mmPrintStyleCleanupBound) {
    window.__qrOnly18mmPrintStyleCleanupBound = true;
    window.addEventListener("afterprint", () => {
        document.getElementById("qrOnly18mmPrintStyle")?.remove();
    });
}

function getPrintPreflightSummary() {
    const qrOnly18mm = $("printQrOnly18mm")?.checked === true;
    const result = qrOnly18mm
        ? { invalidRows: [], valid: state.rows.length, gtinInvalid: 0, codeInvalid: 0 }
        : validateRowsForPrinting(state.rows);
    const missingGtin = qrOnly18mm ? 0 : state.rows.filter(row => !String(row?.gtin || "").trim()).length;
    const invalidRows = qrOnly18mm ? [] : (result.invalidRows || state.rows.filter(row => row?.valid === false || row?.error));
    const productionDateRaw = String($("labelProductionDate")?.value || "").trim();
    const productionDate = /^\d{4}-\d{2}-\d{2}$/.test(productionDateRaw)
        ? productionDateRaw.split("-").reverse().join(".")
        : productionDateRaw;
    const batchNumber = String($("labelBatchNumber")?.value || "").trim();
    const dayRaw = String($("labelProductionDay")?.value || "").trim();
    const monthRaw = String($("labelProductionMonth")?.value || "").trim();
    const yearRaw = String($("labelProductionYear")?.value || "").trim();
    const missingLabelFields = [];
    if (!dayRaw) missingLabelFields.push({ label: "День (ДД)", id: "labelProductionDay" });
    if (!monthRaw) missingLabelFields.push({ label: "Месяц (ММ)", id: "labelProductionMonth" });
    if (!yearRaw) missingLabelFields.push({ label: "Год (ГГ)", id: "labelProductionYear" });
    if (!qrOnly18mm && !batchNumber) missingLabelFields.push({ label: "Партия №", id: "labelBatchNumber" });

    // Наличие цифр в полях ещё не означает корректную дату: например,
    // 112 вместо 12 или 31.02.2026. Проверяем и диапазоны, и календарную дату.
    const allDatePartsPresent = Boolean(dayRaw && monthRaw && yearRaw);
    const day = Number(dayRaw), month = Number(monthRaw), year = Number(yearRaw);
    const datePartsNumeric = [dayRaw, monthRaw, yearRaw].every(value => /^\d+$/.test(value));
    const calendarDate = allDatePartsPresent && datePartsNumeric && year >= 2000 && year <= 2100 && month >= 1 && month <= 12 && day >= 1 && day <= 31
        ? new Date(year, month - 1, day)
        : null;
    const invalidDate = allDatePartsPresent && (!datePartsNumeric || !calendarDate || calendarDate.getFullYear() !== year || calendarDate.getMonth() !== month - 1 || calendarDate.getDate() !== day);
    let invalidDateFieldId = "labelProductionDay";
    if (datePartsNumeric && month >= 1 && month <= 12 && (day < 1 || day > 31)) invalidDateFieldId = "labelProductionDay";
    else if (datePartsNumeric && (month < 1 || month > 12)) invalidDateFieldId = "labelProductionMonth";
    else if (datePartsNumeric && (year < 2000 || year > 2100)) invalidDateFieldId = "labelProductionYear";
    else if (datePartsNumeric && calendarDate && (calendarDate.getMonth() !== month - 1 || calendarDate.getDate() !== day)) invalidDateFieldId = "labelProductionDay";

    return {
        ...result,
        missingLabelFields,
        invalidDate,
        invalidDateFieldId,
        total: state.rows.length,
        valid: state.rows.length - invalidRows.length,
        missingGtin,
        duplicates: countDuplicates(state.rows),
        invalidRows,
        productionDate,
        batchNumber,
        qrOnly18mm
    };
}

function showPrintPreflight(summary) {
    return new Promise(resolve => {
        const existing = $("printPreflightModal");
        if (existing) existing.remove();

        const modal = document.createElement("div");
        modal.id = "printPreflightModal";
        modal.className = "print-preflight-modal";
        const hasErrors = summary.qrOnly18mm ? false : (!summary.valid || summary.duplicates > 0);
        const issueRows = (summary.invalidRows || []).slice(0, 12);
        const issueHtml = issueRows.length
            ? `<div class="print-preflight-issues"><strong>Проблемные строки:</strong><ul>${issueRows.map(row =>
                `<li>Строка ${Number(row.lineNumber) || "?"}: ${escapeHtml(row.error || "Ошибка проверки")}</li>`
            ).join("")}</ul>${summary.invalidRows.length > 12 ? `<p class="muted small">Показаны первые 12 ошибок.</p>` : ""}</div>`
            : "";

        modal.innerHTML = `
            <div class="print-preflight-backdrop"></div>
            <div class="print-preflight-dialog" role="dialog" aria-modal="true" aria-labelledby="printPreflightTitle">
                <div class="print-preflight-head">
                    <div>
                        <h3 id="printPreflightTitle">${summary.qrOnly18mm ? "Проверка даты перед печатью" : "Предпечатная проверка"}</h3>
                        <p class="muted small">${summary.qrOnly18mm ? "Для этой этикетки проверяется только дата выработки." : "Печать будет разрешена только после успешной проверки CSV."}</p>
                    </div>
                    <button type="button" class="button secondary small" data-print-preflight-action="cancel">Закрыть</button>
                </div>
                <div class="print-preflight-summary ${hasErrors ? "has-errors" : "is-ok"}">
                    <div><strong>${hasErrors ? "Печать заблокирована" : "Данные готовы к печати"}</strong></div>
                    <div class="print-preflight-label-data">
                        <span><strong>Дата выработки:</strong> ${escapeHtml(summary.productionDate || "—")}</span>
                        ${summary.qrOnly18mm ? "" : `<span><strong>Партия №:</strong> ${escapeHtml(summary.batchNumber || "—")}</span>`}
                    </div>
                    ${summary.qrOnly18mm ? "" : `<div class="print-preflight-metrics">
                        <span>Всего: <b>${summary.total}</b></span>
                        <span>Корректных: <b>${summary.valid}</b></span>
                        <span>Ошибок: <b>${summary.invalidRows.length}</b></span>
                        <span>Дублей: <b>${summary.duplicates}</b></span>
                        <span>Без GTIN: <b>${summary.missingGtin}</b></span>
                    </div>`}
                </div>
                ${!summary.qrOnly18mm && summary.gtinInvalid ? `<p class="print-preflight-error">GTIN с неверной контрольной цифрой: <b>${summary.gtinInvalid}</b>.</p>` : ""}
                ${!summary.qrOnly18mm && summary.codeInvalid ? `<p class="print-preflight-error">Кодов маркировки с ошибками: <b>${summary.codeInvalid}</b>.</p>` : ""}
                ${!summary.qrOnly18mm && summary.duplicates ? `<p class="print-preflight-error">Повторяющихся кодов маркировки: <b>${summary.duplicates}</b>.</p>` : ""}
                ${!summary.qrOnly18mm && !hasErrors && summary.missingGtin ? `<p class="print-preflight-warning">В CSV есть строки без GTIN. Они не блокируют печать, но проверьте источник данных.</p>` : ""}
                ${issueHtml}
                <div class="print-preflight-actions">
                    ${hasErrors ? "" : `<button type="button" class="button primary" data-print-preflight-action="print">Печатать этикетки</button>`}
                    <button type="button" class="button secondary" data-print-preflight-action="cancel">${hasErrors ? "Понятно" : "Отмена"}</button>
                </div>
            </div>
        `;
        document.body.appendChild(modal);

        const close = approved => {
            modal.remove();
            resolve(approved);
        };
        modal.addEventListener("click", event => {
            const action = event.target.closest("[data-print-preflight-action]")?.dataset.printPreflightAction;
            if (action === "print") {
                const missing = summary.missingLabelFields || [];
                if (missing.length || summary.invalidDate) {
                    const dateProblem = summary.invalidDate
                        ? `<li>Дата выработки указана некорректно (${escapeHtml(String($("labelProductionDay")?.value || ""))}.${escapeHtml(String($("labelProductionMonth")?.value || ""))}.${escapeHtml(String($("labelProductionYear")?.value || ""))}). Проверьте ДД, ММ и ГГГГ.</li>`
                        : "";
                    modal.querySelector(".print-preflight-dialog").innerHTML = `
                        <div class="print-preflight-head">
                            <div>
                                <h3 id="printPreflightTitle">Не все данные для этикетки заполнены</h3>
                                <p class="muted small">Не заполнены следующие поля:</p>
                            </div>
                        </div>
                        <div class="print-preflight-warning"><ul>${missing.map(item => `<li>${escapeHtml(item.label)} — не заполнено</li>`).join("")}${dateProblem}</ul></div>
                        <p>Нажмите «Редактировать», чтобы исправить данные, или «Продолжить», чтобы печатать без корректной даты/пропущенных значений.</p>
                        <div class="print-preflight-actions">
                            <button type="button" class="button secondary" data-print-preflight-action="edit-missing">Редактировать</button>
                            <button type="button" class="button primary" data-print-preflight-action="continue-missing">Продолжить</button>
                        </div>`;
                    return;
                }
                close(true);
            }
            if (action === "continue-missing") close(true);
            if (action === "edit-missing") {
                const firstMissingId = (summary.missingLabelFields || [])[0]?.id || (summary.invalidDate ? summary.invalidDateFieldId : "");
                close(false);
                if (firstMissingId) setTimeout(() => { $(firstMissingId)?.focus(); $(firstMissingId)?.select?.(); }, 0);
            }
            if (action === "cancel" || event.target === modal || event.target.classList.contains("print-preflight-backdrop")) close(false);
        });
    });
}

const PRINT_QUEUE_KEY = "markirovkaweb_print_queue_v1";

function readPrintQueue() {
    try {
        const value = JSON.parse(localStorage.getItem(PRINT_QUEUE_KEY) || "[]");
        return Array.isArray(value) ? value : [];
    } catch (_) { return []; }
}

function writePrintQueue(queue) {
    localStorage.setItem(PRINT_QUEUE_KEY, JSON.stringify(queue));
    renderPrintQueue();
}

function renderPrintQueue() {
    const list = $("printQueueList");
    const summary = $("printQueueSummary");
    if (!list || !summary) return;
    const queue = readPrintQueue();
    const pending = queue.filter(job => job.status === "pending");
    const total = pending.reduce((sum, job) => sum + Number(job.count || 0), 0);
    summary.textContent = queue.length ? `Заданий: ${queue.length} · Ожидают печати: ${pending.length} · Этикеток в очереди: ${total}` : "Очередь пуста.";
    list.innerHTML = "";
    if (!queue.length) {
        list.innerHTML = '<div class="muted small">Добавьте подготовленные этикетки в очередь кнопкой «Добавить в очередь».</div>';
        return;
    }
    queue.forEach((job, index) => {
        const row = document.createElement("div");
        row.className = "print-log-item";
        row.style.cssText = "display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap;padding:12px 0;border-bottom:1px solid var(--border-color,#ddd)";
        const info = document.createElement("div");
        info.style.flex = "1";
        const status = job.status === "check" ? "Диалог закрыт — проверьте результат печати" : job.status === "done" ? "Выполнено" : "Ожидает печати";
        info.innerHTML = `<strong>${escapeHtml(String(index + 1) + ". " + (job.productName || "Без названия товара"))}</strong><div class="muted small">${escapeHtml(job.organization || "Организация не указана")} · ${Number(job.count || 0)} этикеток · ${job.compact ? "25,4×18 мм" : "58×58 мм"}</div><div class="muted small">Дата: ${escapeHtml(job.productionDate || "—")} · Партия: ${escapeHtml(job.batchNumber || "—")} · ${status}</div>`;
        const actions = document.createElement("div");
        actions.style.cssText = "display:flex;gap:6px;flex-wrap:wrap";
        if (job.status !== "done") {
            const print = document.createElement("button"); print.type = "button"; print.className = "button primary"; print.textContent = "Печатать";
            print.addEventListener("click", () => printQueuedJob(job.id)); actions.appendChild(print);
        }
        const up = document.createElement("button"); up.type="button"; up.className="button secondary"; up.textContent="↑"; up.title="Переместить вверх"; up.disabled=index===0;
        up.addEventListener("click",()=>{const q=readPrintQueue(); if(index>0){[q[index-1],q[index]]=[q[index],q[index-1]];writePrintQueue(q);}}); actions.appendChild(up);
        const down = document.createElement("button"); down.type="button"; down.className="button secondary"; down.textContent="↓"; down.title="Переместить вниз"; down.disabled=index===queue.length-1;
        down.addEventListener("click",()=>{const q=readPrintQueue(); if(index<q.length-1){[q[index+1],q[index]]=[q[index],q[index+1]];writePrintQueue(q);}}); actions.appendChild(down);
        const remove = document.createElement("button"); remove.type="button"; remove.className="button secondary"; remove.textContent="Удалить";
        remove.addEventListener("click",()=>{if(confirm("Удалить задание из очереди?")) writePrintQueue(readPrintQueue().filter(x=>x.id!==job.id));}); actions.appendChild(remove);
        row.append(info, actions); list.appendChild(row);
    });
}

function addCurrentJobToPrintQueue() {
    if (!state.rows.length || !state.labelBuildOptions) {
        showMessage("Сначала загрузите CSV и нажмите «Создать этикетки».", "error"); return;
    }
    const date = $("labelProductionDate")?.value || "";
    const batch = $("labelBatchNumber")?.value?.trim() || "";
    const options = JSON.parse(JSON.stringify(state.labelBuildOptions));
    const compact = $("printQrOnly18mm")?.checked === true;
    const orgName = $("organization")?.selectedOptions?.[0]?.textContent?.trim() || "";
    const productName = $("productName")?.value?.trim() || options.productName || "";
    const job = {
        id: `q-${Date.now()}-${Math.random().toString(36).slice(2,8)}`,
        createdAt: new Date().toISOString(), status: "pending",
        rows: state.rows, options, csv: state.currentCsvFileMeta || null,
        organization: orgName, productName, productionDate: date ? date.split("-").reverse().join(".") : "",
        batchNumber: batch, count: state.rows.length, compact,
        qrOffsetLeft: $("qrOffsetLeft")?.value || "4.45", qrOffsetTop: $("qrOffsetTop")?.value || "9.5",
        withoutDataMatrix: $("printWithoutDataMatrix")?.checked === true,
        addWeight: $("addWeightInProductName")?.checked === true
    };
    const queue = readPrintQueue(); queue.push(job);
    try { writePrintQueue(queue); showMessage(`Задание добавлено в очередь: ${job.count} этикеток.`); }
    catch (error) { showMessage("Не удалось сохранить очередь. Возможно, задание слишком большое для localStorage.", "error"); console.error(error); }
}

async function printQueuedJob(id) {
    const job = readPrintQueue().find(item => item.id === id);
    if (!job || job.status !== "pending") return;
    if (!confirm(`Подготовлено ${job.count} этикеток для «${job.productName}». Запустить печать этого задания?`)) return;
    // Восстанавливаем снимок задания в рабочее состояние приложения; исходные
    // строки, настройки формата и CSV сохранены независимо от текущей формы.
    state.rows = job.rows;
    state.labelBuildOptions = job.options;
    state.currentCsvFileMeta = job.csv;
    state.labelsTotal = job.rows.length;
    $("printQrOnly18mm").checked = !!job.compact;
    $("printWithoutDataMatrix").checked = !!job.withoutDataMatrix;
    $("addWeightInProductName").checked = !!job.addWeight;
    $("qrOffsetLeft").value = job.qrOffsetLeft;
    $("qrOffsetTop").value = job.qrOffsetTop;
    if ($("labelProductionDate")) $("labelProductionDate").value = job.productionDate && /^\d{2}\.\d{2}\.\d{4}$/.test(job.productionDate) ? job.productionDate.split(".").reverse().join("-") : "";
    const parts = String(job.productionDate || "").split(".");
    if (parts.length === 3) { $("labelProductionDay").value = Number(parts[0]); $("labelProductionMonth").value = Number(parts[1]); $("labelProductionYear").value = Number(parts[2]); }
    if ($("labelBatchNumber")) $("labelBatchNumber").value = job.batchNumber || "";
    if ($("productName")) $("productName").value = job.productName || "";
    // Синхронизируем hidden date и повторно строим предварительный просмотр.
    if (typeof syncLabelProductionDate === "function") syncLabelProductionDate();
    state.labels = buildLabels(state.rows.slice(0, 5), state.labelBuildOptions);
    renderLabelsPreviewForSelectedMode();
    await handlePrint();
    // После закрытия диалога просим оператора проверить результат: браузер не
    // сообщает достоверно, была ли печать подтверждена и вышли ли этикетки.
    const finish = () => {
        window.removeEventListener("afterprint", finish);
        const queue = readPrintQueue(); const current = queue.find(item => item.id === id);
        if (current) { current.status = "check"; current.finishedAt = new Date().toISOString(); writePrintQueue(queue); }
    };
    window.addEventListener("afterprint", finish, { once: true });
}

// Физические имена CSV делаем только латинскими: на некоторых конфигурациях
// Windows/HTTP-пути кириллица в имени файла приводила к тому, что файл
// отображался в списке, но повторно не открывался по ссылке из браузера.
function transliterateCsvName(value) {
    const map = {
        "А":"A","Б":"B","В":"V","Г":"G","Д":"D","Е":"E","Ё":"Yo","Ж":"Zh","З":"Z","И":"I","Й":"Y","К":"K","Л":"L","М":"M","Н":"N","О":"O","П":"P","Р":"R","С":"S","Т":"T","У":"U","Ф":"F","Х":"Kh","Ц":"Ts","Ч":"Ch","Ш":"Sh","Щ":"Sch","Ъ":"","Ы":"Y","Ь":"","Э":"E","Ю":"Yu","Я":"Ya",
        "а":"a","б":"b","в":"v","г":"g","д":"d","е":"e","ё":"yo","ж":"zh","з":"z","и":"i","й":"y","к":"k","л":"l","м":"m","н":"n","о":"o","п":"p","р":"r","с":"s","т":"t","у":"u","ф":"f","х":"kh","ц":"ts","ч":"ch","ш":"sh","щ":"sch","ъ":"","ы":"y","ь":"","э":"e","ю":"yu","я":"ya"
    };
    return String(value || "").normalize("NFC").replace(/[А-Яа-яЁё]/g, char => map[char] ?? "");
}

function safeCsvNamePart(value) {
    return transliterateCsvName(value)
        .normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^A-Za-z0-9_. ()-]/g, " ")
        .replace(/\s+/g, " ")
        .replace(/[. ]+$/g, "")
        .trim()
        .slice(0, 70);
}

function getCurrentPrintDetails() {
    const options = state.labelBuildOptions || {};
    const organization = options.organization?.name ||
        $("organization")?.selectedOptions?.[0]?.textContent?.trim() || "";
    const product = String(options.productName || $("productName")?.value || "").trim();
    const weight = String(options.netWeight || $("labelNetWeight")?.value || "").trim();
    return { organization, product, weight };
}

function buildRenamedCsvFileName(originalName, organization, product, weight) {
    const original = String(originalName || "codes.csv");
    const base = safeCsvNamePart(original.replace(/\.csv$/i, "")) || "codes";
    const orgPart = safeCsvNamePart(organization);
    const productPart = safeCsvNamePart(product);
    const weightPart = safeCsvNamePart(weight);
    let productWithWeight = productPart;
    if (weightPart) {
        const normalizedProduct = productPart.toLocaleLowerCase("ru-RU").replace(/[\s,.-]/g, "");
        const normalizedWeight = weightPart.toLocaleLowerCase("ru-RU").replace(/[\s,.-]/g, "");
        if (!normalizedProduct.includes(normalizedWeight)) {
            productWithWeight = [productPart, weightPart].filter(Boolean).join(" ");
        }
    }
    const suffix = [orgPart, safeCsvNamePart(productWithWeight)].filter(Boolean).map(part => part.replace(/\s+/g, "_")).join("_").slice(0, 150);
    if (!suffix) return original;

    // Если организация и продукция уже присутствуют в имени файла,
    // оставляем его без изменений. Это делает повторную печать идемпотентной.
    const normalizedBase = base.toLocaleLowerCase("en-US");
    const normalizedSuffix = suffix.toLocaleLowerCase("en-US");
    if (normalizedBase.endsWith(`_${normalizedSuffix}`)) {
        return original;
    }

    const safeBase = base.slice(0, Math.max(24, 220 - suffix.length - 1));
    return `${safeBase}_${suffix}.csv`;
}

async function renameCurrentCsvBeforePrint() {
    const meta = state.currentCsvFileMeta;
    if (!meta?.name) return null;
    if (meta.source !== "monitor") {
        showMessage("CSV загружен вручную. Исходный файл можно автоматически переименовать только при загрузке из списка контроля CSV.", "error");
        return null;
    }

    const { organization, product, weight } = getCurrentPrintDetails();
    const newName = buildRenamedCsvFileName(meta.name, organization, product, weight);
    if (!newName || newName === meta.name) return null;

    const result = await renameCsvMonitorFile(meta.name, newName);
    const file = result.file || {};
    const updatedMeta = {
        ...meta,
        name: file.name || newName,
        size: Number(file.size ?? meta.size) || 0,
        lastModified: Number(file.lastModified ?? meta.lastModified) || Date.now(),
        source: "monitor"
    };

    // Переносим локальную отметку статуса на новое имя, чтобы монитор CSV
    // продолжал показывать этот же файл, а не создавал вторую запись.
    const records = getCsvMonitorRecords();
    const oldKey = csvMonitorKey(meta);
    const oldRecord = records[oldKey];
    if (oldRecord) {
        delete records[oldKey];
        records[csvMonitorKey(updatedMeta)] = oldRecord;
        saveCsvMonitorRecords(records);
    }

    state.currentCsvFileMeta = updatedMeta;

    // После физического переименования сразу перечитываем папку CSV.
    // Иначе в DOM остаётся старая строка data-csv-name, и повторный
    // клик пытается открыть файл по уже несуществующему имени.
    try {
        await refreshCsvMonitorStatus();
    } catch (refreshError) {
        console.warn("Не удалось сразу обновить список CSV после переименования:", refreshError);
    }

    // Обновляем сохранённую очередь, чтобы повторная печать задания
    // обращалась уже к переименованному CSV.
    try {
        const queue = readPrintQueue();
        let changed = false;
        queue.forEach(job => {
            if (job.csv?.name === meta.name && Number(job.csv?.size) === Number(meta.size)) {
                job.csv = { ...job.csv, ...updatedMeta };
                changed = true;
            }
        });
        if (changed) writePrintQueue(queue);
    } catch (error) {
        console.warn("Не удалось обновить имя CSV в очереди печати:", error);
    }

    showMessage(`CSV переименован: ${updatedMeta.name}`);
    return updatedMeta;
}

async function handlePrint() {

    if (
        !state.rows.length
    ) {

        showMessage(
            "Сначала создайте этикетки.",
            "error"
        );

        return;
    }

    const preflight = getPrintPreflightSummary();
    const approved = await showPrintPreflight(preflight);
    if (!approved) return;

    try {
        try {
            await renameCurrentCsvBeforePrint();
        } catch (renameError) {
            console.error("Не удалось переименовать CSV перед печатью:", renameError);
            showMessage(`Не удалось переименовать CSV: ${renameError.message || "ошибка сервера"}. Печать продолжится.`, "error");
        }

        // Перед построением полного набора синхронизируем текущие
        // параметры печати с чекбоксами. Это важно, если пользователь
        // включил/выключил опцию уже после создания предварительного просмотра.
        state.labelBuildOptions = {
            ...(state.labelBuildOptions || {}),
            addWeightInProductName: $("addWeightInProductName")?.checked === true
        };

        // Галочка «Печать без DataMatrix» (v0.5.63).
        // Полный набор DOM-этикеток создаём только после подтверждения печати.
        const labelsForPrint = buildLabels(
            state.rows,
            state.labelBuildOptions || {}
        );

        const qrOnly18mm = $("printQrOnly18mm")?.checked === true;
        if (qrOnly18mm) {
            const readOffset = (id, fallback) => {
                const input = $(id);
                const saved = localStorage.getItem("markirovkaweb_" + id);
                if (input && saved !== null) input.value = saved;
                const value = Number(input?.value ?? fallback);
                return Number.isFinite(value) ? value : fallback;
            };
            const qrLeft = readOffset("qrOffsetLeft", 4.45);
            const qrTop = Math.max(0, readOffset("qrOffsetTop", 2));
            // На этикетке высотой 18 мм оставляем около 3 мм под дату.
            // При увеличении верхнего отступа уменьшаем код, чтобы он целиком помещался.
            const qrSize = Math.max(4, Math.min(14.5, 18 - qrTop - 3.2));
            const dateLeft = qrLeft;
            const dateTop = qrTop + qrSize + 0.15;
            ["qrOffsetLeft", "qrOffsetTop"].forEach(id => {
                const input = $(id);
                if (input && !input.dataset.offsetSaveBound) {
                    input.dataset.offsetSaveBound = "1";
                    input.addEventListener("change", () => localStorage.setItem("markirovkaweb_" + id, input.value));
                }
            });
            const rawDateText = String(preflight.productionDate || "").trim();
            const dateParts = rawDateText.match(/^(\d{1,2})[.\-/](\d{1,2})[.\-/](\d{2,4})$/);
            const dateText = dateParts ? `${dateParts[1].padStart(2, "0")}.${dateParts[2].padStart(2, "0")}.${dateParts[3].slice(-2)}` : rawDateText;
            const qrLabels = labelsForPrint.map(label => {
                const clone = document.createElement("div");
                clone.className = "label-template qr-only-18mm";
                clone.style.cssText = "width:25.4mm!important;height:18mm!important;min-width:25.4mm!important;min-height:18mm!important;max-width:25.4mm!important;max-height:18mm!important;position:relative!important;box-sizing:border-box!important;overflow:hidden!important;background:#fff!important;color:#000!important;margin:0!important;padding:0!important;break-after:page;page-break-after:always;";
                const source = label.querySelector(".label-datamatrix-wrap");
                if (source) {
                    const dm = source.cloneNode(true);
                    dm.style.cssText = `display:block!important;position:absolute!important;left:${qrLeft}mm!important;top:${qrTop}mm!important;width:${qrSize}mm!important;height:${qrSize}mm!important;overflow:visible!important;transform:none!important;margin:0!important;padding:0!important;box-sizing:border-box!important;`;
                    dm.querySelectorAll("canvas").forEach((canvas, i) => {
                        const original = source.querySelectorAll("canvas")[i];
                        if (original) { try { canvas.width=original.width; canvas.height=original.height; canvas.getContext("2d").drawImage(original,0,0); } catch (_) {} }
                    });
                    clone.appendChild(dm);
                }
                const date = document.createElement("div");
                date.textContent = dateText;
                date.style.cssText = `position:absolute!important;left:${dateLeft}mm!important;top:${dateTop}mm!important;width:${qrSize}mm!important;right:auto!important;bottom:auto!important;transform:none!important;text-align:center!important;font:5.5pt Arial,sans-serif!important;line-height:2.5mm!important;white-space:nowrap!important;`;
                clone.appendChild(date);
                return clone;
            });
            const printDetails = getCurrentPrintDetails();
            const printLog = addPrintLog({ status:"printing", csv:state.currentCsvFileMeta, organization:printDetails.organization, product:[printDetails.product, printDetails.weight].filter(Boolean).join(" ") || "Data Matrix 18×18 мм", productionDate:dateText, batchNumber:preflight.batchNumber||"", labelsCount:qrLabels.length, dataMatrix:true });
            activePrintLogId=printLog.id;
            markCurrentCsvStatus("printing", {printId:printLog.id, printingCount:qrLabels.length});
            const printProfile = getAppSettings().printProfile || {};
            const style = document.createElement("style");
            style.id="qrOnly18mmPrintStyle";
            style.textContent=`@media print{@page{size:25.4mm 18mm!important;margin:0!important}html,body,.app,#printArea{width:25.4mm!important;min-width:25.4mm!important;max-width:25.4mm!important;margin:0!important;padding:0!important;overflow:visible!important}#printArea .qr-only-18mm{display:block!important;position:relative!important;box-sizing:border-box!important;width:25.4mm!important;min-width:25.4mm!important;max-width:25.4mm!important;height:18mm!important;min-height:18mm!important;max-height:18mm!important;margin:0!important;padding:0!important;overflow:hidden!important;break-after:page!important;page-break-after:always!important}#printArea .qr-only-18mm .label-datamatrix-wrap{position:absolute!important;left:${qrLeft}mm!important;top:${qrTop}mm!important;width:${qrSize}mm!important;height:${qrSize}mm!important;overflow:visible!important}#printArea .qr-only-18mm>div:not(.label-datamatrix-wrap){position:absolute!important;left:${dateLeft}mm!important;top:${dateTop}mm!important;width:${qrSize}mm!important;text-align:center!important;font:5.5pt Arial,sans-serif!important;line-height:2.5mm!important;white-space:nowrap!important}#printArea .qr-only-18mm canvas{display:block!important;width:100%!important;height:100%!important;max-width:100%!important;max-height:100%!important;margin:0!important;padding:0!important}}`;
            document.getElementById("qrOnly18mmPrintStyle")?.remove(); document.head.appendChild(style);
            printLabels(qrLabels);
            return;
        }

        // Стиль компактной этикетки задаёт глобальный @page 25,4 × 18 мм.
        // Удаляем его перед печатью обычной этикетки 58 × 58 мм, чтобы
        // параметры двух форматов не влияли друг на друга.
        document.getElementById("qrOnly18mmPrintStyle")?.remove();

        const withoutDataMatrix =
            $("printWithoutDataMatrix")?.checked === true;

        const labelsToPrint =
            withoutDataMatrix
                ? labelsForPrint.map(label => {
                    const clone = label.cloneNode(true);
                    clone.querySelectorAll(".label-datamatrix-wrap").forEach(node => {
                        node.style.display = "none";
                    });
                    return clone;
                })
                : labelsForPrint;

        const printLog = addPrintLog({
            status: "printing",
            csv: state.currentCsvFileMeta,
            organization: getCurrentPrintDetails().organization,
            product: [getCurrentPrintDetails().product, getCurrentPrintDetails().weight].filter(Boolean).join(" "),
            // В журнал записываем те же значения, которые показаны в предпечатной проверке.
            productionDate: preflight.productionDate || "",
            batchNumber: preflight.batchNumber || "",
            labelsCount: labelsToPrint.length,
            dataMatrix: !withoutDataMatrix
        });
        activePrintLogId = printLog.id;
        markCurrentCsvStatus("printing", {
            printId: printLog.id,
            printingCount: labelsToPrint.length
        });
        printLabels(labelsToPrint);

    } catch (error) {

        console.error(
            error
        );

        showMessage(
            error.message ||
            "Ошибка печати.",
            "error"
        );
    }
}


// ============================================================
// ЛОКАЛЬНЫЕ ДАННЫЕ
// ============================================================

function setLabelDatePartsFromIso(value) {
    const match = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return;
    if ($("labelProductionYear")) $("labelProductionYear").value = String(Number(match[1]));
    if ($("labelProductionMonth")) $("labelProductionMonth").value = String(Number(match[2]));
    if ($("labelProductionDay")) $("labelProductionDay").value = String(Number(match[3]));
    syncLabelProductionDate();
}

function initializeLabelDateParts() {
    const now = new Date();
    const year = $("labelProductionYear");
    const month = $("labelProductionMonth");
    const day = $("labelProductionDay");
    if (!year || !month || !day) return;
    year.value = String(now.getFullYear());
    // В начале/конце месяца месяц не угадываем: пользователь указывает его вручную.
    month.value = [1, 2, 28, 29, 30, 31].includes(now.getDate()) ? "" : String(now.getMonth() + 1);
    day.value = "";
    syncLabelProductionDate();
}

function syncLabelProductionDate() {
    const year = Number($("labelProductionYear")?.value || 0);
    const monthRaw = String($("labelProductionMonth")?.value || "").trim();
    const dayRaw = String($("labelProductionDay")?.value || "").trim();
    const target = $("labelProductionDate");
    if (!target) return;
    target.value = "";
    if (!year || !monthRaw || !dayRaw) return;
    const month = Number(monthRaw), day = Number(dayRaw);
    if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return;
    const date = new Date(year, month - 1, day);
    if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return;
    target.value = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function collectFormData() {

    return {

        organization:
            $("organization")?.value || "",

        operationDate:
            $("operationDate")?.value || "",

        productId:
            $("productId")?.value || "",

        productName:
            $("productName")?.value || "",

        gtin:
            $("gtin")?.value || "",

        tnved:
            $("tnved")?.value || "",

        shelfLife:
            $("shelfLife")?.value || "",

        declaration:
            $("declaration")?.value || "",

        declarationDate:
            $("declarationDate")?.value || "",

        labelProductionDate:
            $("labelProductionDate")?.value || "",
        labelProductionYear: $("labelProductionYear")?.value || "",
        labelProductionMonth: $("labelProductionMonth")?.value || "",
        labelProductionDay: $("labelProductionDay")?.value || "",

        labelBatchNumber:
            $("labelBatchNumber")?.value || "",

        labelNetWeight:
            $("labelNetWeight")?.value || "",

        labelBoxNumber:
            $("labelBoxNumber")?.value || "1"
    };
}


function restoreFormData(
    data
) {

    if (!data) {
        return;
    }

    const organization =
        data.organization || "";

    loadOrganizations(
        organization
    );

    if (
        data.operationDate
    ) {
        $("operationDate").value =
            data.operationDate;
    }

    if ($("labelProductionDate")) $("labelProductionDate").value = data.labelProductionDate || "";
    if (data.labelProductionYear || data.labelProductionMonth || data.labelProductionDay) {
        if ($("labelProductionYear")) $("labelProductionYear").value = data.labelProductionYear || "";
        if ($("labelProductionMonth")) $("labelProductionMonth").value = data.labelProductionMonth || "";
        if ($("labelProductionDay")) $("labelProductionDay").value = data.labelProductionDay || "";
        syncLabelProductionDate();
    } else if (data.labelProductionDate) {
        setLabelDatePartsFromIso(data.labelProductionDate);
    }
    if ($("labelBatchNumber")) $("labelBatchNumber").value = data.labelBatchNumber || "";
    if ($("labelNetWeight")) { $("labelNetWeight").value = data.labelNetWeight || ""; $("labelNetWeight").dataset.autoWeight = "0"; }

    if ($("labelBoxNumber")) {
        $("labelBoxNumber").value = data.labelBoxNumber || data.boxStart || "1";
    }

    if (
        data.productId
    ) {

        const product =
            getProductById(
                organization,
                data.productId
            );

        if (product) {

            fillProductFields(
                product
            );

            return;
        }
    }

    if (
        data.productName
    ) {

        $("productName").value =
            data.productName;
    }
}


function saveCurrentData() {

    try {

        const data =
            collectFormData();

        saveStorageData(
            data
        );
        lastSavedMainFormSnapshot = getMainFormSnapshot();
        mainFormDirty = false;
        updateRefreshButtonState();

        showMessage(
            "Данные сохранены."
        );

    } catch (error) {

        console.error(
            error
        );

        showMessage(
            error.message ||
            "Ошибка сохранения.",
            "error"
        );
    }
}


function loadSavedData() {

    try {

        const data =
            loadDataToForm();

        if (data) {

            restoreFormData(
                data
            );
            lastSavedMainFormSnapshot = getMainFormSnapshot();
            mainFormDirty = false;
            updateRefreshButtonState();

            showMessage(
                "Данные загружены."
            );

        } else {

            showMessage(
                "Сохранённых данных нет.",
                "error"
            );
        }

    } catch (error) {

        console.error(
            error
        );

        showMessage(
            error.message ||
            "Ошибка загрузки данных.",
            "error"
        );
    }
}


function exportCurrentData() {

    try {

        const data =
            collectFormData();

        exportStorageData(
            data
        );

        showMessage(
            "Данные экспортированы."
        );

    } catch (error) {

        console.error(
            error
        );

        showMessage(
            error.message ||
            "Ошибка экспорта.",
            "error"
        );
    }
}


async function importSavedData(
    file
) {

    if (!file) {
        return;
    }

    try {

        await importStorageData(
            file
        );

        const data =
            loadDataToForm();

        if (data) {

            restoreFormData(
                data
            );
        }
        lastSavedMainFormSnapshot = getMainFormSnapshot();
        mainFormDirty = false;
        updateRefreshButtonState();

        showMessage(
            "Данные импортированы."
        );

    } catch (error) {

        console.error(
            error
        );

        showMessage(
            error.message ||
            "Ошибка импорта.",
            "error"
        );
    }
}


// ============================================================
// АВТОСОХРАНЕНИЕ И ЗАЩИТА ОТ ПОТЕРИ ДАННЫХ
// ============================================================

const ORGANIZATION_DRAFT_KEY = "markirovkaweb_organization_form_draft_v1";
const PRODUCT_DRAFT_KEY = "markirovkaweb_product_form_draft_v1";

function getMainFormSnapshot() {
    try { return JSON.stringify(collectFormData()); }
    catch (error) { console.warn("Не удалось сравнить данные основной формы:", error); return null; }
}

function updateMainFormDirtyState() {
    const snapshot = getMainFormSnapshot();
    mainFormDirty = snapshot !== null && lastSavedMainFormSnapshot !== null && snapshot !== lastSavedMainFormSnapshot;
    updateRefreshButtonState();
}

function saveMainFormIfChanged(showNotice = false) {
    const snapshot = getMainFormSnapshot();
    if (snapshot === null || snapshot === lastSavedMainFormSnapshot) {
        mainFormDirty = false;
        updateRefreshButtonState();
        return false;
    }
    saveStorageData(collectFormData());
    lastSavedMainFormSnapshot = snapshot;
    mainFormDirty = false;
    updateRefreshButtonState();
    if (showNotice) showMessage("Изменения основной формы автоматически сохранены.", "success");
    return true;
}

function captureFormDraft(formId, key) {
    const form = $(formId);
    if (!form) return;
    const card = form.closest(".directory-form-card");
    if (!card?.classList.contains("visible")) return;
    const values = {};
    form.querySelectorAll("input, select, textarea").forEach(control => {
        const fieldKey = control.id || control.dataset.key || "";
        if (!fieldKey || control.type === "file" || control.type === "button" || control.type === "submit") return;
        values[fieldKey] = control.type === "checkbox" || control.type === "radio" ? control.checked : control.value;
    });
    try {
        const serialized = JSON.stringify({ visible: true, values });
        if (localStorage.getItem(key) === serialized) return false;
        localStorage.setItem(key, serialized);
        updateRefreshButtonState();
        return true;
    } catch (error) {
        console.warn("Не удалось сохранить черновик формы:", error);
        showMessage(`Не удалось сохранить черновик формы: ${error.message || error}`, "error");
        return false;
    }
}

function restoreFormDraft(formId, key) {
    const form = $(formId);
    if (!form) return;
    try {
        const draft = JSON.parse(localStorage.getItem(key) || "null");
        if (!draft?.visible || !draft.values) return;
        if (formId === "organizationForm") {
            const organizationId = draft.values.directoryOrganizationId || "";
            renderOrganizationColumnSettings(organizationId ? getOrganizationById(organizationId) : null);
        }
        Object.entries(draft.values).forEach(([fieldKey, value]) => {
            const control = $(fieldKey) || Array.from(form.querySelectorAll("[data-key]" )).find(item => item.dataset.key === fieldKey);
            if (!control || !form.contains(control)) return;
            if (control.type === "checkbox" || control.type === "radio") control.checked = !!value;
            else control.value = value ?? "";
        });
        form.closest(".directory-form-card")?.classList.add("visible");
    } catch (error) {
        console.warn("Не удалось восстановить черновик формы:", error);
    }
}

function clearFormDraft(key) {
    try { localStorage.removeItem(key); } catch {}
    updateRefreshButtonState();
}

function hasDirectoryDrafts() {
    try { return !!localStorage.getItem(ORGANIZATION_DRAFT_KEY) || !!localStorage.getItem(PRODUCT_DRAFT_KEY); }
    catch { return false; }
}

function constructorHasUnsavedChanges() {
    const status = $("constructorSaveState");
    return !!status && /несохранённ/i.test(status.textContent || "");
}

function hasUnsavedAppData() {
    return mainFormDirty || hasDirectoryDrafts() || constructorHasUnsavedChanges();
}

function updateRefreshButtonState() {
    const indicator = $("appUnsavedIndicator");
    if (indicator) indicator.hidden = !hasUnsavedAppData();
}

function bindDataProtection() {
    ["mainTab"].forEach(tabId => {
        const tab = $(tabId);
        tab?.addEventListener("input", updateMainFormDirtyState, true);
        tab?.addEventListener("change", updateMainFormDirtyState, true);
    });
    $("organizationForm")?.addEventListener("input", () => captureFormDraft("organizationForm", ORGANIZATION_DRAFT_KEY));
    $("organizationForm")?.addEventListener("change", () => captureFormDraft("organizationForm", ORGANIZATION_DRAFT_KEY));
    $("directoryProductForm")?.addEventListener("input", () => captureFormDraft("directoryProductForm", PRODUCT_DRAFT_KEY));
    $("directoryProductForm")?.addEventListener("change", () => captureFormDraft("directoryProductForm", PRODUCT_DRAFT_KEY));
    const constructorStatus = $("constructorSaveState");
    if (constructorStatus && typeof MutationObserver !== "undefined") {
        const observer = new MutationObserver(updateRefreshButtonState);
        observer.observe(constructorStatus, { childList: true, characterData: true, subtree: true, attributes: true });
    }
    window.addEventListener("beforeunload", event => {
        if (!hasUnsavedAppData()) return;
        event.preventDefault();
        event.returnValue = "";
    });
    updateRefreshButtonState();
}

// ============================================================
// ВКЛАДКИ
// ============================================================

function switchTab(
    tabId
) {
    const currentTab = document.querySelector(".tab-content.active")?.id || "";
    let autosaved = false;
    let draftsSaved = false;
    if (currentTab === "mainTab" && tabId !== "mainTab") {
        try {
            autosaved = saveMainFormIfChanged(false);
        } catch (error) {
            console.error("Автосохранение основной формы:", error);
            showMessage(`Не удалось сохранить данные: ${error.message || error}`, "error");
            return;
        }
    }
    if (currentTab === "constructorTab" && tabId !== "constructorTab" && constructorHasUnsavedChanges()) {
        $("constructorSave")?.click();
    }
    if (currentTab === "directoryTab" && tabId !== "directoryTab") {
        const organizationSaved = captureFormDraft("organizationForm", ORGANIZATION_DRAFT_KEY);
        const productSaved = captureFormDraft("directoryProductForm", PRODUCT_DRAFT_KEY);
        const organizationCardVisible = $("organizationFormCard")?.classList.contains("visible");
        const productCardVisible = $("productFormCard")?.classList.contains("visible");
        draftsSaved = organizationSaved || productSaved ||
            (organizationCardVisible && !!localStorage.getItem(ORGANIZATION_DRAFT_KEY)) ||
            (productCardVisible && !!localStorage.getItem(PRODUCT_DRAFT_KEY));
        if (organizationSaved === false || productSaved === false) return;
    }

    try {
        if (getAppSettings().rememberActiveTab) localStorage.setItem("markirovkaweb_active_tab", tabId);
    } catch {}

    document
        .querySelectorAll(
            ".tab-content"
        )
        .forEach(
            element => {

                element.classList.toggle(
                    "active",
                    element.id === tabId
                );
            }
        );

    document
        .querySelectorAll(
            ".tab-button"
        )
        .forEach(
            button => {

                button.classList.toggle(
                    "active",
                    button.dataset.tab === tabId
                );
            }
        );

    if (
        tabId === "directoryTab"
    ) {

        renderDirectory();
    }
    if (tabId === "directoryTab") {
        restoreFormDraft("organizationForm", ORGANIZATION_DRAFT_KEY);
        restoreFormDraft("directoryProductForm", PRODUCT_DRAFT_KEY);
    }
    if (autosaved) showMessage("Изменения сохранены перед переходом на другую вкладку.", "success");
    else if (draftsSaved) showMessage("Черновик формы сохранён. Его можно будет продолжить позже.", "success");
    updateRefreshButtonState();
}


// ============================================================
// СПРАВОЧНИК — ОРГАНИЗАЦИИ
// ============================================================

function renderDirectoryOrganizations() {

    const body =
        $("organizationsTableBody");

    if (!body) {
        return;
    }

    const query =
        String(
            $("organizationSearch")?.value ||
            ""
        )
            .toLowerCase()
            .trim();

    let organizations =
        getAllOrganizations();

    if (query) {

        organizations =
            organizations.filter(
                organization =>
                    organization.name
                        .toLowerCase()
                        .includes(query)
            );
    }

    body.innerHTML = "";

    if (
        !organizations.length
    ) {

        body.innerHTML = `
            <tr>
                <td
                    colspan="5"
                    class="directory-empty">
                    Организации не найдены
                </td>
            </tr>
        `;

        return;
    }

    organizations.forEach(
        organization => {

            const tr =
                document.createElement(
                    "tr"
                );

            const statusText =
                organization.status ===
                "active"
                    ? "Активен"
                    : "Не активен";

            const statusClass =
                organization.status ===
                "active"
                    ? "directory-status-active"
                    : "directory-status-inactive";

            tr.innerHTML = `
                <td>
                    ${escapeHtml(
                        organization.name
                    )}
                </td>

                <td>
                    ${escapeHtml(
                        organization.phone
                    )}
                </td>

                <td>
                    ${organization.googleSheetUrl
                        ? '<span class="directory-status-active">Привязана</span>'
                        : '<span class="directory-status-inactive">Не привязана</span>'}
                </td>

                <td class="${statusClass}">
                    ${statusText}
                </td>

                <td>
                    <div class="directory-actions">

                        <button
                            type="button"
                            class="button small"
                            data-action="edit-org"
                            data-id="${organization.id}">
                            Изменить
                        </button>

                        <button
                            type="button"
                            class="button small"
                            data-action="toggle-org"
                            data-id="${organization.id}">
                            ${
                                organization.status ===
                                "active"
                                    ? "Отключить"
                                    : "Активировать"
                            }
                        </button>

                        ${organization.googleSheetUrl ? `
                        <button
                            type="button"
                            class="button small"
                            data-action="sync-org-google"
                            data-id="${organization.id}">
                            Загрузить из Google
                        </button>` : ""}

                        <button
                            type="button"
                            class="button small secondary"
                            data-action="delete-org"
                            data-id="${organization.id}">
                            Удалить
                        </button>

                    </div>
                </td>
            `;

            body.appendChild(
                tr
            );
        }
    );
}


// ============================================================
// ФОРМА ОРГАНИЗАЦИИ
// ============================================================

function openOrganizationForm(
    organization = null
) {

    const card =
        $("organizationFormCard");

    if (!card) {
        return;
    }

    card.classList.add(
        "visible"
    );

    $("organizationFormTitle")
        .textContent =
            organization
                ? "Редактирование организации"
                : "Новая организация";

    $("directoryOrganizationId")
        .value =
            organization?.id || "";

    $("directoryOrganizationName")
        .value =
            organization?.name || "";

    $("directoryOrganizationStatus")
        .value =
            organization?.status || "active";

    $("directoryManufacturer")
        .value =
            organization?.manufacturer || "";


    $("directoryGoogleSheetUrl")
        .value =
            organization?.googleSheetUrl || "";

    $("directoryOrganizationNote")
        .value =
            organization?.note || "";

    renderOrganizationColumnSettings(organization);

    card.scrollIntoView({
        behavior: "smooth",
        block: "start"
    });
}


function closeOrganizationForm() {

    clearFormDraft(ORGANIZATION_DRAFT_KEY);
    const card =
        $("organizationFormCard");

    if (card) {
        card.classList.remove(
            "visible"
        );
    }

    $("organizationForm")?.reset();

    $("directoryOrganizationId")
        .value = "";
}



const STANDARD_COLUMN_DEFS = [
    { key: "name", title: "Наименование", googleKey: "name" },
    { key: "packagingName", title: "Упаковка", googleKey: "packagingName" },
    { key: "composition", title: "Состав", googleKey: "composition" },
    { key: "labelName", title: "Наименование в этикетке", googleKey: "labelName" },
    { key: "gtin", title: "GTIN", googleKey: "gtin" },
    { key: "shelfLife", title: "Срок годности", googleKey: "shelfLife" },
    { key: "tnved", title: "ТН ВЭД", googleKey: "tnved" },
    { key: "declaration", title: "№ декларации", googleKey: "declaration" },
    { key: "declarationDate", title: "Дата декларации", googleKey: "declarationDate" }
];

function googleColumnLetter(value) {
    return String(value || "").trim().toUpperCase().replace(/[^A-Z]/g, "");
}

function renderOrganizationColumnSettings(organization = null) {
    const box = $("organizationColumnSettings");
    if (!box) return;
    const mapping = { name:"A", packagingName:"B", gtin:"D", shelfLife:"F", tnved:"G", declaration:"H", declarationDate:"I", composition:"K", labelName:"L", ...(organization?.googleColumns || {}) };
    const columnNumber = value => {
        const raw = String(value || "").trim().toUpperCase();
        if (!/^[A-Z]+$/.test(raw)) return Number.MAX_SAFE_INTEGER;
        return [...raw].reduce((sum, ch) => sum * 26 + ch.charCodeAt(0) - 64, 0);
    };
    const defs = [...STANDARD_COLUMN_DEFS].sort((a, b) =>
        columnNumber(mapping[a.googleKey]) - columnNumber(mapping[b.googleKey]) ||
        a.title.localeCompare(b.title, "ru")
    );
    const rows = defs.map(def => `
        <tr data-col-key="${def.key}">
            <td>${escapeHtml(def.title)}</td>
            <td><input class="org-col-letter" data-key="${def.key}" value="${escapeHtml(mapping[def.googleKey] || "")}" maxlength="4" placeholder="A"></td>
        </tr>`).join("");
    box.innerHTML = `<table><thead><tr><th>Поле</th><th>Буква Google Таблицы</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function readOrganizationColumnSettings(existing = null) {
    const box = $("organizationColumnSettings");
    const googleColumns = {};
    STANDARD_COLUMN_DEFS.forEach(def => {
        const letter = box?.querySelector(`.org-col-letter[data-key="${def.key}"]`)?.value || "";
        googleColumns[def.googleKey] = googleColumnLetter(letter);
    });
    return { googleColumns };
}

function saveOrganizationForm(
    event
) {

    event.preventDefault();

    try {

        const id =
            $("directoryOrganizationId")
                .value
                .trim();

        const data = {

            name:
                $("directoryOrganizationName")
                    .value
                    .trim(),

            status:
                $("directoryOrganizationStatus")
                    .value,

            manufacturer:
                $("directoryManufacturer")
                    .value
                    .trim(),


            googleSheetUrl:
                $("directoryGoogleSheetUrl")
                    .value
                    .trim(),

            ...readOrganizationColumnSettings(id ? getOrganizationById(id) : null),

            note:
                $("directoryOrganizationNote")
                    .value
                    .trim()
        };

        if (!id && !data.googleSheetUrl) {
            throw new Error(
                "Для новой организации укажите ссылку на её вкладку Google Таблицы."
            );
        }

        if (id) {

            updateOrganization(
                id,
                data
            );

            showMessage(
                "Организация изменена."
            );

        } else {

            addOrganization(
                data
            );

            showMessage(
                "Организация добавлена."
            );
        }

        closeOrganizationForm();

        renderDirectory();

        loadOrganizations(
            $("organization")?.value || ""
        );

    } catch (error) {

        console.error(
            error
        );

        showMessage(
            error.message ||
            "Ошибка сохранения организации.",
            "error"
        );
    }
}


// ============================================================
// СПРАВОЧНИК — ТОВАРЫ
// ============================================================

function fillDirectoryOrganizationSelects() {

    const allOrganizations =
        getAllOrganizations();

    const filter =
        $("directoryProductOrganization");

    const formSelect =
        $("directoryProductOrganizationId");

    if (filter) {

        const current =
            filter.value;

        filter.innerHTML = `
            <option value="">
                Все организации
            </option>
        `;

        allOrganizations.forEach(
            organization => {

                const option =
                    document.createElement(
                        "option"
                    );

                option.value =
                    organization.id;

                option.textContent =
                    organization.name;

                filter.appendChild(
                    option
                );
            }
        );

        if (
            allOrganizations.some(
                organization =>
                    organization.id ===
                    current
            )
        ) {
            filter.value =
                current;
        }
    }


    if (formSelect) {

        const current =
            formSelect.value;

        formSelect.innerHTML = `
            <option value="">
                Выберите организацию
            </option>
        `;

        allOrganizations.forEach(
            organization => {

                const option =
                    document.createElement(
                        "option"
                    );

                option.value =
                    organization.id;

                option.textContent =
                    organization.name;

                formSelect.appendChild(
                    option
                );
            }
        );

        if (
            allOrganizations.some(
                organization =>
                    organization.id ===
                    current
            )
        ) {
            formSelect.value =
                current;
        }
    }
}


function getDirectoryColumnDefinitions(organization) {
    const visibility = getAppSettings().directoryColumnVisibility || {};
    const standard = [
        { key:"name", title:"Товар", value:p=>p.name, width: getAppSettings().directoryColumnWidths?.name || 260 },
        { key:"packagingName", title:"Наименование тары", value:p=>p.packagingName || "", width: getAppSettings().directoryColumnWidths?.packagingName || 180 },
        { key:"gtin", title:"GTIN", value:p=>p.gtin || "", width: getAppSettings().directoryColumnWidths?.gtin || 150 },
        { key:"composition", title:"Состав", value:p=>p.composition || "", width: getAppSettings().directoryColumnWidths?.composition || 300, editable:true },
        { key:"shelfLife", title:"Срок годности", value:p=>p.shelfLife || "", width: getAppSettings().directoryColumnWidths?.shelfLife || 130 },
        { key:"tnved", title:"ТН ВЭД", value:p=>p.tnved || "", width: getAppSettings().directoryColumnWidths?.tnved || 130 },
        { key:"declaration", title:"№ декларации", value:p=>p.declaration || "", width: getAppSettings().directoryColumnWidths?.declaration || 180 },
        { key:"declarationDate", title:"Дата декларации", value:p=>p.declarationDate || "", width: getAppSettings().directoryColumnWidths?.declarationDate || 130 }
    ];
    const custom = Array.isArray(organization?.customColumns) ? organization.customColumns.map(c=>({key:c.key,title:c.title,value:p=>p.customFields?.[c.key]||"",width:getAppSettings().directoryColumnWidths?.[c.key]||c.width||160,custom:true})).filter(c=>c) : [];
    return [...standard,...custom].filter(c => visibility[c.key] !== false);
}

function getAllDirectoryColumnDefinitions(organization) {
    const visibility = getAppSettings().directoryColumnVisibility || {};
    const standard = [
        { key:"name", title:"Товар" }, { key:"packagingName", title:"Наименование тары" }, { key:"gtin", title:"GTIN" },
        { key:"composition", title:"Состав" }, { key:"shelfLife", title:"Срок годности" },
        { key:"tnved", title:"ТН ВЭД" }, { key:"declaration", title:"№ декларации" },
        { key:"declarationDate", title:"Дата декларации" }
    ];
    const custom = Array.isArray(organization?.customColumns) ? organization.customColumns.map(c=>({key:c.key,title:c.title})) : [];
    return [...standard,...custom];
}

function renderDirectoryColumnVisibilitySettings(organization) {
    const box = $("directoryColumnVisibility");
    if (!box) return;
    if (!organization) {
        box.innerHTML = '<span class="muted small">Общие настройки столбцов применяются ко всем организациям.</span>';
    }
    const visibility = getAppSettings().directoryColumnVisibility || {};
    box.innerHTML = getAllDirectoryColumnDefinitions(organization).map(c =>
        `<label class="directory-column-option"><input type="checkbox" data-column-visibility="${escapeHtml(c.key)}" ${visibility[c.key] !== false ? "checked" : ""}> ${escapeHtml(c.title)}</label>`
    ).join("");
}


function applyDirectoryColumnWidth(key, width, organizationId) {
    const table = $("productsDirectoryTable");
    if (!table) return;
    const head = table.querySelector(`th[data-column-key="${CSS.escape(key)}"]`);
    if (!head) return;
    const index = [...head.parentElement.children].indexOf(head);
    head.style.width = `${width}px`;
    table.querySelectorAll(`tbody tr`).forEach(tr => { if (tr.children[index]) tr.children[index].style.width = `${width}px`; });
    const widths = {...(getAppSettings().directoryColumnWidths || {}), [key]: width};
    saveAppSettings({ directoryColumnWidths: widths });
}

function attachDirectoryColumnResizers(organizationId) {
    const table = $("productsDirectoryTable");
    if (!table) return;
    table.querySelectorAll("th[data-column-key]").forEach(th => {
        const handle = document.createElement("span");
        handle.className = "directory-column-resizer";
        handle.title = "Изменить ширину столбца";
        handle.addEventListener("mousedown", event => {
            event.preventDefault();
            event.stopPropagation();
            const startX = event.clientX;
            const startWidth = th.getBoundingClientRect().width;
            const key = th.dataset.columnKey;
            const move = e => applyDirectoryColumnWidth(key, Math.max(50, Math.round(startWidth + e.clientX - startX)), organizationId);
            const up = () => { document.removeEventListener("mousemove", move); document.removeEventListener("mouseup", up); };
            document.addEventListener("mousemove", move);
            document.addEventListener("mouseup", up);
        });
        th.appendChild(handle);
    });
}

function renderDirectoryColumnFilters(organization, products) {
    const box=$("directoryColumnFilters"); if(!box) return;
    box.innerHTML="";
    if(!organization) return;
    const defs=getDirectoryColumnDefinitions(organization);
    defs.forEach(def=>{
        const wrap=document.createElement("div"); wrap.className="directory-column-filter";
        wrap.innerHTML=`<label>${escapeHtml(def.title)}</label><input type="text" data-column-filter="${escapeHtml(def.key)}" value="${escapeHtml(organization.columnFilters?.[def.key]||"")}" placeholder="Фильтр...">`;
        box.appendChild(wrap);
    });
}

function gtinMatchKeyForDirectory(value) {
    const raw = String(value ?? "").replace(/[\s-]/g, "").trim();
    return raw.replace(/^0+(?=\d)/, "");
}

function normalizeDirectoryNameKey(value) {
    return String(value ?? "")
        .trim()
        .toLowerCase()
        .replace(/ё/g, "е")
        .replace(/\s+/g, " ");
}

function googleSnapshotEntryFromProduct(product) {
    return {
        name: product?.name || "",
        packagingName: product?.packagingName || "",
        labelName: product?.labelName || "",
        gtin: product?.gtin || "",
        shelfLife: product?.shelfLife || "",
        tnved: product?.tnved || "",
        declaration: product?.declaration || "",
        declarationDate: product?.declarationDate || "",
        composition: product?.composition || "",
        googleOrder: Number.isFinite(Number(product?.googleOrder)) ? Number(product.googleOrder) : null
    };
}

function buildGoogleSnapshotFromLocalProducts(products, includeAll = false) {
    const snapshot = {};
    (products || []).forEach(product => {
        const hasGoogleOrder = Number.isFinite(Number(product?.googleOrder));
        if (!includeAll && !hasGoogleOrder) return;

        const gtinKey = gtinMatchKeyForDirectory(product?.gtin);
        const nameKey = normalizeDirectoryNameKey(product?.name);
        const key = gtinKey ? `gtin:${gtinKey}` : `name:${nameKey}`;
        if (!key || key === "name:") return;
        snapshot[key] = googleSnapshotEntryFromProduct(product);
    });
    return snapshot;
}

function ensureGoogleSyncSnapshot(organization, products) {
    const current = organization?.googleSync?.snapshot;
    if (current && typeof current === "object" && Object.keys(current).length) {
        return current;
    }

    const localProducts = Array.isArray(products) ? products : [];
    const hasLastSync = !!organization?.googleSync?.lastSyncAt;
    const hasGoogleOrder = localProducts.some(product => Number.isFinite(Number(product?.googleOrder)));

    // В старых версиях справочника товары уже были загружены из Google,
    // но снимок для сравнения мог ещё не сохраняться. В этом случае
    // нельзя показывать все существующие позиции как «добавленные».
    // Статус active/inactive здесь намеренно не учитывается: скрытая
    // номенклатура всё равно является частью синхронизированного списка.
    if (!hasLastSync && !hasGoogleOrder) {
        return {};
    }

    const snapshot = buildGoogleSnapshotFromLocalProducts(
        localProducts,
        hasLastSync && !hasGoogleOrder
    );

    if (!Object.keys(snapshot).length) return {};

    try {
        updateOrganization(organization.id, {
            googleSync: {
                ...(organization.googleSync || {}),
                snapshot,
                snapshotVersion: 2,
                snapshotMigratedAt: new Date().toISOString()
            }
        });
    } catch (error) {
        console.warn("Не удалось сохранить восстановленный снимок Google-синхронизации:", error);
    }

    return snapshot;
}

function calculateGoogleSyncDiff(organization, products) {
    // Сравнение всегда выполняется по ВСЕМ товарам организации,
    // включая скрытые (status === "inactive"). Скрытие строки — это
    // локальная настройка интерфейса и само по себе не является изменением
    // данных, которые должны выгружаться в Google.
    const allProducts = Array.isArray(products) ? products : [];
    const snapshot = ensureGoogleSyncSnapshot(organization, allProducts);

    const matchedSnapshotKeys = new Set();
    const added = [];
    const changed = [];

    const snapshotByName = new Map();
    const snapshotByOrder = new Map();
    Object.entries(snapshot).forEach(([key, entry]) => {
        const nameKey = normalizeDirectoryNameKey(entry?.name);
        if (nameKey && !snapshotByName.has(nameKey)) snapshotByName.set(nameKey, key);
        if (Number.isFinite(Number(entry?.googleOrder))) {
            snapshotByOrder.set(Number(entry.googleOrder), key);
        }
    });

    function findSnapshotKey(product) {
        const gtinKey = gtinMatchKeyForDirectory(product?.gtin);
        const directKey = gtinKey ? `gtin:${gtinKey}` : "";
        if (directKey && snapshot[directKey] && !matchedSnapshotKeys.has(directKey)) {
            return directKey;
        }

        const nameKey = normalizeDirectoryNameKey(product?.name);
        const byName = snapshotByName.get(nameKey);
        if (byName && !matchedSnapshotKeys.has(byName)) {
            return byName;
        }

        const order = Number(product?.googleOrder);
        if (Number.isFinite(order)) {
            const byOrder = snapshotByOrder.get(order);
            if (byOrder && !matchedSnapshotKeys.has(byOrder)) {
                return byOrder;
            }
        }

        return "";
    }

    allProducts.forEach(product => {
        const snapshotKey = findSnapshotKey(product);
        if (!snapshotKey) {
            added.push({name: product?.name || "", current: product});
            return;
        }

        matchedSnapshotKeys.add(snapshotKey);
        const old = snapshot[snapshotKey] || {};
        const fields = ["name", "gtin", "shelfLife", "tnved", "declaration", "declarationDate", "composition"];
        const fieldsChanged = fields.filter(key =>
            String(old[key] ?? "") !== String(product?.[key] ?? "")
        );
        if (fieldsChanged.length) {
            changed.push({
                name: product?.name || old?.name || "",
                fields: fieldsChanged,
                old,
                current: product
            });
        }
    });

    const deleted = [];
    Object.entries(snapshot).forEach(([key, entry]) => {
        if (!matchedSnapshotKeys.has(key)) {
            deleted.push({name: entry?.name || key});
        }
    });

    return {
        added,
        changed,
        deleted,
        total: added.length + changed.length + deleted.length
    };
}

function showGoogleChanges(organization, diff) {
    let modal=$("googleChangesModal");
    if(!modal){
        modal=document.createElement("div"); modal.id="googleChangesModal"; modal.className="directory-changes-modal";
        modal.innerHTML=`<div class="directory-changes-backdrop"></div><div class="directory-changes-dialog"><div class="directory-changes-head"><h3>Изменения Google Таблицы</h3><button type="button" class="button secondary small" data-close-google-changes>Закрыть</button></div><div id="googleChangesContent"></div></div>`;
        document.body.appendChild(modal);
        modal.addEventListener("click", e=>{ if(e.target===modal || e.target.matches("[data-close-google-changes]")) modal.remove(); });
    }
    const content=$("googleChangesContent");
    const esc=escapeHtml;
    const blocks=[];
    if(diff.added.length) blocks.push(`<h4>🟢 Добавлены (${diff.added.length})</h4><ul>${diff.added.map(x=>`<li>${esc(x.name)}</li>`).join("")}</ul>`);
    if(diff.changed.length) blocks.push(`<h4>🟡 Изменены (${diff.changed.length})</h4><div class="directory-change-list">${diff.changed.map(x=>`<div class="directory-change-item"><b>${esc(x.name)}</b><div>${x.fields.map(k=>`<div><strong>${esc(k)}:</strong> <span class="old-value">${esc(x.old?.[k]??"")}</span> → <span class="new-value">${esc(x.current?.[k]??"")}</span></div>`).join("")}</div></div>`).join("")}</div>`);
    if(diff.deleted.length) blocks.push(`<h4>🔴 Отсутствуют в текущем справочнике (${diff.deleted.length})</h4><ul>${diff.deleted.map(x=>`<li>${esc(x.name)}</li>`).join("")}</ul>`);
    content.innerHTML=blocks.join("") || '<p>Изменений нет.</p>';
}

function renderDirectoryProducts() {
    const body=$("productsDirectoryTableBody"); if(!body) return;
    const organizationId=$("directoryProductOrganization")?.value || "";
    const query=String($("productDirectorySearch")?.value||"").toLowerCase().trim();
    const organization=organizationId ? getOrganizationById(organizationId) : null;
    let products=getAllProducts();
    if(!showInactiveDirectoryProducts) products=products.filter(p=>p.status !== "inactive");
    if(organizationId) products=products.filter(p=>p.organizationId===organizationId);
    if(query) products=products.filter(p=>`${p.name} ${p.packagingName||""} ${p.gtin||""} ${p.composition||""}`.toLowerCase().includes(query));
    const defs=organization ? getDirectoryColumnDefinitions(organization) : (() => {
        const visibility = getAppSettings().directoryColumnVisibility || {};
        return [
            {key:"organization",title:"Организация",value:p=>getOrganizationById(p.organizationId)?.name||"",width:260},
            {key:"name",title:"Товар",value:p=>p.name,width:getAppSettings().directoryColumnWidths?.name||260},
            {key:"gtin",title:"GTIN",value:p=>p.gtin||"",width:getAppSettings().directoryColumnWidths?.gtin||150},
            {key:"composition",title:"Состав",value:p=>p.composition||"",width:getAppSettings().directoryColumnWidths?.composition||300,editable:true},
            {key:"tnved",title:"ТН ВЭД",value:p=>p.tnved||"",width:getAppSettings().directoryColumnWidths?.tnved||130},
            {key:"declaration",title:"№ декларации",value:p=>p.declaration||"",width:getAppSettings().directoryColumnWidths?.declaration||180},
            {key:"declarationDate",title:"Дата декларации",value:p=>p.declarationDate||"",width:getAppSettings().directoryColumnWidths?.declarationDate||130}
        ].filter(c => visibility[c.key] !== false);
    })();
    // Фильтры отдельных столбцов убраны из интерфейса; используется общий поиск товара.
    renderDirectoryColumnVisibilitySettings(organization);
    const sortKey = directorySort.key;
    products.sort((x,y) => {
        if (sortKey === "googleOrder") {
            const ax = Number.isFinite(Number(x.googleOrder)) ? Number(x.googleOrder) : 999999999;
            const ay = Number.isFinite(Number(y.googleOrder)) ? Number(y.googleOrder) : 999999999;
            return (ax - ay) * (directorySort.direction === "desc" ? -1 : 1);
        }
        const def = defs.find(d => d.key === sortKey);
        const av = def ? String(def.value(x) ?? "") : String(x[sortKey] ?? "");
        const bv = def ? String(def.value(y) ?? "") : String(y[sortKey] ?? "");
        return av.localeCompare(bv, "ru", {numeric:true, sensitivity:"base"}) * (directorySort.direction === "desc" ? -1 : 1);
    });
    const thead=document.querySelector("#productsDirectoryTable thead tr");
    if(thead){ thead.innerHTML=`<th class="directory-checkbox-col"><input type="checkbox" id="selectAllProductsCheckbox" aria-label="Выделить все"></th>${defs.map(d=>`<th data-column-key="${escapeHtml(d.key)}" data-sort-key="${escapeHtml(d.key)}" style="width:${Number(d.width)||160}px;position:relative;cursor:pointer">${escapeHtml(d.title)}${directorySort.key===d.key ? (directorySort.direction==="asc"?" ▲":" ▼") : ""}</th>`).join("")}<th>Статус</th><th>Действия</th>`; }
    body.innerHTML="";
    const allOrgProducts = getAllProducts();
    const scopedProducts = organizationId
        ? allOrgProducts.filter(p => p.organizationId === organizationId)
        : allOrgProducts;
    const activeCount = scopedProducts.filter(p => p.status !== "inactive").length;
    const inactiveCount = scopedProducts.filter(p => p.status === "inactive").length;
    const countBox = $("directoryProductCount");
    if (countBox) {
        countBox.textContent = organizationId
            ? `Всего номенклатур: ${scopedProducts.length} • Активных: ${activeCount} • Скрытых: ${inactiveCount}`
            : `Всего номенклатур: ${scopedProducts.length} • Активных: ${activeCount} • Скрытых: ${inactiveCount}`;
    }
    const syncStatus = $("directoryGoogleSyncStatus");
    if (syncStatus) {
        if (!organizationId || !organization) {
            syncStatus.innerHTML = '<span class="muted">Выберите организацию для просмотра статуса Google-синхронизации.</span>';
        } else {
            const diff = calculateGoogleSyncDiff(organization, scopedProducts);
            syncStatus.innerHTML = diff.total
                ? `<span class="sync-status-warn">🟠 Есть невыгруженные данные • изменений: ${diff.total}</span> <button type="button" class="button small secondary" id="showGoogleChangesButton">Показать изменения</button>`
                : '<span class="sync-status-ok">🟢 Все данные выгружены</span>';
            $("showGoogleChangesButton")?.addEventListener("click", () => showGoogleChanges(organization, diff));
        }
    }
    if(!products.length){ body.innerHTML=`<tr><td colspan="${defs.length+3}" class="directory-empty">Товары не найдены</td></tr>`; return; }
    products.forEach(product=>{
        const tr=document.createElement("tr");
        tr.innerHTML=`<td class="directory-checkbox-col"><input type="checkbox" class="product-row-checkbox" data-id="${escapeHtml(product.id)}" ${selectedProductIds.has(product.id)?"checked":""}></td>${defs.map(d=>`<td class="${d.editable?"directory-editable-cell":""}" data-edit-field="${escapeHtml(d.editable?d.key:"")}" data-product-id="${escapeHtml(product.id)}" ${d.editable ? `contenteditable="true" spellcheck="false" title="Можно выделить текст, скопировать и вставить в другую номенклатуру"` : ""} style="width:${Number(d.width)||160}px">${escapeHtml(d.value(product))}</td>`).join("")}<td class="${product.status==="active"?"directory-status-active":"directory-status-inactive"}">${product.status==="active"?"Активен":"Не активен"}</td><td><div class="directory-actions"><button type="button" class="button small" data-action="edit-product" data-id="${escapeHtml(product.id)}">Изменить</button><button type="button" class="button small" data-action="toggle-product" data-id="${escapeHtml(product.id)}">${product.status==="active"?"Отключить":"Активировать"}</button><button type="button" class="button small secondary" data-action="delete-product" data-id="${escapeHtml(product.id)}">Удалить</button></div></td>`;
        body.appendChild(tr);
    });
    const master=$("selectAllProductsCheckbox"); if(master) master.checked=products.length>0 && products.every(p=>selectedProductIds.has(p.id));
    attachDirectoryColumnResizers(organizationId);
}

function cycleDirectorySort(key) {
    if (directorySort.key === key) directorySort.direction = directorySort.direction === "asc" ? "desc" : "asc";
    else { directorySort.key = key; directorySort.direction = "asc"; }
    renderDirectoryProducts();
}

function restoreGoogleOrder() {
    directorySort = { key: "googleOrder", direction: "asc" };
    renderDirectoryProducts();
}

function saveInlineProductField(productId, field, value) {
    try {
        updateProduct(productId, { [field]: value });
        showMessage("Состав сохранён.");
    } catch (error) {
        showMessage(error.message || "Не удалось сохранить изменение.", "error");
    }
}

function handleInlineCompositionBlur(cell) {
    if (!cell || cell.dataset.editField !== "composition") return;
    const productId = cell.dataset.productId;
    const product = getProductById(productId);
    if (!product) return;
    const value = String(cell.textContent || "").trim();
    if (value !== String(product.composition || "")) saveInlineProductField(productId, "composition", value);
}

function getVisibleDirectoryProductIds(){
    return [...document.querySelectorAll(".product-row-checkbox")].map(el=>el.dataset.id).filter(Boolean);
}
function selectAllVisibleProducts(){ getVisibleDirectoryProductIds().forEach(id=>selectedProductIds.add(id)); renderDirectoryProducts(); }
function clearSelectedProducts(){ selectedProductIds.clear(); renderDirectoryProducts(); }
function setSelectedProductsStatus(status){
    const ids=[...selectedProductIds];
    if(!ids.length){ showMessage("Сначала выделите номенклатуры.","error"); return; }
    try {
        ids.forEach(id => setProductStatus(id, status));
        selectedProductIds.clear();
        renderDirectory();
        showMessage(status === "inactive" ? `Отключено номенклатур: ${ids.length}.` : `Активировано номенклатур: ${ids.length}.`);
    } catch(error){ showMessage(error.message||"Ошибка изменения статуса.","error"); }
}
function disableSelectedProducts(){ setSelectedProductsStatus("inactive"); }
function activateSelectedProducts(){ setSelectedProductsStatus("active"); }
function deleteSelectedProducts(){
    const ids=[...selectedProductIds];
    if(!ids.length){ showMessage("Сначала выделите номенклатуры.","error"); return; }
    if(getAppSettings().confirmDeleteProducts && !window.confirm(`Удалить выделенные номенклатуры: ${ids.length}?`)) return;
    try { ids.forEach(id=>deleteProduct(id)); selectedProductIds.clear(); renderDirectory(); showMessage(`Удалено номенклатур: ${ids.length}.`); }
    catch(error){ showMessage(error.message||"Ошибка удаления.","error"); }
}


// ============================================================
// ФОРМА ТОВАРА
// ============================================================

function openProductForm(
    product = null
) {

    fillDirectoryOrganizationSelects();

    const card =
        $("productFormCard");

    if (!card) {
        return;
    }

    card.classList.add(
        "visible"
    );

    $("productFormTitle")
        .textContent =
            product
                ? "Редактирование товара"
                : "Новый товар";

    $("directoryProductId")
        .value =
            product?.id || "";

    $("directoryProductOrganizationId")
        .value =
            product?.organizationId || "";

    $("directoryProductStatus")
        .value =
            product?.status || "active";

    $("directoryProductName")
        .value =
            product?.name || "";

    $("directoryProductPackagingName")
        .value =
            product?.packagingName || "";

    $("directoryProductGtin")
        .value =
            product?.gtin || "";

    $("directoryProductTnved")
        .value =
            product?.tnved || "";

    $("directoryProductDeclaration")
        .value =
            product?.declaration || "";

    $("directoryProductDeclarationDate")
        .value =
            product?.declarationDate || "";

    $("directoryProductShelfLife")
        .value =
            product?.shelfLife || "";

    $("directoryProductNetWeight")
        .value =
            product?.netWeight || "";

    $("directoryProductComposition")
        .value =
            product?.composition || "";
    $("directoryProductLabelName").value = product?.labelPrintName || "";
    $("directoryProductLabelComposition").value = product?.labelPrintComposition || "";
    $("directoryProductLabelManufacturer").value = product?.labelPrintManufacturer || "";

    $("directoryProductIcons")
        .value =
            Array.isArray(
                product?.icons
            )
                ? product.icons.join(", ")
                : "";

    fillProductIconSetSelect(product?.iconPresetId || "", product?.packagingName || "");

    card.scrollIntoView({
        behavior: "smooth",
        block: "start"
    });
}


function closeProductForm() {

    clearFormDraft(PRODUCT_DRAFT_KEY);
    const card =
        $("productFormCard");

    if (card) {

        card.classList.remove(
            "visible"
        );
    }

    $("directoryProductForm")
        ?.reset();

    $("directoryProductId")
        .value = "";
}


function saveProductForm(
    event
) {

    event.preventDefault();

    try {

        const id =
            $("directoryProductId")
                .value
                .trim();

        const iconsText =
            $("directoryProductIcons")
                .value
                .trim();

        const icons =
            iconsText
                ? iconsText
                    .split(",")
                    .map(
                        item =>
                            item.trim()
                    )
                    .filter(Boolean)
                : [];

        const data = {

            organizationId:
                $("directoryProductOrganizationId")
                    .value,

            status:
                $("directoryProductStatus")
                    .value,

            name:
                $("directoryProductName")
                    .value
                    .trim(),

            packagingName:
                $("directoryProductPackagingName")
                    .value
                    .trim(),

            gtin:
                $("directoryProductGtin")
                    .value
                    .trim(),

            tnved:
                $("directoryProductTnved")
                    .value
                    .trim(),

            declaration:
                $("directoryProductDeclaration")
                    .value
                    .trim(),

            declarationDate:
                $("directoryProductDeclarationDate")
                    .value
                    .trim(),

            shelfLife:
                $("directoryProductShelfLife")
                    .value
                    .trim(),

            netWeight:
                $("directoryProductNetWeight")
                    .value
                    .trim(),

            composition:
                $("directoryProductComposition")
                    .value
                    .trim(),
            labelPrintName: $("directoryProductLabelName").value,
            labelPrintComposition: $("directoryProductLabelComposition").value,
            labelPrintManufacturer: $("directoryProductLabelManufacturer").value,

            icons,

            iconPresetId:
                $("directoryProductIconSet")?.value || ""
        };

        if (id) {

            updateProduct(
                id,
                data
            );

            showMessage(
                "Товар изменён."
            );

        } else {

            addProduct(
                data
            );

            showMessage(
                "Товар добавлен."
            );
        }

        closeProductForm();

        renderDirectory();

        loadOrganizations(
            $("organization")?.value || ""
        );

    } catch (error) {

        console.error(
            error
        );

        showMessage(
            error.message ||
            "Ошибка сохранения товара.",
            "error"
        );
    }
}


// ============================================================
// ОБРАБОТКА ДЕЙСТВИЙ СПРАВОЧНИКА
// ============================================================

function handleOrganizationAction(
    event
) {

    const button =
        event.target.closest(
            "button[data-action]"
        );

    if (!button) {
        return;
    }

    const id =
        button.dataset.id;

    const action =
        button.dataset.action;

    const organization =
        getOrganizationById(
            id
        );

    if (!organization) {
        return;
    }


    if (
        action === "edit-org"
    ) {

        openOrganizationForm(
            organization
        );

        return;
    }


    if (action === "sync-org-google") {
        const button = event.target.closest("button[data-action=\"sync-org-google\"]");
        if (button) {
            button.disabled = true;
            button.textContent = "Загрузка...";
        }
        syncGoogleSheet({ organizationId: id })
            .then(result => {
                selectedProductIds.clear();
                renderDirectory();
                loadOrganizations($('organization')?.value || "");
                const detail = result.details?.find(d => d.organizationId === id);
                const total = Number(detail?.rows || 0);
                const loaded = Number(detail?.loaded || 0);
                const created = Number(detail?.created || 0);
                const updated = Number(detail?.updated || 0);
                const sourceLabel = detail?.sourceMode === "published"
                    ? "Источник: опубликованная копия — проверьте, что Google обновил публикацию."
                    : "Источник: актуальная таблица Google.";
                showMessage(`${organization.name}: загружено ${loaded} из ${total} номенклатур (новых: ${created}, обновлено: ${updated}). ${sourceLabel}`, "success");
            })
            .catch(error => {
                showMessage(`Ошибка загрузки «${organization.name}»: ${error.message || error}`, "error");
            })
            .finally(() => {
                renderDirectoryOrganizations();
            });
        return;
    }


    if (
        action === "toggle-org"
    ) {

        try {

            setOrganizationStatus(
                id,
                organization.status ===
                    "active"
                    ? "inactive"
                    : "active"
            );

            renderDirectory();

            loadOrganizations(
                $("organization")
                    ?.value || ""
            );

            showMessage(
                organization.status ===
                    "active"
                    ? "Организация отключена."
                    : "Организация активирована."
            );

        } catch (error) {

            showMessage(
                error.message,
                "error"
            );
        }

        return;
    }


    if (
        action === "delete-org"
    ) {

        if (getAllProducts().some(product => product.organizationId === id)) {
            showMessage("Для удаления организации, сначала нужно удалить номенклатуры этой организации", "error");
            return;
        }

        const confirmed =
            window.confirm(
                `Удалить организацию "${organization.name}"?`
            );

        if (!confirmed) {
            return;
        }

        try {

            deleteOrganization(
                id
            );

            renderDirectory();

            loadOrganizations();

            showMessage(
                "Организация удалена."
            );

        } catch (error) {

            showMessage(
                error.message,
                "error"
            );
        }
    }
}


function handleProductAction(
    event
) {

    const button =
        event.target.closest(
            "button[data-action]"
        );

    if (!button) {
        return;
    }

    const id =
        button.dataset.id;

    const action =
        button.dataset.action;

    const product =
        getAllProducts()
            .find(
                item =>
                    item.id === id
            );

    if (!product) {
        return;
    }


    if (
        action === "edit-product"
    ) {

        openProductForm(
            product
        );

        return;
    }


    if (
        action === "toggle-product"
    ) {

        try {

            setProductStatus(
                id,
                product.status ===
                    "active"
                    ? "inactive"
                    : "active"
            );

            renderDirectory();

            showMessage(
                product.status ===
                    "active"
                    ? "Товар отключён."
                    : "Товар активирован."
            );

        } catch (error) {

            showMessage(
                error.message,
                "error"
            );
        }

        return;
    }


    if (
        action === "delete-product"
    ) {

        const confirmed = getAppSettings().confirmDeleteProducts
            ? window.confirm(`Удалить товар "${product.name}"?`)
            : true;

        if (!confirmed) return;

        try {

            deleteProduct(
                id
            );

            renderDirectory();

            showMessage(
                "Товар удалён."
            );

        } catch (error) {

            showMessage(
                error.message,
                "error"
            );
        }
    }
}


// ============================================================
// ОБНОВЛЕНИЕ СПРАВОЧНИКА
// ============================================================

function renderDirectory() {

    fillDirectoryOrganizationSelects();

    renderDirectoryOrganizations();

    renderDirectoryProducts();
}


// ============================================================
// ЭКСПОРТ СПРАВОЧНИКА
// ============================================================

async function downloadTextFile(
    filename,
    text,
    mimeType
) {

    const blob =
        new Blob(
            [text],
            {
                type:
                    mimeType ||
                    "text/plain;charset=utf-8"
            }
        );

    const url =
        URL.createObjectURL(
            blob
        );

    const link =
        document.createElement(
            "a"
        );

    link.href =
        url;

    link.download =
        await addComputerNamePrefix(filename);

    document.body.appendChild(
        link
    );

    link.click();

    link.remove();

    setTimeout(
        () =>
            URL.revokeObjectURL(
                url
            ),
        1000
    );
}


function handleDirectoryExport() {

    try {

        const json =
            exportDirectory();

        downloadTextFile(
            "MarkirovkaWeb_directory.json",
            json,
            "application/json;charset=utf-8"
        );

        showMessage(
            "Справочник экспортирован."
        );

    } catch (error) {

        showMessage(
            error.message,
            "error"
        );
    }
}


async function handleDirectoryImport(
    file
) {

    if (!file) {
        return;
    }

    try {

        const text =
            await file.text();

        selectedProductIds.clear();
        importDirectory(
            text
        );

        renderDirectory();

        loadOrganizations();

        showMessage(
            "Справочник импортирован."
        );

    } catch (error) {

        console.error(
            error
        );

        showMessage(
            error.message ||
            "Ошибка импорта справочника.",
            "error"
        );
    }
}


function handleDirectoryReset() {

    const confirmed =
        window.confirm(
            "Восстановить первоначальный справочник из 4 организаций и 8 товаров?\n\nИзменения текущего локального справочника будут заменены."
        );

    if (!confirmed) {
        return;
    }

    try {

        resetDirectory();

        renderDirectory();

        loadOrganizations();

        showMessage(
            "Первоначальный справочник восстановлен."
        );

    } catch (error) {

        showMessage(
            error.message,
            "error"
        );
    }
}


// ============================================================
// СОБЫТИЯ
// ============================================================

function bindEvents() {

    // --------------------------------------------------------
    // ВКЛАДКИ
    // --------------------------------------------------------

    document
        .querySelectorAll(
            ".tab-button"
        )
        .forEach(
            button => {

                button.addEventListener(
                    "click",
                    () => {

                        switchTab(
                            button.dataset.tab
                        );
                    }
                );
            }
        );


    // --------------------------------------------------------
    // ОРГАНИЗАЦИЯ
    // --------------------------------------------------------

    $("organization")
        ?.addEventListener(
            "change",
            event => {

                loadProductsForOrganization(
                    event.target.value
                );
            }
        );


    // --------------------------------------------------------
    // ТОВАР
    // --------------------------------------------------------

    $("productName")
        ?.addEventListener(
            "input",
            handleProductInput
        );


    $("productName")
        ?.addEventListener(
            "focus",
            handleProductSearch
        );


    document
        .addEventListener(
            "click",
            event => {

                const autocomplete =
                    $("productAutocomplete");

                if (
                    autocomplete &&
                    !autocomplete.contains(
                        event.target
                    )
                ) {

                    hideProductSuggestions();
                }
            }
        );


    // --------------------------------------------------------
    // CSV
    // --------------------------------------------------------

    $("chooseCsv")
        ?.addEventListener(
            "click",
            () => {

                $("csvFile")?.click();
            }
        );


    $("csvFile")
        ?.addEventListener(
            "change",
            event => {

                const file =
                    event.target.files?.[0];

                processCsvFile(
                    file
                );

                event.target.value =
                    "";
            }
        );


    const dropZone =
        $("dropZone");

    if (dropZone) {

        [
            "dragenter",
            "dragover"
        ].forEach(
            eventName => {

                dropZone.addEventListener(
                    eventName,
                    event => {

                        event.preventDefault();

                        dropZone.classList.add(
                            "dragover"
                        );
                    }
                );
            }
        );


        [
            "dragleave",
            "drop"
        ].forEach(
            eventName => {

                dropZone.addEventListener(
                    eventName,
                    event => {

                        event.preventDefault();

                        dropZone.classList.remove(
                            "dragover"
                        );
                    }
                );
            }
        );


        dropZone.addEventListener(
            "drop",
            event => {

                const file =
                    event.dataTransfer
                        ?.files?.[0];

                processCsvFile(
                    file
                );
            }
        );
    }


    // --------------------------------------------------------
    // КОДЫ
    // --------------------------------------------------------

    $("clearCodes")
        ?.addEventListener(
            "click",
            () => {

                state.rows = [];
                showAllCodes = false;

                state.labels = [];

                updateCodeTable();

                updateStats();


                $("labelsPreview")
                    .replaceChildren();

                $("labelsStatus")
                    .textContent =
                        "Этикетки ещё не созданы";

                showMessage(
                    "Коды очищены."
                );
            }
        );


    // --------------------------------------------------------
    // ЯЩИК №
    // --------------------------------------------------------

    $("labelBoxNumber")
        ?.addEventListener(
            "input",
            () => {
                const input = $("labelBoxNumber");
                if (input && Number(input.value) < 1) input.value = "1";
            }
        );

    $("toggleCodesList")?.addEventListener("click", () => {
        const card = $("toggleCodesList").closest(".codes-csv-card");
        if (!card) return;
        const collapsed = card.classList.toggle("codes-list-collapsed");
        $("toggleCodesList").textContent = collapsed ? "Показать список кодов" : "Скрыть список кодов";
        $("toggleCodesList").setAttribute("aria-expanded", String(!collapsed));
    });

    $("showMoreCodes")?.addEventListener("click", () => {
        showAllCodes = !showAllCodes;
        updateCodeTable();
    });

    ["labelProductionYear", "labelProductionMonth", "labelProductionDay"].forEach(id => {
        $(id)?.addEventListener("input", () => {
            syncLabelProductionDate();
            try {
                saveStorageData(collectFormData());
                lastSavedMainFormSnapshot = getMainFormSnapshot();
                mainFormDirty = false;
                updateRefreshButtonState();
            } catch (error) { console.warn("Не удалось сохранить дату выработки:", error); }
        });
        $(id)?.addEventListener("change", syncLabelProductionDate);
    });
    $("labelBatchNumber")?.addEventListener("input", () => {});
    $("labelNetWeight")?.addEventListener("input", () => {
        $("labelNetWeight").dataset.autoWeight = "0";
        const tooltip = $("labelNetWeightLabel");
        if (tooltip) {
            tooltip.title = $("labelNetWeight").value.trim()
                ? "Масса нетто введена вручную."
                : "Масса нетто будет автоматически найдена в наименовании товара, если она там указана.";
        }
    });


    // --------------------------------------------------------
    // ЭТИКЕТКИ
    // --------------------------------------------------------

    $("buildLabels")
        ?.addEventListener(
            "click",
            createLabels
        );


    $("printLabels")
        ?.addEventListener(
            "click",
            handlePrint
        );

    $("addPrintQueueJob")?.addEventListener("click", addCurrentJobToPrintQueue);
    $("clearPrintQueue")?.addEventListener("click", () => {
        if (readPrintQueue().length && confirm("Очистить всю очередь печати?")) writePrintQueue([]);
    });
    renderPrintQueue();

    const qrOnlyCheckbox = $("printQrOnly18mm");
    const qrOffsetsBox = $("qrPrintOffsets");
    const syncLabelFormatPreview = () => {
        if (qrOffsetsBox) qrOffsetsBox.style.display = qrOnlyCheckbox?.checked ? "flex" : "none";
        renderLabelsPreviewForSelectedMode();
    };
    qrOnlyCheckbox?.addEventListener("change", syncLabelFormatPreview);
    ["qrOffsetLeft", "qrOffsetTop"].forEach(id => {
        const input = $(id);
        if (!input) return;
        const saved = localStorage.getItem("markirovkaweb_" + id);
        if (saved !== null) input.value = saved;
        input.addEventListener("input", () => {
            localStorage.setItem("markirovkaweb_" + id, input.value);
            if (qrOnlyCheckbox?.checked) renderLabelsPreviewForSelectedMode();
        });
    });
    syncLabelFormatPreview();

    if (!window.__markirovkaAppPrintLogBound) {
        window.__markirovkaAppPrintLogBound = true;
        window.addEventListener("afterprint", finishActivePrintLog);
    }

    const printLogDays = $("printLogDays");
    if (printLogDays) {
        const savedDays = String(getPrintLogDays());
        printLogDays.value = [...printLogDays.options].some(option => option.value === savedDays) ? savedDays : "7";
        printLogDays.addEventListener("change", () => {
            localStorage.setItem(PRINT_LOG_DAYS_KEY, printLogDays.value);
            renderPrintLog();
        });
    }

    $("exportPrintLogButton")?.addEventListener("click", exportPrintLog);
    $("clearPrintLogButton")?.addEventListener("click", () => {
        if (!getPrintLog().length) return;
        if (!confirm("Очистить журнал печати?")) return;
        savePrintLog([]);
        renderPrintLog();
        showMessage("Журнал печати очищен.");
    });
    renderPrintLog();


    $("previewLimit")
        ?.addEventListener(
            "change",
            () => {

                if (
                    !state.labels.length
                ) {
                    return;
                }

                renderLabelsPreviewForSelectedMode();
            }
        );


    // --------------------------------------------------------
    // СПРАВОЧНИК — ОРГАНИЗАЦИИ
    // --------------------------------------------------------

    $("addOrganizationButton")
        ?.addEventListener(
            "click",
            () => {

                openOrganizationForm();
            }
        );


    $("cancelOrganizationButton")
        ?.addEventListener(
            "click",
            closeOrganizationForm
        );


    $("organizationForm")?.addEventListener("submit", saveOrganizationForm);



    $("organizationsTableBody")
        ?.addEventListener(
            "click",
            handleOrganizationAction
        );


    // --------------------------------------------------------
    // СПРАВОЧНИК — ТОВАРЫ
    // --------------------------------------------------------

    $("addProductButton")
        ?.addEventListener(
            "click",
            () => {

                openProductForm();
            }
        );


    $("cancelProductButton")
        ?.addEventListener(
            "click",
            closeProductForm
        );


    $("directoryProductForm")
        ?.addEventListener(
            "submit",
            saveProductForm
        );


    $("directoryProductOrganization")
        ?.addEventListener(
            "change",
            () => { directorySort = { key: "googleOrder", direction: "asc" }; renderDirectoryProducts(); }
        );


    $("productDirectorySearch")
        ?.addEventListener(
            "input",
            renderDirectoryProducts
        );

    $("showInactiveProductsCheckbox")?.addEventListener("change", event => {
        showInactiveDirectoryProducts = !!event.target.checked;
        renderDirectoryProducts();
    });


    $("productsDirectoryTableBody")
        ?.addEventListener(
            "click",
            handleProductAction
        );

    $("productsDirectoryTableBody")?.addEventListener("change", event => {
        const checkbox = event.target.closest(".product-row-checkbox");
        if (checkbox) { if (checkbox.checked) selectedProductIds.add(checkbox.dataset.id); else selectedProductIds.delete(checkbox.dataset.id); }
    });
    $("productsDirectoryTableBody")?.addEventListener("blur", event => {
        const cell = event.target.closest("td[data-edit-field='composition']");
        if (cell) handleInlineCompositionBlur(cell);
    }, true);
    $("productsDirectoryTable")?.addEventListener("click", event => {
        const th = event.target.closest("th[data-sort-key]");
        if (th && !event.target.closest(".directory-column-resizer")) cycleDirectorySort(th.dataset.sortKey);
    });

    document.addEventListener("change", event => {
        if (event.target.id === "selectAllProductsCheckbox") {
            if (event.target.checked) selectAllVisibleProducts(); else clearSelectedProducts();
        }
    });

    $("disableSelectedProductsButton")?.addEventListener("click", disableSelectedProducts);
    $("activateSelectedProductsButton")?.addEventListener("click", activateSelectedProducts);
    $("deleteSelectedProductsButton")?.addEventListener("click", deleteSelectedProducts);
    $("toggleDirectoryColumnsButton")?.addEventListener("click", () => {
        const box = $("directoryColumnVisibility");
        if (box) {
            box.hidden = !box.hidden;
            renderDirectoryColumnVisibilitySettings(getOrganizationById($("directoryProductOrganization")?.value || "") || {});
        }
    });
    $("restoreGoogleOrderButton")?.addEventListener("click", restoreGoogleOrder);
    $("directoryColumnVisibility")?.addEventListener("change", event => {
        const input = event.target.closest("input[data-column-visibility]");
        if (!input) return;
        const visibility = {...(getAppSettings().directoryColumnVisibility || {}), [input.dataset.columnVisibility]: input.checked};
        saveAppSettings({ directoryColumnVisibility: visibility });
        renderDirectoryProducts();
    });



    // --------------------------------------------------------
    // СПРАВОЧНИК — ФАЙЛЫ
    // --------------------------------------------------------

    $("exportDirectoryButton")
        ?.addEventListener(
            "click",
            handleDirectoryExport
        );


    $("importDirectoryButton")
        ?.addEventListener(
            "click",
            () => {

                $("directoryImportFile")
                    ?.click();
            }
        );


    $("directoryImportFile")
        ?.addEventListener(
            "change",
            event => {

                const file =
                    event.target.files?.[0];

                handleDirectoryImport(
                    file
                );

                event.target.value =
                    "";
            }
        );



    $("toggleGoogleSyncSection")?.addEventListener("click", () => {
        const body = $("googleSyncSectionBody");
        const button = $("toggleGoogleSyncSection");
        const hidden = body?.classList.toggle("is-collapsed");
        if (button) button.textContent = hidden ? "Показать" : "Скрыть";
        try { saveAppSettings({ googleSyncCollapsed: !!hidden }); } catch {}
    });
    try { applyGoogleSyncCollapsedSetting(getAppSettings().googleSyncCollapsed); } catch {}

    $("googleDiscoverTabsButton")
        ?.addEventListener("click", handleGoogleTabs);

    $("googleSyncButton")
        ?.addEventListener("click", handleGoogleSync);

    loadGoogleSyncForm();
}


// ============================================================
// СИНХРОНИЗАЦИЯ КОНСТРУКТОРА С ЭТИКЕТКАМИ
// ============================================================

function initLabelTemplateSync() {

    window.addEventListener(
        "markirovka-label-template-changed",
        () => {

            // Если на вкладке «Маркировка» уже выбран товар и организация,
            // можно сразу пересобрать текущие этикетки. При простом сохранении
            // шаблона из конструктора не требуем выбранный товар и не показываем
            // ложную ошибку «Не удалось определить товар».
            if (state.rows.length > 0 && getSelectedOrganization() && getSelectedProduct()) {
                createLabels();
                return;
            }

            const status = $("labelsStatus");

            if (status) {
                status.textContent =
                    "Шаблон сохранён. Этикетки будут созданы по нему.";
            }
        }
    );
}


// ============================================================
// GOOGLE SHEETS — СИНХРОНИЗАЦИЯ
// ============================================================

function csvMonitorKey(file){ return `${file.name}|${file.size}|${file.lastModified}`; }
function getCsvMonitorRecords(){ try{return JSON.parse(localStorage.getItem("markirovkaweb_csv_monitor_v1")||"{}")}catch{return {}} }
function saveCsvMonitorRecords(v){ localStorage.setItem("markirovkaweb_csv_monitor_v1",JSON.stringify(v)); }
function markCsvMonitorStatus(file, status, extra = {}){
    if(!file?.name) return;
    const records=getCsvMonitorRecords();
    const key=csvMonitorKey(file);
    records[key]={...(records[key]||{}), ...extra, status, updatedAt:new Date().toISOString()};
    saveCsvMonitorRecords(records);
    if(status !== "printed") refreshCsvMonitorStatus();
}

function getLocalDateKey(value){
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
}

function formatCsvMonitorTime(timestamp){
    const date = new Date(timestamp);
    if (Number.isNaN(date.getTime())) return "";
    return date.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

function getCsvStatusPresentation(status, file = {}){
    if (status === "printed") {
        return {
            label: "Этикетки распечатаны",
            icon: "🟢",
            className: "is-printed"
        };
    }
    if (status === "printing") {
        return {
            label: "Печать запущена",
            icon: "🔵",
            className: "is-printing"
        };
    }
    if (status === "loaded") {
        return {
            label: "CSV загружен, этикетки ещё не распечатаны",
            icon: "🟡",
            className: "is-loaded"
        };
    }
    return {
        label: "CSV ещё не загружен",
        icon: "🟠",
        className: "is-not-loaded"
    };
}

function getCsvRecentDisplayCount(){
    const value = Number(getAppSettings().csvMonitorDisplayCount || 7);
    return Math.max(1, Math.min(20, Number.isFinite(value) ? Math.round(value) : 7));
}

function getCsvMonitorIntervalSeconds(){
    const settings = getAppSettings();
    return Math.max(5, Number(settings.csvMonitorIntervalSec || 30));
}

function updateCsvMonitorCountdown(){
    const el = $("csvRecentCountdown");
    if (!el) return;
    if (!csvMonitorNextRefreshAt) {
        el.textContent = "Следующее обновление: —";
        return;
    }
    const remaining = Math.max(0, Math.ceil((csvMonitorNextRefreshAt - Date.now()) / 1000));
    const min = Math.floor(remaining / 60);
    const sec = String(remaining % 60).padStart(2, "0");
    el.textContent = min > 0
        ? `Следующее обновление через ${min}:${sec}`
        : `Следующее обновление через ${remaining} с`;
}

function renderRecentCsvList(result, rows){
    const statusEl = $("csvRecentStatus");
    const list = $("csvRecentList");
    if (!statusEl || !list) return;

    const folderName = result?.folderName || result?.name || "Папка не выбрана";
    if (!result?.selected && (!result?.folderName && !result?.name || folderName === "Папка не выбрана")) {
        statusEl.textContent = "Папка CSV не выбрана.";
        csvMonitorNextRefreshAt = 0;
        list.innerHTML = '<div class="muted small">В «Настройки → Контроль CSV из Контур Маркировки» выберите папку с загруженными CSV.</div>';
        return;
    }

    if (!result?.permission) {
        statusEl.textContent = `${folderName}: нет доступа.`;
        csvMonitorNextRefreshAt = 0;
        list.innerHTML = '<div class="muted small">Разрешите доступ к выбранной папке в настройках.</div>';
        return;
    }

    const todayKey = getLocalDateKey(new Date());
    const todayRows = (rows || []).filter(file => getLocalDateKey(file.lastModified) === todayKey);
    const displayCount = getCsvRecentDisplayCount();
    const visibleRows = todayRows.slice(0, displayCount);

    statusEl.innerHTML = `Сегодня найдено CSV: ${todayRows.length}. Показано: ${visibleRows.length}. Последняя проверка: ${formatCsvMonitorTime(Date.now())}. <span id="csvRecentCountdown" class="csv-recent-countdown"></span> <button type="button" id="refreshCsvMonitorInlineButton" class="button secondary small csv-inline-refresh-button">Обновить сейчас</button>`;
    updateCsvMonitorCountdown();

    list.innerHTML = visibleRows.length
        ? visibleRows.map(file => {
            const presentation = getCsvStatusPresentation(file.status, file);
            return `
                <div class="csv-recent-item ${presentation.className} is-clickable" data-csv-name="${escapeHtml(file.name)}" data-csv-size="${Number(file.size) || 0}" data-csv-last-modified="${Number(file.lastModified) || 0}" data-csv-fingerprint="${escapeHtml(file.fingerprint || "")}" title="Нажмите, чтобы открыть/загрузить этот CSV в программу">
                    <div class="csv-recent-file">${escapeHtml(file.name)}</div>
                    <div class="csv-recent-product">${escapeHtml(file.productName || "—")}</div>
                    <div class="csv-recent-organization">${escapeHtml(file.organization || "—")}</div>
                    <div class="csv-recent-gtin" title="GTIN из CSV">${escapeHtml(file.gtin || "—")}</div>
                    <div class="csv-recent-time">${escapeHtml(formatCsvMonitorTime(file.lastModified))}</div>
                    <div class="csv-recent-label-count">${Number(file.labelsCount) > 0 ? Number(file.labelsCount).toLocaleString("ru-RU") : "—"}</div>
                    <div class="csv-recent-state">${presentation.icon} ${escapeHtml(presentation.label)}</div>
                </div>
            `;
        }).join("")
        : '<div class="muted small">Сегодня в выбранной папке CSV-файлов не найдено.</div>';
}

async function loadRecentCsvFromList(event){
    const item = event.target.closest(".csv-recent-item");
    if (!item) return;
    const name = item.dataset.csvName;
    if (!name) return;
    try {
        item.classList.add("is-loading");
        const file = await loadCsvMonitorFile(name, Number(item.dataset.csvLastModified || 0), Number(item.dataset.csvSize || 0), item.dataset.csvFingerprint || "");
        file.__csvMonitorSource = true;
        await processCsvFile(file);
        await refreshCsvMonitorStatus();
    } catch (error) {
        console.error("Ошибка загрузки CSV из списка:", error);
        showMessage(error.message || "Не удалось загрузить CSV-файл.", "error");
    } finally {
        item.classList.remove("is-loading");
    }
}

async function refreshCsvMonitorStatus(){
    try{
        let result = await scanCsvMonitorFolder();
        result = { ...result, folderName: result.folderName || result.name || "Папка не выбрана" };
        csvMonitorFiles = result.files || [];
        csvMonitorNextRefreshAt = Date.now() + getCsvMonitorIntervalSeconds() * 1000;
        const records = getCsvMonitorRecords();
        const rows = csvMonitorFiles.map(file => {
            const record = records[csvMonitorKey(file)] || {};
            return {
                ...record,
                ...file,
                productName: file.productName || "—",
                // Название организации каждый раз пересчитывается по GTIN из актуального справочника.
                // Старые записи статуса CSV не должны затирать найденную организацию.
                organization: file.organization || "—",
                status: record.status || "not-loaded"
            };
        });

        const folderEl = $("csvMonitorFolderStatus");
        if (folderEl) {
            folderEl.textContent = result.permission
                ? `Папка: ${result.folderName || result.name || "Папка не выбрана"}. CSV-файлов всего: ${rows.length}.`
                : `${result.folderName || "Папка не выбрана"}. Нет доступа.`;
        }

        renderRecentCsvList(result, rows);

        window.dispatchEvent(new CustomEvent("markirovka-csv-monitor-updated", { detail: rows }));
        return rows;
    } catch(e) {
        console.warn("CSV monitor:", e);
        renderRecentCsvList({ name: "Папка CSV", folderName: "Папка CSV", permission: false }, []);
        return [];
    }
}

async function refreshCsvMonitorNow(){
    try {
        await refreshCsvMonitorStatus();
        showMessage("Проверка папки CSV завершена.");
    } catch (error) {
        showMessage(error.message || "Не удалось обновить список CSV.", "error");
    }
}

function startCsvMonitor(){
    if(csvMonitorTimer) clearInterval(csvMonitorTimer);
    if(csvMonitorCountdownTimer) clearInterval(csvMonitorCountdownTimer);
    csvMonitorTimer = null;
    csvMonitorCountdownTimer = null;
    csvMonitorNextRefreshAt = 0;
    const settings = getAppSettings();
    refreshCsvMonitorStatus();
    if(settings.csvMonitorEnabled === false) return;
    const sec=getCsvMonitorIntervalSeconds();
    csvMonitorNextRefreshAt = Date.now() + sec * 1000;
    csvMonitorTimer=setInterval(async () => {
        await refreshCsvMonitorStatus();
        csvMonitorNextRefreshAt = Date.now() + getCsvMonitorIntervalSeconds() * 1000;
        updateCsvMonitorCountdown();
    },sec*1000);
    csvMonitorCountdownTimer=setInterval(updateCsvMonitorCountdown,1000);
    updateCsvMonitorCountdown();
}
function markCurrentCsvStatus(status, extra = {}){
    const meta=state.currentCsvFileMeta;
    if(!meta?.name) return;
    markCsvMonitorStatus(meta, status, extra);
}

function markCurrentCsvPrinted(){
    markCurrentCsvStatus("printed", {
        printedAt: new Date().toISOString(),
        printedCount: state.labelsTotal || state.labels.length,
        printingCount: 0
    });
    refreshCsvMonitorStatus();
}

const PRINT_LOG_KEY = "markirovkaweb_print_log_v1";
const PRINT_LOG_DAYS_KEY = "markirovkaweb_print_log_days_v1";

function getPrintLogDays(){
    const value = localStorage.getItem(PRINT_LOG_DAYS_KEY) || "7";
    return value === "all" ? "all" : Math.max(1, Number(value) || 7);
}

function getVisiblePrintLogEntries(entries){
    const days = getPrintLogDays();
    if (days === "all") return entries;

    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    start.setDate(start.getDate() - (days - 1));

    return entries.filter(entry => {
        const date = new Date(entry.createdAt);
        return !Number.isNaN(date.getTime()) && date >= start;
    });
}

function getPrintLog(){
    try {
        const value = JSON.parse(localStorage.getItem(PRINT_LOG_KEY) || "[]");
        return Array.isArray(value) ? value : [];
    } catch {
        return [];
    }
}

function savePrintLog(entries){
    localStorage.setItem(PRINT_LOG_KEY, JSON.stringify(entries.slice(0, 200)));
}

function addPrintLog(entry = {}){
    const record = {
        id: `print-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        createdAt: new Date().toISOString(),
        status: "printing",
        csvName: entry.csv?.name || "",
        csvKey: entry.csv?.name ? csvMonitorKey(entry.csv) : "",
        organization: entry.organization || "",
        product: entry.product || "",
        productionDate: entry.productionDate || "",
        batchNumber: entry.batchNumber || "",
        labelsCount: Number(entry.labelsCount) || 0,
        dataMatrix: entry.dataMatrix !== false
    };
    savePrintLog([record, ...getPrintLog()]);
    renderPrintLog();
    return record;
}

function finishActivePrintLog(){
    if (!activePrintLogId) return;
    const entries = getPrintLog();
    const entry = entries.find(item => item.id === activePrintLogId);
    if (entry) {
        entry.status = "printed";
        entry.finishedAt = new Date().toISOString();
        savePrintLog(entries);
        renderPrintLog();
    }
    markCurrentCsvPrinted();
    activePrintLogId = "";
}

function renderPrintLog(){
    const list = $("printLogList");
    const status = $("printLogStatus");
    if (!list || !status) return;
    const entries = getPrintLog();
    const visibleEntries = getVisiblePrintLogEntries(entries);
    const days = getPrintLogDays();
    const periodText = days === "all" ? "за всё время" : `за последние ${days} ${days === 1 ? "день" : (days < 5 ? "дня" : "дней")}`;

    status.textContent = entries.length
        ? `Показано: ${visibleEntries.length} из ${entries.length} записей · ${periodText}. Журнал хранится локально на этом компьютере.`
        : "Печать ещё не запускалась.";
    list.innerHTML = visibleEntries.length
        ? visibleEntries.slice(0, 30).map(entry => `
            <div class="print-log-item">
                <div class="print-log-main">
                    <strong>${escapeHtml(entry.csvName || "Печать без CSV")}</strong>
                    <span class="muted small">${escapeHtml(entry.organization || "Организация не указана")} · ${escapeHtml(entry.product || "Товар не указан")}</span>
                </div>
                <div class="print-log-meta">
                    <span>${escapeHtml(new Date(entry.createdAt).toLocaleString("ru-RU"))}</span>
                    <span>${Number(entry.labelsCount) || 0} этикеток</span>
                    <span class="print-log-production-date"><strong>Выработка:</strong> ${escapeHtml(entry.productionDate || "—")}</span>
                    <span class="print-log-batch-number"><strong>Партия:</strong> ${escapeHtml(entry.batchNumber || "—")}</span>
                    <span>${entry.dataMatrix ? "DataMatrix" : "без DataMatrix"}</span>
                    <b class="print-log-status ${entry.status === "printed" ? "is-printed" : "is-printing"}">${entry.status === "printed" ? "Завершено" : "Запущено"}</b>
                </div>
            </div>
        `).join("")
        : `<div class="muted small">Здесь появятся записи о запущенной печати.</div>`;
}

async function exportPrintLog(){
    const entries = getPrintLog();
    if (!entries.length) {
        showMessage("Журнал печати пуст.", "warning");
        return;
    }
    const header = ["Дата печати", "CSV", "Организация", "Товар", "Дата выработки", "Партия", "Этикеток", "DataMatrix", "Статус"];
    const rows = entries.map(entry => [
        new Date(entry.createdAt).toLocaleString("ru-RU"),
        entry.csvName || "",
        entry.organization || "",
        entry.product || "",
        entry.productionDate || "",
        entry.batchNumber || "",
        entry.labelsCount || 0,
        entry.dataMatrix ? "Да" : "Нет",
        entry.status === "printed" ? "Завершено" : "Запущено"
    ]);
    const csv = [header, ...rows].map(row => row.map(value => `"${String(value).replace(/"/g, '""')}"`).join(";")).join("\r\n");
    const blob = new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = await addComputerNamePrefix(`MarkirovkaWeb_print_log_${new Date().toISOString().slice(0, 10)}.csv`);
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showMessage("Журнал печати выгружен.");
}

function loadGoogleSyncForm() {
    const config = loadGoogleSheetsConfig();
    if ($("googleSheetId")) $("googleSheetId").value = config.spreadsheetId || "";
    if ($("googlePublishedUrl")) $("googlePublishedUrl").value = config.publishedUrl || "";
}

function readGoogleSyncForm() {
    return saveGoogleSheetsConfig({
        spreadsheetId: $("googleSheetId")?.value || "",
        publishedUrl: $("googlePublishedUrl")?.value || ""
    });
}

async function refreshDirectoryAfterGoogleAction(preferredOrganizationId = "") {
    // Полностью обновляем видимые данные справочника без перезагрузки страницы.
    // Выделение относится только к текущему экрану и не должно
    // восстанавливаться после повторной загрузки данных из Google.
    selectedProductIds.clear();
    renderDirectory();

    const organizations = getAllOrganizations();
    const current = preferredOrganizationId || $("organization")?.value || organizations[0]?.id || "";
    loadOrganizations(current);

    // Если открыта вкладка «Справочник», перерисовываем её ещё раз после
    // обновления select-ов и таблиц.
    renderDirectory();
}

async function handleGoogleTabs() {
    const button = $("googleDiscoverTabsButton");
    try {
        const config = readGoogleSyncForm();
        if (button) { button.disabled = true; button.textContent = "Проверяем..."; }
        const check = await checkGoogleConnection(config);
        if ($("googleConnectionStatus")) {
            $("googleConnectionStatus").textContent = `Подключено ✓ Таблица: ${check.title || check.spreadsheetId}. Вкладок: ${check.tabs.length}.`;
        }
        await refreshDirectoryAfterGoogleAction();
        showMessage(`Подключение успешно: найдено вкладок ${check.tabs.length}.`, "success");
    } catch (error) {
        console.error(error);
        if ($("googleConnectionStatus")) {
            $("googleConnectionStatus").textContent = `Ошибка подключения: ${error.message}`;
        }
        await refreshDirectoryAfterGoogleAction();
        showMessage("Не удалось проверить Google Sheets: " + error.message, "error");
    } finally {
        if (button) { button.disabled = false; button.textContent = "Проверить и получить вкладки"; }
    }
}

async function handleGoogleSync() {
    const button = $("googleSyncButton");
    try {
        const config = readGoogleSyncForm();
        if (button) { button.disabled = true; button.textContent = "Синхронизация с Google..."; }
        const result = await syncGoogleSheet({ config });
        await refreshDirectoryAfterGoogleAction();
        if ($("googleConnectionStatus")) {
            const details = (result.details || []).map(d => {
                const changes = [
                    d.added?.length ? `добавлено ${d.added.length}` : "",
                    d.changed?.length ? `изменено ${d.changed.length}` : "",
                    d.deleted?.length ? `удалено в Google ${d.deleted.length}` : ""
                ].filter(Boolean).join(", ");
                return `${d.organizationName}: ${d.loaded || 0} из ${d.rows || 0}${changes ? ` (${changes})` : ""}`;
            }).join("; ");
            $("googleConnectionStatus").textContent = `Синхронизация завершена ✓ Организаций: ${result.organizationsProcessed}; ${details || "данных нет"}; новых: ${result.productsCreated}; обновлено: ${result.productsUpdated}.`;
        }
        showMessage(`Синхронизация с Google завершена: организаций ${result.organizationsProcessed}, строк ${result.rows}; добавлено товаров: ${result.productsCreated}, обновлено: ${result.productsUpdated}.`, "success");
    } catch (error) {
        console.error(error);
        await refreshDirectoryAfterGoogleAction();
        showMessage("Ошибка синхронизации: " + error.message, "error");
        if ($("googleConnectionStatus")) {
            $("googleConnectionStatus").textContent = `Ошибка синхронизации: ${error.message}`;
        }
    } finally {
        if (button) { button.disabled = false; button.textContent = "Синхронизировать с Google Таблицы"; }
    }
}

// ============================================================
// НАСТРОЙКИ
// ============================================================

function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(reader.error || new Error("Не удалось прочитать файл."));
        reader.readAsDataURL(file);
    });
}

function fillProductIconSetSelect(selectedId = "", packagingName = "") {
    const select = $("directoryProductIconSet");
    if (!select) return;
    const branding = getLabelBranding();
    const boundId = getIconSetIdForPackaging(packagingName);
    const effectiveId = boundId || selectedId || "";
    select.innerHTML = `<option value="">Набор по умолчанию</option>` + branding.iconSets.map(set =>
        `<option value="${escapeHtml(set.id)}">${escapeHtml(set.name)}</option>`
    ).join("");
    select.value = branding.iconSets.some(set => set.id === effectiveId) ? effectiveId : "";
    if (packagingName && boundId) {
        select.title = "Набор выбран автоматически по привязке Наименование тары → Знаки упаковки.";
    } else {
        select.title = "Можно выбрать набор вручную или настроить автоматическую привязку в Настройки.";
    }
}

function getIconSetIdForPackaging(packagingName = "") {
    const key = String(packagingName || "").trim().toLowerCase().replace(/ё/g, "е");
    if (!key) return "";
    const branding = getLabelBranding();
    const binding = (branding.iconBindings || []).find(item => String(item.packagingName || "").trim().toLowerCase().replace(/ё/g, "е") === key);
    return binding?.iconSetId || "";
}

function renderPackagingIconBindingsSettings() {
    const box = $("labelPackagingIconBindingsList");
    const select = $("labelPackagingIconSetBinding");
    const branding = getLabelBranding();
    if (select) {
        select.innerHTML = `<option value="">Выберите набор знаков</option>` + branding.iconSets.map(set =>
            `<option value="${escapeHtml(set.id)}">${escapeHtml(set.name)}</option>`
        ).join("");
    }
    if (!box) return;
    const bindings = Array.isArray(branding.iconBindings) ? branding.iconBindings : [];
    box.innerHTML = bindings.length ? bindings.map((binding, index) => {
        const set = branding.iconSets.find(item => item.id === binding.iconSetId);
        return `<div class="label-packaging-binding-item" data-binding-index="${index}">
            <span><strong>${escapeHtml(binding.packagingName)}</strong> → ${escapeHtml(set?.name || "Набор не найден")}</span>
            <button type="button" class="button secondary small" data-remove-packaging-binding="${index}">Удалить</button>
        </div>`;
    }).join("") : '<p class="muted small">Привязок пока нет.</p>';
}

function addPackagingIconBinding() {
    const packagingInput = $("labelPackagingNameBinding");
    const iconSelect = $("labelPackagingIconSetBinding");
    const packagingName = String(packagingInput?.value || "").trim();
    const iconSetId = String(iconSelect?.value || "").trim();
    if (!packagingName) { showMessage("Укажите наименование тары.", "error"); packagingInput?.focus(); return; }
    if (!iconSetId) { showMessage("Выберите набор знаков упаковки.", "error"); iconSelect?.focus(); return; }
    const branding = getLabelBranding();
    branding.iconBindings = Array.isArray(branding.iconBindings) ? branding.iconBindings : [];
    const key = packagingName.toLowerCase().replace(/ё/g, "е");
    const existing = branding.iconBindings.find(item => String(item.packagingName || "").trim().toLowerCase().replace(/ё/g, "е") === key);
    if (existing) existing.iconSetId = iconSetId;
    else branding.iconBindings.push({ packagingName, iconSetId });
    saveLabelBranding(branding);
    renderLabelBrandingSettings();
    if (packagingInput) packagingInput.value = "";
    showMessage("Привязка сохранена.", "success");
}

function handlePackagingBindingAction(event) {
    const index = event.target.closest("[data-remove-packaging-binding]")?.dataset.removePackagingBinding;
    if (index === undefined) return;
    const branding = getLabelBranding();
    branding.iconBindings = Array.isArray(branding.iconBindings) ? branding.iconBindings : [];
    branding.iconBindings.splice(Number(index), 1);
    saveLabelBranding(branding);
    renderLabelBrandingSettings();
}

function renderLabelBrandingSettings() {
    const branding = getLabelBranding();
    const logoPreview = $("labelGlobalLogoPreview");
    if (logoPreview) {
        logoPreview.innerHTML = branding.logo
            ? `<img src="${escapeHtml(branding.logo)}" alt="Эмблема">`
            : `<span class="muted small">Эмблема не загружена</span>`;
    }
    const select = $("labelDefaultIconSet");
    if (select) {
        select.innerHTML = `<option value="">Без знаков</option>` + branding.iconSets.map(set =>
            `<option value="${escapeHtml(set.id)}">${escapeHtml(set.name)}</option>`
        ).join("");
        select.value = branding.defaultIconSetId || "";
    }
    const list = $("labelIconSetsList");
    if (list) {
        list.innerHTML = branding.iconSets.length ? branding.iconSets.map(set => `
            <div class="label-icon-set-item" data-icon-set-id="${escapeHtml(set.id)}">
                <div class="label-icon-set-head">
                    <strong>${escapeHtml(set.name)}</strong>
                    <span class="muted small">${set.icons.length} изображений</span>
                    <button type="button" class="button secondary small" data-rename-icon-set="${escapeHtml(set.id)}">Переименовать</button>
                    <button type="button" class="button secondary small" data-remove-icon-set="${escapeHtml(set.id)}">Удалить</button>
                </div>
                <div class="label-icon-set-previews">
                    ${set.icons.map((icon, index) => `<div class="label-icon-preview"><img src="${escapeHtml(icon.src)}" alt=""><button type="button" title="Удалить" data-remove-icon="${escapeHtml(set.id)}" data-icon-index="${index}">×</button></div>`).join("")}
                </div>
            </div>
        `).join("") : `<p class="muted small">Наборов пока нет.</p>`;
    }
    renderPackagingIconBindingsSettings();
    fillProductIconSetSelect($("directoryProductIconSet")?.value || "", $("directoryProductPackagingName")?.value || "");
}

async function handleGlobalLogoUpload(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
        const logo = await readFileAsDataUrl(file);
        saveLabelBranding({ logo });
        renderLabelBrandingSettings();
        showMessage("Эмблема сохранена и будет использоваться на этикетках.", "success");
    } catch (error) { showMessage(error.message || "Не удалось загрузить эмблему.", "error"); }
    finally { event.target.value = ""; }
}

async function createIconSet() {
    const nameInput = $("labelIconSetName");
    const name = String(nameInput?.value || "").trim();
    if (!name) {
        showMessage("Введите название набора знаков упаковки.", "error");
        nameInput?.focus();
        return;
    }
    const input = $("labelIconSetFiles");
    if (!input) return;
    input.dataset.pendingName = name.slice(0, 120);
    input.click();
}

async function handleIconSetFiles(event) {
    const files = Array.from(event.target.files || []);
    if (!files.length) return;
    try {
        const icons = [];
        for (const file of files) {
            icons.push({ src: await readFileAsDataUrl(file), alt: file.name });
        }
        const branding = getLabelBranding();
        const set = { id: `icons-${Date.now()}`, name: event.target.dataset.pendingName || `Набор ${branding.iconSets.length + 1}`, icons };
        branding.iconSets.push(set);
        if (!branding.defaultIconSetId) branding.defaultIconSetId = set.id;
        saveLabelBranding(branding);
        renderLabelBrandingSettings();
        if ($("labelIconSetName")) $("labelIconSetName").value = "";
        showMessage(`Набор «${set.name}» сохранён.`, "success");
    } catch (error) { showMessage(error.message || "Не удалось сохранить набор знаков.", "error"); }
    finally { event.target.value = ""; delete event.target.dataset.pendingName; }
}

function handleIconSetAction(event) {
    const renameId = event.target.closest("[data-rename-icon-set]")?.dataset.renameIconSet;
    const removeId = event.target.closest("[data-remove-icon-set]")?.dataset.removeIconSet;
    const removeIconSetId = event.target.closest("[data-remove-icon]")?.dataset.removeIcon;
    const removeIndex = event.target.closest("[data-remove-icon]")?.dataset.iconIndex;
    const branding = getLabelBranding();
    if (renameId) {
        const set = branding.iconSets.find(item => item.id === renameId);
        if (!set) return;
        const nextName = window.prompt("Новое название набора знаков упаковки:", set.name);
        if (nextName === null) return;
        const trimmed = String(nextName).trim().slice(0, 120);
        if (!trimmed) { showMessage("Название набора не может быть пустым.", "error"); return; }
        set.name = trimmed;
        saveLabelBranding(branding);
        renderLabelBrandingSettings();
        showMessage("Название набора изменено.", "success");
        return;
    }
    if (removeId) {
        if (!confirm("Удалить этот набор знаков упаковки?")) return;
        branding.iconSets = branding.iconSets.filter(set => set.id !== removeId);
        branding.iconBindings = (branding.iconBindings || []).filter(binding => binding.iconSetId !== removeId);
        if (branding.defaultIconSetId === removeId) branding.defaultIconSetId = branding.iconSets[0]?.id || "";
        saveLabelBranding(branding); renderLabelBrandingSettings(); return;
    }
    if (removeIconSetId && removeIndex !== undefined) {
        const set = branding.iconSets.find(item => item.id === removeIconSetId);
        if (!set) return;
        set.icons.splice(Number(removeIndex), 1);
        saveLabelBranding(branding); renderLabelBrandingSettings();
    }
}

function renderPackagingLabelRules() {
    const box = $("packagingLabelRulesList"); if (!box) return;
    const rules = getAppSettings().packagingLabelRules || []; box.replaceChildren();
    rules.forEach((rule, index) => {
        const row = document.createElement("div"); row.className = "settings-inline packaging-label-rule-row";
        const google = document.createElement("input"); google.type="text"; google.placeholder="Вариант в Google Таблице"; google.value=rule.googleValue || ""; google.dataset.ruleField="googleValue";
        const program = document.createElement("input"); program.type="text"; program.placeholder="Вариант в программе"; program.value=rule.programValue || ""; program.dataset.ruleField="programValue";
        const remove = document.createElement("button"); remove.type="button"; remove.className="button secondary small"; remove.textContent="Удалить"; remove.addEventListener("click", () => { row.remove(); });
        row.append(google, program, remove); box.appendChild(row);
    });
}
function savePackagingLabelRulesFromUi() {
    const rows = [...($("packagingLabelRulesList")?.children || [])];
    const rules = rows.map(row => ({ googleValue: row.querySelector('[data-rule-field="googleValue"]')?.value.trim() || "", programValue: row.querySelector('[data-rule-field="programValue"]')?.value.trim() || "" })).filter(rule => rule.googleValue && rule.programValue);
    const seen = new Set();
    for (const rule of rules) { const key = normalizePackagingRuleKey(rule.googleValue); if (seen.has(key)) { showMessage(`Значение «${rule.googleValue}» указано несколько раз.`, "error"); return; } seen.add(key); }
    saveAppSettings({ packagingLabelRules: rules }); renderPackagingLabelRules(); showMessage("Правила упаковки сохранены.");
}

function renderSettings() {
    const s = getAppSettings();
    const set = (id, value) => { const el = $(id); if (el) el.checked = !!value; };
    const val = (id, value) => { const el = $(id); if (el) el.value = value ?? ""; };
    set("settingGoogleAutoSync", s.googleAutoSyncOnStart);
    set("settingGoogleOnlyLinked", s.googleSyncOnlyLinked);
    set("settingAllowEmptyGtin", s.allowEmptyGtin);
    val("settingGtinMin", s.gtinMinLength);
    val("settingGtinMax", s.gtinMaxLength);
    set("settingShowInactive", s.showInactiveProductsByDefault);
    set("settingConfirmDelete", s.confirmDeleteProducts);
    set("settingRememberTab", s.rememberActiveTab);
    set("settingShowProductCard", s.showProductCard);
    const productCard = $("mainProductCard");
    if (productCard) productCard.hidden = !s.showProductCard;
    set("settingGoogleCollapsed", s.googleSyncCollapsed);
    set("settingCsvMonitorEnabled", s.csvMonitorEnabled !== false);
    val("settingCsvMonitorInterval", s.csvMonitorIntervalSec);
    val("csvRecentLimit", Math.max(1, Math.min(20, Number(s.csvMonitorDisplayCount || 7))));
    val("settingLabelFontSize", s.labelDefaultFontSize);
    val("settingLabelOverflow", s.labelOverflow);
    set("settingBackupEnabled", s.backup.enabled);
    val("settingBackupTime", s.backup.time);
    val("settingBackupFrequency", s.backup.frequency);
    val("settingBackupRetentionDays", s.backup.retentionDays);
    renderLabelBrandingSettings();
    renderPackagingLabelRules();
    updateBackupFolderStatus();
    updateBackupStatus();
}

function persistSettingsFromForm() {
    const min = Math.max(1, Math.min(14, Number($("settingGtinMin")?.value || 8)));
    const max = Math.max(min, Math.min(14, Number($("settingGtinMax")?.value || 14)));
    const next = saveAppSettings({
        googleAutoSyncOnStart: !!$("settingGoogleAutoSync")?.checked,
        googleSyncOnlyLinked: !!$("settingGoogleOnlyLinked")?.checked,
        allowEmptyGtin: !!$("settingAllowEmptyGtin")?.checked,
        gtinMinLength: min,
        gtinMaxLength: max,
        showInactiveProductsByDefault: !!$("settingShowInactive")?.checked,
        confirmDeleteProducts: !!$("settingConfirmDelete")?.checked,
        rememberActiveTab: !!$("settingRememberTab")?.checked,
        showProductCard: !!$("settingShowProductCard")?.checked,
        googleSyncCollapsed: !!$("settingGoogleCollapsed")?.checked,
        csvMonitorEnabled: $("settingCsvMonitorEnabled")?.checked !== false,
        csvMonitorIntervalSec: Math.max(5, Number($("settingCsvMonitorInterval")?.value || 30)),
        csvMonitorDisplayCount: Math.max(1, Math.min(20, Number($("csvRecentLimit")?.value || getAppSettings().csvMonitorDisplayCount || 7))),
        labelDefaultFontSize: Number($("settingLabelFontSize")?.value || 7),
        labelOverflow: $("settingLabelOverflow")?.value || "wrap",
        backup: {
            ...getAppSettings().backup,
            enabled: !!$("settingBackupEnabled")?.checked,
            time: $("settingBackupTime")?.value || "18:00",
            frequency: $("settingBackupFrequency")?.value || "daily",
            retentionDays: Math.max(1, Math.min(3650, Number($("settingBackupRetentionDays")?.value || 30)))
        }
    });
    showInactiveDirectoryProducts = !!next.showInactiveProductsByDefault;
    if ($("showInactiveProductsCheckbox")) $("showInactiveProductsCheckbox").checked = showInactiveDirectoryProducts;
    applyGoogleSyncCollapsedSetting(next.googleSyncCollapsed);
    return next;
}

function applyGoogleSyncCollapsedSetting(collapsed) {
    const body = $("googleSyncSectionBody");
    const button = $("toggleGoogleSyncSection");
    if (body) body.classList.toggle("is-collapsed", !!collapsed);
    if (button) button.textContent = collapsed ? "Показать" : "Скрыть";
}


async function updateBackupFolderStatus() {
    const el = $("backupFolderStatus");
    if (!el) return;
    try {
        const status = await getBackupFolderStatus();
        if (!status.selected) { el.textContent = "Папка не выбрана"; return; }
        el.textContent = status.permission ? `Папка: ${status.name}` : `Папка: ${status.name} (папка недоступна)`;
    } catch { el.textContent = "Папка не выбрана"; }
}

function updateBackupStatus(text = "") {
    const el = $("backupStatus");
    if (!el) return;
    if (text) { el.textContent = text; return; }
    const backup = getAppSettings().backup;
    el.textContent = backup.lastRunAt
        ? `Последняя копия: ${new Date(backup.lastRunAt).toLocaleString("ru-RU")}`
        : "Резервная копия ещё не создавалась.";
}

async function performBackupNow(force = false) {
    try {
        const result = await createAutomaticBackup({ force });
        if (result.saved) {
            updateBackupStatus(`Копия сохранена: ${result.fileName}`);
            showMessage(`Резервная копия сохранена в папку «${result.folderName}».`, "success");
        } else if (result.reason === "no_folder") {
            showMessage("Сначала выберите папку для резервных копий.", "error");
        } else if (result.reason === "permission") {
            showMessage("Нет разрешения на запись в выбранную папку. Нажмите «Выбрать папку» и разрешите доступ.", "error");
        }
        return result;
    } catch (error) {
        console.error("Ошибка резервного копирования:", error);
        showMessage(error.message || "Не удалось создать резервную копию.", "error");
        return { saved: false, error };
    }
}

async function runScheduledBackup() {
    const s = getAppSettings();
    if (!s.backup.enabled) return;
    const result = await performBackupNow(false);
    if (result?.skipped && ["permission", "no_folder"].includes(result.reason)) updateBackupStatus("Автокопирование включено, но папка ещё не готова для записи.");
}

function bindSettingsEvents() {
    $("addPackagingLabelRuleButton")?.addEventListener("click", () => { const box=$("packagingLabelRulesList"); if(!box) return; const row=document.createElement("div"); row.className="settings-inline packaging-label-rule-row"; row.innerHTML='<input type="text" data-rule-field="googleValue" placeholder="Вариант в Google Таблице"><input type="text" data-rule-field="programValue" placeholder="Вариант в программе"><button type="button" class="button secondary small">Удалить</button>'; row.querySelector("button")?.addEventListener("click",()=>row.remove()); box.appendChild(row); row.querySelector("input")?.focus(); });
    $("savePackagingLabelRulesButton")?.addEventListener("click", savePackagingLabelRulesFromUi);
    const ids = [
        "settingGoogleAutoSync", "settingGoogleOnlyLinked", "settingAllowEmptyGtin",
        "settingGtinMin", "settingGtinMax", "settingShowInactive", "settingConfirmDelete",
        "settingRememberTab", "settingShowProductCard", "settingGoogleCollapsed", "settingLabelFontSize", "settingLabelOverflow",
        "settingBackupEnabled", "settingBackupTime", "settingBackupFrequency", "settingBackupRetentionDays"
    ];
    ids.forEach(id => $(id)?.addEventListener("change", persistSettingsFromForm));

    $("labelGlobalLogoFile")?.addEventListener("change", handleGlobalLogoUpload);
    $("clearLabelGlobalLogo")?.addEventListener("click", () => {
        saveLabelBranding({ logo: "" }); renderLabelBrandingSettings(); showMessage("Эмблема удалена.");
    });
    $("labelDefaultIconSet")?.addEventListener("change", event => {
        saveLabelBranding({ defaultIconSetId: event.target.value }); renderLabelBrandingSettings();
    });
    $("addIconSetButton")?.addEventListener("click", createIconSet);
    $("labelIconSetFiles")?.addEventListener("change", handleIconSetFiles);
    $("labelIconSetsList")?.addEventListener("click", handleIconSetAction);
    $("addPackagingIconBindingButton")?.addEventListener("click", addPackagingIconBinding);
    $("labelPackagingIconBindingsList")?.addEventListener("click", handlePackagingBindingAction);
    $("directoryProductPackagingName")?.addEventListener("input", event => {
        fillProductIconSetSelect($("directoryProductIconSet")?.value || "", event.target.value);
    });

    $("chooseBackupFolderButton")?.addEventListener("click", async () => {
        try {
            const handle = await chooseBackupFolder();
            if (!handle) return;
            await updateBackupFolderStatus();
            showMessage(`Папка «${handle.name}» выбрана.`, "success");
            if (getAppSettings().backup.enabled) await performBackupNow(true);
        } catch (error) {
            if (error?.name !== "AbortError") showMessage(error.message || "Не удалось выбрать папку.", "error");
        }
    });
    $("backupNowButton")?.addEventListener("click", () => performBackupNow(true));

    $("resetAppSettingsButton")?.addEventListener("click", () => {
        if (!confirm("Сбросить настройки программы к значениям по умолчанию?")) return;
        const next = resetAppSettings();
        renderSettings();
        showInactiveDirectoryProducts = !!next.showInactiveProductsByDefault;
        if ($("showInactiveProductsCheckbox")) $("showInactiveProductsCheckbox").checked = showInactiveDirectoryProducts;
        applyGoogleSyncCollapsedSetting(next.googleSyncCollapsed);
        showMessage("Настройки сброшены.");
    });

    $("exportAppBackupButton")?.addEventListener("click", async () => {
        // Полная резервная копия сохраняется сервером в ту же папку,
        // которая выбрана для автоматического резервного копирования.
        try {
            const result = await createAutomaticBackup({ force: true });
            if (result?.saved) {
                updateBackupStatus(`Копия сохранена: ${result.fileName}`);
                showMessage(`Резервная копия + полный профиль сохранены в папку «${result.folderName}».`, "success");
            } else if (result?.reason === "no_folder") {
                showMessage("Сначала выберите папку для резервных копий.", "error");
            } else if (result?.reason === "permission") {
                showMessage("Нет разрешения на запись в выбранную папку. Нажмите «Выбрать папку» и разрешите доступ.", "error");
            } else if (result?.error) {
                throw new Error(result.error);
            }
        } catch (error) {
            console.error("Ошибка сохранения резервной копии + полного профиля:", error);
            showMessage(error.message || "Не удалось сохранить резервную копию.", "error");
        }
    });

    $("exportTransferProfileButton")?.addEventListener("click", async () => {
        try {
            const profile = await exportTransferProfile();
            const blob = new Blob([JSON.stringify(profile, null, 2)], { type: "application/json;charset=utf-8" });
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = await addComputerNamePrefix(`MarkirovkaWeb_перенос_${new Date().toISOString().slice(0,10)}.json`);
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            showMessage("Полный профиль для переноса создан.");
        } catch (error) {
            console.error("Transfer profile export:", error);
            showMessage(error.message || "Не удалось создать профиль переноса.", "error");
        }
    });

    $("importTransferProfileButton")?.addEventListener("click", () => $("transferProfileFile")?.click());
    $("transferProfileFile")?.addEventListener("change", async event => {
        const file = event.target.files?.[0];
        if (!file) return;
        try {
            const payload = JSON.parse(await file.text());
            if (!confirm("Импортировать полный профиль MarkirovkaWeb? Текущие локальные данные, шаблоны и настройки будут заменены данными из файла.")) return;
            await importTransferProfile(payload);
            alert("Профиль перенесён. Страница будет перезагружена.");
            location.reload();
        } catch (error) {
            console.error("Transfer profile import:", error);
            showMessage(error.message || "Не удалось импортировать профиль.", "error");
        } finally {
            event.target.value = "";
        }
    });

    $("csvRecentList")?.addEventListener("click", loadRecentCsvFromList);

    $("chooseCsvMonitorFolderButton")?.addEventListener("click", async () => {
        try {
            const handle = await chooseCsvMonitorFolder();

            if (!handle) {
                return;
            }

            await refreshCsvMonitorStatus();
            showMessage("Папка CSV выбрана.");
            startCsvMonitor();
        } catch (error) {
            console.error("CSV monitor folder picker:", error);
            showMessage(
                error.message || "Не удалось выбрать папку CSV.",
                "error"
            );
        }
    });
    $("settingCsvMonitorInterval")?.addEventListener("change", () => {
        const value=Math.max(5, Number($("settingCsvMonitorInterval").value || 30));
        saveAppSettings({csvMonitorIntervalSec:value}); startCsvMonitor();
    });
    $("settingCsvMonitorEnabled")?.addEventListener("change", () => {
        saveAppSettings({csvMonitorEnabled: $("settingCsvMonitorEnabled").checked});
        startCsvMonitor();
    });
    $("csvRecentLimit")?.addEventListener("change", () => {
        const value = Math.max(1, Math.min(20, Number($("csvRecentLimit").value || 7)));
        saveAppSettings({csvMonitorDisplayCount: value});
        refreshCsvMonitorStatus();
    });
    $("refreshCsvMonitorButton")?.addEventListener("click", refreshCsvMonitorNow);
    $("csvRecentStatus")?.addEventListener("click", event => {
        if (event.target.closest("#refreshCsvMonitorInlineButton")) {
            refreshCsvMonitorNow();
        }
    });
    refreshCsvMonitorStatus();
    startCsvMonitor();

    $("importAppBackupButton")?.addEventListener("click", () => $("appBackupFile")?.click());
    $("appBackupFile")?.addEventListener("change", async event => {
        const file = event.target.files?.[0];
        if (!file) return;
        try {
            const payload = JSON.parse(await file.text());
            if (!confirm("Восстановить резервную копию? Текущие локальные данные будут заменены данными из файла.")) return;
            importApplicationBackup(payload);
            alert("Резервная копия восстановлена. Страница будет перезагружена.");
            location.reload();
        } catch (error) {
            showMessage(error.message || "Не удалось восстановить резервную копию.", "error");
        } finally { event.target.value = ""; }
    });
}

// ============================================================
// ИНИЦИАЛИЗАЦИЯ
// ============================================================


async function checkGoogleChangesAtStartup() {
    const settings = getAppSettings();
    if (!settings.googleAutoSyncOnStart) return;
    try {
        const result = await checkGoogleChangesOnStart();
        const errors = result.details.filter(item => item.error);
        const changed = result.details.filter(item => item.total > 0);
        if (result.totalChanges > 0) {
            const parts = changed.map(item => `${item.organizationName}: ${item.total}`).join(", ");
            showMessage(`Google: найдены новые/изменённые данные (${result.totalChanges}). ${parts}`, "warning");
        } else if (errors.length) {
            showMessage(`Google: проверка выполнена, но есть ошибки у ${errors.length} организаций.`, "error");
        } else if (result.organizationsChecked) {
            showMessage(`Google: новых данных нет. Проверено организаций: ${result.organizationsChecked}.`, "success");
        }
        renderDirectory();
    } catch (error) {
        console.error("Проверка Google при запуске:", error);
        showMessage(`Не удалось проверить Google при запуске: ${error.message || error}`, "error");
    }
}

function init() {

    try {

        // Очень важно:
        // сначала гарантируем наличие справочника.
        initializeDirectory();

        // Организации основной формы.
        loadOrganizations(
            "hayrtdinova"
        );

        // Восстанавливаем последнее автоматически сохранённое состояние основной формы.
        const savedMainData = loadDataToForm();
        if (savedMainData) restoreFormData(savedMainData);

        // Восстанавливаем последнюю открытую вкладку после обновления страницы.
        const savedTab = getAppSettings().rememberActiveTab ? (localStorage.getItem("markirovkaweb_active_tab") || "mainTab") : "mainTab";
        switchTab(document.getElementById(savedTab) ? savedTab : "mainTab");

        // Сегодняшняя дата.
        const today =
            new Date()
                .toISOString()
                .slice(0, 10);

        if (
            $("operationDate") &&
            !$("operationDate").value
        ) {

            $("operationDate").value =
                today;
        }

        if ($("labelProductionDate") && !$("labelProductionDate").value) initializeLabelDateParts();
        updateLabelDataFields({ preserveManualWeight: true });

        // События.
        bindEvents();
        bindDataProtection();
        lastSavedMainFormSnapshot = getMainFormSnapshot();
        mainFormDirty = false;
        renderSettings();
        bindSettingsEvents();
        const appSettings = getAppSettings();
        setTimeout(() => runScheduledBackup(), 1200);
        setInterval(() => runScheduledBackup(), 60000);
        showInactiveDirectoryProducts = !!appSettings.showInactiveProductsByDefault;
        if ($("showInactiveProductsCheckbox")) $("showInactiveProductsCheckbox").checked = showInactiveDirectoryProducts;
        applyGoogleSyncCollapsedSetting(appSettings.googleSyncCollapsed);

        // Связываем конструктор этикетки с предпросмотром.
        initLabelTemplateSync();

        // Начальное состояние.
        updateCodeTable();

        updateStats();


        // Заполняем справочник и восстанавливаем незавершённые карточки.
        renderDirectory();
        restoreFormDraft("organizationForm", ORGANIZATION_DRAFT_KEY);
        restoreFormDraft("directoryProductForm", PRODUCT_DRAFT_KEY);
        updateRefreshButtonState();

        // При включённой настройке проверяем Google без изменения локального справочника.
        // Реальная синхронизация выполняется отдельно из карточки организации.
        if (appSettings.googleAutoSyncOnStart) {
            setTimeout(() => checkGoogleChangesAtStartup(), 1500);
        }

        console.log(
            "MarkirovkaWeb v0.1 запущен."
        );

    } catch (error) {

        console.error(
            "КРИТИЧЕСКАЯ ОШИБКА ИНИЦИАЛИЗАЦИИ:",
            error
        );

        showMessage(
            "Ошибка запуска приложения: " +
            error.message,
            "error"
        );
    }
}


// ============================================================
// ЗАПУСК
// ============================================================

if (
    document.readyState ===
    "loading"
) {

    document.addEventListener(
        "DOMContentLoaded",
        init
    );

} else {

    init();
}