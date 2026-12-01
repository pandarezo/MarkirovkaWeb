// ============================================================
// MarkirovkaWeb v0.1
// js/products.js
//
// Совместимость старого интерфейса с новым directory.js
// ============================================================

import {
    getAllOrganizations,
    getActiveOrganizations,
    getOrganizationById as directoryGetOrganizationById,

    getProductsByOrganization as directoryGetProductsByOrganization,
    getProductById as directoryGetProductById,
    getProductByGtin as directoryGetProductByGtin,
    searchProducts as directorySearchProducts,

    addProduct,
    updateProduct,
    deleteProduct
} from "./directory.js?v=700";


// ============================================================
// СЛУЖЕБНЫЕ
// ============================================================

function normalizeText(value) {
    return String(value ?? "")
        .toLowerCase()
        .replace(/ё/g, "е")
        .trim();
}


// ============================================================
// ОРГАНИЗАЦИИ
// ============================================================

export function getOrganizations() {

    return getActiveOrganizations();
}


export function getAllDirectoryOrganizations() {

    return getAllOrganizations();
}


export function getOrganizationById(id) {

    return directoryGetOrganizationById(id);
}


export function setOrganizationOptions(
    selectElement,
    selectedId = ""
) {

    if (!selectElement) {
        return;
    }

    const organizations =
        getActiveOrganizations();

    selectElement.innerHTML = "";

    const placeholder =
        document.createElement("option");

    placeholder.value = "";
    placeholder.textContent =
        "Выберите организацию";

    selectElement.appendChild(
        placeholder
    );

    organizations.forEach(
        organization => {

            const option =
                document.createElement(
                    "option"
                );

            option.value =
                organization.id;

            option.textContent =
                organization.name;

            if (
                organization.id ===
                selectedId
            ) {
                option.selected = true;
            }

            selectElement.appendChild(
                option
            );
        }
    );
}


// ============================================================
// ТОВАРЫ
// ============================================================

export function getProductsByOrganization(
    organizationId
) {

    return directoryGetProductsByOrganization(
        organizationId,
        {
            activeOnly: true
        }
    );
}


export function searchProducts(
    organizationId,
    query = ""
) {

    return directorySearchProducts(
        organizationId,
        query,
        {
            activeOnly: true
        }
    );
}


export function getProductById(
    organizationId,
    productId
) {

    const product =
        directoryGetProductById(
            productId
        );

    if (!product) {
        return null;
    }

    if (
        product.organizationId !==
        organizationId
    ) {
        return null;
    }

    if (
        product.status !== "active"
    ) {
        return null;
    }

    return product;
}


export function getProductByGtin(
    organizationId,
    gtin
) {

    const product =
        directoryGetProductByGtin(
            organizationId,
            gtin
        );

    if (!product) {
        return null;
    }

    if (
        product.status !== "active"
    ) {
        return null;
    }

    return product;
}


// ============================================================
// ПОИСК GTIN ПО ВСЕМ ОРГАНИЗАЦИЯМ
// ============================================================

export function findProductByGtinAcrossOrganizations(gtin) {

    const normalized = String(gtin ?? "")
        .replace(/\s/g, "")
        .replace(/-/g, "");

    if (!normalized) {
        return null;
    }

    const organizations = getActiveOrganizations();

    for (const organization of organizations) {
        const product = getProductByGtin(organization.id, normalized);
        if (product) {
            return {
                organization,
                product
            };
        }
    }

    return null;
}


// ============================================================
// ДАННЫЕ ТОВАРА
// ============================================================

export function setProductData(
    product
) {

    if (!product) {
        return null;
    }

    return {
        id: product.id || "",

        organizationId:
            product.organizationId || "",

        name:
            product.name || "",

        labelName:
            product.labelName || "",

        gtin:
            product.gtin || "",

        tnved:
            product.tnved || "",

        declaration:
            product.declaration || "",

        declarationDate:
            product.declarationDate || "",

        shelfLife:
            product.shelfLife || "",

        composition:
            product.composition || "",

        netWeight:
            product.netWeight || "",

        icons:
            Array.isArray(product.icons)
                ? [...product.icons]
                : []
    };
}


export function getProductName(
    product
) {
    return product?.name || "";
}


export function getGtin(
    product
) {
    return product?.gtin || "";
}


export function getTnved(
    product
) {
    return product?.tnved || "";
}


export function getDeclaration(
    product
) {
    return product?.declaration || "";
}


export function getDeclarationDate(
    product
) {
    return product?.declarationDate || "";
}


export function getShelfLife(
    product
) {
    return product?.shelfLife || "";
}


export function getComposition(
    product
) {
    return product?.composition || "";
}


export function getNetWeight(
    product
) {
    return product?.netWeight || "";
}


export function getIcons(
    product
) {

    return Array.isArray(
        product?.icons
    )
        ? [...product.icons]
        : [];
}


// ============================================================
// ПРОВЕРКИ
// ============================================================

export function validateGtin(
    gtin
) {

    return /^\d{8,14}$/.test(
        String(gtin ?? "").trim()
    );
}


export function validateProduct(
    product
) {

    if (!product) {
        return false;
    }

    if (!product.organizationId) {
        return false;
    }

    if (!product.name) {
        return false;
    }

    if (!validateGtin(product.gtin)) {
        return false;
    }

    return true;
}


// ============================================================
// АВТОПОДБОР ТОВАРА ПО CSV
// ============================================================

export function fillProductFromRows(
    rows,
    organizationId
) {

    if (
        !Array.isArray(rows) ||
        !organizationId
    ) {
        return null;
    }

    for (
        const row
        of rows
    ) {

        if (!row?.gtin) {
            continue;
        }

        const product =
            getProductByGtin(
                organizationId,
                row.gtin
            );

        if (product) {
            return product;
        }
    }

    return null;
}


// ============================================================
// ПУСТОЙ ТОВАР
// ============================================================

export function clearProductData() {

    return {
        id: "",

        organizationId: "",

        name: "",

        labelName: "",

        gtin: "",

        tnved: "",

        declaration: "",

        declarationDate: "",

        shelfLife: "",

        composition: "",

        netWeight: "",

        icons: []
    };
}


// ============================================================
// ЭКСПОРТ
// ============================================================

export function exportProductData(
    product
) {

    return setProductData(
        product
    );
}


// ============================================================
// ДОПОЛНИТЕЛЬНЫЙ API
// ============================================================

export {
    addProduct,
    updateProduct,
    deleteProduct
};