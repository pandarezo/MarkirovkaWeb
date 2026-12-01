// ============================================================
// MarkirovkaWeb v0.1
// js/directory.js
//
// Локальный справочник организаций и продукции.
// ============================================================

const DIRECTORY_KEY = "markirovkaweb_directory_v1";
export const DIRECTORY_VERSION = 1;


// ============================================================
// ИСХОДНЫЙ СПРАВОЧНИК
// ============================================================

const DEFAULT_ORGANIZATIONS = [
    {
        id: "hayrtdinova",
        name: "ИП Глава КФХ Хайртдинова Г.М.",
        status: "active",

        manufacturer:
            "ИП Глава КФХ Хайртдинова Гульнара Минсаидовна",

        legalAddress:
            "Россия, 125504, г. Москва,\n" +
            "пр-зд Ильменский, д. 14, корп. 3, кв. 1292",

        actualAddress:
            "Россия, 429140, Чувашская Республика,\n" +
            "Комсомольский район, с. Комсомольское,\n" +
            "ул. Промышленная, д. 6б",

        phone: "8 (83539) 51832",

        logo: "",

        note: ""
    },

    {
        id: "agromol",
        name: "ССППК Агромол",
        status: "active",

        manufacturer: "",

        legalAddress: "",

        actualAddress: "",

        phone: "",

        logo: "",

        note: ""
    },

    {
        id: "kmk",
        name: "СПК КМК",
        status: "active",

        manufacturer: "",

        legalAddress: "",

        actualAddress: "",

        phone: "",

        logo: "",

        note: ""
    },

    {
        id: "rosa",
        name: "ООО Роса",
        status: "active",

        manufacturer: "",

        legalAddress: "",

        actualAddress: "",

        phone: "",

        logo: "",

        note: ""
    }
];


const DEFAULT_PRODUCTS = [
    {
        id: "hayrtdinova-butter",
        organizationId: "hayrtdinova",

        name:
            "Масло сладко-сливочное Крестьянское 72,5% 5кг",

        gtin: "04607106280631",

        tnved: "0405101900",

        declaration:
            "ЕАЭС N RU Д-RU.РА09.В.53936/23",

        declarationDate: "09.11.2023",

        shelfLife: "",

        composition: "",

        netWeight: "",

        icons: [],

        status: "active"
    },

    {
        id: "hayrtdinova-sourcream",
        organizationId: "hayrtdinova",

        name: "Сметана 15% 1кг",

        gtin: "04607106281546",

        tnved: "0403905900",

        declaration:
            "ЕАЭС N RU Д-RU.РА03.В.98794/25",

        declarationDate: "29.04.2025",

        shelfLife: "",

        composition: "",

        netWeight: "",

        icons: [],

        status: "active"
    },

    {
        id: "agromol-butter",
        organizationId: "agromol",

        name:
            "Масло сладко-сливочное Крестьянское 72,5% 5кг",

        gtin: "04660243030026",

        tnved: "0405101900",

        declaration:
            "ЕАЭС N RU Д-RU.РА08.В.27981/25",

        declarationDate: "16.09.2025",

        shelfLife: "",

        composition: "",

        netWeight: "",

        icons: [],

        status: "active"
    },

    {
        id: "agromol-cottage-cheese",
        organizationId: "agromol",

        name: "Творог 5% 20кг",

        gtin: "04660243030064",

        tnved: "0406105002",

        declaration:
            "ЕАЭС N RU Д-RU.РА02.В.85141/24",

        declarationDate: "18.03.2024",

        shelfLife: "",

        composition: "",

        netWeight: "",

        icons: [],

        status: "active"
    },

    {
        id: "kmk-butter",
        organizationId: "kmk",

        name:
            "Масло сладко-сливочное Крестьянское 72,5% 5кг",

        gtin: "04680074140497",

        tnved: "0405101900",

        declaration:
            "ЕАЭС N RU Д-RU.РА02.В.73490/26",

        declarationDate: "20.03.2026",

        shelfLife: "",

        composition: "",

        netWeight: "",

        icons: [],

        status: "active"
    },

    {
        id: "kmk-cottage-cheese",
        organizationId: "kmk",

        name: "Творог 5% 20кг",

        gtin: "04680074140596",

        tnved: "0406105002",

        declaration:
            "ЕАЭС N RU Д-RU.РА02.В.72298/26",

        declarationDate: "20.03.2026",

        shelfLife: "",

        composition: "",

        netWeight: "",

        icons: [],

        status: "active"
    },

    {
        id: "rosa-butter",
        organizationId: "rosa",

        name:
            "Масло сладко-сливочное Крестьянское 72,5% 5кг",

        gtin: "04620378390020",

        tnved: "0405101900",

        declaration:
            "ЕАЭС N RU Д-RU.РА02.В.33550/26",

        declarationDate: "05.03.2026",

        shelfLife: "",

        composition: "",

        netWeight: "",

        icons: [],

        status: "active"
    },

    {
        id: "rosa-cottage-cheese",
        organizationId: "rosa",

        name: "Творог 5% 5кг",

        gtin: "04620378390181",

        tnved: "0406105002",

        declaration:
            "ЕАЭС N RU Д-RU.РА02.В.69926/26",

        declarationDate: "19.03.2026",

        shelfLife: "",

        composition: "",

        netWeight: "",

        icons: [],

        status: "active"
    }
];


// ============================================================
// СЛУЖЕБНЫЕ ФУНКЦИИ
// ============================================================

function clone(value) {
    return JSON.parse(JSON.stringify(value));
}


function normalizeText(value) {
    return String(value ?? "")
        .toLowerCase()
        .replace(/ё/g, "е")
        .trim();
}


function createId(prefix = "id") {
    return (
        prefix +
        "_" +
        Date.now().toString(36) +
        "_" +
        Math.random().toString(36).slice(2, 9)
    );
}


function normalizeOrganization(item = {}) {
    const defaultGoogleColumns = {
        name: "A", packagingName: "B", gtin: "D", shelfLife: "F", tnved: "G", declaration: "H", declarationDate: "I", composition: "K", labelName: "L"
    };
    const legacyGoogleColumns = {
        name: ["A"], packagingName: ["B"], gtin: ["C", "D"], shelfLife: ["E", "F"], tnved: ["F", "G"], declaration: ["G", "H"], declarationDate: ["H", "I"], composition: ["K", "M"], labelName: ["N", "L"]
    };
    const savedGoogleColumns = item.googleColumns && typeof item.googleColumns === "object"
        ? { ...item.googleColumns }
        : {};
    const googleColumns = { ...defaultGoogleColumns, ...savedGoogleColumns };

    // Миграция настроек v0.6.12. Если значение совпадало со старым
    // стандартом, переводим его на новую схему v0.6.13. Пользовательские
    // значения, отличающиеся от старого стандарта, сохраняем.
    Object.keys(defaultGoogleColumns).forEach(key => {
        const saved = String(savedGoogleColumns[key] || "").trim().toUpperCase();
        const legacy = legacyGoogleColumns[key] || [];
        if (!saved || legacy.includes(saved)) googleColumns[key] = defaultGoogleColumns[key];
    });
    const columnWidths = { ...(item.columnWidths || {}) };
    const columnOrder = Array.isArray(item.columnOrder) ? [...item.columnOrder] : [];
    const customColumns = Array.isArray(item.customColumns)
        ? item.customColumns.map((column, index) => ({
            id: String(column.id || `custom-${Date.now()}-${index}`),
            key: String(column.key || `custom_${index + 1}`),
            title: String(column.title || `Столбец ${index + 1}`),
            googleColumn: String(column.googleColumn || ""),
            width: Number(column.width) > 0 ? Number(column.width) : 160,
            visible: column.visible !== false,
            order: Number.isFinite(Number(column.order)) ? Number(column.order) : index
        }))
        : [];
    return {
        id: String(item.id || createId("org")),
        name: String(item.name || "").trim(),
        status:
            item.status === "inactive"
                ? "inactive"
                : "active",

        manufacturer:
            String(item.manufacturer || "").trim(),

        legalAddress:
            String(item.legalAddress || "").trim(),

        actualAddress:
            String(item.actualAddress || "").trim(),

        phone:
            String(item.phone || "").trim(),

        logo:
            String(item.logo || "").trim(),

        note:
            String(item.note || "").trim(),

        // Прямая ссылка на вкладку Google Таблицы, закреплённая за организацией.
        googleSheetUrl:
            String(item.googleSheetUrl || "").trim(),

        googleColumns,
        columnWidths,
        columnOrder,
        customColumns,
        googleSync:
            item.googleSync && typeof item.googleSync === "object"
                ? { ...item.googleSync }
                : {},

        columnFilters:
            item.columnFilters && typeof item.columnFilters === "object"
                ? { ...item.columnFilters }
                : {}
    };
}


function normalizeProduct(item = {}) {
    return {
        id: String(item.id || createId("product")),

        organizationId:
            String(item.organizationId || "").trim(),

        name:
            String(item.name || "").trim(),

        labelName:
            String(item.labelName || "").trim(),

        // Ручные варианты текста для этикетки с сохранением переносов строк.
        labelPrintName: String(item.labelPrintName || ""),
        labelPrintComposition: String(item.labelPrintComposition || ""),
        labelPrintManufacturer: String(item.labelPrintManufacturer || ""),

        packagingName:
            String(item.packagingName || "").trim(),

        // Производитель задаётся отдельно для каждой номенклатуры.
        // Это позволяет не привязывать текст производителя на этикетке
        // к названию организации.
        manufacturer:
            String(item.manufacturer || "").trim(),

        gtin:
            String(item.gtin || "").trim(),

        tnved:
            String(item.tnved || "").trim(),

        declaration:
            String(item.declaration || "").trim(),

        declarationDate:
            String(item.declarationDate || "").trim(),

        shelfLife:
            String(item.shelfLife || "").trim(),

        composition:
            String(item.composition || "").trim(),

        netWeight:
            String(item.netWeight || "").trim(),

        icons:
            Array.isArray(item.icons)
                ? [...item.icons]
                : [],

        iconPresetId:
            String(item.iconPresetId || "").trim(),

        // Порядок, полученный из Google Таблицы. 0 = строка 2 (после заголовка).
        googleOrder:
            Number.isFinite(Number(item.googleOrder)) ? Number(item.googleOrder) : null,

        customFields:
            item.customFields && typeof item.customFields === "object"
                ? { ...item.customFields }
                : {},

        status:
            item.status === "inactive"
                ? "inactive"
                : "active"
    };
}


function normalizeDirectory(data) {

    const source =
        data &&
        typeof data === "object"
            ? data
            : {};

    const organizations =
        Array.isArray(source.organizations)
            ? source.organizations.map(normalizeOrganization)
            : [];

    const products =
        Array.isArray(source.products)
            ? source.products.map(normalizeProduct)
            : [];

    // Старые импорты и некоторые версии синхронизации могли создать
    // одинаковые ID у разных товаров. В этом случае кнопка строки ссылается
    // на первый найденный товар с таким ID. Делаем ID уникальными
    // детерминированно, чтобы повторная загрузка давала те же значения.
    const usedProductIds = new Set();
    products.forEach((product, index) => {
        const baseId = String(product.id || `product-${index + 1}`);
        let uniqueId = baseId;
        let suffix = 2;
        while (usedProductIds.has(uniqueId)) {
            uniqueId = `${baseId}-${suffix++}`;
        }
        product.id = uniqueId;
        usedProductIds.add(uniqueId);
    });

    return {
        version: DIRECTORY_VERSION,
        organizations,
        products
    };
}


function validateDirectory(data) {

    if (!data || typeof data !== "object") {
        return false;
    }

    if (!Array.isArray(data.organizations)) {
        return false;
    }

    if (!Array.isArray(data.products)) {
        return false;
    }

    return true;
}


// ============================================================
// ЗАГРУЗКА / СОХРАНЕНИЕ
// ============================================================

export function loadDirectory() {

    const raw =
        localStorage.getItem(DIRECTORY_KEY);

    if (!raw) {
        const initial = {
            version: DIRECTORY_VERSION,
            organizations:
                clone(DEFAULT_ORGANIZATIONS),
            products:
                clone(DEFAULT_PRODUCTS)
        };

        saveDirectory(initial);

        return initial;
    }

    try {

        const parsed = JSON.parse(raw);

        if (!validateDirectory(parsed)) {
            throw new Error(
                "Некорректная структура справочника."
            );
        }

        const normalized =
            normalizeDirectory(parsed);

        return normalized;

    } catch (error) {

        console.error(
            "Ошибка загрузки справочника:",
            error
        );

        const initial = {
            version: DIRECTORY_VERSION,
            organizations:
                clone(DEFAULT_ORGANIZATIONS),
            products:
                clone(DEFAULT_PRODUCTS)
        };

        saveDirectory(initial);

        return initial;
    }
}


export function saveDirectory(data) {

    const normalized =
        normalizeDirectory(data);

    localStorage.setItem(
        DIRECTORY_KEY,
        JSON.stringify(normalized)
    );

    return normalized;
}


export function resetDirectory() {

    const data = {
        version: DIRECTORY_VERSION,

        organizations:
            clone(DEFAULT_ORGANIZATIONS),

        products:
            clone(DEFAULT_PRODUCTS)
    };

    saveDirectory(data);

    return data;
}


export function initializeDirectory() {
    return loadDirectory();
}


// ============================================================
// ОРГАНИЗАЦИИ
// ============================================================

export function getAllOrganizations() {

    const data = loadDirectory();

    return clone(data.organizations);
}


export function getActiveOrganizations() {

    return getAllOrganizations()
        .filter(item =>
            item.status === "active"
        );
}


export function getOrganizationById(id) {

    if (!id) return null;

    const data = loadDirectory();

    return (
        data.organizations.find(
            organization =>
                organization.id === id
        ) || null
    );
}


export function addOrganization(data) {

    const directory = loadDirectory();

    const item =
        normalizeOrganization(data);

    if (!item.name) {
        throw new Error(
            "Не указано название организации."
        );
    }

    const duplicate =
        directory.organizations.find(
            organization =>
                normalizeText(organization.name) ===
                normalizeText(item.name)
        );

    if (duplicate) {
        throw new Error(
            "Организация с таким названием уже существует."
        );
    }

    directory.organizations.push(item);

    saveDirectory(directory);

    return item;
}


export function updateOrganization(
    id,
    changes
) {

    const directory = loadDirectory();

    const index =
        directory.organizations.findIndex(
            organization =>
                organization.id === id
        );

    if (index === -1) {
        throw new Error(
            "Организация не найдена."
        );
    }

    const current =
        directory.organizations[index];

    const updated =
        normalizeOrganization({
            ...current,
            ...changes,
            id
        });

    if (!updated.name) {
        throw new Error(
            "Не указано название организации."
        );
    }

    const duplicate =
        directory.organizations.find(
            organization =>
                organization.id !== id &&
                normalizeText(organization.name) ===
                normalizeText(updated.name)
        );

    if (duplicate) {
        throw new Error(
            "Организация с таким названием уже существует."
        );
    }

    directory.organizations[index] =
        updated;

    saveDirectory(directory);

    return updated;
}


export function deleteOrganization(id) {

    const directory = loadDirectory();

    const hasProducts =
        directory.products.some(
            product =>
                product.organizationId === id
        );

    if (hasProducts) {
        throw new Error(
            "Для удаления организации, сначала нужно удалить номенклатуры этой организации"
        );
    }

    const index =
        directory.organizations.findIndex(
            organization =>
                organization.id === id
        );

    if (index === -1) {
        throw new Error(
            "Организация не найдена."
        );
    }

    directory.organizations.splice(
        index,
        1
    );

    saveDirectory(directory);

    return true;
}


export function setOrganizationStatus(
    id,
    status
) {

    return updateOrganization(
        id,
        {
            status:
                status === "inactive"
                    ? "inactive"
                    : "active"
        }
    );
}


// ============================================================
// ТОВАРЫ
// ============================================================

export function getAllProducts() {

    const data = loadDirectory();

    return clone(data.products);
}


export function getActiveProducts() {

    return getAllProducts()
        .filter(item =>
            item.status === "active"
        );
}


export function getProductsByOrganization(
    organizationId,
    options = {}
) {

    const {
        activeOnly = true
    } = options;

    const data = loadDirectory();

    return data.products
        .filter(
            product =>
                product.organizationId ===
                organizationId
        )
        .filter(
            product =>
                !activeOnly ||
                product.status === "active"
        )
        .map(clone);
}


export function getProductById(
    id
) {

    if (!id) return null;

    const data = loadDirectory();

    return (
        data.products.find(
            product =>
                product.id === id
        ) || null
    );
}


export function getProductByGtin(
    organizationId,
    gtin
) {

    const normalized =
        String(gtin ?? "").trim();

    if (!normalized) {
        return null;
    }

    const data = loadDirectory();

    return (
        data.products.find(
            product =>
                product.organizationId ===
                    organizationId &&
                product.gtin === normalized
        ) || null
    );
}


export function searchProducts(
    organizationId,
    query = "",
    options = {}
) {

    const products =
        getProductsByOrganization(
            organizationId,
            options
        );

    const q =
        normalizeText(query);

    if (!q) {
        return products;
    }

    return products.filter(product => {

        const name =
            normalizeText(product.name);

        const gtin =
            normalizeText(product.gtin);

        return (
            name.includes(q) ||
            gtin.includes(q)
        );
    });
}


function normalizeGtinKey(value) {
    const raw = String(value ?? "").replace(/[^0-9]/g, "");
    if (!raw) return "";
    return raw.replace(/^0+(?=\d)/, "");
}


export function addProduct(data) {

    const directory = loadDirectory();

    const item =
        normalizeProduct(data);

    if (!item.organizationId) {
        throw new Error(
            "Не выбрана организация."
        );
    }

    if (!getOrganizationById(
        item.organizationId
    )) {
        throw new Error(
            "Указанная организация не существует."
        );
    }

    if (!item.name) {
        throw new Error(
            "Не указано наименование товара."
        );
    }

    if (item.gtin && !/^\d{8,14}$/.test(item.gtin)) {
        throw new Error(
            "GTIN должен содержать от 8 до 14 цифр."
        );
    }

    const itemGtinKey = normalizeGtinKey(item.gtin);
    const duplicate = itemGtinKey
        ? directory.products.find(product =>
            product.organizationId === item.organizationId &&
            normalizeGtinKey(product.gtin) === itemGtinKey
        )
        : null;

    if (duplicate) {
        throw new Error(
            "Товар с таким GTIN уже существует у этой организации."
        );
    }

    directory.products.push(item);

    saveDirectory(directory);

    return item;
}


export function updateProduct(
    id,
    changes
) {

    const directory = loadDirectory();

    const index =
        directory.products.findIndex(
            product =>
                product.id === id
        );

    if (index === -1) {
        throw new Error(
            "Товар не найден."
        );
    }

    const current =
        directory.products[index];

    const updated =
        normalizeProduct({
            ...current,
            ...changes,
            id
        });

    if (!updated.organizationId) {
        throw new Error(
            "Не выбрана организация."
        );
    }

    if (!getOrganizationById(
        updated.organizationId
    )) {
        throw new Error(
            "Указанная организация не существует."
        );
    }

    if (!updated.name) {
        throw new Error(
            "Не указано наименование товара."
        );
    }

    if (updated.gtin && !/^\d{8,14}$/.test(updated.gtin)) {
        throw new Error(
            "GTIN должен содержать от 8 до 14 цифр."
        );
    }

    const updatedGtinKey = normalizeGtinKey(updated.gtin);
    const duplicate = updatedGtinKey
        ? directory.products.find(product =>
            product.id !== id &&
            product.organizationId === updated.organizationId &&
            normalizeGtinKey(product.gtin) === updatedGtinKey
        )
        : null;

    if (duplicate) {
        throw new Error(
            "Товар с таким GTIN уже существует у этой организации."
        );
    }

    directory.products[index] =
        updated;

    saveDirectory(directory);

    return updated;
}


export function deleteProduct(id) {

    const directory = loadDirectory();

    const index =
        directory.products.findIndex(
            product =>
                product.id === id
        );

    if (index === -1) {
        throw new Error(
            "Товар не найден."
        );
    }

    directory.products.splice(
        index,
        1
    );

    saveDirectory(directory);

    return true;
}


export function setProductStatus(
    id,
    status
) {

    return updateProduct(
        id,
        {
            status:
                status === "inactive"
                    ? "inactive"
                    : "active"
        }
    );
}

export function clearProductCompositionsByOrganization(organizationId) {
    const directory = loadDirectory();
    const normalizedOrganizationId = String(organizationId || "");
    let cleared = 0;

    directory.products.forEach(product => {
        if (product.organizationId !== normalizedOrganizationId) return;
        if (!String(product.composition || "").trim()) return;
        product.composition = "";
        cleared++;
    });

    if (cleared) saveDirectory(directory);
    return cleared;
}


// ============================================================
// ЭКСПОРТ / ИМПОРТ
// ============================================================

export function exportDirectory() {

    const data = loadDirectory();

    return JSON.stringify(
        data,
        null,
        2
    );
}


export function importDirectory(
    source
) {

    let data;

    if (
        typeof source ===
        "string"
    ) {

        try {
            data = JSON.parse(source);
        } catch {
            throw new Error(
                "Файл справочника содержит некорректный JSON."
            );
        }

    } else {

        data = source;
    }

    if (!validateDirectory(data)) {
        throw new Error(
            "Файл не является справочником MarkirovkaWeb."
        );
    }

    const normalized =
        normalizeDirectory(data);

    // Проверяем организации.
    const organizationIds =
        new Set();

    for (
        const organization
        of normalized.organizations
    ) {

        if (
            organizationIds.has(
                organization.id
            )
        ) {
            throw new Error(
                "В справочнике обнаружены дублирующиеся ID организаций."
            );
        }

        organizationIds.add(
            organization.id
        );
    }

    // Проверяем товары.
    for (
        const product
        of normalized.products
    ) {

        if (
            !organizationIds.has(
                product.organizationId
            )
        ) {
            throw new Error(
                `Товар "${product.name}" ссылается на отсутствующую организацию.`
            );
        }
    }

    saveDirectory(normalized);

    return normalized;
}