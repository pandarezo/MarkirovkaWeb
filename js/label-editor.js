import { addComputerNamePrefix } from "./computer-name.js?v=700";
/* ============================================================
   КОНСТРУКТОР ЭТИКЕТКИ
   MarkirovkaWeb v0.1

   ВАЖНО:
   Этот модуль пока НЕ изменяет существующую систему печати.
   Он работает независимо и хранит шаблон в localStorage.
   ============================================================ */

const TEMPLATE_STORAGE_KEY =
    "markirovkaweb_label_template_v1";

const CONSTRUCTOR_PRODUCT_KEY =
    "markirovkaweb_constructor_product_id_v1";
const CONSTRUCTOR_ORG_KEY =
    "markirovkaweb_constructor_org_id_v1";
const NAMED_TEMPLATES_KEY =
    "markirovkaweb_label_templates_v1";

import { getAppSettings, getLabelBranding } from "./settings.js?v=700";
import { getAllOrganizations, getAllProducts } from "./directory.js?v=700";
import { createLabelPreview, printLabels } from "./labels.js?v=700";
import { drawEan13 } from "./barcodes.js?v=700";

const LABEL_WIDTH_MM = 58;
const LABEL_HEIGHT_MM = 58;


/* ============================================================
   ЭЛЕМЕНТЫ ШАБЛОНА
   ============================================================ */

const ELEMENT_DEFINITIONS = {

    datamatrix: {
        title: "Data Matrix",
        type: "datamatrix",

        x: 1.5,
        y: 1.5,

        width: 8,
        height: 8,

        visible: true,
        showBorder: false,
        alwaysOnTop: false
    },

    productName: {
        title: "Наименование",
        type: "text",

        x: 10,
        y: 1.5,

        width: 34,
        height: 9,

        fontSize: 8,
        fontWeight: 700,

        align: "center",

        visible: true,
        showBorder: false
    },

    manufacturer: {
        title: "Производитель",
        type: "text",

        x: 2,
        y: 10,

        width: 52,
        height: 8,

        fontSize: 7,
        fontWeight: 400,

        align: "left",

        visible: true,
        showBorder: false
    },

    logo: {
        title: "Логотип",
        type: "logo",

        x: 45,
        y: 1.5,

        width: 11,
        height: 9,

        visible: true,
        showBorder: false
    },

    composition: {
        title: "Состав",
        type: "text",

        x: 2,
        y: 18,

        width: 40,
        height: 27,

        fontSize: 6,
        fontWeight: 400,

        align: "left",

        visible: true,
        showBorder: false
    },

    dataTable: {
        title: "Данные этикетки",
        type: "dataTable",

        x: 2,
        y: 42,

        width: 36,
        height: 16,

        // Размеры внутренних столбцов/строк таблицы, в процентах.
        columnSplit: 50,
        rowHeights: [25, 25, 25, 25],

        fontSize: 6,
        fontWeight: 400,

        visible: true,
        showBorder: false
    },

    productionDate: {
        title: "Дата выработки",
        type: "text",

        x: 2,
        y: 46,

        width: 25,
        height: 5,

        fontSize: 6,
        fontWeight: 400,

        align: "left",

        visible: true,
        showBorder: true
    },

    batchNumber: {
        title: "Партия №",
        type: "text",

        x: 2,
        y: 51,

        width: 25,
        height: 5,

        fontSize: 6,
        fontWeight: 400,

        align: "left",

        visible: true,
        showBorder: true
    },

    boxNumber: {
        title: "Ящик №",
        type: "text",

        x: 27,
        y: 46,

        width: 11,
        height: 5,

        fontSize: 6,
        fontWeight: 400,

        align: "left",

        visible: true,
        showBorder: true
    },

    netWeight: {
        title: "Масса нетто",
        type: "text",

        x: 27,
        y: 51,

        width: 11,
        height: 5,

        fontSize: 6,
        fontWeight: 400,

        align: "left",

        visible: true,
        showBorder: true
    },

    barcode: {
        title: "Штрихкод",
        type: "barcode",

        x: 38,
        y: 46,

        width: 18,

        height: 10,

        visible: true,
        showBorder: false
    },

    icons: {
        title: "Иконки",
        type: "icons",

        x: 43,
        y: 18,

        width: 13,

        height: 27,

        visible: true,
        showBorder: false
    }
};


/* ============================================================
   СОСТОЯНИЕ
   ============================================================ */

const state = {

    template: null,

    templateName: localStorage.getItem("markirovkaweb_current_template_name_v1") || "",
    previewScale: Number(localStorage.getItem("markirovkaweb_constructor_preview_scale_v1") || 1),

    selectedId: null,
    selectedIds: [],

    elements: {},

    canvas: null,

    dragging: null,

    resizing: null,

    initialized: false,

    selectedProductId: localStorage.getItem(CONSTRUCTOR_PRODUCT_KEY) || "",
    selectedOrganizationId: localStorage.getItem(CONSTRUCTOR_ORG_KEY) || "",
    productSearch: "",
    dirty: false,
    savedTemplateSnapshot: null,
    historyPast: [],
    historyFuture: [],
    historyActionBefore: null,
    historyActionTimer: null,
    historyRestoring: false,

    // v0.5 GPT41: grid/snap are constructor-only UI settings.
    gridVisible: localStorage.getItem("markirovkaweb_constructor_grid_visible_v1") !== "false",
    snapEnabled: localStorage.getItem("markirovkaweb_constructor_snap_enabled_v1") === "true",
    gridStepMm: Number(localStorage.getItem("markirovkaweb_constructor_grid_step_v1") || 1)
};


/* ============================================================
   DOM HELPER
   ============================================================ */

function $(id) {
    return document.getElementById(id);
}


/* ============================================================
   СОЗДАНИЕ ШАБЛОНА ПО УМОЛЧАНИЮ
   ============================================================ */

function createDefaultTemplate() {

    const elements = {};

    const settings = getAppSettings();
    Object.entries(ELEMENT_DEFINITIONS).forEach(
        ([id, definition]) => {

            elements[id] = {
                ...definition,
                fontSize: Number(settings.labelDefaultFontSize || definition.fontSize || 7)
            };

        }
    );

    return {

        version: 1,

        width: LABEL_WIDTH_MM,

        height: LABEL_HEIGHT_MM,

        elements

    };
}


/* ============================================================
   КОПИЯ ОБЪЕКТА
   ============================================================ */

function cloneTemplate(template) {

    return JSON.parse(
        JSON.stringify(template)
    );

}


/* ============================================================
   НОРМАЛИЗАЦИЯ ШАБЛОНА
   ============================================================ */

function normalizeTemplate(template) {

    const defaultTemplate =
        createDefaultTemplate();

    const result = {

        ...defaultTemplate,

        ...(template || {}),

        elements: {

            ...defaultTemplate.elements,

            ...(
                template?.elements || {}
            )

        }

    };

    if (result.elements.dataTable) {
        const dt = result.elements.dataTable;
        dt.columnSplit = clamp(Number(dt.columnSplit) || 50, 20, 80);
        const rh = Array.isArray(dt.rowHeights) ? dt.rowHeights.map(Number) : [];
        dt.rowHeights = [0,1,2,3].map(i => {
            const v = Number(rh[i]);
            return Number.isFinite(v) && v > 0 ? v : 25;
        });
        const sum = dt.rowHeights.reduce((a,b)=>a+b,0) || 100;
        dt.rowHeights = dt.rowHeights.map(v => v * 100 / sum);
    }

    // Новый единый элемент таблицы 4×2. Для старых шаблонов
    // восстанавливаем его геометрию из четырёх прежних элементов.
    if (!template?.elements?.dataTable) {
        const legacyRows = [
            result.elements.productionDate,
            result.elements.batchNumber,
            result.elements.boxNumber,
            result.elements.netWeight
        ].filter(Boolean);
        if (legacyRows.length) {
            const left = Math.min(...legacyRows.map(e => Number(e.x) || 0));
            const top = Math.min(...legacyRows.map(e => Number(e.y) || 0));
            const right = Math.max(...legacyRows.map(e => (Number(e.x) || 0) + (Number(e.width) || 0)));
            const bottom = Math.max(...legacyRows.map(e => (Number(e.y) || 0) + (Number(e.height) || 0)));
            result.elements.dataTable = {
                ...defaultTemplate.elements.dataTable,
                x: left, y: Math.min(top, 42),
                width: Math.max(20, right - left),
                height: Math.min(16, Math.max(16, bottom - Math.min(top, 42)))
            };
        }
    }

    // Старые четыре строки остаются в данных для совместимости, но
    // в конструкторе больше не отображаются как отдельные элементы.

    // Эти поля больше не являются элементами этикетки.
    // Удаляем их также из ранее сохранённых шаблонов.
    delete result.elements.tnved;
    delete result.elements.declaration;
    delete result.elements.declarationDate;

    Object.keys(
        result.elements
    ).forEach(
        id => {

            const defaultElement =
                defaultTemplate.elements[id];

            const currentElement =
                result.elements[id];

            if (!defaultElement) {

                return;

            }

            result.elements[id] = {

                ...defaultElement,

                ...currentElement

            };

            if (result.elements[id].type === "text") {
                const font = Number(result.elements[id].fontSize);
                result.elements[id].fontSize = clamp(Number.isFinite(font) ? font : 7, 4, 30);
            }

            // Никогда не позволяем элементу выходить за границы
            // физической этикетки 58×58 мм. Это важно, потому что
            // именно этот шаблон используется и для печати.
            const item = result.elements[id];
            const minSize = 2;
            item.width = clamp(Number(item.width) || minSize, minSize, LABEL_WIDTH_MM);
            item.height = clamp(Number(item.height) || minSize, minSize, LABEL_HEIGHT_MM);
            item.x = clamp(Number(item.x) || 0, 0, LABEL_WIDTH_MM - item.width);
            item.y = clamp(Number(item.y) || 0, 0, LABEL_HEIGHT_MM - item.height);
            item.alwaysOnTop = item.alwaysOnTop === true;

        }
    );

    return result;

}


/* ============================================================
   СОХРАНЕНИЕ
   ============================================================ */

function getNamedTemplates() {
    try {
        const raw = localStorage.getItem(NAMED_TEMPLATES_KEY);
        const parsed = raw ? JSON.parse(raw) : {};
        return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch (error) {
        console.warn("Не удалось прочитать сохранённые шаблоны:", error);
        return {};
    }
}

function setNamedTemplates(templates) {
    localStorage.setItem(NAMED_TEMPLATES_KEY, JSON.stringify(templates));
}

function renderTemplateList() {
    const select = $("constructorTemplateSelect");
    if (!select) return;
    const templates = getNamedTemplates();
    const names = Object.keys(templates).sort((a, b) => a.localeCompare(b, "ru"));
    select.innerHTML = "";
    const empty = document.createElement("option");
    empty.value = "";
    empty.textContent = names.length ? "Выберите сохранённый шаблон" : "Нет сохранённых шаблонов";
    select.appendChild(empty);
    names.forEach(name => {
        const option = document.createElement("option");
        option.value = name;
        option.textContent = name;
        if (name === state.templateName) option.selected = true;
        select.appendChild(option);
    });
    if (state.templateName && names.includes(state.templateName)) {
        select.value = state.templateName;
    }
}

function saveNamedTemplate(name, silent = false) {
    const cleanName = String(name || "").trim();
    if (!cleanName) return false;
    const templates = getNamedTemplates();
    templates[cleanName] = cloneTemplate(state.template);
    setNamedTemplates(templates);
    state.templateName = cleanName;
    localStorage.setItem("markirovkaweb_current_template_name_v1", cleanName);
    renderTemplateList();
    if (!silent) setStatus(`Шаблон «${cleanName}» сохранён.`);
    return true;
}

function saveTemplateAs() {
    const suggested = state.templateName || "Новый шаблон";
    const name = window.prompt("Введите название шаблона:", suggested);
    if (name === null) return;
    if (!String(name).trim()) {
        setStatus("Название шаблона не может быть пустым.");
        return;
    }
    state.template = normalizeTemplate(state.template);
    saveNamedTemplate(name);
    saveTemplate({ skipNamed: true });
}

async function loadNamedTemplate(name) {
    const cleanName = String(name || "").trim();
    if (!cleanName) return;
    if (!(await confirmBeforeLeavingEditor())) return;
    const templates = getNamedTemplates();
    if (!templates[cleanName]) return;
    state.template = normalizeTemplate(cloneTemplate(templates[cleanName]));
    state.templateName = cleanName;
    state.selectedId = null;
    state.selectedIds = [];
    localStorage.setItem(TEMPLATE_STORAGE_KEY, JSON.stringify(state.template));
    localStorage.setItem("markirovkaweb_current_template_name_v1", cleanName);
    state.savedTemplateSnapshot = cloneTemplate(state.template);
    state.dirty = false;
    state.historyPast = [];
    state.historyFuture = [];
    render();
    renderPrintPreview();
    renderTemplateList();
    window.dispatchEvent(new CustomEvent("markirovka-label-template-changed", { detail: cloneTemplate(state.template) }));
    setStatus(`Загружен шаблон «${cleanName}».`);
}

function renameNamedTemplate() {
    const select = $("constructorTemplateSelect");
    const oldName = select?.value || state.templateName;
    if (!oldName) {
        setStatus("Выберите сохранённый шаблон для переименования.");
        return;
    }
    const name = window.prompt("Новое название шаблона:", oldName);
    if (name === null) return;
    const cleanName = String(name).trim();
    if (!cleanName) {
        setStatus("Название шаблона не может быть пустым.");
        return;
    }
    if (cleanName !== oldName) {
        const templates = getNamedTemplates();
        if (templates[cleanName]) {
            setStatus(`Шаблон «${cleanName}» уже существует.`);
            return;
        }
        templates[cleanName] = templates[oldName];
        delete templates[oldName];
        setNamedTemplates(templates);
    }
    state.templateName = cleanName;
    localStorage.setItem("markirovkaweb_current_template_name_v1", cleanName);
    renderTemplateList();
    setStatus(`Шаблон переименован в «${cleanName}».`);
}

function deleteNamedTemplate() {
    const select = $("constructorTemplateSelect");
    const name = select?.value || state.templateName;
    if (!name) {
        setStatus("Выберите сохранённый шаблон для удаления.");
        return;
    }
    if (!window.confirm(`Удалить шаблон «${name}»?`)) return;
    const templates = getNamedTemplates();
    delete templates[name];
    setNamedTemplates(templates);
    if (state.templateName === name) {
        state.templateName = "";
        localStorage.removeItem("markirovkaweb_current_template_name_v1");
    }
    renderTemplateList();
    setStatus(`Шаблон «${name}» удалён.`);
}


function syncCurrentPropertyInputs() {
    const id = state.selectedId;
    if (!id) return;
    const element = state.template.elements[id];
    if (!element) return;
    const font = $("editorFontSize");
    if (font && element.type === "text") {
        const parsed = Number(String(font.value).replace(",", "."));
        if (Number.isFinite(parsed)) element.fontSize = clamp(parsed, 4, 30);
    }
}

function templatesEqual(a, b) {
    try { return JSON.stringify(a) === JSON.stringify(b); } catch { return false; }
}

function updateDirtyState() {
    state.dirty = !templatesEqual(state.template, state.savedTemplateSnapshot);
    const status = $("constructorSaveState");
    if (status) {
        status.textContent = state.dirty ? "Есть несохранённые изменения" : "Сохранено";
        status.classList.toggle("dirty", state.dirty);
    }
}

function persistTemplateSilently() {
    state.template = normalizeTemplate(state.template);
    updateDirtyState();
}

function beginHistoryAction() {
    if (state.historyRestoring) return;
    if (!state.historyActionBefore) state.historyActionBefore = cloneTemplate(state.template);
    updateDirtyState();
}

function commitHistoryAction() {
    if (!state.historyActionBefore) return;
    if (state.historyActionTimer) { clearTimeout(state.historyActionTimer); state.historyActionTimer = null; }
    const before = state.historyActionBefore;
    state.historyActionBefore = null;
    if (templatesEqual(before, state.template)) return;
    state.historyPast.push(before);
    if (state.historyPast.length > 100) state.historyPast.shift();
    state.historyFuture = [];
    updateDirtyState();
}

function scheduleHistoryCommit(delay = 450) {
    if (!state.historyActionBefore) return;
    if (state.historyActionTimer) clearTimeout(state.historyActionTimer);
    state.historyActionTimer = setTimeout(commitHistoryAction, delay);
}

function restoreTemplateFromHistory(template) {
    state.historyRestoring = true;
    state.template = normalizeTemplate(cloneTemplate(template));
    state.historyRestoring = false;
    render();
    renderPrintPreview();
    updateDirtyState();
}

function undoTemplateChange() {
    commitHistoryAction();
    if (!state.historyPast.length) return;
    const previous = state.historyPast.pop();
    state.historyFuture.push(cloneTemplate(state.template));
    restoreTemplateFromHistory(previous);
    setStatus("Изменение отменено (Ctrl+Z).");
}

function redoTemplateChange() {
    commitHistoryAction();
    if (!state.historyFuture.length) return;
    const next = state.historyFuture.pop();
    state.historyPast.push(cloneTemplate(state.template));
    restoreTemplateFromHistory(next);
    setStatus("Изменение возвращено (Ctrl+Y).");
}

function handleEditorShortcut(event) {
    if (!(event.ctrlKey || event.metaKey)) return;

    // Не перехватываем обычный Ctrl+Z/Ctrl+Y внутри полей ввода.
    // Для конструктора используем event.code, чтобы сочетание работало
    // и при русской раскладке клавиатуры (Ctrl+Я = Ctrl+Z).
    const target = event.target;
    const tag = String(target?.tagName || "").toLowerCase();
    const isEditable = target?.isContentEditable || tag === "input" || tag === "textarea" || tag === "select";
    if (isEditable && !state.dragging && !state.resizing) return;

    const code = String(event.code || "");
    const key = String(event.key || "").toLowerCase();
    const isUndo = code === "KeyZ" || key === "z" || key === "я";
    const isRedo = code === "KeyY" || key === "y" || key === "н";

    if (isUndo) {
        event.preventDefault();
        event.stopPropagation();
        event.shiftKey ? redoTemplateChange() : undoTemplateChange();
    } else if (isRedo) {
        event.preventDefault();
        event.stopPropagation();
        redoTemplateChange();
    }
}

function showUnsavedChangesDialog() {
    if (!state.dirty) return Promise.resolve("discard");
    const modal = $("constructorUnsavedModal");
    if (!modal) return Promise.resolve("cancel");
    modal.hidden = false;
    return new Promise(resolve => { modal._resolve = resolve; });
}

function closeUnsavedChangesDialog(result) {
    const modal = $("constructorUnsavedModal");
    if (!modal) return;
    modal.hidden = true;
    const resolve = modal._resolve;
    modal._resolve = null;
    if (resolve) resolve(result);
}

async function confirmBeforeLeavingEditor() {
    if (!state.dirty) return true;
    const result = await showUnsavedChangesDialog();
    if (result === "save") { saveTemplate(); return !state.dirty; }
    return result === "discard";
}

function saveTemplate(options = {}) {
    try {
        // Перед сохранением синхронизируем все поля текущего элемента из DOM.
        // Это особенно важно для блока «Отображение»: состояние чекбоксов
        // должно попасть в state.template до нормализации и записи шаблона.
        const currentId = state.selectedId;
        const currentElement = currentId ? state.template?.elements?.[currentId] : null;
        if (currentElement) {
            const visibleInput = $("editorVisible");
            const borderInput = $("editorBorder");
            const alwaysOnTopInput = $("editorAlwaysOnTop");
            if (visibleInput) currentElement.visible = Boolean(visibleInput.checked);
            if (borderInput) currentElement.showBorder = Boolean(borderInput.checked);
            if (alwaysOnTopInput) currentElement.alwaysOnTop = Boolean(alwaysOnTopInput.checked);
        }
        syncCurrentPropertyInputs();
        state.template = normalizeTemplate(state.template);
        localStorage.setItem(TEMPLATE_STORAGE_KEY, JSON.stringify(state.template));
        if (!options.skipNamed) {
            if (!state.templateName) {
                const name = window.prompt("Введите название шаблона:", "Мой шаблон");
                if (name === null) return;
                if (!String(name).trim()) {
                    setStatus("Название шаблона не может быть пустым.");
                    return;
                }
                saveNamedTemplate(name, true);
            } else {
                saveNamedTemplate(state.templateName, true);
            }
        }
        renderTemplateList();
        state.savedTemplateSnapshot = cloneTemplate(state.template);
        state.dirty = false;
        updateDirtyState();
        setStatus(state.templateName ? `Шаблон «${state.templateName}» сохранён.` : "Шаблон сохранён.");
        try {
            window.dispatchEvent(new CustomEvent("markirovka-label-template-changed", { detail: cloneTemplate(state.template) }));
        } catch (eventError) {
            console.warn("Не удалось отправить событие изменения шаблона:", eventError);
        }
    } catch (error) {
        console.error("Ошибка сохранения шаблона:", error);
        setStatus("Ошибка сохранения шаблона.");
    }
}


/* ============================================================
   ЗАГРУЗКА
   ============================================================ */

function loadTemplate() {

    try {

        const raw =
            localStorage.getItem(
                TEMPLATE_STORAGE_KEY
            );

        if (!raw) {

            state.template =
                createDefaultTemplate();
            state.templateName = localStorage.getItem("markirovkaweb_current_template_name_v1") || "";
            state.savedTemplateSnapshot = cloneTemplate(state.template);
            state.dirty = false;
            return;

        }

        const parsed =
            JSON.parse(raw);

        state.template =
            normalizeTemplate(parsed);

        state.templateName = localStorage.getItem("markirovkaweb_current_template_name_v1") || "";
        state.savedTemplateSnapshot = cloneTemplate(state.template);
        state.dirty = false;

    }
    catch (error) {

        console.error(
            "Ошибка загрузки шаблона:",
            error
        );

        state.template =
            createDefaultTemplate();

    }

}


/* ============================================================
   СБРОС
   ============================================================ */

function resetTemplate() {

    const confirmed =
        window.confirm(
            "Сбросить конструктор к шаблону по умолчанию?"
        );

    if (!confirmed) {

        return;

    }

    state.template =
        createDefaultTemplate();

    state.selectedId =
        null;

    saveTemplate();

    render();
    renderPrintPreview();

    setStatus(
        "Шаблон восстановлен."
    );

}


/* ============================================================
   EXPORT
   ============================================================ */

async function exportTemplate() {

    const data =
        JSON.stringify(
            state.template,
            null,
            4
        );

    const blob =
        new Blob(
            [data],
            {
                type: "application/json"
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

    link.href = url;

    link.download =
        await addComputerNamePrefix("markirovkaweb_label_template.json");

    document.body.appendChild(
        link
    );

    link.click();

    link.remove();

    URL.revokeObjectURL(
        url
    );

    setStatus(
        "Шаблон экспортирован."
    );

}


/* ============================================================
   IMPORT
   ============================================================ */

function importTemplateFile(file) {

    if (!file) {

        return;

    }

    const reader =
        new FileReader();

    reader.onload =
        event => {

            try {

                const parsed =
                    JSON.parse(
                        event.target.result
                    );

                state.template =
                    normalizeTemplate(
                        parsed
                    );

                state.selectedId =
                    null;
                state.selectedIds = [];

                saveTemplate();

                render();
                renderPrintPreview();

                setStatus(
                    "Шаблон импортирован."
                );

            }
            catch (error) {

                console.error(
                    "Ошибка импорта шаблона:",
                    error
                );

                setStatus(
                    "Ошибка: выбранный файл не является корректным шаблоном."
                );

            }

        };

    reader.readAsText(
        file,
        "utf-8"
    );

}


/* ============================================================
   MM → PX
   ============================================================ */

function mmToPx(mm) {

    if (
        !state.canvas ||
        !state.canvas.clientWidth
    ) {

        return mm * 10;

    }

    return (
        mm *
        state.canvas.clientWidth /
        LABEL_WIDTH_MM
    );

}


/* ============================================================
   PX → MM
   ============================================================ */

function pxToMm(px) {

    if (
        !state.canvas ||
        !state.canvas.clientWidth
    ) {

        return px / 10;

    }

    return (
        px *
        LABEL_WIDTH_MM /
        state.canvas.clientWidth
    );

}


/* ============================================================
   СЕТКА И ПРИВЯЗКА — ТОЛЬКО ДЛЯ КОНСТРУКТОРА
   ============================================================ */

function getGridStepMm() {
    const allowed = [0.5, 1, 2, 5];
    const value = Number(state.gridStepMm);
    return allowed.includes(value) ? value : 1;
}

function snapToGrid(value) {
    if (!state.snapEnabled) return value;
    const step = getGridStepMm();
    return Math.round(value / step) * step;
}

function applyConstructorGrid() {
    if (!state.canvas) return;

    if (!state.gridVisible) {
        state.canvas.style.backgroundImage = "none";
        return;
    }

    const stepPx = mmToPx(getGridStepMm());
    const line = "rgba(80, 120, 160, 0.18)";
    state.canvas.style.backgroundImage =
        `linear-gradient(to right, ${line} 1px, transparent 1px),` +
        `linear-gradient(to bottom, ${line} 1px, transparent 1px)`;
    state.canvas.style.backgroundSize = `${stepPx}px ${stepPx}px`;
    state.canvas.style.backgroundPosition = "0 0";
}

function bindConstructorGridControls() {
    const visible = $("constructorGridVisible");
    const snap = $("constructorGridSnap");
    const step = $("constructorGridStep");

    if (visible) {
        visible.checked = state.gridVisible;
        visible.addEventListener("change", () => {
            state.gridVisible = visible.checked;
            localStorage.setItem("markirovkaweb_constructor_grid_visible_v1", String(state.gridVisible));
            applyConstructorGrid();
        });
    }

    if (snap) {
        snap.checked = state.snapEnabled;
        snap.addEventListener("change", () => {
            state.snapEnabled = snap.checked;
            localStorage.setItem("markirovkaweb_constructor_snap_enabled_v1", String(state.snapEnabled));
        });
    }

    if (step) {
        step.value = String(getGridStepMm());
        step.addEventListener("change", () => {
            state.gridStepMm = Number(step.value) || 1;
            localStorage.setItem("markirovkaweb_constructor_grid_step_v1", String(getGridStepMm()));
            applyConstructorGrid();
        });
    }

    applyConstructorGrid();
}


/* ============================================================
   ОГРАНИЧЕНИЕ ЗНАЧЕНИЯ
   ============================================================ */

function clamp(
    value,
    min,
    max
) {

    return Math.min(
        Math.max(
            value,
            min
        ),
        max
    );

}


/* ============================================================
   СОЗДАНИЕ HTML ЭЛЕМЕНТА
   ============================================================ */

function createElementNode(
    id,
    element
) {

    const wrapper =
        document.createElement(
            "div"
        );

    wrapper.className =
        "label-editor-element";

    wrapper.dataset.elementId =
        id;

    if (id === "composition") {
        wrapper.classList.add(
            "label-editor-composition"
        );
    }

    if (element.visible === false) {

        wrapper.style.display =
            "none";

    }

    if (element.showBorder) {

        wrapper.classList.add(
            "show-border"
        );

    }

    wrapper.style.zIndex = element.alwaysOnTop ? "999" : "1";

    applyElementGeometry(
        wrapper,
        element
    );


    /* ========================================================
       СОДЕРЖИМОЕ
       ======================================================== */

    if (element.type === "dataTable") {

        const table = document.createElement("div");
        table.className = "label-editor-data-table";
        table.style.display = "grid";
        const split = Math.max(20, Math.min(80, Number(element.columnSplit) || 50));
        const rows = Array.isArray(element.rowHeights) ? element.rowHeights : [25,25,25,25];
        table.style.gridTemplateColumns = `${split}% ${100 - split}%`;
        table.style.gridTemplateRows = rows.map(v => `${Number(v) || 25}%`).join(" ");
        table.style.width = "100%";
        table.style.height = "100%";
        table.style.boxSizing = "border-box";
        table.style.border = "0.25mm solid #000";
        table.style.background = "#fff";
        table.style.color = "#000";
        table.style.fontSize = `${element.fontSize || 6}px`;
        table.style.lineHeight = "1";

        const dataRows = [
            ["Дата выработки", "30.09.26"],
            ["Партия №", "30"],
            ["Ящик №", "1"],
            ["Масса нетто", "20 кг"]
        ];
        dataRows.forEach(([title, value]) => {
            const left = document.createElement("div");
            const right = document.createElement("div");
            left.textContent = title;
            right.textContent = value;
            left.className = "label-editor-data-cell label-editor-data-label";
            right.className = "label-editor-data-cell label-editor-data-value";
            table.append(left, right);
        });
        wrapper.appendChild(table);

    }

    else if (element.type === "datamatrix") {

        const dm =
            document.createElement(
                "div"
            );

        dm.className =
            "label-editor-datamatrix";

        const pattern =
            document.createElement(
                "div"
            );

        pattern.className =
            "label-editor-datamatrix-pattern";

        dm.appendChild(
            pattern
        );

        wrapper.appendChild(
            dm
        );

    }


    else if (element.type === "logo") {

        const logo =
            document.createElement(
                "div"
            );

        logo.className =
            "label-editor-logo";

        const branding = getLabelBranding();
        if (branding.logo) {
            const image = document.createElement("img");
            image.src = branding.logo;
            image.alt = "Логотип";
            image.style.width = "100%";
            image.style.height = "100%";
            image.style.objectFit = "contain";
            logo.appendChild(image);
        } else {
            logo.textContent = "ЛОГО";
        }

        wrapper.appendChild(
            logo
        );

    }


    else if (element.type === "barcode") {

        const barcode = document.createElement("div");
        barcode.className = "label-editor-barcode";
        barcode.style.width = "100%";
        barcode.style.height = "100%";
        barcode.style.display = "flex";
        barcode.style.alignItems = "center";
        barcode.style.justifyContent = "center";
        barcode.style.overflow = "hidden";
        barcode.style.background = "#fff";

        const canvas = document.createElement("canvas");
        canvas.style.width = "100%";
        canvas.style.height = "100%";
        canvas.style.display = "block";
        canvas.style.objectFit = "fill";

        try {
            drawEan13(canvas, "04607106281287".slice(1), {
                moduleWidth: 2,
                barHeight: 54,
                textHeight: 16
            });
            barcode.appendChild(canvas);
        } catch (error) {
            const fallback = document.createElement("div");
            fallback.className = "label-editor-barcode-number";
            fallback.textContent = "EAN-13";
            barcode.appendChild(fallback);
        }

        wrapper.appendChild(barcode);

    }


    else if (element.type === "icons") {

        const icons =
            document.createElement(
                "div"
            );

        icons.className =
            "label-editor-icons";

        const branding = getLabelBranding();
        const iconSet = branding.iconSets.find(set => set.id === branding.defaultIconSetId);
        if (iconSet?.icons?.length) {
            iconSet.icons.forEach(iconData => {
                const img = document.createElement("img");
                img.src = iconData.src;
                img.alt = iconData.alt || "";
                img.style.maxWidth = "100%";
                img.style.maxHeight = "100%";
                img.style.objectFit = "contain";
                icons.appendChild(img);
            });
        } else {
            icons.textContent = "ЗНАКИ";
        }

        if (!iconSet?.icons?.length) {
            icons.textContent = "ЗНАКИ";
        }

        wrapper.appendChild(
            icons
        );

    }


    else {

        const text =
            document.createElement(
                "div"
            );

        text.className =
            "label-editor-text";

        text.classList.add(
            `align-${element.align || "left"}`
        );

        // Размер шрифта конструктора является источником истины для
        // ВСЕХ текстовых элементов, включая «Наименование».
        // Ставим его напрямую на сам текстовый узел и с !important,
        // чтобы общий CSS конструктора не мог его перебить.
        const editorFontSize = Number(element.fontSize);
        text.style.setProperty(
            "font-size",
            `${Number.isFinite(editorFontSize) ? editorFontSize : 7}px`,
            "important"
        );

        text.style.fontWeight =
            element.fontWeight || 400;

        text.textContent =
            getPreviewText(
                id
            );

        wrapper.appendChild(
            text
        );

    }


    /* ========================================================
       HANDLES
       ======================================================== */

    [
        "nw",
        "ne",
        "sw",
        "se"
    ].forEach(
        direction => {

            const handle =
                document.createElement(
                    "div"
                );

            handle.className =
                `label-editor-resize-handle ${direction}`;

            handle.dataset.resize =
                direction;

            wrapper.appendChild(
                handle
            );

        }
    );


    /* ========================================================
       СОБЫТИЯ
       ======================================================== */

    wrapper.addEventListener(
        "mousedown",
        event => {

            if (
                event.target
                    .closest(
                        ".label-editor-resize-handle"
                    )
            ) {

                return;

            }

            selectElement(id, event);

            // Ctrl/Cmd-клик используется для мультивыбора.
            // В этом режиме элемент не начинаем перетаскивать.
            if (event.ctrlKey || event.metaKey) return;

            startDragging(
                event,
                id
            );

        }
    );


    wrapper.querySelectorAll(
        ".label-editor-resize-handle"
    ).forEach(
        handle => {

            handle.addEventListener(
                "mousedown",
                event => {

                    event.preventDefault();

                    event.stopPropagation();

                    selectElement(id, event);

                    startResizing(
                        event,
                        id,
                        handle.dataset.resize
                    );

                }
            );

        }
    );


    return wrapper;

}


/* ============================================================
   ПРЕДПРОСМОТР ТЕКСТА
   ============================================================ */

function getPreviewText(id) {

    const texts = {

        productName:
            "Творог обезжиренный 20кг",

        manufacturer:
            "Производитель: ИП Глава КФХ Хайртдинова Гульнара Минсаидовна",

        composition:
            "Состав: молоко, сливки, закваска.",

        productionDate:
            "Дата выработки: __.__.____",

        batchNumber:
            "Партия №: ________",

        boxNumber:
            "Ящик №: ____",

        netWeight:
            "Масса нетто: ____ кг"

    };

    return (
        texts[id] ||
        id
    );

}


/* ============================================================
   ГЕОМЕТРИЯ
   ============================================================ */

function applyElementGeometry(
    node,
    element
) {

    node.style.left =
        `${mmToPx(element.x)}px`;

    node.style.top =
        `${mmToPx(element.y)}px`;

    node.style.width =
        `${mmToPx(element.width)}px`;

    node.style.height =
        `${mmToPx(element.height)}px`;

}


/* ============================================================
   ВЫБОР ЭЛЕМЕНТА
   ============================================================ */

function selectElement(id, event = null) {

    commitHistoryAction();

    const additive = Boolean(event?.ctrlKey || event?.metaKey);

    if (additive) {
        if (state.selectedIds.includes(id)) {
            state.selectedIds = state.selectedIds.filter(itemId => itemId !== id);
        } else {
            state.selectedIds = [...state.selectedIds, id];
        }
    } else {
        state.selectedIds = [id];
    }

    state.selectedId = state.selectedIds[0] || null;

    updateSelectionVisuals();
    renderElementList();
    renderLayerList();
    renderProperties();
}

function updateSelectionVisuals() {
    document.querySelectorAll('.label-editor-element').forEach(node => {
        node.classList.toggle('selected', state.selectedIds.includes(node.dataset.elementId));
    });

    document.querySelectorAll('.constructor-element-button').forEach(button => {
        button.classList.toggle('active', state.selectedIds.includes(button.dataset.elementId));
    });
}

function getSelectedElements() {
    return state.selectedIds
        .map(id => state.template?.elements?.[id])
        .filter(Boolean);
}

function isElementLocked(element) {
    return element?.locked === true;
}

function alignSelected(mode) {
    const ids = [...state.selectedIds];
    if (ids.length < 2) {
        setStatus('Выберите минимум два элемента.');
        return;
    }

    const elements = ids
        .map(id => state.template.elements[id])
        .filter(el => el && !isElementLocked(el));
    if (elements.length < 2) {
        setStatus('Для выравнивания нужны минимум два незаблокированных элемента.');
        return;
    }

    beginHistoryAction();
    const left = Math.min(...elements.map(el => Number(el.x) || 0));
    const right = Math.max(...elements.map(el => (Number(el.x) || 0) + (Number(el.width) || 0)));
    const top = Math.min(...elements.map(el => Number(el.y) || 0));
    const bottom = Math.max(...elements.map(el => (Number(el.y) || 0) + (Number(el.height) || 0)));
    const centerX = (left + right) / 2;
    const centerY = (top + bottom) / 2;

    elements.forEach(el => {
        if (mode === 'left') el.x = round(left, 2);
        if (mode === 'center') el.x = round(centerX - el.width / 2, 2);
        if (mode === 'right') el.x = round(right - el.width, 2);
        if (mode === 'top') el.y = round(top, 2);
        if (mode === 'middle') el.y = round(centerY - el.height / 2, 2);
        if (mode === 'bottom') el.y = round(bottom - el.height, 2);
        el.x = clamp(el.x, 0, LABEL_WIDTH_MM - el.width);
        el.y = clamp(el.y, 0, LABEL_HEIGHT_MM - el.height);
    });

    renderCanvasOnly();
    updateSelectionVisuals();
    renderProperties();
    persistTemplateSilently();
    commitHistoryAction();
    setStatus('Элементы выровнены.');
}



/* ============================================================
   ПЕРЕТАСКИВАНИЕ
   ============================================================ */

function startDragging(
    event,
    id
) {

    const element =
        state.template.elements[id];

    if (!element) {

        return;

    }

    if (isElementLocked(element)) {
        setStatus('Элемент заблокирован. Сначала снимите блокировку.');
        return;
    }

    beginHistoryAction();
    state.dragging = {

        id,

        startX:
            event.clientX,

        startY:
            event.clientY,

        originalX:
            element.x,

        originalY:
            element.y

    };

    document.addEventListener(
        "mousemove",
        onMouseMove
    );

    document.addEventListener(
        "mouseup",
        stopMouseAction,
        {
            once: true
        }
    );

}


/* ============================================================
   RESIZE
   ============================================================ */

function startResizing(
    event,
    id,
    direction
) {

    const element =
        state.template.elements[id];

    if (!element) {

        return;

    }

    if (isElementLocked(element)) {
        setStatus('Элемент заблокирован. Сначала снимите блокировку.');
        return;
    }

    beginHistoryAction();
    state.resizing = {

        id,

        direction,

        startX:
            event.clientX,

        startY:
            event.clientY,

        originalX:
            element.x,

        originalY:
            element.y,

        originalWidth:
            element.width,

        originalHeight:
            element.height

    };

    document.addEventListener(
        "mousemove",
        onMouseMove
    );

    document.addEventListener(
        "mouseup",
        stopMouseAction,
        {
            once: true
        }
    );

}


/* ============================================================
   ДВИЖЕНИЕ МЫШИ
   ============================================================ */

function onMouseMove(event) {

    if (state.dragging) {

        const action =
            state.dragging;

        const element =
            state.template.elements[
                action.id
            ];

        const dx =
            pxToMm(
                event.clientX -
                action.startX
            );

        const dy =
            pxToMm(
                event.clientY -
                action.startY
            );

        const targetX = snapToGrid(action.originalX + dx);
        const targetY = snapToGrid(action.originalY + dy);

        element.x =
            round(
                clamp(
                    targetX,
                    0,
                    LABEL_WIDTH_MM -
                        element.width
                ),
                2
            );

        element.y =
            round(
                clamp(
                    targetY,
                    0,
                    LABEL_HEIGHT_MM -
                        element.height
                ),
                2
            );

        renderCanvasOnly();

        renderProperties();

        return;

    }


    if (state.resizing) {

        resizeElement(
            event
        );

    }

}


/* ============================================================
   RESIZE ELEMENT
   ============================================================ */

function resizeElement(event) {

    const action =
        state.resizing;

    const element =
        state.template.elements[
            action.id
        ];

    const dx =
        pxToMm(
            event.clientX -
            action.startX
        );

    const dy =
        pxToMm(
            event.clientY -
            action.startY
        );

    const minSize =
        2;

    let x =
        action.originalX;

    let y =
        action.originalY;

    let width =
        action.originalWidth;

    let height =
        action.originalHeight;


    if (
        action.direction.includes(
            "e"
        )
    ) {

        width =
            clamp(
                action.originalWidth + dx,
                minSize,
                LABEL_WIDTH_MM -
                    action.originalX
            );

    }


    if (
        action.direction.includes(
            "s"
        )
    ) {

        height =
            clamp(
                action.originalHeight + dy,
                minSize,
                LABEL_HEIGHT_MM -
                    action.originalY
            );

    }


    if (
        action.direction.includes(
            "w"
        )
    ) {

        const newX =
            clamp(
                action.originalX + dx,
                0,
                action.originalX +
                    action.originalWidth -
                    minSize
            );

        width =
            action.originalWidth -
            (newX -
                action.originalX);

        x =
            newX;

    }


    if (
        action.direction.includes(
            "n"
        )
    ) {

        const newY =
            clamp(
                action.originalY + dy,
                0,
                action.originalY +
                    action.originalHeight -
                    minSize
            );

        height =
            action.originalHeight -
            (newY -
                action.originalY);

        y =
            newY;

    }


    if (state.snapEnabled) {
        const snappedX = snapToGrid(x);
        const snappedY = snapToGrid(y);
        const snappedRight = snapToGrid(x + width);
        const snappedBottom = snapToGrid(y + height);

        x = clamp(snappedX, 0, LABEL_WIDTH_MM - minSize);
        y = clamp(snappedY, 0, LABEL_HEIGHT_MM - minSize);
        width = clamp(snappedRight - x, minSize, LABEL_WIDTH_MM - x);
        height = clamp(snappedBottom - y, minSize, LABEL_HEIGHT_MM - y);
    }

    element.x = round(x, 2);
    element.y = round(y, 2);
    element.width = round(width, 2);
    element.height = round(height, 2);

    renderCanvasOnly();

    renderProperties();

}


/* ============================================================
   ОСТАНОВКА ДЕЙСТВИЯ
   ============================================================ */

function stopMouseAction() {

    state.dragging =
        null;

    state.resizing =
        null;

    document.removeEventListener(
        "mousemove",
        onMouseMove
    );

    commitHistoryAction();
    updateDirtyState();

}


/* ============================================================
   РЕНДЕР КАНВАСА
   ============================================================ */

function renderCanvasOnly() {

    if (!state.canvas) {

        return;

    }

    state.canvas.innerHTML =
        "";

    Object.entries(
        state.template.elements
    ).forEach(
        ([id, element]) => {

            if (["productionDate", "batchNumber", "boxNumber", "netWeight"].includes(id)) {
                return;
            }

            const node =
                createElementNode(
                    id,
                    element
                );

            if (state.selectedIds.includes(id)) {
                node.classList.add("selected");
            }
            if (isElementLocked(element)) {
                node.classList.add("locked");
            }

            state.canvas.appendChild(
                node
            );

        }
    );

}


/* ============================================================
   СПИСОК ЭЛЕМЕНТОВ
   ============================================================ */

function renderElementList() {

    const container =
        $("constructorElementList");

    if (!container) {

        return;

    }

    container.innerHTML =
        "";

    Object.entries(
        state.template.elements
    ).forEach(
        ([id, element]) => {

            if (["productionDate", "batchNumber", "boxNumber", "netWeight"].includes(id)) {
                return;
            }

            const button =
                document.createElement(
                    "button"
                );

            button.type =
                "button";

            button.className =
                "constructor-element-button";

            if (
                id ===
                state.selectedId
            ) {

                button.classList.add(
                    "active"
                );

            }

            button.textContent = `${isElementLocked(element) ? "🔒 " : ""}${element.title}`;
            button.dataset.elementId = id;

            button.addEventListener("click", event => {
                selectElement(id, event);
            });

            container.appendChild(
                button
            );

        }
    );

}


/* ============================================================
   СЛОИ КОНСТРУКТОРА
   ============================================================ */
function renderLayerList() {
    const host = $("constructorLayerList");
    if (!host || !state.template?.elements) return;
    host.innerHTML = "";
    const hiddenLegacy = ["productionDate", "batchNumber", "boxNumber", "netWeight"];
    const entries = Object.entries(state.template.elements).filter(([id]) => !hiddenLegacy.includes(id)).reverse();
    entries.forEach(([id, element], index) => {
        const row = document.createElement("div");
        row.className = "constructor-layer-row";
        row.classList.toggle("active", state.selectedIds.includes(id));
        const select = document.createElement("button");
        select.type = "button";
        select.className = "constructor-layer-select";
        select.textContent = `${element.visible === false ? "◌ " : "▣ "}${element.title || id}${element.locked ? " 🔒" : ""}`;
        select.title = "Выбрать слой";
        select.addEventListener("click", event => selectElement(id, event));
        row.appendChild(select);
        const actions = document.createElement("div");
        actions.className = "constructor-layer-actions";
        const makeButton = (label, title, action, disabled = false) => {
            const button = document.createElement("button");
            button.type = "button";
            button.textContent = label;
            button.title = title;
            button.disabled = disabled;
            button.addEventListener("click", event => { event.stopPropagation(); action(); });
            actions.appendChild(button);
        };
        makeButton("↑", "Переместить выше", () => moveLayer(id, 1), index === 0);
        makeButton("↓", "Переместить ниже", () => moveLayer(id, -1), index === entries.length - 1);
        makeButton(element.visible === false ? "◉" : "○", element.visible === false ? "Показать слой" : "Скрыть слой", () => {
            beginHistoryAction();
            element.visible = element.visible === false;
            commitHistoryAction();
            render(); updateDirtyState();
        });
        makeButton(element.locked ? "🔓" : "🔒", element.locked ? "Разблокировать слой" : "Заблокировать слой", () => {
            element.locked = !element.locked;
            render(); updateDirtyState();
        });
        row.appendChild(actions);
        host.appendChild(row);
    });
}

function moveLayer(id, direction) {
    const keys = Object.keys(state.template.elements);
    const index = keys.indexOf(id);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= keys.length) return;
    const swap = keys[target];
    [keys[index], keys[target]] = [keys[target], keys[index]];
    const reordered = {};
    keys.forEach(key => { reordered[key] = state.template.elements[key]; });
    state.template.elements = reordered;
    render(); updateDirtyState();
    setStatus(`Слой «${state.template.elements[id].title}» перемещён.`);
}

/* ============================================================
   ВЫБОР ТОВАРА ДЛЯ КОНСТРУКТОРА
   ============================================================ */

function renderConstructorProductSelector() {
    const host = $("constructorProductSelector");
    if (!host) return;

    const organizations = getAllOrganizations().filter(o => o && o.status !== "inactive");
    const products = getAllProducts().filter(p => p && p.status !== "inactive");

    if (state.selectedOrganizationId && !organizations.some(o => String(o.id) === String(state.selectedOrganizationId))) {
        state.selectedOrganizationId = "";
        localStorage.removeItem(CONSTRUCTOR_ORG_KEY);
    }

    if (!state.selectedOrganizationId && state.selectedProductId) {
        const rememberedProduct = products.find(p => String(p.id) === String(state.selectedProductId));
        if (rememberedProduct?.organizationId) {
            state.selectedOrganizationId = String(rememberedProduct.organizationId);
            localStorage.setItem(CONSTRUCTOR_ORG_KEY, state.selectedOrganizationId);
        }
    }

    if (state.selectedOrganizationId && state.selectedProductId) {
        const selected = products.find(p => String(p.id) === String(state.selectedProductId));
        if (selected && String(selected.organizationId) !== String(state.selectedOrganizationId)) {
            state.selectedProductId = "";
            localStorage.removeItem(CONSTRUCTOR_PRODUCT_KEY);
        }
    }

    const org = organizations.find(o => String(o.id) === String(state.selectedOrganizationId));
    const query = String(state.productSearch || "").trim().toLowerCase();
    let filtered = products.filter(p => !state.selectedOrganizationId || String(p.organizationId) === String(state.selectedOrganizationId));
    if (query) {
        filtered = filtered.filter(p => String(p.name || "").toLowerCase().includes(query) || String(p.gtin || "").toLowerCase().includes(query));
    }

    host.innerHTML = `
        <div class="constructor-selector-row">
            <label for="constructorOrganizationSelect">Организация</label>
            <select id="constructorOrganizationSelect" class="constructor-product-select">
                <option value="">Выберите организацию</option>
                ${organizations.map(o => `<option value="${String(o.id).replace(/"/g,'&quot;')}" ${String(o.id)===String(state.selectedOrganizationId)?'selected':''}>${String(o.name || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')}</option>`).join("")}
            </select>
        </div>
        <div class="constructor-selector-row">
            <label for="constructorProductSearch">Поиск по названию или GTIN</label>
            <input id="constructorProductSearch" class="constructor-product-search" type="search" placeholder="Введите название или GTIN" value="${String(state.productSearch || '').replace(/&/g,'&amp;').replace(/"/g,'&quot;')}" autocomplete="off">
        </div>
        <div class="constructor-selector-row">
            <label for="constructorProductSelect">Продукция для предпросмотра</label>
            <select id="constructorProductSelect" class="constructor-product-select">
                <option value="">${state.selectedOrganizationId ? (filtered.length ? "Выберите товар" : "Товары не найдены") : "Сначала выберите организацию"}</option>
                ${filtered.map(p => `<option value="${String(p.id).replace(/"/g,'&quot;')}" ${String(p.id)===String(state.selectedProductId)?'selected':''}>${String(p.name || 'Без названия').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')}${p.gtin ? ` — GTIN ${String(p.gtin).replace(/&/g,'&amp;')}` : ''}</option>`).join("")}
            </select>
        </div>
        ${org ? `<div class="constructor-selector-note">Выбрана организация: <strong>${String(org.name || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')}</strong>. Товары фильтруются только по ней.</div>` : ""}
    `;

    const orgSelect = $("constructorOrganizationSelect");
    const search = $("constructorProductSearch");
    const productSelect = $("constructorProductSelect");

    orgSelect?.addEventListener("change", () => {
        state.selectedOrganizationId = orgSelect.value;
        state.selectedProductId = "";
        state.productSearch = "";
        localStorage.setItem(CONSTRUCTOR_ORG_KEY, state.selectedOrganizationId);
        localStorage.removeItem(CONSTRUCTOR_PRODUCT_KEY);
        renderConstructorProductSelector();
        renderPrintPreview();
        setStatus(state.selectedOrganizationId ? "Организация для конструктора выбрана." : "Организация не выбрана.");
    });

    search?.addEventListener("input", () => {
        state.productSearch = search.value;
        renderConstructorProductSelector();
        const next = $("constructorProductSearch");
        if (next) { next.focus(); next.setSelectionRange(state.productSearch.length, state.productSearch.length); }
    });

    productSelect?.addEventListener("change", () => {
        state.selectedProductId = productSelect.value;
        localStorage.setItem(CONSTRUCTOR_PRODUCT_KEY, state.selectedProductId);
        renderPrintPreview();
        setStatus(state.selectedProductId ? "Товар для конструктора выбран." : "Товар для конструктора не выбран.");
    });
}

/* ============================================================
   СВОЙСТВА
   ============================================================ */

function renderProperties() {

    const container =
        $("constructorProperties");

    if (!container) {

        return;

    }

    container.innerHTML =
        "";

    if (!state.selectedIds.length) {
        container.innerHTML = `
            <div class="constructor-hint">
                Выберите элемент этикетки слева или щёлкните по нему на макете.
                Для выбора нескольких элементов удерживайте Ctrl и кликайте по ним.
            </div>
        `;
        return;
    }

    if (state.selectedIds.length > 1) {
        container.innerHTML = `
            <div class="constructor-property-group">
                <div class="constructor-property-group-title">Выбрано элементов: ${state.selectedIds.length}</div>
                <div class="constructor-hint">
                    Выравнивание доступно для выбранных элементов.
                    Индивидуальные параметры показываются при выборе одного элемента.
                </div>
                <div class="constructor-align-grid">
                    <button type="button" class="button" data-align="left">← По левому краю</button>
                    <button type="button" class="button" data-align="center">↔ По центру</button>
                    <button type="button" class="button" data-align="right">→ По правому краю</button>
                    <button type="button" class="button" data-align="top">↑ По верхнему краю</button>
                    <button type="button" class="button" data-align="middle">↕ По середине</button>
                    <button type="button" class="button" data-align="bottom">↓ По нижнему краю</button>
                </div>
            </div>
        `;
        container.querySelectorAll('[data-align]').forEach(button => {
            button.addEventListener('click', () => alignSelected(button.dataset.align));
        });
        return;
    }

    const element = state.template.elements[state.selectedIds[0]];
    state.selectedId = state.selectedIds[0];

    if (!element) {

        return;

    }


    /* ========================================================
       ОСНОВНЫЕ ПАРАМЕТРЫ
       ======================================================== */

    const geometryGroup =
        document.createElement(
            "div"
        );

    geometryGroup.className =
        "constructor-property-group";

    geometryGroup.innerHTML = `
        <div class="constructor-property-group-title">
            Положение и размер
        </div>

        <div class="constructor-property-grid">

            <div class="constructor-property">
                <label for="editorX">X, мм</label>
                <input
                    id="editorX"
                    type="number"
                    step="0.1"
                    value="${element.x}">
            </div>

            <div class="constructor-property">
                <label for="editorY">Y, мм</label>
                <input
                    id="editorY"
                    type="number"
                    step="0.1"
                    value="${element.y}">
            </div>

            <div class="constructor-property">
                <label for="editorWidth">Ширина, мм</label>
                <input
                    id="editorWidth"
                    type="number"
                    step="0.1"
                    min="2"
                    value="${element.width}">
            </div>

            <div class="constructor-property">
                <label for="editorHeight">Высота, мм</label>
                <input
                    id="editorHeight"
                    type="number"
                    step="0.1"
                    min="2"
                    value="${element.height}">
            </div>

        </div>
    `;

    container.appendChild(
        geometryGroup
    );

    if (element.type === "dataTable") {
        const tableGroup = document.createElement("div");
        tableGroup.className = "constructor-property-group";
        const rows = Array.isArray(element.rowHeights) ? element.rowHeights : [25,25,25,25];
        tableGroup.innerHTML = `
            <div class="constructor-property-group-title">Размеры таблицы</div>
            <div class="constructor-property-grid">
                <div class="constructor-property full">
                    <label for="editorColumnSplit">Ширина левого столбца, %</label>
                    <input id="editorColumnSplit" type="number" min="20" max="80" step="1" value="${Math.round(element.columnSplit || 50)}">
                </div>
                <div class="constructor-property"><label for="editorRow1">Высота строки 1, %</label><input id="editorRow1" type="number" min="5" max="70" step="1" value="${Math.round(rows[0])}"></div>
                <div class="constructor-property"><label for="editorRow2">Высота строки 2, %</label><input id="editorRow2" type="number" min="5" max="70" step="1" value="${Math.round(rows[1])}"></div>
                <div class="constructor-property"><label for="editorRow3">Высота строки 3, %</label><input id="editorRow3" type="number" min="5" max="70" step="1" value="${Math.round(rows[2])}"></div>
                <div class="constructor-property"><label for="editorRow4">Высота строки 4, %</label><input id="editorRow4" type="number" min="5" max="70" step="1" value="${Math.round(rows[3])}"></div>
            </div>`;
        container.appendChild(tableGroup);
    }


    /* ========================================================
       ВИДИМОСТЬ
       ======================================================== */

    const displayGroup =
        document.createElement(
            "div"
        );

    displayGroup.className =
        "constructor-property-group";

    displayGroup.innerHTML = `
        <div class="constructor-property-group-title">
            Отображение
        </div>

        <div class="constructor-property-grid">

            <label class="constructor-property-checkbox" title="Показывать или скрывать элемент на этикетке">
                <input
                    id="editorVisible"
                    type="checkbox"
                    ${element.visible !== false ? "checked" : ""}>
                Показывать элемент
            </label>

            <label class="constructor-property-checkbox" title="Показывает границу самого элемента в этикетке">
                <input
                    id="editorBorder"
                    type="checkbox"
                    ${element.showBorder ? "checked" : ""}>
                Показывать рамку
            </label>

            <label class="constructor-property-checkbox" title="Помещает элемент поверх остальных элементов при отображении и печати">
                <input
                    id="editorAlwaysOnTop"
                    type="checkbox"
                    ${element.alwaysOnTop === true ? "checked" : ""}>
                Поверх всех окон
            </label>

            <label class="constructor-property-checkbox" title="Запрещает случайное перемещение и изменение размера элемента мышью">
                <input
                    id="editorLocked"
                    type="checkbox"
                    ${element.locked === true ? "checked" : ""}>
                🔒 Заблокирован
            </label>

        </div>
    `;

    container.appendChild(
        displayGroup
    );


    /* ========================================================
       НАСТРОЙКИ ТЕКСТА
       ======================================================== */

    if (
        element.type ===
        "text"
    ) {

        const textGroup =
            document.createElement(
                "div"
            );

        textGroup.className =
            "constructor-property-group";

        textGroup.innerHTML = `
            <div class="constructor-property-group-title">
                Текст
            </div>

            <div class="constructor-property-grid">

                <div class="constructor-property">
                    <label for="editorFontSize">
                        Шрифт, мм
                    </label>

                    <input
                        id="editorFontSize"
                        type="number"
                        step="0.5"
                        min="4"
                        max="30"
                        value="${element.fontSize || 7}">
                </div>

                <div class="constructor-property">
                    <label for="editorFontWeight">
                        Насыщенность
                    </label>

                    <select id="editorFontWeight">

                        <option
                            value="400"
                            ${Number(element.fontWeight) === 400 ? "selected" : ""}>
                            Обычный
                        </option>

                        <option
                            value="600"
                            ${Number(element.fontWeight) === 600 ? "selected" : ""}>
                            Полужирный
                        </option>

                        <option
                            value="700"
                            ${Number(element.fontWeight) === 700 ? "selected" : ""}>
                            Жирный
                        </option>

                    </select>
                </div>

                <div class="constructor-property full">
                    <label for="editorAlign">
                        Выравнивание
                    </label>

                    <select id="editorAlign">

                        <option
                            value="left"
                            ${element.align === "left" ? "selected" : ""}>
                            Слева
                        </option>

                        <option
                            value="center"
                            ${element.align === "center" ? "selected" : ""}>
                            По центру
                        </option>

                        <option
                            value="right"
                            ${element.align === "right" ? "selected" : ""}>
                            Справа
                        </option>

                    </select>
                </div>

            </div>
        `;

        container.appendChild(
            textGroup
        );

    }


    /* ========================================================
       ИНФОРМАЦИЯ ОБ ЭЛЕМЕНТЕ
       ======================================================== */

    const info =
        document.createElement(
            "div"
        );

    info.className =
        "constructor-hint";

    info.innerHTML = `
        <strong>${element.title}</strong><br>
        Тип элемента: ${element.type}<br>
        Размер этикетки: 58 × 58 мм
    `;

    container.appendChild(
        info
    );


    bindPropertyInputs();

}


/* ============================================================
   ПРИВЯЗКА ПОЛЕЙ СВОЙСТВ
   ============================================================ */

function bindPropertyInputs() {

    const id =
        state.selectedId;

    if (!id) {

        return;

    }

    const element =
        state.template.elements[id];

    if (!element) {

        return;

    }


    const x =
        $("editorX");

    const y =
        $("editorY");

    const width =
        $("editorWidth");

    const height =
        $("editorHeight");

    const visible =
        $("editorVisible");

    const border =
        $("editorBorder");

    const alwaysOnTop =
        $("editorAlwaysOnTop");

    const locked =
        $("editorLocked");

    if (element.type === "dataTable") {
        const split = $("editorColumnSplit");
        const rowInputs = [$("editorRow1"), $("editorRow2"), $("editorRow3"), $("editorRow4")];
        if (split) split.addEventListener("input", () => {
            beginHistoryAction();
            element.columnSplit = clamp(Number(split.value) || 50, 20, 80);
            renderCanvasOnly();
            selectElementWithoutProperties(id);
            persistTemplateSilently();
        });
        rowInputs.forEach((input, idx) => {
            if (!input) return;
            input.addEventListener("input", () => {
                const values = rowInputs.map((el, i) => i === idx ? Math.max(5, Number(input.value) || 5) : Math.max(5, Number(el?.value) || Number(element.rowHeights?.[i] || 25)));
                const sum = values.reduce((a,b)=>a+b,0) || 100;
                element.rowHeights = values.map(v => v * 100 / sum);
                renderCanvasOnly();
                selectElementWithoutProperties(id);
                persistTemplateSilently();
                scheduleHistoryCommit();
            });
        });
    }


    if (x) {

        x.addEventListener(
            "input",
            () => {

                beginHistoryAction();
                element.x =
                    clamp(
                        Number(x.value) || 0,
                        0,
                        LABEL_WIDTH_MM -
                            element.width
                    );

                renderCanvasOnly();

                selectElementWithoutProperties(
                    id
                );
                scheduleHistoryCommit();

            }
        );

    }


    if (y) {

        y.addEventListener(
            "input",
            () => {

                beginHistoryAction();
                element.y =
                    clamp(
                        Number(y.value) || 0,
                        0,
                        LABEL_HEIGHT_MM -
                            element.height
                    );

                renderCanvasOnly();

                selectElementWithoutProperties(
                    id
                );
                scheduleHistoryCommit();

            }
        );

    }


    if (width) {

        width.addEventListener(
            "input",
            () => {

                beginHistoryAction();
                element.width =
                    clamp(
                        Number(width.value) || 2,
                        2,
                        LABEL_WIDTH_MM -
                            element.x
                    );

                renderCanvasOnly();

                selectElementWithoutProperties(
                    id
                );
                scheduleHistoryCommit();

            }
        );

    }


    if (height) {

        height.addEventListener(
            "input",
            () => {

                beginHistoryAction();
                element.height =
                    clamp(
                        Number(height.value) || 2,
                        2,
                        LABEL_HEIGHT_MM -
                            element.y
                    );

                renderCanvasOnly();

                selectElementWithoutProperties(
                    id
                );
                scheduleHistoryCommit();

            }
        );

    }


    if (visible) {

        visible.addEventListener(
            "change",
            () => {

                commitHistoryAction();
                beginHistoryAction();
                element.visible =
                    visible.checked;

                renderCanvasOnly();

                selectElementWithoutProperties(
                    id
                );

                persistTemplateSilently();
                renderPrintPreview();

            }
        );

    }


    if (border) {

        border.addEventListener(
            "change",
            () => {

                commitHistoryAction();
                beginHistoryAction();
                element.showBorder =
                    border.checked;

                renderCanvasOnly();

                selectElementWithoutProperties(
                    id
                );

                persistTemplateSilently();

            }
        );

    }

    if (alwaysOnTop) {
        alwaysOnTop.addEventListener("change", () => {
            commitHistoryAction();
            beginHistoryAction();
            element.alwaysOnTop = alwaysOnTop.checked;
            renderCanvasOnly();
            selectElementWithoutProperties(id);
            persistTemplateSilently();
        });
    }

    if (locked) {
        locked.addEventListener("change", () => {
            commitHistoryAction();
            beginHistoryAction();
            element.locked = locked.checked;
            renderCanvasOnly();
            renderElementList();
            selectElementWithoutProperties(id);
            persistTemplateSilently();
            commitHistoryAction();
            setStatus(element.locked ? "Элемент заблокирован." : "Элемент разблокирован.");
        });
    }


    const fontSize =
        $("editorFontSize");

    if (fontSize) {

        fontSize.addEventListener(
            "input",
            () => {
                beginHistoryAction();
                // Не исправляем значение во время набора.
                // Иначе при вводе «12» первая введённая «1» тут же
                // заменяется минимальным значением «4», и получается «42».
                const raw = String(fontSize.value).replace(",", ".");
                const parsed = Number(raw);
                if (!Number.isFinite(parsed)) return;

                // Пока пользователь редактирует поле, сохраняем введённое
                // число как есть. Минимум 4 применяется только при завершении
                // ввода (change/blur/save).
                element.fontSize = parsed;
                renderCanvasOnly();
                selectElementWithoutProperties(id);
                persistTemplateSilently();
                scheduleHistoryCommit();
            }
        );

    }

    const persistFontSize = () => {
        const parsed = Number(String(fontSize?.value ?? "").replace(",", "."));
        if (fontSize && Number.isFinite(parsed)) {
            element.fontSize = clamp(parsed, 4, 30);
            fontSize.value = element.fontSize;
            renderCanvasOnly();
            persistTemplateSilently();
        }
    };
    fontSize?.addEventListener("change", () => { persistFontSize(); commitHistoryAction(); });
    fontSize?.addEventListener("blur", () => { persistFontSize(); commitHistoryAction(); });


    const fontWeight =
        $("editorFontWeight");

    if (fontWeight) {

        fontWeight.addEventListener(
            "change",
            () => {

                commitHistoryAction();
                beginHistoryAction();
                element.fontWeight =
                    Number(
                        fontWeight.value
                    );

                renderCanvasOnly();

                selectElementWithoutProperties(
                    id
                );
                persistTemplateSilently();
                commitHistoryAction();

            }
        );

    }


    const align =
        $("editorAlign");

    if (align) {

        align.addEventListener(
            "change",
            () => {

                commitHistoryAction();
                beginHistoryAction();
                element.align =
                    align.value;

                renderCanvasOnly();

                selectElementWithoutProperties(
                    id
                );
                persistTemplateSilently();
                commitHistoryAction();

            }
        );

    }

}


/* ============================================================
   ОБНОВЛЕНИЕ ВЫБОРА БЕЗ ПЕРЕРИСОВКИ СВОЙСТВ
   ============================================================ */

function selectElementWithoutProperties(id) {
    if (id) {
        state.selectedId = id;
        if (!state.selectedIds.includes(id)) state.selectedIds = [id];
    }
    updateSelectionVisuals();
}



/* ============================================================
   РЕНДЕР
   ============================================================ */

function render() {

    renderCanvasOnly();

    renderElementList();

    renderLayerList();

    renderProperties();

    renderConstructorProductSelector();

}


/* ============================================================
   STATUS
   ============================================================ */

function setStatus(text) {

    const element =
        $("constructorStatus");

    if (element) {

        element.textContent =
            text;

    }

}


/* ============================================================
   ОКРУГЛЕНИЕ
   ============================================================ */

function round(
    value,
    decimals
) {

    const multiplier =
        Math.pow(
            10,
            decimals
        );

    return (
        Math.round(
            value *
            multiplier
        ) /
        multiplier
    );

}


/* ============================================================
   ПРЕДПРОСМОТР ПЕЧАТИ
   ============================================================ */

function getConstructorPreviewData() {
    const organizations = getAllOrganizations();
    const products = getAllProducts();
    const product = products.find(p => String(p.id) === String(state.selectedProductId) && p.status !== "inactive") || null;
    const organization = state.selectedOrganizationId
        ? organizations.find(o => String(o.id) === String(state.selectedOrganizationId)) || null
        : (product ? organizations.find(o => String(o.id) === String(product.organizationId)) || null : null);
    return { product, organization };
}

function renderPrintPreview() {
    const container = $("constructorPrintPreview");
    if (!container) return;

    container.innerHTML = "";
    const { product, organization } = getConstructorPreviewData();

    const sampleProduct = product || { name: "", gtin: "", composition: "", netWeight: "" };
    const sampleOrganization = organization || { name: "", manufacturer: "" };

    try {
        const label = createLabelPreview(state.template, sampleProduct, sampleOrganization);
        if (label) {
            // Масштабируем через внешний shell. Сам label остаётся 58×58 мм,
            // поэтому transform больше не выталкивает его за левую границу.
            const shell = document.createElement("div");
            shell.className = "constructor-preview-shell";
            shell.appendChild(label);
            container.appendChild(shell);

            requestAnimationFrame(() => {
                const baseWidth = label.getBoundingClientRect().width || 219;
                const baseHeight = label.getBoundingClientRect().height || 219;
                const available = Math.max(180, container.clientWidth - 48);
                // Никогда не уменьшаем ниже 0.35 и не оставляем label за пределами
                // контейнера. Shell получает именно визуальный размер label, поэтому
                // flex-центрирование работает корректно и слева ничего не обрезается.
                const fitScale = Math.max(0.4, available / baseWidth);
                const requested = Math.max(0.4, Math.min(1.5, Number(state.previewScale) || 1));
                // Масштаб «Образца» — независим от ширины контейнера. Если выбран
                // размер больше 100%, контейнер прокручивается, а этикетка не сжимается обратно.
                const scale = requested;
                shell.style.width = `${Math.max(1, baseWidth * scale)}px`;
                shell.style.height = `${Math.max(1, baseHeight * scale)}px`;
                shell.style.marginLeft = "auto";
                shell.style.marginRight = "auto";
                shell.style.setProperty("--constructor-preview-scale", String(Math.max(0.4, scale)));
            });
        }
        const note = document.createElement("div");
        note.className = "constructor-preview-note";
        note.textContent = product
            ? `Предпросмотр на основе товара «${product.name || "Без названия"}». Используется тот же шаблон, что и при печати.`
            : "Выберите организацию и товар для отображения реальных данных производителя и состава.";
        container.appendChild(note);
    } catch (error) {
        console.error("Ошибка предпросмотра этикетки:", error);
        container.innerHTML = '<div class="constructor-hint">Не удалось построить предпросмотр.</div>';
    }
}

function printConstructorPreview() {
    const { product, organization } = getConstructorPreviewData();
    const sampleProduct = product || { name: "", gtin: "", composition: "", netWeight: "" };
    const sampleOrganization = organization || { name: "", manufacturer: "" };
    try {
        const label = createLabelPreview(
            state.template,
            sampleProduct,
            sampleOrganization,
            { previewMode: false }
        );
        if (label) printLabels([label]);
    } catch (error) {
        console.error("Ошибка печати из конструктора:", error);
        setStatus("Не удалось подготовить печать: " + (error.message || "ошибка"));
    }
}

/* ============================================================
   КНОПКИ
   ============================================================ */

function bindButtons() {

    const templateSelect = $("constructorTemplateSelect");
    templateSelect?.addEventListener("change", () => {
        if (templateSelect.value) loadNamedTemplate(templateSelect.value);
    });
    $("constructorTemplateSaveAs")?.addEventListener("click", saveTemplateAs);
    $("constructorTemplateDelete")?.addEventListener("click", deleteNamedTemplate);
    renderTemplateList();

    const updatePreviewZoom = (delta) => {
        state.previewScale = Math.max(0.4, Math.min(1.5, (Number(state.previewScale) || 1) + delta));
        localStorage.setItem("markirovkaweb_constructor_preview_scale_v1", String(state.previewScale));
        renderPrintPreview();
        const label = $("constructorPreviewZoomValue");
        if (label) label.textContent = `${Math.round(state.previewScale * 100)}%`;
    };
    $("constructorPreviewZoomOut")?.addEventListener("click", () => updatePreviewZoom(-0.1));
    $("constructorPreviewZoomIn")?.addEventListener("click", () => updatePreviewZoom(0.1));
    $("constructorPreviewZoomReset")?.addEventListener("click", () => {
        state.previewScale = 1;
        localStorage.setItem("markirovkaweb_constructor_preview_scale_v1", "1");
        renderPrintPreview();
        const label = $("constructorPreviewZoomValue");
        if (label) label.textContent = "100%";
    });
    const zoomLabel = $("constructorPreviewZoomValue");
    if (zoomLabel) zoomLabel.textContent = `${Math.round((Number(state.previewScale) || 1) * 100)}%`;

    $("constructorTemplateRename")?.addEventListener("click", renameNamedTemplate);

    const save =
        $("constructorSave");

    if (save) {

        save.addEventListener(
            "click",
            () => {

                saveTemplate();

            }
        );

    }


    const printButton = $("constructorPrint");
    const printPreviewButton = $("constructorPrintPreviewButton");
    printButton?.addEventListener("click", printConstructorPreview);
    printPreviewButton?.addEventListener("click", printConstructorPreview);

    const exportButton =
        $("constructorExport");

    if (exportButton) {

        exportButton.addEventListener(
            "click",
            exportTemplate
        );

    }


    const importButton =
        $("constructorImport");

    const importFile =
        $("constructorImportFile");

    if (
        importButton &&
        importFile
    ) {

        importButton.addEventListener(
            "click",
            () => {

                importFile.click();

            }
        );

        importFile.addEventListener(
            "change",
            () => {

                importTemplateFile(
                    importFile.files[0]
                );

                importFile.value =
                    "";

            }
        );

    }

}


/* ============================================================
   RESIZE WINDOW
   ============================================================ */

function handleWindowResize() {

    if (!state.canvas) {

        return;

    }

    /*
       Сохраняем пропорцию 58 × 58.
       Масштаб меняется только визуально.
    */

    const stage =
        state.canvas.parentElement;

    if (!stage) {

        return;

    }

}


/* ============================================================
   ИНИЦИАЛИЗАЦИЯ
   ============================================================ */

function initLabelEditor() {

    if (
        state.initialized
    ) {

        return;

    }

    state.initialized =
        true;

    state.canvas =
        $("labelEditorCanvas");

    if (!state.canvas) {

        console.warn(
            "Конструктор этикетки: canvas не найден."
        );

        return;

    }

    loadTemplate();

    bindButtons();
    bindConstructorGridControls();

    render();
    applyConstructorGrid();
    renderPrintPreview();
    updateDirtyState();

    window.addEventListener("keydown", handleEditorShortcut, true);
    window.addEventListener("beforeunload", event => {
        commitHistoryAction();
        if (!state.dirty) return;
        event.preventDefault();
        event.returnValue = "";
    });

    const unsavedModal = $("constructorUnsavedModal");
    unsavedModal?.querySelector("[data-unsaved-action=save]")?.addEventListener("click", () => closeUnsavedChangesDialog("save"));
    unsavedModal?.querySelector("[data-unsaved-action=discard]")?.addEventListener("click", () => closeUnsavedChangesDialog("discard"));
    unsavedModal?.querySelector("[data-unsaved-action=cancel]")?.addEventListener("click", () => closeUnsavedChangesDialog("cancel"));

    window.addEventListener(
        "resize",
        handleWindowResize
    );

    const constructorTabButton =
        $("constructorTabButton");

    constructorTabButton?.addEventListener(
        "click",
        () => {
            requestAnimationFrame(() => {
                renderCanvasOnly();
                renderElementList();
                renderProperties();
                renderPrintPreview();
            });
        }
    );

    console.log(
        "Конструктор этикетки v1 инициализирован."
    );

}


window.addEventListener("markirovka-label-branding-changed", () => {
    try {
        if (state.initialized) {
            render();
            renderPrintPreview();
        }
    } catch (error) {
        console.warn("Не удалось обновить предпросмотр брендинга:", error);
    }
});


/* ============================================================
   ЗАПУСК
   ============================================================ */

if (
    document.readyState ===
    "loading"
) {

    document.addEventListener(
        "DOMContentLoaded",
        initLabelEditor,
        {
            once: true
        }
    );

}
else {

    initLabelEditor();

}