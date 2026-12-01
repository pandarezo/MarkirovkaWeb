// js/datamatrix.js
// Генерация Data Matrix из маркировочного кода
//
// Используется библиотека bwip-js, подключённая в index.html.
// В index.html должно быть:
// <script src="https://unpkg.com/bwip-js@4.6.0/dist/bwip-js-min.js"></script>

const DEFAULT_SCALE = 3;

/**
 * Генерирует Data Matrix на указанном canvas.
 *
 * @param {HTMLCanvasElement} canvas - Canvas для вывода кода
 * @param {string} code - Маркировочный код
 * @returns {HTMLCanvasElement}
 */
export function drawDataMatrix(canvas, code) {
    if (!canvas) {
        throw new Error("Canvas для Data Matrix не найден.");
    }

    if (!window.bwipjs) {
        throw new Error(
            "Библиотека bwip-js не загружена. Проверьте подключение bwip-js в index.html."
        );
    }

    const value = String(code ?? "").trim();

    if (!value) {
        throw new Error("Нельзя создать Data Matrix из пустого кода.");
    }

    try {
        window.bwipjs.toCanvas(canvas, {
            bcid: "datamatrix",

            // Передаём оригинальный маркировочный код.
            // Символ GS (ASCII 29) сохраняется.
            text: value,

            // Размер элементов Data Matrix.
            scale: DEFAULT_SCALE,

            // Не выводим текст под Data Matrix.
            includetext: false,

            // Без дополнительных полей внутри canvas.
            padding: 0,

            // Белый фон.
            backgroundcolor: "FFFFFF"
        });

        return canvas;
    } catch (error) {
        console.error("Ошибка генерации Data Matrix:", error);

        throw new Error(
            `Не удалось создать Data Matrix: ${error?.message || error}`
        );
    }
}

/**
 * Проверяет, доступна ли библиотека bwip-js.
 *
 * @returns {boolean}
 */
export function isDataMatrixReady() {
    return !!window.bwipjs;
}

/**
 * Проверяет маркировочный код перед генерацией.
 *
 * @param {string} code
 * @returns {boolean}
 */
export function isValidDataMatrixCode(code) {
    const value = String(code ?? "");

    if (!value) {
        return false;
    }

    // GS = ASCII 29.
    const GS = String.fromCharCode(29);

    // Для наших маркировочных кодов ожидаем наличие GS.
    return value.includes(GS);
}