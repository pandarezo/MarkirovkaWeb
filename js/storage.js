import { addComputerNamePrefix } from "./computer-name.js?v=700";
// ============================================================
// MarkirovkaWeb v0.1
// Локальное хранение данных
// ============================================================

const STORAGE_KEY = "MarkirovkaWeb_v0.1";


// ============================================================
// Получение элемента
// ============================================================

function getElement(id) {
    return document.getElementById(id);
}


// ============================================================
// Получение данных формы
// ============================================================

export function getFormData() {

    return {

        // ----------------------------------------------------
        // Организация
        // ----------------------------------------------------

        organization:
            getElement("organization")?.value || "",


        // ----------------------------------------------------
        // Дата операции
        // ----------------------------------------------------

        operationDate:
            getElement("operationDate")?.value || "",


        // ----------------------------------------------------
        // Выбранная номенклатура
        // ----------------------------------------------------

        productId:
            getElement("productId")?.value || "",

        productName:
            getElement("productName")?.value || "",

        gtin:
            getElement("gtin")?.value || "",


        // ----------------------------------------------------
        // Дополнительные реквизиты
        // ----------------------------------------------------

        tnved:
            getElement("tnved")?.value || "",

        shelfLife:
            getElement("shelfLife")?.value || "",

        declaration:
            getElement("declaration")?.value || "",

        declarationDate:
            getElement("declarationDate")?.value || "",


        // ----------------------------------------------------
        // Начальный номер ящика
        // ----------------------------------------------------

        labelBoxNumber:
            getElement("labelBoxNumber")?.value || "1"

    };

}


// ============================================================
// Установка данных в форму
// ============================================================

export function setFormData(data = {}) {

    const fields = [

        "organization",
        "operationDate",

        "productId",
        "productName",
        "gtin",

        "tnved",
        "shelfLife",
        "declaration",
        "declarationDate",

        "labelBoxNumber"

    ];


    for (const id of fields) {

        const element =
            getElement(id);


        if (!element) {
            continue;
        }


        if (
            data[id] !== undefined &&
            data[id] !== null
        ) {

            element.value =
                data[id];

        }

    }

}


// ============================================================
// Сохранение данных
// ============================================================

export function saveData(data = null) {

    data = data && typeof data === "object"
        ? data
        : getFormData();


    localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(
            data,
            null,
            2
        )
    );


    return data;

}


// ============================================================
// Загрузка данных
// ============================================================

export function loadData() {

    try {

        const raw =
            localStorage.getItem(
                STORAGE_KEY
            );


        if (!raw) {
            return null;
        }


        return JSON.parse(raw);

    }
    catch (error) {

        console.error(
            "Ошибка чтения локальных данных:",
            error
        );


        return null;

    }

}


// ============================================================
// Загрузка данных непосредственно в форму
// ============================================================

export function loadDataToForm() {

    const data =
        loadData();


    if (!data) {
        return null;
    }


    setFormData(data);


    return data;

}


// ============================================================
// Очистка сохранённых данных
// ============================================================

export function clearSavedData() {

    localStorage.removeItem(
        STORAGE_KEY
    );

}


// ============================================================
// Экспорт данных в JSON
// ============================================================

export async function exportData() {

    const data =
        getFormData();


    const json =
        JSON.stringify(
            data,
            null,
            2
        );


    const blob =
        new Blob(
            [json],
            {
                type:
                    "application/json;charset=utf-8"
            }
        );


    const url =
        URL.createObjectURL(blob);


    const link =
        document.createElement("a");


    link.href = url;

    link.download =
        await addComputerNamePrefix("MarkirovkaWeb_data.json");


    document.body.appendChild(link);

    link.click();

    link.remove();


    setTimeout(
        () => {
            URL.revokeObjectURL(url);
        },
        100
    );

}


// ============================================================
// Импорт JSON
// ============================================================

export function importData(file) {

    return new Promise(
        (resolve, reject) => {

            if (!file) {

                reject(
                    new Error(
                        "Файл не выбран"
                    )
                );

                return;
            }


            const reader =
                new FileReader();


            reader.onload =
                () => {

                    try {

                        const data =
                            JSON.parse(
                                reader.result
                            );


                        if (
                            !data ||
                            typeof data !== "object"
                        ) {

                            throw new Error(
                                "Некорректный формат JSON"
                            );

                        }


                        setFormData(data);


                        // Также сохраняем
                        // импортированные данные
                        // в localStorage.

                        localStorage.setItem(
                            STORAGE_KEY,
                            JSON.stringify(
                                data,
                                null,
                                2
                            )
                        );


                        resolve(data);

                    }
                    catch (error) {

                        reject(error);

                    }

                };


            reader.onerror =
                () => {

                    reject(
                        reader.error ||
                        new Error(
                            "Не удалось прочитать файл"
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