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
    getCsvSummary
} from "./csv.js?v=63";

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
    clearProductData
} from "./products.js?v=63";

import {
    buildLabels,
    renderLabels,
    printLabels,
    calculateBoxCount
} from "./labels.js?v=63";

import {
    saveData as saveStorageData,
    loadDataToForm,
    exportData as exportStorageData,
    importData as importStorageData
} from "./storage.js?v=63";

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
} from "./directory.js?v=63";

import {
    loadGoogleSheetsConfig,
    saveGoogleSheetsConfig,
    discoverSheetTabs,
    checkGoogleConnection,
    checkGoogleChangesOnStart,
    syncGoogleSheet
} from "./google-sync.js?v=63";

import {
    getAppSettings,
    saveAppSettings,
    resetAppSettings,
    exportApplicationBackup,
    importApplicationBackup,
    getLabelBranding,
    saveLabelBranding,
    chooseBackupFolder,
    getBackupFolderStatus,
    createAutomaticBackup,
    chooseCsvMonitorFolder,
    getCsvMonitorFolderStatus,
    scanCsvMonitorFolder,
    loadCsvMonitorFile
} from "./settings.js?v=63";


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

const state = {

    rows: [],

    labels: [],

    selectedProduct: null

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
    const boxInput = $("labelBoxNumber");
    if (boxInput) {
        const start = Math.max(1, Number($("boxStart")?.value) || 1);
        boxInput.value = String(start);
    }
    const hint = $("labelNetWeightHint");
    if (hint) hint.textContent = weight ? `Автоматически найдено в названии: ${weight}. При необходимости можно изменить вручную.` : "В названии не найдено значение массы. Введите массу вручную.";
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
        showAllCodes = false;
    state.currentCsvFileMeta = { name: file.name, size: file.size, lastModified: file.lastModified };
    markCsvMonitorStatus(state.currentCsvFileMeta, "loaded");

        updateCodeTable();

        updateStats();

        updateBoxPreview();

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


function autoDetectProductFromCsv() {

    const organizationId =
        $("organization")?.value;

    if (!organizationId) {
        return;
    }

    const product =
        fillProductFromRows(
            state.rows,
            organizationId
        );

    if (product) {

        fillProductFields(
            product
        );

        return;
    }

    // Если товар не найден по GTIN,
    // но CSV содержит название — пробуем найти по названию.

    const first =
        state.rows.find(
            row => row?.name
        );

    if (!first?.name) {
        return;
    }

    const normalized =
        String(first.name)
            .toLowerCase()
            .trim();

    const products =
        getProductsByOrganization(
            organizationId
        );

    const match =
        products.find(
            product =>
                product.name
                    .toLowerCase()
                    .trim()
                    === normalized
        );

    if (match) {

        fillProductFields(
            match
        );
    }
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
                <td>${status}</td>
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
// КОРОБКИ
// ============================================================

function updateBoxPreview() {

    const total =
        state.rows.length;

    const labelsPerBox =
        Math.max(
            1,
            Number(
                $("labelsPerBox")?.value
            ) || 1
        );

    const boxStart =
        Math.max(
            1,
            Number(
                $("boxStart")?.value
            ) || 1
        );

    const count =
        calculateBoxCount(
            total,
            labelsPerBox
        );

    $("boxCount").textContent =
        count;

    const preview =
        $("boxPreview");

    if (!preview) {
        return;
    }

    if (!total) {

        preview.textContent =
            "После загрузки кодов здесь появится распределение по коробам.";

        return;
    }

    const parts = [];

    for (
        let i = 0;
        i < count;
        i++
    ) {

        const first =
            i * labelsPerBox + 1;

        const last =
            Math.min(
                total,
                (i + 1) * labelsPerBox
            );

        parts.push(
            `Короб ${
                boxStart + i
            }: этикетки ${first}–${last}`
        );
    }

    preview.innerHTML =
        parts
            .map(
                text =>
                    `<div>${text}</div>`
            )
            .join("");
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

    // В первую очередь используем товар,
    // который пользователь выбрал из справочника.
    if (
        state.selectedProduct &&
        state.selectedProduct.id
    ) {

        return state.selectedProduct;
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

function createLabels() {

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

    const productName =
        product.name ||
        $("productName")?.value ||
        "";

    const labelsPerBox =
        Math.max(
            1,
            Number(
                $("labelsPerBox")?.value
            ) || 10
        );

    const boxStart =
        Math.max(
            1,
            Number(
                $("boxStart")?.value
            ) || 1
        );

    const productionDate = $("labelProductionDate")?.value || "";
    const batchNumber = $("labelBatchNumber")?.value || "";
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

        state.labels =
            buildLabels(
                state.rows,
                {
                    productName,

                    product,

                    organization,

                    labelsPerBox,

                    boxStart,

                    productionDate,

                    batchNumber,

                    netWeight
                }
            );

        renderLabels(
            $("labelsPreview"),
            state.labels.slice(
                0,
                Number(
                    $("previewLimit")?.value
                ) || 50
            )
        );

        $("labelsStatus").textContent =
            `Создано этикеток: ${state.labels.length}`;

        showMessage(
            `Этикетки созданы: ${state.labels.length}`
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
// ПЕЧАТЬ
// ============================================================

function handlePrint() {

    if (
        !state.labels.length
    ) {

        showMessage(
            "Сначала создайте этикетки.",
            "error"
        );

        return;
    }

    try {

        printLabels(
            state.labels
        );
        markCurrentCsvPrinted();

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

        labelBatchNumber:
            $("labelBatchNumber")?.value || "",

        labelNetWeight:
            $("labelNetWeight")?.value || "",

        boxStart:
            $("boxStart")?.value || "1",

        labelsPerBox:
            $("labelsPerBox")?.value || "10"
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
    if ($("labelBatchNumber")) $("labelBatchNumber").value = data.labelBatchNumber || "";
    if ($("labelNetWeight")) { $("labelNetWeight").value = data.labelNetWeight || ""; $("labelNetWeight").dataset.autoWeight = "0"; }

    if (
        data.boxStart
    ) {
        $("boxStart").value =
            data.boxStart;
    }

    if (
        data.labelsPerBox
    ) {
        $("labelsPerBox").value =
            data.labelsPerBox;
    }

    updateBoxPreview();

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
// ВКЛАДКИ
// ============================================================

function switchTab(
    tabId
) {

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
    const mapping = organization?.googleColumns || { name:"A", gtin:"C", shelfLife:"E", tnved:"F", declaration:"G", declarationDate:"H" };
    const rows = STANDARD_COLUMN_DEFS.map(def => `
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
        { key:"name", title:"Товар" }, { key:"gtin", title:"GTIN" },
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
    if(query) products=products.filter(p=>`${p.name} ${p.gtin||""} ${p.composition||""}`.toLowerCase().includes(query));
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
    if(organization){
        const filters=organization.columnFilters||{};
        products=products.filter(p=>defs.every(d=>!filters[d.key] || String(d.value(p)).toLowerCase().includes(String(filters[d.key]).toLowerCase())));
        renderDirectoryColumnFilters(organization, products);
    } else renderDirectoryColumnFilters(null, products);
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

    $("directoryProductIcons")
        .value =
            Array.isArray(
                product?.icons
            )
                ? product.icons.join(", ")
                : "";

    fillProductIconSetSelect(product?.iconPresetId || "");

    card.scrollIntoView({
        behavior: "smooth",
        block: "start"
    });
}


function closeProductForm() {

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
                renderDirectory();
                loadOrganizations($('organization')?.value || "");
                const detail = result.details?.find(d => d.organizationId === id);
                const total = Number(detail?.rows || 0);
                const loaded = Number(detail?.loaded || 0);
                const created = Number(detail?.created || 0);
                const updated = Number(detail?.updated || 0);
                showMessage(`${organization.name}: загружено ${loaded} из ${total} номенклатур (новых: ${created}, обновлено: ${updated}).`, "success");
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

function downloadTextFile(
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
        filename;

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

                updateBoxPreview();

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
    // КОРОБКИ
    // --------------------------------------------------------

    $("boxStart")
        ?.addEventListener(
            "input",
            () => { updateBoxPreview(); updateLabelDataFields(); }
        );


    $("labelsPerBox")
        ?.addEventListener(
            "input",
            () => { updateBoxPreview(); updateLabelDataFields(); }
        );

    $("showMoreCodes")?.addEventListener("click", () => {
        showAllCodes = !showAllCodes;
        updateCodeTable();
    });

    $("labelProductionDate")?.addEventListener("change", () => {});
    $("labelBatchNumber")?.addEventListener("input", () => {});
    $("labelNetWeight")?.addEventListener("input", () => {
        $("labelNetWeight").dataset.autoWeight = "0";
        const hint = $("labelNetWeightHint");
        if (hint) hint.textContent = $("labelNetWeight").value.trim() ? "Масса введена вручную." : "В названии товара будет выполнен автоматический поиск массы.";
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


    $("previewLimit")
        ?.addEventListener(
            "change",
            () => {

                if (
                    !state.labels.length
                ) {
                    return;
                }

                renderLabels(
                    $("labelsPreview"),
                    state.labels.slice(
                        0,
                        Number(
                            $("previewLimit")
                                .value
                        ) || 50
                    )
                );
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

    $("directoryColumnFilters")?.addEventListener("change", event => {
        const input=event.target.closest("input[data-column-filter]"); if(!input) return;
        const orgId=$("directoryProductOrganization")?.value||""; const org=orgId?getOrganizationById(orgId):null; if(!org) return;
        const filters={...(org.columnFilters||{})}; const key=input.dataset.columnFilter; if(input.value.trim()) filters[key]=input.value.trim(); else delete filters[key];
        updateOrganization(org.id,{columnFilters:filters}); renderDirectoryProducts();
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
function markCsvMonitorStatus(file, status){
    if(!file?.name) return;
    const records=getCsvMonitorRecords();
    const key=csvMonitorKey(file);
    records[key]={...(records[key]||{}), status, updatedAt:new Date().toISOString()};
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

function getCsvStatusPresentation(status){
    if (status === "printed") {
        return {
            label: "Этикетки распечатаны",
            icon: "🟢",
            className: "is-printed"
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
    const value = Number(getAppSettings().csvMonitorDisplayCount || 5);
    return Math.max(1, Math.min(20, Number.isFinite(value) ? Math.round(value) : 5));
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

    statusEl.innerHTML = `Сегодня найдено CSV: ${todayRows.length}. Показано: ${visibleRows.length}. Последняя проверка: ${formatCsvMonitorTime(Date.now())}. <span id="csvRecentCountdown" class="csv-recent-countdown"></span>`;
    updateCsvMonitorCountdown();

    list.innerHTML = visibleRows.length
        ? visibleRows.map(file => {
            const presentation = getCsvStatusPresentation(file.status);
            return `
                <div class="csv-recent-item ${presentation.className} ${file.status === "not-loaded" ? "is-clickable" : ""}" data-csv-name="${escapeHtml(file.name)}" data-csv-size="${Number(file.size) || 0}" data-csv-last-modified="${Number(file.lastModified) || 0}" title="${escapeHtml(file.status === "not-loaded" ? "Нажмите, чтобы загрузить CSV в программу" : presentation.label)}">
                    <div class="csv-recent-file">${escapeHtml(file.name)}</div>
                    <div class="csv-recent-product">${escapeHtml(file.productName || "—")}</div>
                    <div class="csv-recent-organization">${escapeHtml(file.organization || "—")}</div>
                    <div class="csv-recent-time">${escapeHtml(formatCsvMonitorTime(file.lastModified))}</div>
                    <div class="csv-recent-state">${presentation.icon} ${escapeHtml(presentation.label)}</div>
                </div>
            `;
        }).join("")
        : '<div class="muted small">Сегодня в выбранной папке CSV-файлов не найдено.</div>';
}

async function loadRecentCsvFromList(event){
    const item = event.target.closest(".csv-recent-item.is-clickable");
    if (!item) return;
    const name = item.dataset.csvName;
    if (!name) return;
    try {
        item.classList.add("is-loading");
        const file = await loadCsvMonitorFile(name, Number(item.dataset.csvLastModified || 0), Number(item.dataset.csvSize || 0));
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
        const rows = csvMonitorFiles.map(file => ({
            ...file,
            productName: file.productName || "—",
            organization: file.organization || "—",
            status: records[csvMonitorKey(file)]?.status || "not-loaded"
        }));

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
function markCurrentCsvPrinted(){
    const meta=state.currentCsvFileMeta; if(!meta?.name) return;
    const records=getCsvMonitorRecords(); records[csvMonitorKey(meta)]={status:"printed",printedAt:new Date().toISOString()}; saveCsvMonitorRecords(records); refreshCsvMonitorStatus();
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

function fillProductIconSetSelect(selectedId = "") {
    const select = $("directoryProductIconSet");
    if (!select) return;
    const branding = getLabelBranding();
    select.innerHTML = `<option value="">Набор по умолчанию</option>` + branding.iconSets.map(set =>
        `<option value="${escapeHtml(set.id)}">${escapeHtml(set.name)}</option>`
    ).join("");
    select.value = branding.iconSets.some(set => set.id === selectedId) ? selectedId : "";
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
                    <button type="button" class="button secondary small" data-remove-icon-set="${escapeHtml(set.id)}">Удалить</button>
                </div>
                <div class="label-icon-set-previews">
                    ${set.icons.map((icon, index) => `<div class="label-icon-preview"><img src="${escapeHtml(icon.src)}" alt=""><button type="button" title="Удалить" data-remove-icon="${escapeHtml(set.id)}" data-icon-index="${index}">×</button></div>`).join("")}
                </div>
            </div>
        `).join("") : `<p class="muted small">Наборов пока нет.</p>`;
    }
    fillProductIconSetSelect($("directoryProductIconSet")?.value || "");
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
    const removeId = event.target.closest("[data-remove-icon-set]")?.dataset.removeIconSet;
    const removeIconSetId = event.target.closest("[data-remove-icon]")?.dataset.removeIcon;
    const removeIndex = event.target.closest("[data-remove-icon]")?.dataset.iconIndex;
    const branding = getLabelBranding();
    if (removeId) {
        if (!confirm("Удалить этот набор знаков упаковки?")) return;
        branding.iconSets = branding.iconSets.filter(set => set.id !== removeId);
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
    set("settingGoogleCollapsed", s.googleSyncCollapsed);
    set("settingCsvMonitorEnabled", s.csvMonitorEnabled !== false);
    val("settingCsvMonitorInterval", s.csvMonitorIntervalSec);
    val("csvRecentLimit", Math.max(1, Math.min(20, Number(s.csvMonitorDisplayCount || 5))));
    val("settingLabelFontSize", s.labelDefaultFontSize);
    val("settingLabelOverflow", s.labelOverflow);
    set("settingBackupEnabled", s.backup.enabled);
    val("settingBackupTime", s.backup.time);
    val("settingBackupFrequency", s.backup.frequency);
    val("settingBackupRetentionDays", s.backup.retentionDays);
    renderLabelBrandingSettings();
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
        googleSyncCollapsed: !!$("settingGoogleCollapsed")?.checked,
        csvMonitorEnabled: $("settingCsvMonitorEnabled")?.checked !== false,
        csvMonitorIntervalSec: Math.max(5, Number($("settingCsvMonitorInterval")?.value || 30)),
        csvMonitorDisplayCount: Math.max(1, Math.min(20, Number($("csvRecentLimit")?.value || getAppSettings().csvMonitorDisplayCount || 5))),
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
    const ids = [
        "settingGoogleAutoSync", "settingGoogleOnlyLinked", "settingAllowEmptyGtin",
        "settingGtinMin", "settingGtinMax", "settingShowInactive", "settingConfirmDelete",
        "settingRememberTab", "settingGoogleCollapsed", "settingLabelFontSize", "settingLabelOverflow",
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

    $("exportAppBackupButton")?.addEventListener("click", () => {
        const backup = exportApplicationBackup();
        const blob = new Blob([JSON.stringify(backup, null, 2)], {type:"application/json"});
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = `MarkirovkaWeb_backup_${new Date().toISOString().slice(0,10)}.json`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
        showMessage("Резервная копия создана.");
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
        const value = Math.max(1, Math.min(20, Number($("csvRecentLimit").value || 5)));
        saveAppSettings({csvMonitorDisplayCount: value});
        refreshCsvMonitorStatus();
    });
    $("refreshCsvMonitorButton")?.addEventListener("click", async () => {
        await refreshCsvMonitorStatus();
        showMessage("Проверка папки CSV завершена.");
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

        if ($("labelProductionDate") && !$("labelProductionDate").value) $("labelProductionDate").value = today;
        updateLabelDataFields({ preserveManualWeight: true });

        // События.
        bindEvents();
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

        updateBoxPreview();

        // Заполняем справочник.
        renderDirectory();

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