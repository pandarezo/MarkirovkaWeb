import { drawDataMatrix } from "./datamatrix.js?v=700";
import { getLabelBranding } from "./settings.js?v=700";
import { drawEan13 } from "./barcodes.js?v=700";


/* =========================================================
   НАСТРОЙКИ ЭТИКЕТКИ
   ========================================================= */

const LABEL_WIDTH_MM = 58;
const LABEL_HEIGHT_MM = 58;

const TEMPLATE_STORAGE_KEY =
    "markirovkaweb_label_template_v1";


/* =========================================================
   ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ
   ========================================================= */

function safeString(value, fallback = "") {
    if (value === null || value === undefined) {
        return fallback;
    }

    return String(value).trim();
}


function escapeHtml(value) {
    return safeString(value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}


function getProductValue(product, key, fallback = "") {
    if (!product || typeof product !== "object") {
        return fallback;
    }

    return product[key] ?? fallback;
}


function getOrganizationValue(
    organization,
    key,
    fallback = ""
) {
    if (!organization || typeof organization !== "object") {
        return fallback;
    }

    return organization[key] ?? fallback;
}


function normalizeIcons(icons) {
    if (!Array.isArray(icons)) {
        return [];
    }

    return icons
        .map(icon => {
            if (typeof icon === "string") {
                return {
                    src: icon,
                    alt: ""
                };
            }

            if (icon && typeof icon === "object") {
                return {
                    src: safeString(
                        icon.src ||
                        icon.url ||
                        ""
                    ),
                    alt: safeString(
                        icon.alt ||
                        icon.title ||
                        ""
                    )
                };
            }

            return null;
        })
        .filter(Boolean)
        .filter(icon => icon.src);
}


function createIconsHtml(icons) {
    const normalized =
        normalizeIcons(icons);

    if (!normalized.length) {
        return "";
    }

    return normalized
        .map(icon => {
            return `
                <img
                    class="label-icon"
                    src="${escapeHtml(icon.src)}"
                    alt="${escapeHtml(icon.alt)}"
                >
            `;
        })
        .join("");
}


function getManufacturerName(
    organization,
    product
) {
    // Основной источник — многострочное поле «Производитель»
    // справочника «Организации». Переносы строк из него сохраняются.
    // Значение товара используется только как резервный вариант.
    const manufacturer =
        getOrganizationValue(organization, "manufacturer") ||
        getProductValue(product, "labelPrintManufacturer") ||
        getOrganizationValue(organization, "name");

    return safeString(manufacturer);
}


function getProductName(
    product,
    fallback
) {
    return safeString(
        getProductValue(product, "labelPrintName") ||
        getProductValue(
            product,
            "labelName"
        ) ||
        getProductValue(
            product,
            "name"
        ) ||
        fallback ||
        "Наименование товара"
    );
}


/* =========================================================
   ШАБЛОН КОНСТРУКТОРА
   ========================================================= */

/*
 * Конструктор этикетки сохраняет шаблон в localStorage.
 *
 * В разных версиях конструктора структура может быть:
 *
 * {
 *     elements: [...]
 * }
 *
 * либо:
 *
 * {
 *     elements: {
 *         datamatrix: {...},
 *         productName: {...}
 *     }
 * }
 *
 * Поэтому здесь поддерживаются оба варианта.
 */

function loadLabelTemplate() {
    try {
        const raw =
            localStorage.getItem(
                TEMPLATE_STORAGE_KEY
            );

        if (!raw) {
            return null;
        }

        const parsed =
            JSON.parse(raw);

        if (
            !parsed ||
            typeof parsed !== "object"
        ) {
            return null;
        }

        return parsed;
    } catch (error) {
        console.warn(
            "Не удалось загрузить шаблон этикетки:",
            error
        );

        return null;
    }
}


function getTemplateElements(template) {
    if (!template) {
        return [];
    }

    if (Array.isArray(template)) {
        return template;
    }

    if (
        Array.isArray(
            template.elements
        )
    ) {
        return template.elements;
    }

    if (
        template.elements &&
        typeof template.elements === "object"
    ) {
        return Object.entries(
            template.elements
        ).map(
            ([id, value]) => ({
                id,
                ...value
            })
        );
    }

    return [];
}


function getTemplateElement(
    template,
    id
) {
    const elements =
        getTemplateElements(template);

    return (
        elements.find(
            element =>
                element &&
                (
                    element.id === id ||
                    element.type === id ||
                    element.key === id
                )
        ) || null
    );
}


function hasUsableTemplate(
    template
) {
    return (
        getTemplateElements(template)
            .length > 0
    );
}


/* =========================================================
   РАБОТА С ГЕОМЕТРИЕЙ ШАБЛОНА
   ========================================================= */

function numberOr(
    value,
    fallback
) {
    const number =
        Number(value);

    return Number.isFinite(number)
        ? number
        : fallback;
}


function getElementGeometry(
    config,
    defaults = {},
    previewMode = false
) {
    const source =
        config || {};

    return {
        x: numberOr(
            source.x ??
            source.left,
            defaults.x ?? 0
        ),

        y: numberOr(
            source.y ??
            source.top,
            defaults.y ?? 0
        ),

        width: numberOr(
            source.width,
            defaults.width ?? 10
        ),

        height: numberOr(
            source.height,
            defaults.height ?? 10
        )
    };
}


function applyElementGeometry(
    element,
    config,
    defaults = {}
) {
    if (!element) {
        return;
    }

    const geometry =
        getElementGeometry(
            config,
            defaults
        );

    element.style.position =
        "absolute";

    // Важное правило: геометрия, заданная конструктором, является
    // источником истины и при печати не должна переопределяться
    // общими стилями старого макета.
    element.style.setProperty("left", `${geometry.x}mm`, "important");
    element.style.setProperty("top", `${geometry.y}mm`, "important");
    element.style.setProperty("width", `${geometry.width}mm`, "important");
    element.style.setProperty("height", `${geometry.height}mm`, "important");

    element.style.boxSizing =
        "border-box";
    element.style.zIndex = config?.alwaysOnTop === true ? "999" : "1";
}


function applyTextStyle(
    element,
    config,
    previewMode = false
) {
    if (!element || !config) {
        return;
    }

    if (
        config.fontSize !== undefined
    ) {
        const fontSize =
            numberOr(
                config.fontSize,
                null
            );

        if (fontSize !== null) {
            // «Образец» намеренно не зависит от поля «Шрифт, мм».
            // В конструкторе/образце остаются прежние визуальные размеры.
            // Для печати значение конструктора переводим из CSS px в физические mm.
            const previewFontSize = Number.isFinite(Number(config.__previewFontSize))
                ? Number(config.__previewFontSize)
                : fontSize;
            // При печати число из конструктора используется напрямую как CSS px.
            // Важно: ставим !important, потому что старые print-CSS содержат
            // фиксированные font-size !important для этих элементов.
            const value = previewMode ? previewFontSize : fontSize;
            element.style.setProperty(
                "font-size",
                `${value}px`,
                "important"
            );
            // Сохраняем одинаковое вычисленное значение для элементов
            // конструктора, включая «Наименование».
            element.dataset.templateFontSize = String(value);
        }
    }

    if (
        config.fontWeight !== undefined
    ) {
        element.style.fontWeight =
            String(
                config.fontWeight
            );
    }

    if (
        config.textAlign !== undefined
    ) {
        element.style.setProperty(
            "text-align",
            String(config.textAlign),
            "important"
        );
    }

    if (
        config.align !== undefined
    ) {
        element.style.setProperty(
            "text-align",
            String(config.align),
            "important"
        );
    }

    if (
        config.verticalAlign !== undefined
    ) {
        element.style.display =
            "flex";

        element.style.alignItems =
            String(
                config.verticalAlign
            );
    }

    if (
        config.lineHeight !== undefined
    ) {
        element.style.lineHeight =
            String(
                config.lineHeight
            );
    }

    if (
        config.color !== undefined
    ) {
        element.style.color =
            String(
                config.color
            );
    }

    if (
        config.backgroundColor !== undefined
    ) {
        element.style.backgroundColor =
            String(
                config.backgroundColor
            );
    }

    if (
        config.showBorder
    ) {
        element.style.border =
            "1px solid #000";
    }

    if (
        config.border !== undefined
    ) {
        if (
            config.border === true
        ) {
            element.style.border =
                "1px solid #000";
        } else if (
            typeof config.border === "string"
        ) {
            element.style.border =
                config.border;
        }
    }

    if (
        config.borderWidth !== undefined
    ) {
        element.style.borderWidth =
            `${numberOr(
                config.borderWidth,
                1
            )}px`;
    }

    if (
        config.borderStyle !== undefined
    ) {
        element.style.borderStyle =
            String(
                config.borderStyle
            );
    }

    if (
        config.borderColor !== undefined
    ) {
        element.style.borderColor =
            String(
                config.borderColor
            );
    }

    if (
        config.padding !== undefined
    ) {
        element.style.padding =
            `${numberOr(
                config.padding,
                0
            )}px`;
    }

    element.style.overflow =
        config.overflow ||
        "hidden";
}


function applyVisibility(
    element,
    config
) {
    if (!element) {
        return;
    }

    if (
        config &&
        config.visible === false
    ) {
        element.style.display =
            "none";
    }
}


/* =========================================================
   СОЗДАНИЕ ЭЛЕМЕНТОВ ПО ШАБЛОНУ
   ========================================================= */

function createTemplateTextElement(
    className,
    text,
    config,
    defaults = {},
    previewMode = false
) {
    const element =
        document.createElement("div");

    element.className =
        className;

    element.textContent =
        safeString(text);

    applyElementGeometry(
        element,
        config,
        defaults
    );

    applyTextStyle(
        element,
        config,
        previewMode
    );

    // Состав — многострочное поле. Не обрезаем его содержимое
    // и сохраняем переводы строк из справочника. Высота элемента
    // берётся из шаблона конструктора.
    if (className === "label-product-name") {
        element.style.whiteSpace = "pre-line";
        element.style.overflowWrap = "anywhere";
        element.style.wordBreak = "break-word";
    }

    if (className === "label-composition") {
        element.classList.add(
            "label-template-composition"
        );
        element.style.whiteSpace =
            "pre-wrap";
        element.style.overflow =
            "visible";
        element.style.overflowWrap =
            "anywhere";
        element.style.wordBreak =
            "break-word";
    }

    if (className === "label-manufacturer") {
        // Сохраняем ручные переносы и пробелы из поля организации.
        // Дополнительный перенос выполняется автоматически по ширине.
        // Координаты и размер элемента остаются строго из шаблона.
        element.style.whiteSpace = "pre-wrap";
        element.style.overflowWrap = "anywhere";
        element.style.wordBreak = "normal";
        element.style.overflow = "visible";
    }

    applyVisibility(
        element,
        config
    );

    return element;
}


function createTemplateImageElement(
    className,
    src,
    alt,
    config,
    defaults = {}
) {
    const wrapper =
        document.createElement("div");

    wrapper.className =
        className;

    applyElementGeometry(
        wrapper,
        config,
        defaults
    );

    applyVisibility(
        wrapper,
        config
    );

    wrapper.style.display =
        config &&
        config.visible === false
            ? "none"
            : "block";

    wrapper.style.boxSizing =
        "border-box";

    wrapper.style.overflow =
        "hidden";

    if (src) {
        const image =
            document.createElement("img");

        image.src =
            src;

        image.alt =
            alt || "";

        image.style.width =
            "100%";

        image.style.height =
            "100%";

        image.style.objectFit =
            "contain";

        image.style.display =
            "block";

        wrapper.appendChild(
            image
        );
    }

    return wrapper;
}


/* =========================================================
   DATA MATRIX ПО ШАБЛОНУ
   ========================================================= */

function createTemplateDataMatrix(
    markingCode,
    config
) {
    const wrapper =
        document.createElement("div");

    wrapper.className =
        "label-datamatrix-wrap";

    applyElementGeometry(
        wrapper,
        config,
        {
            x: 1.5,
            y: 1.5,
            width: 7,
            height: 7
        }
    );

    applyVisibility(
        wrapper,
        config
    );

    wrapper.style.overflow =
        "hidden";
    wrapper.style.margin = "0";
    wrapper.style.padding = "0";
    wrapper.style.boxSizing = "border-box";
    wrapper.style.transform = "none";

    wrapper.style.display =
        config &&
        config.visible === false
            ? "none"
            : "block";

    const canvas =
        document.createElement(
            "canvas"
        );

    canvas.className =
        "label-datamatrix";

    canvas.setAttribute(
        "aria-label",
        "Код маркировки Data Matrix"
    );

    canvas.style.width =
        "100%";

    canvas.style.height =
        "100%";
    canvas.style.maxWidth = "none";
    canvas.style.maxHeight = "none";
    canvas.style.margin = "0";
    canvas.style.padding = "0";
    canvas.style.objectFit = "fill";

    canvas.style.display =
        "block";

    if (markingCode) {
        try {
            drawDataMatrix(
                canvas,
                markingCode
            );
        } catch (error) {
            console.error(
                "Ошибка генерации Data Matrix:",
                error
            );

            wrapper.innerHTML = `
                <div
                    class="label-datamatrix-error"
                    style="
                        width:100%;
                        height:100%;
                        display:flex;
                        align-items:center;
                        justify-content:center;
                        text-align:center;
                    "
                >
                    Ошибка<br>
                    Data Matrix
                </div>
            `;

            return wrapper;
        }
    } else {
        wrapper.innerHTML = `
            <div
                class="label-datamatrix-error"
                style="
                    width:100%;
                    height:100%;
                    display:flex;
                    align-items:center;
                    justify-content:center;
                    text-align:center;
                "
            >
                Нет кода
            </div>
        `;

        return wrapper;
    }

    wrapper.appendChild(
        canvas
    );

    return wrapper;
}


/* =========================================================
   ШТРИХКОД ПО ШАБЛОНУ
   ========================================================= */

function normalizeEan13(value) {
    let digits = safeString(value).replace(/\D/g, "");
    if (digits.length === 14 && digits.startsWith("0")) digits = digits.slice(1);
    if (digits.length === 12) digits = "0" + digits;
    return digits.length === 13 ? digits : "";
}

function createTemplateIcons(
    icons,
    config
) {
    const wrapper = document.createElement("div");
    wrapper.className = "label-icons";

    // Координаты и размер из конструктора являются источником истины.
    // Не используем right/top: это особенно важно при печати, где старые
    // CSS-правила могли смещать блок относительно правого края.
    const iconGeometry = getElementGeometry(config, {
        x: 43,
        y: 18,
        width: 13,
        height: 27
    });
    const safeX = Math.max(0, Math.min(iconGeometry.x, LABEL_WIDTH_MM - iconGeometry.width));
    const safeY = Math.max(0, Math.min(iconGeometry.y, LABEL_HEIGHT_MM - iconGeometry.height));
    applyElementGeometry(wrapper, {
        ...iconGeometry,
        x: safeX,
        y: safeY,
        width: Math.min(iconGeometry.width, LABEL_WIDTH_MM),
        height: Math.min(iconGeometry.height, LABEL_HEIGHT_MM)
    }, { x: 43, y: 18, width: 13, height: 27 });

    applyVisibility(wrapper, config);

    wrapper.style.boxSizing = "border-box";
    wrapper.style.display =
        config && config.visible === false
            ? "none"
            : "grid";
    wrapper.style.gridTemplateColumns =
        "repeat(2, minmax(0, 1fr))";
    wrapper.style.gridTemplateRows =
        "repeat(4, minmax(0, 1fr))";
    wrapper.style.gridAutoFlow = "column";
    wrapper.style.gap = "1px";
    wrapper.style.alignItems = "center";
    wrapper.style.justifyItems = "center";
    wrapper.style.overflow = "hidden";

    const normalized = normalizeIcons(icons);

    normalized.slice(0, 8).forEach((icon, index) => {
        const image = document.createElement("img");
        image.className = "label-icon";
        image.src = icon.src;
        image.alt = icon.alt || "";
        image.style.display = "block";
        image.style.width = "100%";
        image.style.height = "100%";
        image.style.maxWidth = "100%";
        image.style.maxHeight = "100%";
        image.style.objectFit = "contain";

        // Первые четыре знака идут в правом столбце сверху вниз,
        // с пятого начинается левый столбец. Так слева остаётся
        // больше места для текста состава.
        image.style.gridColumn = index < 4 ? "2" : "1";
        image.style.gridRow = String((index % 4) + 1);

        wrapper.appendChild(image);
    });

    return wrapper;
}


function createTemplateBarcode(
    gtin,
    config
) {
    const barcode = document.createElement("div");
    barcode.className = "label-barcode";

    applyElementGeometry(barcode, config, {
        x: 36, y: 45, width: 20, height: 10
    });
    applyVisibility(barcode, config);
    barcode.style.display = config && config.visible === false ? "none" : "flex";
    barcode.style.alignItems = "center";
    barcode.style.justifyContent = "center";
    barcode.style.overflow = "hidden";
    barcode.style.background = "#fff";
    barcode.style.boxSizing = "border-box";
    barcode.style.minWidth = "0";
    barcode.style.minHeight = "0";
    barcode.style.maxWidth = "none";
    barcode.style.maxHeight = "none";

    const ean13 = normalizeEan13(gtin);
    if (!ean13) {
        const placeholder = document.createElement("div");
        placeholder.className = "label-barcode-placeholder";
        placeholder.textContent = "EAN-13: нет GTIN";
        barcode.appendChild(placeholder);
        return barcode;
    }

    const canvas = document.createElement("canvas");
    canvas.className = "label-barcode-canvas";
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    canvas.style.display = "block";
    canvas.style.objectFit = "fill";

    try {
        drawEan13(canvas, ean13, {
            moduleWidth: 3,
            barHeight: 70,
            textHeight: 18
        });
        canvas.style.width = "100%";
        canvas.style.height = "100%";
        barcode.appendChild(canvas);
    } catch (error) {
        console.error("Ошибка генерации EAN-13:", error);
        const fallback = document.createElement("div");
        fallback.className = "label-barcode-placeholder";
        fallback.textContent = ean13;
        barcode.appendChild(fallback);
    }

    return barcode;
}


/* =========================================================
   ПУБЛИЧНЫЙ ПРЕДПРОСМОТР ШАБЛОНА
   ========================================================= */

export function createLabelPreview(template, product = {}, organization = {}, options = {}) {
    const branding = getLabelBranding();
    const selectedIconSet = branding.iconSets.find(set => set.id === product.iconPresetId)
        || branding.iconSets.find(set => set.id === branding.defaultIconSetId);
    const icons = selectedIconSet?.icons?.length ? selectedIconSet.icons : getProductValue(product, "icons", []);
    const gtin = safeString(product.gtin || "04607106280624");
    return createLabelFromTemplate({
        markingCode: safeString(product.markingCode || "010" + gtin + "21PREVIEW123"),
        finalProductName: getProductName(product, "Наименование товара"),
        manufacturer: getManufacturerName(organization, product),
        logo: safeString(branding.logo || organization.logo || ""),
        composition: safeString(product.labelPrintComposition || product.composition || "пастеризованные сливки"),
        productionDate: safeString(product.productionDate || "28.09.26"),
        batchNumber: safeString(product.batchNumber || "28/1"),
        finalBoxNumber: safeString(product.boxNumber || "1"),
        netWeight: safeString(product.netWeight || "20 кг"),
        gtin,
        icons
    }, template, {
        previewMode: options.previewMode !== false
    });
}

/* =========================================================
   ПОСТРОЕНИЕ ЭТИКЕТКИ ПО КОНСТРУКТОРУ
   ========================================================= */

function createLabelFromTemplate(
    {
        markingCode,
        finalProductName,
        manufacturer,
        logo,
        composition,
        productionDate,
        batchNumber,
        finalBoxNumber,
        boxLabel = "Ящик №",
        netWeight,
        gtin,
        icons
    },
    template,
    options = {}
) {
    const label =
        document.createElement("div");

    label.className =
        "label label-template";

    label.dataset.boxNumber =
        finalBoxNumber;

    label.dataset.gtin =
        gtin;

    label.dataset.markingCode =
        markingCode;

    label.style.position =
        "relative";

    label.style.width =
        `${LABEL_WIDTH_MM}mm`;

    label.style.height =
        `${LABEL_HEIGHT_MM}mm`;

    label.style.minWidth =
        `${LABEL_WIDTH_MM}mm`;

    label.style.minHeight =
        `${LABEL_HEIGHT_MM}mm`;

    label.style.boxSizing =
        "border-box";

    label.style.overflow =
        "hidden";


    const previewMode = options.previewMode === true;

    // ВАЖНО: «Образец» не изменяем при редактировании «Шрифт, мм».
    // Его визуальный размер остаётся прежним (как в старой версии).
    const previewFont = (config, fallback) => {
        if (!previewMode || !config) return config;
        return { ...config, __previewFontSize: fallback };
    };

    /*
     * Получаем элементы конструктора.
     */

    const dmConfig =
        getTemplateElement(
            template,
            "datamatrix"
        );

    const productNameConfig =
        getTemplateElement(
            template,
            "productName"
        );

    const manufacturerConfig =
        getTemplateElement(
            template,
            "manufacturer"
        );

    const logoConfig =
        getTemplateElement(
            template,
            "logo"
        );

    const compositionConfig =
        getTemplateElement(
            template,
            "composition"
        );

    const productionDateConfig =
        getTemplateElement(
            template,
            "productionDate"
        );

    const batchNumberConfig =
        getTemplateElement(
            template,
            "batchNumber"
        );

    const boxNumberConfig =
        getTemplateElement(
            template,
            "boxNumber"
        );

    const netWeightConfig =
        getTemplateElement(
            template,
            "netWeight"
        );

    const barcodeConfig =
        getTemplateElement(
            template,
            "barcode"
        );

    const iconsConfig =
        getTemplateElement(
            template,
            "icons"
        );


    /*
     * Data Matrix.
     */

    label.appendChild(
        createTemplateDataMatrix(
            markingCode,
            dmConfig
        )
    );


    /*
     * Название товара.
     */

    label.appendChild(
        createTemplateTextElement(
            "label-product-name",
            finalProductName,
            previewFont(productNameConfig, 8),
            {
                x: 10,
                y: 2,
                width: 36,
                height: 8
            },
            previewMode
        )
    );


    /*
     * Производитель.
     */

    label.appendChild(
        createTemplateTextElement(
            "label-manufacturer",
            manufacturer
                ? `Производитель: ${manufacturer}`
                : "Производитель:",
            previewFont(manufacturerConfig, 7),
            {
                x: 2,
                y: 10,
                width: 52,
                height: 8
            },
            previewMode
        )
    );


    /*
     * Логотип.
     */

    label.appendChild(
        createTemplateImageElement(
            "label-logo",
            logo,
            "Логотип",
            logoConfig,
            {
                x: 45,
                y: 1,
                width: 11,
                height: 8
            }
        )
    );


    /*
     * Состав.
     * Префикс «Состав:» убран — выводится только сам текст состава.
     */

    label.appendChild(
        createTemplateTextElement(
            "label-composition",
            composition || "",
            previewFont(compositionConfig, 6),
            {
                x: 2,
                y: 18,
                width: 52,
                height: 10
            },
            previewMode
        )
    );


    /*
     * Нижняя таблица данных: 4 строки × 2 столбца = 8 ячеек.
     * В левом столбце только названия, в правом только значения.
     */
    const dataTable = document.createElement("div");
    dataTable.className = "label-data-print-table";

    // Геометрию берём из четырёх элементов конструктора, чтобы
    // сохранённый шаблон продолжал управлять положением блока.
    const dataTableConfig = getTemplateElement(template, "dataTable");
    const rowsConfig = [productionDateConfig, batchNumberConfig, boxNumberConfig, netWeightConfig];
    const visibleConfigs = rowsConfig.filter(c => c && c.visible !== false);
    let tableGeometry = dataTableConfig;
    if (!tableGeometry) {
        const tableX = visibleConfigs.length ? Math.min(...visibleConfigs.map(c => Number(c.x) || 0)) : 2;
        const tableY = visibleConfigs.length ? Math.min(...visibleConfigs.map(c => Number(c.y) || 0)) : 46;
        const tableRight = visibleConfigs.length ? Math.max(...visibleConfigs.map(c => (Number(c.x) || 0) + (Number(c.width) || 0))) : 38;
        const tableBottom = visibleConfigs.length ? Math.max(...visibleConfigs.map(c => (Number(c.y) || 0) + (Number(c.height) || 0))) : 66;
        tableGeometry = { x: tableX, y: tableY, width: Math.max(20, tableRight - tableX), height: Math.max(16, tableBottom - tableY), visible: visibleConfigs.length > 0 };
    }
    applyElementGeometry(dataTable, tableGeometry, { x: 2, y: 42, width: 36, height: 16 });
    dataTable.style.display = (dataTableConfig ? dataTableConfig.visible !== false : visibleConfigs.length > 0) ? "grid" : "none";
    dataTable.style.gridTemplateColumns = "1fr 1fr";
    dataTable.style.gridTemplateRows = "repeat(4, 1fr)";
    dataTable.style.boxSizing = "border-box";
    dataTable.style.border = "0.25mm solid #000";
    dataTable.style.background = "#fff";
    dataTable.style.color = "#000";
    dataTable.style.fontSize = "6px";
    dataTable.style.lineHeight = "1";
    dataTable.style.overflow = "hidden";

    const tableRows = [
        ["Дата выработки", productionDate],
        ["Партия №", batchNumber],
        [boxLabel || "Ящик №", finalBoxNumber],
        ["Масса нетто", netWeight]
    ];
    tableRows.forEach(([title, value]) => {
        const left = document.createElement("div");
        left.textContent = title;
        left.className = "label-data-print-cell label-data-print-label";
        const right = document.createElement("div");
        right.textContent = safeString(value);
        right.className = "label-data-print-cell label-data-print-value";
        dataTable.append(left, right);
    });
    label.appendChild(dataTable);


    /*
     * Штрихкод.
     */

    label.appendChild(
        createTemplateBarcode(
            gtin,
            barcodeConfig
        )
    );


    /*
     * Иконки.
     */

    label.appendChild(
        createTemplateIcons(
            icons,
            iconsConfig
        )
    );


    /*
     * Если в шаблоне есть неизвестные дополнительные
     * элементы, они намеренно не создаются.
     *
     * Это позволяет добавлять новые элементы позже
     * без поломки текущей версии.
     */

    return label;
}


/* =========================================================
   РАСЧЁТ КОРОБОВ
   ========================================================= */

export function getBoxNumber(
    index,
    labelsPerBox,
    boxStart = 1
) {
    const perBox =
        Math.max(
            1,
            Number(labelsPerBox) || 1
        );

    const start =
        Number(boxStart) || 1;

    return (
        start +
        Math.floor(
            index / perBox
        )
    );
}


/* =========================================================
   СОЗДАНИЕ ОДНОЙ ЭТИКЕТКИ
   ========================================================= */

export function createLabel(
    row,
    {
        productName = "",
        boxNumber = 1,
        labelNumber = 1,
        product = null,
        organization = null,
        productionDate = "",
        batchNumber = "",
        netWeight = "",
        addWeightInProductName = false,
        boxLabel = "Ящик №"
    } = {}
) {
    const currentRow =
        row || {};


    /*
     * Код маркировки.
     */

    const markingCode =
        safeString(
            currentRow.code ||
            currentRow.markingCode ||
            currentRow.mark_code ||
            ""
        );


    /*
     * Данные товара.
     */

    const finalProductName =
        getProductName(
            product,
            productName
        );

    const gtin =
        safeString(
            getProductValue(
                product,
                "gtin"
            ) ||
            currentRow.gtin ||
            ""
        );
    const shelfLife =
        safeString(
            getProductValue(
                product,
                "shelfLife"
            ) ||
            ""
        );

    const composition =
        safeString(
            getProductValue(product, "labelPrintComposition") ||
            getProductValue(product, "composition") ||
            ""
        );

    // Масса нетто (v0.5.63): приоритет — готовое значение из app.js
    // (ручное поле или автоопределение из наименования), затем справочник.
    const finalNetWeight =
        safeString(
            netWeight ||
            getProductValue(
                product,
                "netWeight"
            ) ||
            ""
        );

    // Оставляем только число: "20 кг" -> "20", "0,5 кг" -> "0,5"
const weightDigits =
    finalNetWeight.replace(/[^\d.,]/g, "");

const labelProductName =
    addWeightInProductName && weightDigits
        ? `${finalProductName}\n(${weightDigits})`
        : finalProductName;


    const branding = getLabelBranding();
    const productIconPresetId = safeString(getProductValue(product, "iconPresetId"));
    const selectedIconSet = branding.iconSets.find(set => set.id === productIconPresetId)
        || branding.iconSets.find(set => set.id === branding.defaultIconSetId);
    const icons = selectedIconSet?.icons?.length
        ? selectedIconSet.icons
        : getProductValue(product, "icons", []);


    /*
     * Данные организации.
     */

    const manufacturer =
        getManufacturerName(organization, product);

    const logo =
        safeString(
            branding.logo ||
            getOrganizationValue(
                organization,
                "logo"
            ) ||
            ""
        );


    /*
     * Дата выработки и Партия № (v0.5.63).
     *
     * Значения приходят ТОЛЬКО из полей раздела «Данные для этикетки».
     * Значения из CSV, Google Таблиц, GS1 и справочника товара
     * намеренно не используются. Пустое поле остаётся пустым.
     */

    const finalProductionDate =
        safeString(productionDate);

    const finalBatchNumber =
        safeString(batchNumber);


    /*
     * Номер короба.
     */

    const finalBoxNumber =
        safeString(
            boxNumber
        );


    /*
     * Загружаем шаблон.
     */

    const template =
        loadLabelTemplate();


    /*
     * Если конструктор имеет сохранённый шаблон,
     * строим этикетку непосредственно по нему.
     */

    if (
        hasUsableTemplate(
            template
        )
    ) {
        return createLabelFromTemplate(
            {
                markingCode,
                finalProductName: labelProductName,
                manufacturer,
                logo,
                composition,
                productionDate: finalProductionDate,
                batchNumber: finalBatchNumber,
                finalBoxNumber,
                boxLabel,
                netWeight: finalNetWeight,
                gtin,
                icons,
                shelfLife
            },
            template
        );
    }


    /*
     * =========================================================
     * СТАРАЯ ВЕРСИЯ ЭТИКЕТКИ
     * =========================================================
     *
     * Оставлена как fallback.
     *
     * Если шаблон не найден, приложение продолжает
     * работать по прежней схеме.
     */

    const iconsHtml =
        createIconsHtml(
            icons
        );


    const logoHtml =
        logo
            ? `
                <img
                    class="label-logo-image"
                    src="${escapeHtml(logo)}"
                    alt="Логотип"
                >
            `
            : "";


    const label =
        document.createElement("div");

    label.className =
        "label";

    label.dataset.boxNumber =
        finalBoxNumber;

    label.dataset.labelNumber =
        safeString(labelNumber);

    label.dataset.gtin =
        gtin;

    label.dataset.markingCode =
        markingCode;


    /*
     * ---------------------------------------------------------
     * ВЕРХНИЙ БЛОК
     * ---------------------------------------------------------
     */

    const header =
        document.createElement("div");

    header.className =
        "label-header";


    /*
     * DATA MATRIX
     */

    const dataMatrixWrap =
        document.createElement("div");

    dataMatrixWrap.className =
        "label-datamatrix-wrap";


    const dataMatrixCanvas =
        document.createElement("canvas");

    dataMatrixCanvas.className =
        "label-datamatrix";

    dataMatrixCanvas.setAttribute(
        "aria-label",
        "Код маркировки Data Matrix"
    );


    if (markingCode) {
        try {
            drawDataMatrix(
                dataMatrixCanvas,
                markingCode
            );
        } catch (error) {
            console.error(
                "Ошибка генерации Data Matrix:",
                error
            );

            dataMatrixWrap.innerHTML = `
                <div class="label-datamatrix-error">
                    Ошибка<br>
                    Data Matrix
                </div>
            `;
        }
    } else {
        dataMatrixWrap.innerHTML = `
            <div class="label-datamatrix-error">
                Нет кода
            </div>
        `;
    }


    if (
        !dataMatrixWrap.contains(
            dataMatrixCanvas
        )
    ) {
        dataMatrixWrap.appendChild(
            dataMatrixCanvas
        );
    }


    /*
     * Правая часть верхнего блока.
     */

    const headerRight =
        document.createElement("div");

    headerRight.className =
        "label-header-right";


    /*
     * Название товара.
     */

    const productNameElement =
        document.createElement("div");

    productNameElement.className =
        "label-product-name";

    productNameElement.textContent =
        labelProductName || finalProductName;

    productNameElement.style.whiteSpace =
        "pre-line";


    /*
     * Логотип.
     */

    const logoElement =
        document.createElement("div");

    logoElement.className =
        "label-logo";

    logoElement.innerHTML =
        logoHtml;


    headerRight.appendChild(
        productNameElement
    );

    headerRight.appendChild(
        logoElement
    );


    header.appendChild(
        dataMatrixWrap
    );

    header.appendChild(
        headerRight
    );


    /*
     * ---------------------------------------------------------
     * ПРОИЗВОДИТЕЛЬ
     * ---------------------------------------------------------
     */

    const manufacturerElement =
        document.createElement("div");

    manufacturerElement.className =
        "label-manufacturer";
    manufacturerElement.style.whiteSpace = "pre-wrap";
    manufacturerElement.style.overflowWrap = "anywhere";
    manufacturerElement.style.overflow = "visible";

    if (manufacturer) {
        manufacturerElement.innerHTML = `
            <strong>Производитель:</strong>
            ${escapeHtml(manufacturer)}
        `;
    } else {
        manufacturerElement.innerHTML = `
            <strong>Производитель:</strong>
        `;
    }


    /*
     * ---------------------------------------------------------
     * СОСТАВ
     * Префикс «Состав:» убран — выводится только сам текст.
     * ---------------------------------------------------------
     */

    const compositionElement =
        document.createElement("div");

    compositionElement.className =
        "label-composition";
    compositionElement.style.whiteSpace = "pre-line";

    compositionElement.textContent = composition;


    /*
     * ---------------------------------------------------------
     * ДОПОЛНИТЕЛЬНАЯ ИНФОРМАЦИЯ
     * ---------------------------------------------------------
     */

    const additionalInfo =
        document.createElement("div");

    additionalInfo.className =
        "label-additional-info";

    const additionalParts = [];


    if (shelfLife) {
        additionalParts.push(
            `Срок годности: ${shelfLife}`
        );
    }


    if (additionalParts.length) {
        additionalInfo.textContent =
            additionalParts.join(
                " • "
            );
    }


    /*
     * ---------------------------------------------------------
     * НИЖНИЙ БЛОК
     * ---------------------------------------------------------
     */

    const bottom =
        document.createElement("div");

    bottom.className =
        "label-bottom";


    const bottomInfo =
        document.createElement("div");

    bottomInfo.className =
        "label-bottom-info";


    /*
     * Дата выработки.
     */

    const productionDateElement =
        document.createElement("div");

    productionDateElement.className =
        "label-production-date";

    productionDateElement.innerHTML = `
        <strong>Дата выработки:</strong>
        ${escapeHtml(productionDate)}
    `;


    /*
     * Партия.
     */

    const batchElement =
        document.createElement("div");

    batchElement.className =
        "label-batch";

    batchElement.innerHTML = `
        <strong>Партия №:</strong>
        ${escapeHtml(batchNumber)}
    `;


    /*
     * Ящик.
     */

    const boxElement =
        document.createElement("div");

    boxElement.className =
        "label-box-number";

    boxElement.innerHTML = `
        <strong>${escapeHtml(boxLabel || "Ящик №")}:</strong>
        ${escapeHtml(finalBoxNumber)}
    `;


    /*
     * Масса нетто.
     */

    const weightElement =
        document.createElement("div");

    weightElement.className =
        "label-net-weight";

    weightElement.innerHTML = `
        <strong>Масса нетто:</strong>
        ${escapeHtml(netWeight)}
    `;


    bottomInfo.appendChild(
        productionDateElement
    );

    bottomInfo.appendChild(
        batchElement
    );

    bottomInfo.appendChild(
        boxElement
    );

    bottomInfo.appendChild(
        weightElement
    );


    /*
     * ---------------------------------------------------------
     * ШТРИХКОД
     * ---------------------------------------------------------
     */

    const barcodeElement =
        document.createElement("div");

    barcodeElement.className =
        "label-barcode";


    const barcodePlaceholder =
        document.createElement("div");

    barcodePlaceholder.className =
        "label-barcode-placeholder";


    if (gtin) {
        barcodePlaceholder.textContent =
            gtin;
    } else {
        barcodePlaceholder.textContent =
            "ШТРИХКОД";
    }


    barcodeElement.appendChild(
        barcodePlaceholder
    );


    bottom.appendChild(
        bottomInfo
    );

    bottom.appendChild(
        barcodeElement
    );


    /*
     * ---------------------------------------------------------
     * ИКОНКИ
     * ---------------------------------------------------------
     */

    const iconsElement =
        document.createElement("div");

    iconsElement.className =
        "label-icons";

    iconsElement.innerHTML =
        iconsHtml;


    /*
     * ---------------------------------------------------------
     * СБОРКА
     * ---------------------------------------------------------
     */

    label.appendChild(
        header
    );

    label.appendChild(
        manufacturerElement
    );

    label.appendChild(
        compositionElement
    );

    label.appendChild(
        additionalInfo
    );

    label.appendChild(
        bottom
    );

    label.appendChild(
        iconsElement
    );


    /*
     * Совместимость.
     */

    const compatibilityBox =
        document.createElement("div");

    compatibilityBox.className =
        "label-box";

    compatibilityBox.textContent =
        `Короб: ${finalBoxNumber} | Этикетка: ${labelNumber}`;

    label.appendChild(
        compatibilityBox
    );


    const compatibilityMeta =
        document.createElement("div");

    compatibilityMeta.className =
        "label-meta";

    compatibilityMeta.textContent =
        `GTIN: ${gtin}`;

    label.appendChild(
        compatibilityMeta
    );


    return label;
}


/* =========================================================
   ПОСТРОЕНИЕ МАССИВА ЭТИКЕТОК
   ========================================================= */

export function buildLabels(
    rows,
    {
        productName = "",
        product = null,
        organization = null,
        labelsPerBox = 1,
        boxStart = 1,
        productionDate = "",
        batchNumber = "",
        netWeight = "",
        addWeightInProductName = false,
        boxLabel = "Ящик №"
    } = {}
) {
    const list =
        Array.isArray(rows)
            ? rows
            : [];

    const perBox =
        Math.max(
            1,
            Number(labelsPerBox) || 1
        );

    const labels = [];


    list.forEach(
        (row, index) => {
            const boxNumber =
                getBoxNumber(
                    index,
                    perBox,
                    boxStart
                );

            const labelNumber =
                index + 1;

            const label =
                createLabel(
                    row,
                    {
                        productName,
                        boxNumber,
                        labelNumber,
                        product,
                        organization,
                        productionDate,
                        batchNumber,
                        netWeight,
                        addWeightInProductName,
                        boxLabel
                    }
                );

            labels.push(
                label
            );
        }
    );


    return labels;
}


/* =========================================================
   ОТОБРАЖЕНИЕ ЭТИКЕТОК НА ЭКРАНЕ
   ========================================================= */

export function renderLabels(
    container,
    labels
) {
    if (!container) {
        return;
    }

    container.innerHTML =
        "";

    const list =
        Array.isArray(labels)
            ? labels
            : [];

    list.forEach(
        label => {
            if (label) {
                container.appendChild(
                    label
                );
            }
        }
    );
}


/* =========================================================
   ПОДГОТОВКА ОБЛАСТИ ПЕЧАТИ
   ========================================================= */

export function preparePrintArea(
    labels
) {
    let printArea =
        document.getElementById(
            "printArea"
        );


    if (!printArea) {
        printArea =
            document.createElement(
                "div"
            );

        printArea.id =
            "printArea";

        document.body.appendChild(
            printArea
        );
    }


    printArea.innerHTML =
        "";


    const list =
        Array.isArray(labels)
            ? labels
            : [];


    list.forEach(
        label => {
            if (!label) {
                return;
            }


            const clone =
                label.cloneNode(
                    true
                );


            /*
             * cloneNode() не копирует содержимое canvas.
             *
             * Поэтому отдельно копируем Data Matrix.
             */

            const originalCanvases =
                label.querySelectorAll(
                    "canvas"
                );

            const clonedCanvases =
                clone.querySelectorAll(
                    "canvas"
                );


            originalCanvases.forEach(
                (
                    originalCanvas,
                    index
                ) => {
                    const clonedCanvas =
                        clonedCanvases[
                            index
                        ];

                    if (!clonedCanvas) {
                        return;
                    }


                    try {
                        const context =
                            clonedCanvas.getContext(
                                "2d"
                            );

                        context.clearRect(
                            0,
                            0,
                            clonedCanvas.width,
                            clonedCanvas.height
                        );

                        context.drawImage(
                            originalCanvas,
                            0,
                            0
                        );
                    } catch (error) {
                        console.warn(
                            "Не удалось скопировать canvas:",
                            error
                        );
                    }
                }
            );


            printArea.appendChild(
                clone
            );
        }
    );


    return printArea;
}


/* =========================================================
   ОЧИСТКА ОБЛАСТИ ПЕЧАТИ
   ========================================================= */

export function clearPrintArea() {
    const printArea =
        document.getElementById(
            "printArea"
        );

    if (printArea) {
        printArea.innerHTML =
            "";
    }
}


/* =========================================================
   ПЕЧАТЬ
   ========================================================= */

export function printLabels(
    labels
) {
    const printArea =
        preparePrintArea(
            labels
        );


    if (!printArea) {
        return;
    }


    /*
     * Даём браузеру время закончить
     * отрисовку Data Matrix.
     */

    setTimeout(
        () => {
            window.print();
        },
        100
    );
}


/* =========================================================
   АВТОМАТИЧЕСКАЯ ОЧИСТКА ПОСЛЕ ПЕЧАТИ
   ========================================================= */

if (
    !window.__markirovkaPrintCleanupBound
) {
    window.__markirovkaPrintCleanupBound =
        true;

    window.addEventListener(
        "afterprint",
        () => {
            clearPrintArea();
        }
    );
}


/* =========================================================
   КОНЕЦ labels.js
   ========================================================= */