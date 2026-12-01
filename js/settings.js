import { addComputerNamePrefix } from "./computer-name.js?v=700";
import { getAllOrganizations, getAllProducts } from "./directory.js?v=700";

// Настройки MarkirovkaWeb. Все параметры хранятся локально в браузере.
const SETTINGS_KEY = "markirovkaweb_settings_v1";

const DEFAULTS = {
  googleAutoSyncOnStart: false,
  googleSyncOnlyLinked: true,
  allowEmptyGtin: true,
  gtinMinLength: 8,
  gtinMaxLength: 14,
  showInactiveProductsByDefault: false,
  rememberActiveTab: true,
  showProductCard: false,
  googleSyncCollapsed: false,
  directoryColumnVisibility: {},
  directoryColumnWidths: {},
  csvMonitorIntervalSec: 30,
  csvMonitorEnabled: true,
  csvMonitorDisplayCount: 7,
  confirmDeleteProducts: true,
  labelOverflow: "wrap",
  packagingLabelRules: [
    { googleValue: "масло", programValue: "Ящик №" },
    { googleValue: "Ведро", programValue: "Ведро №" },
    { googleValue: "Упаковка", programValue: "Упаковка №" },
    { googleValue: "Ящик", programValue: "Ящик №" }
  ],
  labelDefaultFontSize: 7,
  printProfile: {
    labelWidthMm: 58,
    labelHeightMm: 58,
    paddingTopMm: 2.2,
    paddingRightMm: 0.3,
    paddingBottomMm: 1.8,
    paddingLeftMm: 3.3,
    browserScalePercent: 100,
    orientation: "portrait",
    printerName: "",
    qr18PrinterName: ""
  },
  labelBranding: {
    logo: "",
    iconSets: [],
    defaultIconSetId: ""
  },
  backup: {
    enabled: false,
    time: "18:00",
    frequency: "daily",
    retentionDays: 30,
    lastRunAt: ""
  }
};

function normalizeBranding(value = {}) {
  const branding = value && typeof value === "object" ? value : {};
  const iconSets = Array.isArray(branding.iconSets)
    ? branding.iconSets.map((set, index) => ({
        id: String(set.id || `icons-${Date.now()}-${index}`),
        name: String(set.name || `Набор ${index + 1}`),
        icons: Array.isArray(set.icons) ? set.icons.map(icon => ({
          src: String(icon?.src || icon || ""),
          alt: String(icon?.alt || "")
        })).filter(icon => icon.src) : []
      }))
    : [];
  const iconBindings = Array.isArray(branding.iconBindings)
    ? branding.iconBindings.map(item => ({
        packagingName: String(item?.packagingName || "").trim(),
        iconSetId: String(item?.iconSetId || "").trim()
      })).filter(item => item.packagingName && item.iconSetId)
    : [];
  return {
    logo: String(branding.logo || ""),
    iconSets,
    iconBindings,
    defaultIconSetId: String(branding.defaultIconSetId || "")
  };
}

export function getIconSetIdForPackaging(packagingName = "") {
  const key = String(packagingName || "").trim().toLowerCase().replace(/ё/g, "е");
  if (!key) return "";
  const branding = getLabelBranding();
  const found = (branding.iconBindings || []).find(item => String(item.packagingName || "").trim().toLowerCase().replace(/ё/g, "е") === key);
  return found?.iconSetId || "";
}

export function getLabelBranding() {
  return normalizeBranding(getAppSettings().labelBranding);
}

export function saveLabelBranding(changes = {}) {
  const next = normalizeBranding({ ...getLabelBranding(), ...changes });
  saveAppSettings({ labelBranding: next });
  try { window.dispatchEvent(new CustomEvent("markirovka-label-branding-changed", { detail: next })); } catch {}
  return next;
}

export function getAppSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    const backup = { ...DEFAULTS.backup, ...(parsed.backup || {}) };
    const printProfile = { ...DEFAULTS.printProfile, ...(parsed.printProfile || {}) };
    return { ...DEFAULTS, ...parsed, labelBranding: normalizeBranding(parsed.labelBranding), backup, printProfile };
  } catch { return { ...DEFAULTS, backup: { ...DEFAULTS.backup } }; }
}

export function saveAppSettings(changes = {}) {
  const next = { ...getAppSettings(), ...changes };
  next.labelBranding = normalizeBranding(next.labelBranding);
  next.printProfile = { ...DEFAULTS.printProfile, ...(next.printProfile || {}) };
  next.backup = { ...DEFAULTS.backup, ...(next.backup || {}) };
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
  return next;
}

export function resetAppSettings() {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(DEFAULTS));
  return { ...DEFAULTS };
}

export function exportApplicationBackup() {
  const data = {};
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key) data[key] = localStorage.getItem(key);
  }
  data[SETTINGS_KEY] = JSON.stringify(getAppSettings());
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    localStorage: data
  };
}

export function importApplicationBackup(payload) {
  if (!payload || typeof payload !== "object" || !payload.localStorage) {
    throw new Error("Файл резервной копии имеет неверный формат.");
  }
  Object.entries(payload.localStorage).forEach(([key, value]) => {
    if (typeof value === "string") localStorage.setItem(key, value);
  });
  return getAppSettings();
}


// Полный переносимый профиль MarkirovkaWeb.
// В отличие от старой копии он дополнительно содержит серверную конфигурацию
// (папки CSV/резервных копий) и явное описание версии формата.
export async function exportTransferProfile() {
  let serverConfig = {};
  try {
    const response = await fetch("/api/transfer-server-config", { cache: "no-store" });
    if (response.ok) serverConfig = await response.json();
  } catch {}

  return {
    type: "MarkirovkaWebTransferProfile",
    formatVersion: 2,
    applicationVersion: "0.6.22",
    exportedAt: new Date().toISOString(),
    localStorage: exportApplicationBackup().localStorage,
    serverConfig,
    printProfile: getAppSettings().printProfile,
    includes: [
      "настройки программы",
      "организации и номенклатура",
      "составы продукции",
      "текущий шаблон конструктора",
      "именованные шаблоны конструктора",
      "логотип и наборы знаков упаковки",
      "выбранная организация и номенклатура конструктора",
      "сетка и привязка конструктора",
      "настройки печати",
      "настройки CSV и Google",
      "локальные данные и журнал"
    ]
  };
}

export async function importTransferProfile(payload) {
  if (!payload || typeof payload !== "object") {
    throw new Error("Файл профиля имеет неверный формат.");
  }

  const isNew = payload.type === "MarkirovkaWebTransferProfile" && Number(payload.formatVersion) >= 2;
  const localStorageData = payload.localStorage;
  if (!localStorageData || typeof localStorageData !== "object") {
    throw new Error("В профиле отсутствуют локальные данные программы.");
  }

  Object.entries(localStorageData).forEach(([key, value]) => {
    if (typeof value === "string") localStorage.setItem(key, value);
  });

  if (payload.printProfile && typeof payload.printProfile === "object") {
    saveAppSettings({ printProfile: { ...DEFAULTS.printProfile, ...payload.printProfile } });
  }

  if (payload.serverConfig && typeof payload.serverConfig === "object") {
    try {
      await fetch("/api/transfer-server-config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          csvFolder: payload.serverConfig.csvFolder || "",
          backupFolder: payload.serverConfig.backupFolder || ""
        })
      });
    } catch {}
  }

  return { settings: getAppSettings(), isNewProfile: isNew };
}

export { DEFAULTS as DEFAULT_APP_SETTINGS };



async function csvServerRequest(path, options = {}) {
  const response = await fetch(path, { cache: "no-store", ...options });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data?.error) throw new Error(data?.error || `Ошибка сервера: ${response.status}`);
  return data;
}

export async function chooseCsvMonitorFolder() {
  const result = await csvServerRequest("/api/select-folder?kind=csv", { method: "POST" });
  if (result.cancelled) return null;
  if (!result.permission) throw new Error("Выбранная папка недоступна.");
  return { name: result.name, path: result.path || "" };
}

export async function getCsvMonitorFolderStatus() {
  try {
    return await csvServerRequest("/api/folder-status?kind=csv");
  } catch {
    return { selected: false, name: "Папка не выбрана", folderName: "Папка не выбрана", permission: false, path: "" };
  }
}

export async function scanCsvMonitorFolder() {
  try {
    const result = await csvServerRequest("/api/csv-files");
    const organizations = getAllOrganizations();
    const products = getAllProducts();
    const organizationById = new Map(organizations.map(org => [String(org.id), String(org.name || "").trim()]));
    const organizationByGtin = new Map();
    const productByGtin = new Map();
    const normalize = value => String(value ?? "").replace(/^\uFEFF/, "").trim().replace(/[\s-]/g, "").replace(/^0+(?=\d)/, "");
    for (const product of products) {
      const key = normalize(product?.gtin);
      if (!key) continue;
      const organizationName = organizationById.get(String(product?.organizationId || "")) || "";
      if (organizationName && !organizationByGtin.has(key)) organizationByGtin.set(key, organizationName);
      const productName = String(product?.name || "").trim();
      if (productName && !productByGtin.has(key)) productByGtin.set(key, productName);
    }
    result.files = (result.files || []).map(file => ({
      ...file,
      productName: String(file.productName || "").trim() || productByGtin.get(normalize(file.gtin)) || "",
      organization: organizationByGtin.get(normalize(file.gtin)) || "",
      gtin: normalize(file.gtin)
    }));
    return result;
  } catch (error) {
    return { files: [], name: "Папка CSV", folderName: "Папка CSV", permission: false, error: error.message };
  }
}

export async function loadCsvMonitorFile(name, lastModified = 0, size = 0, fingerprint = "") {
  const params = new URLSearchParams({
    name: String(name || ""),
    lastModified: String(Number(lastModified) || 0),
    size: String(Number(size) || 0),
    fingerprint: String(fingerprint || "")
  });
  const response = await fetch(`/api/csv-file?${params.toString()}`, { cache: "no-store" });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data?.error || "Не удалось открыть CSV-файл.");
  }
  const blob = await response.blob();
  let actualName = String(name || "codes.csv");
  const encodedName = response.headers.get("X-CSV-File-Name");
  if (encodedName) {
    try { actualName = decodeURIComponent(encodedName); } catch { actualName = encodedName; }
  }
  const actualLastModified = Number(response.headers.get("X-CSV-Last-Modified")) || Number(lastModified) || Date.now();
  const actualFingerprint = response.headers.get("X-CSV-Fingerprint") || fingerprint || "";
  const file = new File([blob], actualName, { type: "text/csv", lastModified: actualLastModified });
  file.__csvFingerprint = actualFingerprint;
  return file;
}

export async function renameCsvMonitorFile(name, newName) {
  return await csvServerRequest("/api/rename-csv", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, newName })
  });
}

// ============================================================
// АВТОМАТИЧЕСКОЕ РЕЗЕРВНОЕ КОПИРОВАНИЕ
// Папка хранится на локальном сервере, поэтому доступ не теряется
// после перезапуска браузера/программы.
// ============================================================

async function backupServerRequest(path, options = {}) {
  const response = await fetch(path, { cache: "no-store", ...options });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data?.error) throw new Error(data?.error || `Ошибка сервера: ${response.status}`);
  return data;
}

export async function chooseBackupFolder() {
  const result = await backupServerRequest("/api/select-folder?kind=backup", { method: "POST" });
  if (result.cancelled) return null;
  if (!result.permission) throw new Error("Выбранная папка недоступна.");
  return { name: result.name, path: result.path || "" };
}

export async function getBackupFolderStatus() {
  try {
    return await backupServerRequest("/api/folder-status?kind=backup");
  } catch {
    return { selected: false, name: "Папка не выбрана", permission: false };
  }
}

function formatBackupTimestamp(date = new Date()) {
  const pad = n => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth()+1)}-${pad(date.getDate())}_${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(date.getSeconds())}`;
}

function backupIntervalMs(frequency) {
  return ({ hourly: 3600000, every6h: 21600000, every12h: 43200000, daily: 86400000, weekly: 604800000 })[frequency] || 86400000;
}

function isBackupDue(settings, now = new Date()) {
  const last = settings.backup?.lastRunAt ? Date.parse(settings.backup.lastRunAt) : 0;
  if (!last) return true;
  const interval = backupIntervalMs(settings.backup.frequency);
  if (now.getTime() - last < interval) return false;
  if (["daily", "weekly"].includes(settings.backup.frequency) && settings.backup.time) {
    const [h, m] = String(settings.backup.time).split(":").map(Number);
    if (Number.isFinite(h) && Number.isFinite(m)) {
      const scheduled = new Date(now);
      scheduled.setHours(h, m, 0, 0);
      if (now < scheduled) return false;
    }
  }
  return true;
}

export async function createAutomaticBackup({ force = false } = {}) {
  const settings = getAppSettings();
  if (!force && !settings.backup.enabled) return { skipped: true, reason: "disabled" };
  if (!force && !isBackupDue(settings)) return { skipped: true, reason: "not_due" };
  const status = await getBackupFolderStatus();
  if (!status.selected) return { skipped: true, reason: "no_folder" };
  if (!status.permission) return { skipped: true, reason: "permission" };

  const payload = await exportTransferProfile();
  const now = new Date();
  const fileName = await addComputerNamePrefix(`MarkirovkaWeb_backup_${formatBackupTimestamp(now)}_full-profile.json`);
  const result = await backupServerRequest("/api/save-backup", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ payload, fileName, retentionDays: settings.backup.retentionDays })
  });
  saveAppSettings({ backup: { ...settings.backup, lastRunAt: now.toISOString() } });
  return result;
}

