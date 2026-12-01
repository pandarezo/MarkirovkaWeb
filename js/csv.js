// ============================================================
// MarkirovkaWeb v0.1
// js/csv.js
// Работа с CSV-файлами и кодами маркировки
// ============================================================

const GS = String.fromCharCode(29);


// ============================================================
// Очистка текста
// ============================================================

export function cleanText(value) {
    if (value === null || value === undefined) {
        return "";
    }

    return String(value)
        .replace(/^\uFEFF/, "")
        .replace(/\r/g, "")
        .trim();
}


// ============================================================
// Нормализация кода
// ============================================================

export function normalizeCode(value) {
    return String(value ?? "")
        .replace(/\r/g, "")
        .replace(/\n/g, "")
        .trim();
}


// ============================================================
// Отображение кода
// ============================================================

export function displayCode(value) {
    return normalizeCode(value)
        .replace(/\u001D/g, "␝");
}


// ============================================================
// Определение разделителя
// ============================================================

export function detectDelimiter(text) {
    const sample = String(text ?? "")
        .split(/\r?\n/)
        .slice(0, 10)
        .join("\n");

    const tabs = (
        sample.match(/\t/g) || []
    ).length;

    const semicolons = (
        sample.match(/;/g) || []
    ).length;

    const commas = (
        sample.match(/,/g) || []
    ).length;

    if (tabs >= semicolons && tabs >= commas) {
        return "\t";
    }

    if (semicolons >= commas) {
        return ";";
    }

    return ",";
}


// ============================================================
// Разбор одной строки CSV
// ============================================================

export function parseLine(line, delimiter = "\t") {
    const result = [];

    let current = "";
    let insideQuotes = false;

    const text = String(line ?? "");

    for (let i = 0; i < text.length; i++) {
        const char = text[i];

        if (char === '"') {
            if (
                insideQuotes &&
                text[i + 1] === '"'
            ) {
                current += '"';
                i++;
                continue;
            }

            insideQuotes = !insideQuotes;
            continue;
        }

        if (
            char === delimiter &&
            !insideQuotes
        ) {
            result.push(current);
            current = "";
            continue;
        }

        current += char;
    }

    result.push(current);

    return result.map((value) => {
        return value
            .replace(/^\uFEFF/, "")
            .trim();
    });
}


// ============================================================
// Проверка GTIN
// ============================================================

export function normalizeGtin(gtin) {
    return String(gtin ?? "")
        .replace(/\s/g, "")
        .replace(/-/g, "");
}

export function getGtinCheckDigit(gtinWithoutCheckDigit) {
    const value = normalizeGtin(gtinWithoutCheckDigit);
    if (!/^\d+$/.test(value) || ![7, 11, 12, 13].includes(value.length)) {
        return null;
    }

    let sum = 0;
    for (let index = value.length - 1, position = 0; index >= 0; index--, position++) {
        sum += Number(value[index]) * (position % 2 === 0 ? 3 : 1);
    }
    return (10 - (sum % 10)) % 10;
}

export function validateGtinDetailed(gtin) {
    const value = normalizeGtin(gtin);

    if (!value) {
        return { valid: false, error: "GTIN не указан", value };
    }
    if (!/^\d+$/.test(value)) {
        return { valid: false, error: "GTIN должен содержать только цифры", value };
    }
    if (![8, 12, 13, 14].includes(value.length)) {
        return {
            valid: false,
            error: "GTIN должен содержать 8, 12, 13 или 14 цифр",
            value
        };
    }

    const expected = getGtinCheckDigit(value.slice(0, -1));
    const actual = Number(value.at(-1));
    if (expected !== actual) {
        return {
            valid: false,
            error: `неверная контрольная цифра (ожидается ${expected})`,
            value,
            expectedCheckDigit: expected,
            actualCheckDigit: actual
        };
    }

    return {
        valid: true,
        error: "",
        value,
        expectedCheckDigit: expected,
        actualCheckDigit: actual
    };
}

export function validateGtin(gtin) {
    return validateGtinDetailed(gtin).valid;
}


// ============================================================
// Проверка кода маркировки
// ============================================================

export function validateCode(code) {
    const value = normalizeCode(code);

    if (!value) {
        return {
            valid: false,
            error: "Пустой код"
        };
    }

    if (!value.includes(GS)) {
        return {
            valid: false,
            error: "В коде отсутствует разделитель GS"
        };
    }

    if (value.length < 20) {
        return {
            valid: false,
            error: "Код слишком короткий"
        };
    }

    return {
        valid: true,
        error: ""
    };
}


// ============================================================
// Определение колонок
// ============================================================

function findColumn(headers, names) {
    const normalizedHeaders = headers.map(
        (header) => {
            return cleanText(header)
                .toLowerCase()
                .replace(/ё/g, "е");
        }
    );

    for (const name of names) {
        const normalizedName =
            name
                .toLowerCase()
                .replace(/ё/g, "е");

        const index =
            normalizedHeaders.indexOf(
                normalizedName
            );

        if (index !== -1) {
            return index;
        }
    }

    return -1;
}


// ============================================================
// Поиск наиболее вероятного кода маркировки
// ============================================================

function findCodeColumn(headers, rows) {
    const knownNames = [
        "код маркировки",
        "код",
        "код идентификации",
        "код маркировки товара",
        "markingcode",
        "marking_code",
        "code"
    ];

    const direct =
        findColumn(
            headers,
            knownNames
        );

    if (direct !== -1) {
        return direct;
    }

    // Если заголовок неизвестен,
    // ищем колонку, в которой встречается GS.
    const columnCount =
        Math.max(
            headers.length,
            ...rows.map(
                (row) => row.length
            )
        );

    for (
        let column = 0;
        column < columnCount;
        column++
    ) {
        let matches = 0;

        for (const row of rows) {
            const value =
                normalizeCode(
                    row[column]
                );

            if (
                value &&
                value.includes(GS)
            ) {
                matches++;
            }
        }

        if (matches > 0) {
            return column;
        }
    }

    return -1;
}


// ============================================================
// Разбор CSV
// ============================================================

export function parseCsv(text) {
    const source = String(text ?? "")
        .replace(/^\uFEFF/, "");

    if (!source.trim()) {
        return [];
    }

    const delimiter =
        detectDelimiter(source);

    const lines =
        source.split(/\r?\n/);

    const parsedLines = [];

    for (
        let i = 0;
        i < lines.length;
        i++
    ) {
        const line = lines[i];

        if (
            line === undefined ||
            line.trim() === ""
        ) {
            continue;
        }

        parsedLines.push({
            lineNumber: i + 1,
            values: parseLine(
                line,
                delimiter
            )
        });
    }

    if (!parsedLines.length) {
        return [];
    }

    // --------------------------------------------------------
    // Определяем, является ли первая строка заголовком
    // --------------------------------------------------------

    const firstValues =
        parsedLines[0].values;

    const firstText =
        firstValues
            .join(" ")
            .toLowerCase()
            .replace(/ё/g, "е");

    const looksLikeHeader =
        firstText.includes("код") ||
        firstText.includes("gtin") ||
        firstText.includes("наименование") ||
        firstText.includes("товар") ||
        firstText.includes("product") ||
        firstText.includes("marking");

    let headerValues = [];
    let dataLines = parsedLines;

    if (looksLikeHeader) {
        headerValues =
            parsedLines[0].values;

        dataLines =
            parsedLines.slice(1);
    }

    // --------------------------------------------------------
    // Если заголовка нет, создаём условные заголовки
    // --------------------------------------------------------

    if (!headerValues.length) {
        const columnCount =
            Math.max(
                ...dataLines.map(
                    (item) =>
                        item.values.length
                )
            );

        headerValues =
            Array.from(
                {
                    length: columnCount
                },
                (_, index) =>
                    `column_${index + 1}`
            );
    }

    const codeColumn =
        findCodeColumn(
            headerValues,
            dataLines.map(
                (item) =>
                    item.values
            )
        );

    // --------------------------------------------------------
    // Ищем GTIN
    // --------------------------------------------------------

    let gtinColumn =
        findColumn(
            headerValues,
            [
                "gtin",
                "GTIN",
                "gtin товара",
                "код gtin"
            ]
        );

    // --------------------------------------------------------
    // Ищем массу нетто
    // --------------------------------------------------------

    const netWeightColumn =
        findColumn(
            headerValues,
            [
                "масса нетто",
                "масса нетто, кг",
                "масса нетто (кг)",
                "масса нетто (г)",
                "нетто",
                "net weight",
                "netweight",
                "net_weight",
                "weight net",
                "вес нетто"
            ]
        );

    // Если отдельной колонки «Масса нетто» нет, допускаем
    // стандартные варианты «Масса» / «Вес», но только как
    // запасной вариант. Это не влияет на поиск GTIN.
    const fallbackWeightColumn = netWeightColumn === -1
        ? findColumn(
            headerValues,
            [
                "масса",
                "вес",
                "weight"
            ]
        )
        : -1;

    // --------------------------------------------------------
    // Ищем единицу массы, если CSV хранит число и единицу
    // в разных колонках.
    // --------------------------------------------------------

    const weightUnitColumn =
        findColumn(
            headerValues,
            [
                "единица массы",
                "ед. массы",
                "единица измерения массы",
                "unit",
                "weight unit"
            ]
        );

    // --------------------------------------------------------
    // Ищем наименование
    // --------------------------------------------------------

    let nameColumn =
        findColumn(
            headerValues,
            [
                "наименование",
                "наименование товара",
                "товар",
                "название",
                "название товара",
                "product",
                "product name"
            ]
        );

    // --------------------------------------------------------
    // Если заголовки неизвестны,
    // пытаемся определить GTIN по содержимому.
    // --------------------------------------------------------

    if (gtinColumn === -1) {
        const columnCount =
            Math.max(
                ...dataLines.map(
                    (item) =>
                        item.values.length
                )
            );

        for (
            let column = 0;
            column < columnCount;
            column++
        ) {
            let matches = 0;

            for (const item of dataLines) {
                const value =
                    cleanText(
                        item.values[column]
                    ).replace(/\s/g, "");

                if (
                    /^\d{8}$/.test(value) ||
                    /^\d{12}$/.test(value) ||
                    /^\d{13}$/.test(value) ||
                    /^\d{14}$/.test(value)
                ) {
                    matches++;
                }
            }

            if (matches > 0) {
                gtinColumn = column;
                break;
            }
        }
    }

    // --------------------------------------------------------
    // Если наименование неизвестно,
    // пытаемся взять текстовую колонку.
    // --------------------------------------------------------

    if (nameColumn === -1) {
        const columnCount =
            Math.max(
                ...dataLines.map(
                    (item) =>
                        item.values.length
                )
            );

        for (
            let column = 0;
            column < columnCount;
            column++
        ) {
            if (column === codeColumn) {
                continue;
            }

            if (column === gtinColumn) {
                continue;
            }

            let textMatches = 0;

            for (const item of dataLines) {
                const value =
                    cleanText(
                        item.values[column]
                    );

                if (
                    value &&
                    !/^\d+$/.test(value) &&
                    !value.includes(GS)
                ) {
                    textMatches++;
                }
            }

            if (textMatches > 0) {
                nameColumn = column;
                break;
            }
        }
    }

    // --------------------------------------------------------
    // Формируем итоговый массив строк
    // --------------------------------------------------------

    const result = [];

    for (const item of dataLines) {
        const values =
            item.values;

        if (!values.length) {
            continue;
        }

        let code = "";

        if (codeColumn !== -1) {
            code =
                normalizeCode(
                    values[codeColumn]
                );
        }

        // Если колонка кода не найдена,
        // ищем GS прямо в строке.
        if (!code) {
            for (const value of values) {
                const candidate =
                    normalizeCode(value);

                if (
                    candidate.includes(GS)
                ) {
                    code = candidate;
                    break;
                }
            }
        }

        // Пустые строки пропускаем.
        if (!code) {
            continue;
        }

        const gtin =
            gtinColumn !== -1
                ? cleanText(
                    values[gtinColumn]
                )
                : "";

        const name =
            nameColumn !== -1
                ? cleanText(
                    values[nameColumn]
                )
                : "";

        const weightColumn =
            netWeightColumn !== -1
                ? netWeightColumn
                : fallbackWeightColumn;

        let netWeight =
            weightColumn !== -1
                ? cleanText(values[weightColumn])
                : "";

        const weightUnit =
            weightUnitColumn !== -1
                ? cleanText(values[weightUnitColumn])
                : "";

        // Если в CSV число и единица идут отдельно — объединяем их.
        if (netWeight && weightUnit && !/[а-яa-z]/i.test(netWeight)) {
            netWeight = `${netWeight} ${weightUnit}`.trim();
        }

        const validation =
            validateCode(code);
        const normalizedGtin = normalizeGtin(gtin);
        const gtinValidation = normalizedGtin
            ? validateGtinDetailed(normalizedGtin)
            : { valid: true, error: "" };
        const errors = [];
        if (!validation.valid) errors.push(validation.error);
        if (normalizedGtin && !gtinValidation.valid) {
            errors.push(`GTIN: ${gtinValidation.error}`);
        }

        result.push({
            lineNumber:
                item.lineNumber,

            code,

            displayCode:
                displayCode(code),

            gtin: normalizedGtin,

            name,

            // Масса берётся непосредственно из CSV, а не угадывается
            // по названию товара. Это значение используется при создании
            // этикетки и отображается в поле «Масса нетто».
            netWeight,

            codeError:
                validation.valid
                    ? ""
                    : validation.error,

            gtinError:
                normalizedGtin && !gtinValidation.valid
                    ? gtinValidation.error
                    : "",

            error:
                errors.join("; "),

            valid:
                errors.length === 0
        });
    }

    return result;
}


// ============================================================
// Чтение CSV-файла
// ============================================================

export function readCsvFile(file) {
    return new Promise(
        (resolve, reject) => {
            if (!file) {
                reject(
                    new Error(
                        "CSV-файл не выбран."
                    )
                );

                return;
            }

            const reader =
                new FileReader();

            reader.onload = () => {
                try {
                    const text =
                        String(
                            reader.result ?? ""
                        );

                    const rows =
                        parseCsv(text);

                    // ВАЖНО:
                    // readCsvFile возвращает именно массив.
                    resolve(rows);

                } catch (error) {
                    reject(error);
                }
            };

            reader.onerror = () => {
                reject(
                    new Error(
                        "Не удалось прочитать CSV-файл."
                    )
                );
            };

            reader.readAsText(
                file,
                "UTF-8"
            );
        }
    );
}


// ============================================================
// Уникальные коды
// ============================================================

export function getUniqueCodes(rows) {
    if (!Array.isArray(rows)) {
        return [];
    }

    const map =
        new Map();

    for (const row of rows) {
        const code =
            normalizeCode(
                row?.code
            );

        if (!code) {
            continue;
        }

        if (!map.has(code)) {
            map.set(
                code,
                row
            );
        }
    }

    return Array.from(
        map.values()
    );
}


// ============================================================
// Количество дублей
// ============================================================

export function countDuplicates(rows) {
    if (!Array.isArray(rows)) {
        return 0;
    }

    const counts =
        new Map();

    for (const row of rows) {
        const code =
            normalizeCode(
                row?.code
            );

        if (!code) {
            continue;
        }

        counts.set(
            code,
            (counts.get(code) || 0) + 1
        );
    }

    let duplicates = 0;

    for (const count of counts.values()) {
        if (count > 1) {
            duplicates += count - 1;
        }
    }

    return duplicates;
}


// ============================================================
// Количество некорректных строк
// ============================================================

export function countInvalid(rows) {
    if (!Array.isArray(rows)) {
        return 0;
    }

    return rows.filter(
        (row) => {
            return (
                row?.valid === false ||
                Boolean(row?.error)
            );
        }
    ).length;
}


// ============================================================
// Проверка перед печатью
// ============================================================

export function validateRowsForPrinting(rows) {
    if (!Array.isArray(rows)) {
        return {
            valid: false,
            message:
                "Список кодов не является массивом."
        };
    }

    if (!rows.length) {
        return {
            valid: false,
            message:
                "Нет кодов для печати."
        };
    }

    const invalidRows =
        rows.filter(
            row => row?.valid === false || Boolean(row?.error)
        );
    const invalid =
        invalidRows.length;

    if (invalid > 0) {
        return {
            valid: false,
            message:
                `Найдено строк с ошибками: ${invalid}.`,
            invalidRows,
            codeInvalid: rows.filter(row => row?.codeError).length,
            gtinInvalid: rows.filter(row => row?.gtinError).length
        };
    }

    const duplicates =
        countDuplicates(rows);

    if (duplicates > 0) {
        return {
            valid: false,
            message:
                `Найдены дубли кодов: ${duplicates}.`,
            invalidRows: [],
            codeInvalid: 0,
            gtinInvalid: 0
        };
    }

    return {
        valid: true,
        message: "",
        invalidRows: [],
        codeInvalid: 0,
        gtinInvalid: 0
    };
}


// ============================================================
// Сводка CSV
// ============================================================

export function getCsvSummary(rows) {
    if (!Array.isArray(rows)) {
        return {
            total: 0,
            unique: 0,
            duplicates: 0,
            invalid: 0,
            valid: 0
        };
    }

    const total =
        rows.length;

    const unique =
        getUniqueCodes(rows).length;

    const duplicates =
        countDuplicates(rows);

    const invalid =
        countInvalid(rows);

    const valid =
        total - invalid;

    return {
        total,
        unique,
        duplicates,
        invalid,
        valid
    };
}


// ============================================================
// Экспорт
// ============================================================

export {
    GS
};