// Имя компьютера, на котором запущен локальный сервер MarkirovkaWeb.
let cachedComputerName = "";
export async function getComputerName() {
  if (cachedComputerName) return cachedComputerName;
  try {
    const response = await fetch(`/api/computer-name?_=${Date.now()}`, { cache: "no-store" });
    if (response.ok) {
      const data = await response.json();
      cachedComputerName = String(data.computerName || "").trim();
    }
  } catch (_) {}
  if (!cachedComputerName) cachedComputerName = "UNKNOWN-PC";
  return cachedComputerName.replace(/[\\/:*?"<>|\s]+/g, "_").replace(/^_+|_+$/g, "") || "UNKNOWN-PC";
}
export async function addComputerNamePrefix(filename) {
  const name = String(filename || "file");
  const dot = name.lastIndexOf(".");
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : "";
  const prefix = await getComputerName();
  return `${prefix}_${stem}${ext}`;
}
