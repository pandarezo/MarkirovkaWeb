from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from urllib.parse import urlparse, parse_qs
from urllib.request import Request, urlopen
import json
import re
import subprocess
import sys
import threading
import time
import webbrowser

HOST = "127.0.0.1"
PORT = 8000
BASE_DIR = Path(__file__).resolve().parent
# Конфигурация папок хранится в профиле пользователя Windows, а не внутри
# папки конкретной версии проекта. Поэтому выбор папки CSV сохраняется
# при переходе GPT56 -> GPT57 -> GPT58 и т.д.
APP_CONFIG_DIR = Path.home() / "AppData" / "Local" / "MarkirovkaWeb"
APP_CONFIG_DIR.mkdir(parents=True, exist_ok=True)
CONFIG_FILE = APP_CONFIG_DIR / "server_config.json"
CONFIG_LOCK = threading.Lock()


def load_server_config():
    try:
        if CONFIG_FILE.exists():
            data = json.loads(CONFIG_FILE.read_text(encoding="utf-8"))
            return data if isinstance(data, dict) else {}
    except Exception:
        pass
    return {}


def save_server_config(data):
    tmp = CONFIG_FILE.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    tmp.replace(CONFIG_FILE)


def get_windows_downloads_folder():
    """Return the real Windows Downloads known-folder path.
    This also works when Downloads is redirected to OneDrive or another location.
    """
    if sys.platform != "win32":
        fallback = Path.home() / "Downloads"
        return fallback if fallback.exists() and fallback.is_dir() else None

    try:
        import ctypes
        from ctypes import wintypes

        # FOLDERID_Downloads
        # The GUID is passed as a real GUID structure, not a string.
        class GUID(ctypes.Structure):
            _fields_ = [
                ("Data1", wintypes.DWORD),
                ("Data2", wintypes.WORD),
                ("Data3", wintypes.WORD),
                ("Data4", wintypes.BYTE * 8),
            ]

        guid = GUID()
        guid.Data1 = 0x374DE290
        guid.Data2 = 0x123F
        guid.Data3 = 0x4565
        guid.Data4[:] = (0xAB, 0xC4, 0xD7, 0x7D, 0xBD, 0x1E, 0x34, 0x44)

        ppath = ctypes.c_wchar_p()
        shell32 = ctypes.windll.shell32
        ole32 = ctypes.windll.ole32
        hr = shell32.SHGetKnownFolderPath(ctypes.byref(guid), 0, None, ctypes.byref(ppath))
        if hr == 0 and ppath.value:
            path = Path(ppath.value)
            ole32.CoTaskMemFree(ppath)
            if path.exists() and path.is_dir():
                return path
            return path
    except Exception:
        pass

    # Fallbacks for unusual Windows configurations.
    candidates = [
        Path.home() / "Downloads",
        Path.home() / "OneDrive" / "Downloads",
    ]
    for path in candidates:
        if path.exists() and path.is_dir():
            return path
    return None


def _folder_is_accessible(path):
    """Проверяет не только существование папки, но и фактический доступ к ней."""
    try:
        path = Path(path)
        if not path.exists() or not path.is_dir():
            return False
        # Windows может вернуть exists()/is_dir() даже в ситуации, когда
        # текущий процесс уже не может читать содержимое папки.
        next(path.iterdir(), None)
        return True
    except (OSError, PermissionError):
        return False


def _save_default_csv_folder(downloads):
    try:
        with CONFIG_LOCK:
            config = load_server_config()
            config["csvFolder"] = str(downloads)
            save_server_config(config)
    except Exception:
        pass


def get_folder(kind):
    config = load_server_config()
    value = config.get(f"{kind}Folder", "")
    if value:
        stored = Path(value)
        if _folder_is_accessible(stored):
            return stored

        # Если сохранённый путь больше недоступен, для CSV автоматически
        # возвращаемся к системной папке «Загрузки». Это предотвращает
        # ситуацию «Папка CSV. Нет доступа» после обновления приложения.
        if kind == "csv":
            downloads = get_windows_downloads_folder()
            if downloads and _folder_is_accessible(downloads):
                _save_default_csv_folder(downloads)
                return downloads
        return stored

    # Для контроля CSV из Контур Маркировки папка по умолчанию —
    # реальная системная папка «Загрузки» текущего пользователя Windows.
    if kind == "csv":
        downloads = get_windows_downloads_folder()
        if downloads:
            try:
                if _folder_is_accessible(downloads):
                    _save_default_csv_folder(downloads)
            except Exception:
                pass
            return downloads
    return None


def set_folder(kind, path):
    with CONFIG_LOCK:
        config = load_server_config()
        config[f"{kind}Folder"] = str(path)
        save_server_config(config)


def choose_windows_folder():
    default_folder = get_windows_downloads_folder()
    code = """
import tkinter as tk
from tkinter import filedialog
import sys

initialdir = sys.argv[1] if len(sys.argv) > 1 else None
root = tk.Tk()
root.withdraw()
root.attributes('-topmost', True)
try:
    kwargs = {'title': 'Выберите папку'}
    if initialdir:
        kwargs['initialdir'] = initialdir
    path = filedialog.askdirectory(**kwargs)
    print(path or '')
finally:
    root.destroy()
"""
    args = [sys.executable, "-c", code]
    if default_folder:
        args.append(str(default_folder))
    result = subprocess.run(args, capture_output=True, text=True, encoding="utf-8", errors="replace")
    if result.returncode != 0:
        raise RuntimeError(result.stderr.strip() or "Не удалось открыть выбор папки Windows.")
    lines = [line.strip() for line in result.stdout.splitlines() if line.strip()]
    return Path(lines[-1]) if lines else None


def folder_status(kind):
    folder = get_folder(kind)
    if not folder:
        return {"selected": False, "permission": False, "name": "Папка не выбрана", "folderName": "Папка не выбрана", "path": ""}
    ok = _folder_is_accessible(folder)
    name = folder.name or str(folder)
    return {"selected": True, "permission": ok, "name": name, "folderName": name, "path": str(folder)}


def clean_csv_cell(value):
    if value is None:
        return ""
    return str(value).replace("\ufeff", "", 1).strip().strip('"').strip()


def parse_csv_line(line, delimiter):
    cells, cell, quoted, i = [], [], False, 0
    while i < len(line):
        ch = line[i]
        if ch == '"':
            if quoted and i + 1 < len(line) and line[i + 1] == '"':
                cell.append('"')
                i += 1
            else:
                quoted = not quoted
        elif ch == delimiter and not quoted:
            cells.append(''.join(cell).strip())
            cell = []
        else:
            cell.append(ch)
        i += 1
    cells.append(''.join(cell).strip())
    return cells


def detect_csv_delimiter(lines):
    sample = "\n".join(lines[:10])
    counts = {
        ";": sample.count(";"),
        "\t": sample.count("\t"),
        ",": sample.count(","),
    }
    return max(counts, key=counts.get) if max(counts.values()) else ","


def normalize_header(value):
    return re.sub(r"[\s_\-]+", " ", clean_csv_cell(value).lower().replace("ё", "е")).strip()


def normalize_gtin(value):
    gtin = clean_csv_cell(value).replace(" ", "").replace("-", "")
    m = re.search(r"(?:^|[^0-9])01(\d{14})(?:$|[^0-9])", gtin)
    if m:
        gtin = m.group(1)
    if not re.fullmatch(r"\d{8,14}", gtin):
        m = re.search(r"\d{8,14}", gtin)
        gtin = m.group(0) if m else ""
    return gtin.lstrip("0") or ("0" if gtin else "")


def _find_header_index(headers, patterns):
    for i, header in enumerate(headers):
        normalized = normalize_header(header)
        if any(re.search(pattern, normalized, re.I) for pattern in patterns):
            return i
    return -1


def _read_csv_text(file_path):
    raw = file_path.read_bytes()
    # Контур/Windows exports may be UTF-8 or legacy Windows-1251.
    for encoding in ("utf-8-sig", "utf-8", "cp1251"):
        try:
            return raw.decode(encoding)
        except UnicodeDecodeError:
            continue
    return raw.decode("utf-8", errors="replace")


def inspect_csv(file_path):
    """Extract display metadata from a downloaded CSV.

    The previous implementation only inspected the first physical line and
    therefore missed files with a service/info line before the actual header,
    and files where the product name was not included in the export.
    """
    product_name = ""
    gtin = ""
    try:
        text = _read_csv_text(file_path)
        lines = [line for line in text.splitlines() if line.strip()]
        if not lines:
            raise ValueError("Пустой CSV")

        delimiter = detect_csv_delimiter(lines)
        parsed = [parse_csv_line(line, delimiter) for line in lines[:500]]

        # Find the most likely header row anywhere near the beginning.
        header_index = -1
        best_score = -1
        for idx, row in enumerate(parsed[:30]):
            headers = [normalize_header(x) for x in row]
            score = 0
            if any(re.search(r"код\s*маркиров|код\s*идентиф|marking", h, re.I) for h in headers):
                score += 4
            if any(re.search(r"gtin|гтин|код\s*товара", h, re.I) for h in headers):
                score += 3
            if any(re.search(r"наимен|номенклат|продукт|товар|назван", h, re.I) for h in headers):
                score += 3
            if score > best_score:
                best_score = score
                header_index = idx

        headers = parsed[header_index] if header_index >= 0 and best_score > 0 else []
        data = parsed[header_index + 1:] if headers else parsed

        product_idx = _find_header_index(headers, [r"наимен", r"номенклат", r"продукт", r"товар", r"назван", r"product"])
        gtin_idx = _find_header_index(headers, [r"\bgtin\b", r"гтин", r"код\s*gtin", r"код\s*товара"])

        code_idx = _find_header_index(headers, [r"код\s*маркиров", r"код\s*идентиф", r"marking\s*code", r"markingcode"])

        # First data row is normally enough, but scan several rows because
        # exports can contain empty/service rows before the actual records.
        for cells in data[:50]:
            if product_idx >= 0 and product_idx < len(cells) and not product_name:
                value = clean_csv_cell(cells[product_idx])
                if value:
                    product_name = value
            if gtin_idx >= 0 and gtin_idx < len(cells) and not gtin:
                gtin = normalize_gtin(cells[gtin_idx])

            if not gtin:
                for cell in cells:
                    candidate = normalize_gtin(cell)
                    if candidate:
                        gtin = candidate
                        break

            if product_name and gtin:
                break

        # If headers did not expose a name column, look for a meaningful text
        # column while avoiding the marking-code/GTIN columns.
        if not product_name:
            for col in range(max((len(r) for r in data), default=0)):
                if col in {code_idx, gtin_idx}:
                    continue
                candidates = []
                for row in data[:50]:
                    if col >= len(row):
                        continue
                    value = clean_csv_cell(row[col])
                    if value and not value.isdigit() and not re.search(r"\x1d", value):
                        candidates.append(value)
                if candidates:
                    # Prefer longer descriptive text over short technical values.
                    candidates.sort(key=lambda x: (-len(x), x))
                    product_name = candidates[0]
                    break
    except Exception:
        pass

    stat = file_path.stat()
    return {
        "name": file_path.name,
        "size": stat.st_size,
        "lastModified": int(stat.st_mtime * 1000),
        "type": "text/csv",
        "productName": product_name,
        "gtin": gtin,
    }

def scan_csv_folder():
    """Return CSV files from the currently selected folder.

    Folder selection and folder status are handled separately: a folder can be
    selected successfully even when it is empty. Actual read errors are
    reported per file instead of turning the whole folder into "Нет доступа".
    """
    folder = get_folder("csv")
    if not folder:
        return {"selected": False, "permission": False, "name": "Папка не выбрана", "folderName": "Папка не выбрана", "path": "", "files": []}
    if not folder.exists() or not folder.is_dir():
        return {"selected": True, "permission": False, "name": folder.name or str(folder), "folderName": folder.name or str(folder), "path": str(folder), "files": [], "error": "Папка не существует или недоступна."}

    try:
        entries = list(folder.iterdir())
    except OSError as exc:
        return {"selected": True, "permission": False, "name": folder.name or str(folder), "folderName": folder.name or str(folder), "path": str(folder), "files": [], "error": str(exc)}

    files = []
    for path in entries:
        try:
            if not path.is_file() or path.suffix.lower() != ".csv":
                continue
            files.append(inspect_csv(path))
        except OSError:
            # A single locked/deleted CSV must not make the whole folder fail.
            continue
        except Exception:
            continue

    files.sort(key=lambda item: int(item.get("lastModified") or 0), reverse=True)
    return {
        "selected": True,
        "permission": True,
        "name": folder.name or str(folder),
        "folderName": folder.name or str(folder),
        "path": str(folder),
        "files": files,
    }


def safe_csv_path(name):
    folder = get_folder("csv")
    if not folder or not folder.exists():
        raise FileNotFoundError("Папка CSV не выбрана или недоступна.")
    name = Path(str(name)).name
    if not name.lower().endswith(".csv"):
        raise ValueError("Разрешены только CSV-файлы.")
    path = folder / name
    if not path.is_file():
        raise FileNotFoundError("CSV-файл не найден в выбранной папке.")
    return path


def safe_backup_name(name):
    name = Path(str(name)).name
    if not re.fullmatch(r"MarkirovkaWeb_backup_\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}(?:-\d+)?\.json", name, re.I):
        raise ValueError("Недопустимое имя файла резервной копии.")
    return name


def save_backup_on_server(payload, file_name, retention_days=30):
    folder = get_folder("backup")
    if not folder or not folder.exists() or not folder.is_dir():
        raise FileNotFoundError("Папка резервных копий не выбрана или недоступна.")
    name = safe_backup_name(file_name)
    target = folder / name
    target.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    cutoff = time.time() - max(1, int(retention_days or 30)) * 86400
    pattern = re.compile(r"^MarkirovkaWeb_backup_\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}(?:-\d+)?\.json$", re.I)
    for item in folder.iterdir():
        try:
            if item.is_file() and pattern.fullmatch(item.name) and item.stat().st_mtime < cutoff:
                item.unlink()
        except OSError:
            pass
    return {"saved": True, "fileName": name, "folderName": folder.name}


class Handler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
        self.send_header("Pragma", "no-cache")
        self.send_header("Expires", "0")
        super().end_headers()

    def send_json(self, data, status=200):
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def read_json(self):
        length = int(self.headers.get("Content-Length", "0"))
        raw = self.rfile.read(length) if length else b"{}"
        return json.loads(raw.decode("utf-8"))

    def do_GET(self):
        if self.path.startswith("/api/google-public"):
            self.handle_google_public()
            return
        if self.path.startswith("/api/folder-status"):
            kind = parse_qs(urlparse(self.path).query).get("kind", [""])[0]
            if kind not in {"csv", "backup"}:
                self.send_json({"error": "Неверный тип папки."}, 400)
            else:
                self.send_json(folder_status(kind))
            return
        if self.path == "/api/csv-files":
            self.send_json(scan_csv_folder())
            return
        if self.path.startswith("/api/csv-file"):
            try:
                name = parse_qs(urlparse(self.path).query).get("name", [""])[0]
                path = safe_csv_path(name)
                data = path.read_bytes()
                self.send_response(200)
                self.send_header("Content-Type", "text/csv; charset=utf-8")
                self.send_header("Content-Disposition", f'inline; filename="{path.name}"')
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)
            except Exception as exc:
                self.send_json({"error": str(exc)}, 404)
            return
        return super().do_GET()

    def do_POST(self):
        if self.path.startswith("/api/select-folder"):
            kind = parse_qs(urlparse(self.path).query).get("kind", [""])[0]
            if kind not in {"csv", "backup"}:
                self.send_json({"error": "Неверный тип папки."}, 400)
                return
            try:
                folder = choose_windows_folder()
                if not folder:
                    self.send_json({"cancelled": True})
                    return
                if not folder.exists() or not folder.is_dir():
                    raise RuntimeError("Выбрана недоступная папка.")
                set_folder(kind, folder)
                status = folder_status(kind)
                if not status.get("selected"):
                    raise RuntimeError("Выбранная папка не сохранилась.")
                self.send_json(status)
            except Exception as exc:
                self.send_json({"error": str(exc)}, 500)
            return
        if self.path == "/api/save-backup":
            try:
                data = self.read_json()
                result = save_backup_on_server(data.get("payload"), data.get("fileName", ""), data.get("retentionDays", 30))
                self.send_json(result)
            except Exception as exc:
                self.send_json({"error": str(exc)}, 500)
            return
        self.send_error(404)

    def handle_google_public(self):
        try:
            parsed = urlparse(self.path)
            target = parse_qs(parsed.query).get("url", [""])[0]
            target_parsed = urlparse(target)
            allowed_hosts = {"docs.google.com", "sheets.googleapis.com"}
            if target_parsed.scheme != "https" or target_parsed.hostname not in allowed_hosts:
                self.send_error(400, "Only Google Sheets URLs are allowed")
                return
            req = Request(target, headers={"User-Agent": "MarkirovkaWeb/0.5-GPT58"})
            with urlopen(req, timeout=30) as response:
                data = response.read()
                content_type = response.headers.get("Content-Type", "text/plain; charset=utf-8")
            self.send_response(200)
            self.send_header("Content-Type", content_type)
            self.send_header("Cache-Control", "no-store")
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
        except Exception as exc:
            body = str(exc).encode("utf-8", "replace")
            self.send_response(502)
            self.send_header("Content-Type", "text/plain; charset=utf-8")
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(BASE_DIR), **kwargs)


def open_browser():
    time.sleep(1)
    webbrowser.open(f"http://{HOST}:{PORT}/")


if __name__ == "__main__":
    url = f"http://{HOST}:{PORT}/"
    print("==========================================")
    print("       MarkirovkaWeb v0.5 GPT61")
    print("==========================================")
    print()
    print(f"Сервер запущен: {url}")
    print("Открытие браузера...")
    print()
    print("Для остановки сервера нажмите Ctrl+C")
    print()
    threading.Thread(target=open_browser, daemon=True).start()
    server = ThreadingHTTPServer((HOST, PORT), Handler)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nСервер остановлен.")
    finally:
        server.server_close()
