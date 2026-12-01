from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from urllib.parse import urlparse, parse_qs, quote
from urllib.request import Request, urlopen
import json
import hashlib
import re
import socket
import subprocess
import sys
import threading
import time
import webbrowser

HOST = "127.0.0.1"
PORT = 8000
BASE_DIR = Path(__file__).resolve().parent
VERSION_FILE = BASE_DIR / "version.json"


def load_app_version():
    try:
        data = json.loads(VERSION_FILE.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


APP_VERSION_DATA = load_app_version()
APP_VERSION = str(APP_VERSION_DATA.get("version", "unknown"))
APP_NAME = str(APP_VERSION_DATA.get("name", "MarkirovkaWeb"))


# ============================================================
# Локальный ECC200 Data Matrix
# ============================================================
try:
    from vendor.ecc200datamatrix import ECC200DataMatrix
except Exception:
    ECC200DataMatrix = None


def generate_datamatrix_matrix(value):
    if ECC200DataMatrix is None:
        raise RuntimeError("Встроенный генератор Data Matrix недоступен.")

    text = str(value or "")
    if not text:
        raise ValueError("Пустой код маркировки.")

    encoder = ECC200DataMatrix(text)
    encoder.validate()
    if not getattr(encoder, "valid", 0):
        raise ValueError("Код содержит неподдерживаемые символы.")

    matrix = encoder.encode()
    if not matrix or not isinstance(matrix, list):
        raise RuntimeError("Не удалось построить матрицу Data Matrix.")

    return {
        "size": len(matrix),
        "matrix": [[1 if cell else 0 for cell in row] for row in matrix]
    }


def get_transfer_server_config():
    config = load_server_config()
    return {
        "csvFolder": str(config.get("csvFolder", "") or ""),
        "backupFolder": str(config.get("backupFolder", "") or ""),
    }


def set_transfer_server_config(value):
    value = value if isinstance(value, dict) else {}
    with CONFIG_LOCK:
        config = load_server_config()
        for key in ("csvFolder", "backupFolder"):
            path = value.get(key)
            if path:
                config[key] = str(path)
        save_server_config(config)
    return get_transfer_server_config()


# ============================================================
# Конфигурация
# ============================================================
# Конфигурация папок хранится в профиле пользователя Windows,
# а не внутри папки конкретной версии проекта.
# Поэтому выбор папки CSV сохраняется при переходе
# GPT56 -> GPT57 -> GPT58 и т.д.
# ============================================================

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

    tmp.write_text(
        json.dumps(data, ensure_ascii=False, indent=2),
        encoding="utf-8"
    )

    tmp.replace(CONFIG_FILE)


# ============================================================
# Папка Downloads
# ============================================================

def get_windows_downloads_folder():
    """Return the real Windows Downloads known-folder path.

    This also works when Downloads is redirected to OneDrive
    or another location.
    """

    if sys.platform != "win32":
        fallback = Path.home() / "Downloads"

        return (
            fallback
            if fallback.exists() and fallback.is_dir()
            else None
        )

    try:
        import ctypes
        from ctypes import wintypes

        # FOLDERID_Downloads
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
        guid.Data4[:] = (
            0xAB,
            0xC4,
            0xD7,
            0x7D,
            0xBD,
            0x1E,
            0x34,
            0x44,
        )

        ppath = ctypes.c_wchar_p()

        shell32 = ctypes.windll.shell32
        ole32 = ctypes.windll.ole32

        hr = shell32.SHGetKnownFolderPath(
            ctypes.byref(guid),
            0,
            None,
            ctypes.byref(ppath)
        )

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


# ============================================================
# Проверка доступа к папке
# ============================================================

def _folder_is_accessible(path):
    """Проверяет не только существование папки,
    но и фактический доступ к ней.
    """

    try:
        path = Path(path)

        if not path.exists() or not path.is_dir():
            return False

        # Windows может вернуть exists()/is_dir() даже в ситуации,
        # когда текущий процесс уже не может читать содержимое папки.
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


# ============================================================
# Получение / установка папки
# ============================================================

def get_folder(kind):
    config = load_server_config()

    value = config.get(f"{kind}Folder", "")

    if value:
        stored = Path(value)

        if _folder_is_accessible(stored):
            return stored

        # Если сохранённый путь больше недоступен,
        # для CSV автоматически возвращаемся к Downloads.
        if kind == "csv":
            downloads = get_windows_downloads_folder()

            if downloads and _folder_is_accessible(downloads):
                _save_default_csv_folder(downloads)
                return downloads

        return stored

    # Для CSV по умолчанию используется системная папка Downloads.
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


# ============================================================
# Выбор папки Windows
# ============================================================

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
    kwargs = {
        'title': 'Выберите папку'
    }

    if initialdir:
        kwargs['initialdir'] = initialdir

    path = filedialog.askdirectory(**kwargs)

    print(path or '')

finally:
    root.destroy()
"""

    args = [
        sys.executable,
        "-c",
        code
    ]

    if default_folder:
        args.append(str(default_folder))

    result = subprocess.run(
        args,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace"
    )

    if result.returncode != 0:
        raise RuntimeError(
            result.stderr.strip()
            or "Не удалось открыть выбор папки Windows."
        )

    lines = [
        line.strip()
        for line in result.stdout.splitlines()
        if line.strip()
    ]

    return Path(lines[-1]) if lines else None


# ============================================================
# Статус папки
# ============================================================

def folder_status(kind):
    folder = get_folder(kind)

    if not folder:
        return {
            "selected": False,
            "permission": False,
            "name": "Папка не выбрана",
            "folderName": "Папка не выбрана",
            "path": ""
        }

    ok = _folder_is_accessible(folder)

    name = folder.name or str(folder)

    return {
        "selected": True,
        "permission": ok,
        "name": name,
        "folderName": name,
        "path": str(folder)
    }


# ============================================================
# CSV
# ============================================================

def clean_csv_cell(value):
    if value is None:
        return ""

    return (
        str(value)
        .replace("\ufeff", "", 1)
        .strip()
        .strip('"')
        .strip()
    )


def parse_csv_line(line, delimiter):
    cells = []
    cell = []
    quoted = False
    i = 0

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

    return (
        max(counts, key=counts.get)
        if max(counts.values())
        else ","
    )


def normalize_header(value):
    return re.sub(
        r"[\s_\-]+",
        " ",
        clean_csv_cell(value).lower().replace("ё", "е")
    ).strip()


def normalize_gtin(value):
    gtin = (
        clean_csv_cell(value)
        .replace(" ", "")
        .replace("-", "")
    )

    m = re.search(
        r"(?:^|[^0-9])01(\d{14})(?:$|[^0-9])",
        gtin
    )

    if m:
        gtin = m.group(1)

    if not re.fullmatch(r"\d{8,14}", gtin):
        m = re.search(r"\d{8,14}", gtin)

        gtin = (
            m.group(0)
            if m
            else ""
        )

    return gtin.lstrip("0") or ("0" if gtin else "")


def _find_header_index(headers, patterns):
    for i, header in enumerate(headers):
        normalized = normalize_header(header)

        if any(
            re.search(pattern, normalized, re.I)
            for pattern in patterns
        ):
            return i

    return -1


def _read_csv_text(file_path):
    raw = file_path.read_bytes()

    # Контур/Windows exports may be UTF-8 or legacy Windows-1251.
    for encoding in (
        "utf-8-sig",
        "utf-8",
        "cp1251"
    ):
        try:
            return raw.decode(encoding)

        except UnicodeDecodeError:
            continue

    return raw.decode(
        "utf-8",
        errors="replace"
    )


def inspect_csv(file_path):
    """Extract display metadata from a downloaded CSV."""

    product_name = ""
    gtin = ""
    labels_count = 0

    try:
        text = _read_csv_text(file_path)

        # str.splitlines() считает ASCII 29 (GS внутри DataMatrix)
        # разделителем строк, хотя в CSV это часть кода маркировки.
        lines = [
            line
            for line in re.split(r"\r\n|\n|\r", text)
            if line.strip()
        ]

        if not lines:
            raise ValueError("Пустой CSV")

        delimiter = detect_csv_delimiter(lines)

        parsed = [
            parse_csv_line(line, delimiter)
            for line in lines[:500]
        ]

        # Find the most likely header row.
        header_index = -1
        best_score = -1

        for idx, row in enumerate(parsed[:30]):
            headers = [
                normalize_header(x)
                for x in row
            ]

            score = 0

            if any(
                re.search(
                    r"код\s*маркиров|код\s*идентиф|marking",
                    h,
                    re.I
                )
                for h in headers
            ):
                score += 4

            if any(
                re.search(
                    r"gtin|гтин|код\s*товара",
                    h,
                    re.I
                )
                for h in headers
            ):
                score += 3

            if any(
                re.search(
                    r"наимен|номенклат|продукт|товар|назван",
                    h,
                    re.I
                )
                for h in headers
            ):
                score += 3

            if score > best_score:
                best_score = score
                header_index = idx

        headers = (
            parsed[header_index]
            if header_index >= 0 and best_score > 0
            else []
        )

        data = (
            parsed[header_index + 1:]
            if headers
            else parsed
        )
        # Количество этикеток — количество строк данных CSV (одна строка = один код).
        # Считаем по полному файлу, а не только по первым строкам для определения товара.
        labels_count = max(0, len(lines) - (header_index + 1 if headers else 0))

        product_idx = _find_header_index(
            headers,
            [
                r"наимен",
                r"номенклат",
                r"продукт",
                r"товар",
                r"назван",
                r"product"
            ]
        )

        # Контур может выгружать CSV без заголовков в формате:
        # DataMatrix<TAB>GTIN<TAB>Наименование. В первом поле внутри
        # DataMatrix есть GS (ASCII 29), поэтому нельзя считать его товаром.
        if not headers and delimiter == "\t" and data and len(data[0]) >= 3:
            for cells in data[:50]:
                if len(cells) < 3:
                    continue
                candidate_gtin = normalize_gtin(cells[1])
                candidate_name = clean_csv_cell(cells[2])
                if candidate_gtin and candidate_name and not re.search(r"\x1d", candidate_name):
                    gtin = candidate_gtin
                    product_name = candidate_name
                    break

        gtin_idx = _find_header_index(
            headers,
            [
                r"\bgtin\b",
                r"гтин",
                r"код\s*gtin",
                r"код\s*товара"
            ]
        )

        code_idx = _find_header_index(
            headers,
            [
                r"код\s*маркиров",
                r"код\s*идентиф",
                r"marking\s*code",
                r"markingcode"
            ]
        )

        # Scan several rows.
        for cells in data[:50]:

            if (
                product_idx >= 0
                and product_idx < len(cells)
                and not product_name
            ):
                value = clean_csv_cell(
                    cells[product_idx]
                )

                if value:
                    product_name = value

            if (
                gtin_idx >= 0
                and gtin_idx < len(cells)
                and not gtin
            ):
                gtin = normalize_gtin(
                    cells[gtin_idx]
                )

            if not gtin:
                for cell in cells:
                    candidate = normalize_gtin(cell)

                    if candidate:
                        gtin = candidate
                        break

            if product_name and gtin:
                break

        # If no name column was detected,
        # look for meaningful text.
        if not product_name:

            for col in range(
                max(
                    (len(r) for r in data),
                    default=0
                )
            ):

                if col in {
                    code_idx,
                    gtin_idx
                }:
                    continue

                candidates = []

                for row in data[:50]:

                    if col >= len(row):
                        continue

                    value = clean_csv_cell(
                        row[col]
                    )

                    if (
                        value
                        and not value.isdigit()
                        and not re.search(
                            r"\x1d",
                            value
                        )
                    ):
                        candidates.append(value)

                if candidates:

                    candidates.sort(
                        key=lambda x: (
                            -len(x),
                            x
                        )
                    )

                    product_name = candidates[0]
                    break

    except Exception:
        pass

    stat = file_path.stat()

    # Стабильный идентификатор содержимого не меняется при переименовании,
    # а также при изменении времени файла файловой системой.
    try:
        content_hash = hashlib.sha256(file_path.read_bytes()).hexdigest()
    except OSError:
        content_hash = ""

    return {
        "name": file_path.name,
        "size": stat.st_size,
        "lastModified": int(
            stat.st_mtime * 1000
        ),
        "fingerprint": content_hash,
        "type": "text/csv",
        "productName": product_name,
        "gtin": gtin,
        "labelsCount": labels_count,
    }


# ============================================================
# Сканирование CSV
# ============================================================

def scan_csv_folder():
    folder = get_folder("csv")

    if not folder:
        return {
            "selected": False,
            "permission": False,
            "name": "Папка не выбрана",
            "folderName": "Папка не выбрана",
            "path": "",
            "files": []
        }

    if not folder.exists() or not folder.is_dir():
        return {
            "selected": True,
            "permission": False,
            "name": folder.name or str(folder),
            "folderName": folder.name or str(folder),
            "path": str(folder),
            "files": [],
            "error": "Папка не существует или недоступна."
        }

    try:
        entries = list(folder.iterdir())

    except OSError as exc:
        return {
            "selected": True,
            "permission": False,
            "name": folder.name or str(folder),
            "folderName": folder.name or str(folder),
            "path": str(folder),
            "files": [],
            "error": str(exc)
        }

    files = []

    for path in entries:
        try:
            if (
                not path.is_file()
                or path.suffix.lower() != ".csv"
            ):
                continue

            files.append(
                inspect_csv(path)
            )

        except OSError:
            continue

        except Exception:
            continue

    files.sort(
        key=lambda item: int(
            item.get("lastModified") or 0
        ),
        reverse=True
    )

    return {
        "selected": True,
        "permission": True,
        "name": folder.name or str(folder),
        "folderName": folder.name or str(folder),
        "path": str(folder),
        "files": files,
    }


# ============================================================
# Безопасные пути
# ============================================================

def safe_csv_path(name, expected_size=0, expected_last_modified=0, expected_fingerprint=""):
    """Resolve a CSV by name, or by its unchanged file identity after rename.

    A browser list row can briefly retain the previous filename after the file
    has been renamed. Size + mtime allow us to find that same file safely.
    """
    folder = get_folder("csv")

    if not folder or not folder.exists():
        raise FileNotFoundError(
            "Папка CSV не выбрана или недоступна."
        )

    name = Path(str(name)).name

    if not name.lower().endswith(".csv"):
        raise ValueError(
            "Разрешены только CSV-файлы."
        )

    path = folder / name

    if path.is_file():
        return path

    try:
        expected_size = int(expected_size or 0)
        expected_last_modified = int(expected_last_modified or 0)
    except (TypeError, ValueError):
        expected_size = 0
        expected_last_modified = 0

    # Rename does not change file size or modification time. If the stale
    # filename is supplied, locate the exact same file by these two values.
    expected_fingerprint = str(expected_fingerprint or "").strip().lower()
    matches = []
    try:
        for candidate in folder.iterdir():
            if not candidate.is_file() or candidate.suffix.lower() != ".csv":
                continue
            try:
                stat = candidate.stat()
                size = int(stat.st_size)
                modified = int(stat.st_mtime * 1000)
                # Приоритет — SHA-256 содержимого: он сохраняется после rename
                # и не зависит от округления timestamp в браузере/Windows.
                if expected_fingerprint:
                    if hashlib.sha256(candidate.read_bytes()).hexdigest() == expected_fingerprint:
                        matches.append(candidate)
                elif expected_size > 0 and expected_last_modified > 0 and size == expected_size and modified == expected_last_modified:
                    matches.append(candidate)
            except OSError:
                continue
    except OSError:
        matches = []

    if len(matches) == 1:
        return matches[0]
    if len(matches) > 1:
        raise FileNotFoundError(
            "По идентификатору найдено несколько одинаковых CSV-файлов. Обновите список CSV и выберите актуальную строку."
        )

    raise FileNotFoundError(
        "CSV-файл не найден в выбранной папке. Обновите список «Последние CSV сегодня» и попробуйте ещё раз."
    )


def safe_backup_name(name):
    name = Path(str(name)).name

    if not re.fullmatch(
        r"[A-Za-z0-9_.-]+_MarkirovkaWeb_backup_"
        r"\d{4}-\d{2}-\d{2}_"
        r"\d{2}-\d{2}-\d{2}"
        r"(?:-\d+)?(?:_full-profile)?\.json",
        name,
        re.I
    ):
        raise ValueError(
            "Недопустимое имя файла резервной копии."
        )

    return name


# ============================================================
# Резервные копии
# ============================================================

def save_backup_on_server(
    payload,
    file_name,
    retention_days=30
):
    folder = get_folder("backup")
    # Имя ПК всегда берём на стороне сервера, чтобы копии были помечены верно.
    host_prefix = re.sub(r"[^A-Za-z0-9_.-]+", "_", socket.gethostname()).strip("_.") or "UNKNOWN-PC"
    file_name = Path(str(file_name or "")).name
    file_name = re.sub(r"^[A-Za-z0-9_.-]+_MarkirovkaWeb_backup_", "MarkirovkaWeb_backup_", file_name, flags=re.I)
    file_name = f"{host_prefix}_{file_name}"

    if (
        not folder
        or not folder.exists()
        or not folder.is_dir()
    ):
        raise FileNotFoundError(
            "Папка резервных копий не выбрана или недоступна."
        )

    name = safe_backup_name(file_name)

    target = folder / name

    target.write_text(
        json.dumps(
            payload,
            ensure_ascii=False,
            indent=2
        ),
        encoding="utf-8"
    )

    cutoff = (
        time.time()
        - max(
            1,
            int(retention_days or 30)
        ) * 86400
    )

    pattern = re.compile(
        r"^MarkirovkaWeb_backup_"
        r"\d{4}-\d{2}-\d{2}_"
        r"\d{2}-\d{2}-\d{2}"
        r"(?:-\d+)?(?:_full-profile)?\.json$",
        re.I
    )

    for item in folder.iterdir():

        try:
            if (
                item.is_file()
                and pattern.fullmatch(item.name)
                and item.stat().st_mtime < cutoff
            ):
                item.unlink()

        except OSError:
            pass

    return {
        "saved": True,
        "fileName": name,
        "folderName": folder.name
    }


# ============================================================
# HTTP Handler
# ============================================================

class Handler(SimpleHTTPRequestHandler):

    def end_headers(self):
        self.send_header(
            "Cache-Control",
            "no-store, no-cache, must-revalidate, max-age=0"
        )

        self.send_header(
            "Pragma",
            "no-cache"
        )

        self.send_header(
            "Expires",
            "0"
        )

        super().end_headers()


    def send_json(self, data, status=200):
        body = json.dumps(
            data,
            ensure_ascii=False
        ).encode("utf-8")

        self.send_response(status)

        self.send_header(
            "Content-Type",
            "application/json; charset=utf-8"
        )

        self.send_header(
            "Access-Control-Allow-Origin",
            "*"
        )

        self.send_header(
            "Content-Length",
            str(len(body))
        )

        self.end_headers()

        self.wfile.write(body)


    def read_json(self):
        length = int(
            self.headers.get(
                "Content-Length",
                "0"
            )
        )

        raw = (
            self.rfile.read(length)
            if length
            else b"{}"
        )

        return json.loads(
            raw.decode("utf-8")
        )


    # ========================================================
    # GET
    # ========================================================

    def do_GET(self):

        if self.path == "/api/version":
            self.send_json(
                APP_VERSION_DATA
            )
            return

        if self.path == "/api/computer-name":
            self.send_json({"computerName": socket.gethostname()})
            return

        if self.path.startswith("/api/datamatrix"):
            try:
                code = parse_qs(urlparse(self.path).query).get("code", [""])[0]
                self.send_json(generate_datamatrix_matrix(code))
            except Exception as exc:
                self.send_json({"error": str(exc)}, 400)
            return

        if self.path == "/api/transfer-server-config":
            self.send_json(get_transfer_server_config())
            return


        # Heartbeat оставляем совместимым с интерфейсом.
        # Он больше НЕ используется для выключения сервера.
        if self.path.startswith(
            "/api/client-heartbeat"
        ):
            query = parse_qs(
                urlparse(self.path).query
            )

            token = query.get(
                "token",
                [""]
            )[0]

            if not token:
                self.send_json(
                    {
                        "error":
                        "Не указан идентификатор вкладки."
                    },
                    400
                )

            else:
                self.send_json(
                    {
                        "ok": True
                    }
                )

            return


        if self.path.startswith(
            "/api/google-public"
        ):
            self.handle_google_public()
            return


        if self.path.startswith(
            "/api/folder-status"
        ):
            kind = parse_qs(
                urlparse(self.path).query
            ).get(
                "kind",
                [""]
            )[0]

            if kind not in {
                "csv",
                "backup"
            }:
                self.send_json(
                    {
                        "error":
                        "Неверный тип папки."
                    },
                    400
                )

            else:
                self.send_json(
                    folder_status(kind)
                )

            return


        if self.path == "/api/csv-files":
            self.send_json(
                scan_csv_folder()
            )
            return


        if self.path.startswith(
            "/api/csv-file"
        ):
            try:
                name = parse_qs(
                    urlparse(self.path).query
                ).get(
                    "name",
                    [""]
                )[0]
                query = parse_qs(urlparse(self.path).query)
                expected_size = query.get("size", [0])[0]
                expected_last_modified = query.get("lastModified", [0])[0]
                expected_fingerprint = query.get("fingerprint", [""])[0]

                path = safe_csv_path(name, expected_size, expected_last_modified, expected_fingerprint)

                data = path.read_bytes()

                self.send_response(200)

                self.send_header(
                    "Content-Type",
                    "text/csv; charset=utf-8"
                )

                self.send_header(
                    "Content-Disposition",
                    f'inline; filename="{path.name}"'
                )
                # Explicit, URL-encoded metadata lets the browser update its
                # local File object to the real current name after fallback.
                self.send_header(
                    "X-CSV-File-Name",
                    quote(path.name, safe="")
                )
                stat = path.stat()
                self.send_header("X-CSV-File-Size", str(stat.st_size))
                self.send_header("X-CSV-Last-Modified", str(int(stat.st_mtime * 1000)))
                self.send_header("X-CSV-Fingerprint", hashlib.sha256(data).hexdigest())

                self.send_header(
                    "Content-Length",
                    str(len(data))
                )

                self.end_headers()

                self.wfile.write(data)

            except Exception as exc:
                self.send_json(
                    {
                        "error": str(exc)
                    },
                    404
                )

            return


        return super().do_GET()


    # ========================================================
    # POST
    # ========================================================

    def do_POST(self):

        # Heartbeat оставлен для совместимости.
        # Сервер от него НЕ выключается.
        if self.path.startswith(
            "/api/client-heartbeat"
        ):
            query = parse_qs(
                urlparse(self.path).query
            )

            token = query.get(
                "token",
                [""]
            )[0]

            if not token:
                self.send_json(
                    {
                        "error":
                        "Не указан идентификатор вкладки."
                    },
                    400
                )

            else:
                self.send_json(
                    {
                        "ok": True
                    }
                )

            return


        if self.path.startswith(
            "/api/select-folder"
        ):
            kind = parse_qs(
                urlparse(self.path).query
            ).get(
                "kind",
                [""]
            )[0]

            if kind not in {
                "csv",
                "backup"
            }:
                self.send_json(
                    {
                        "error":
                        "Неверный тип папки."
                    },
                    400
                )

                return

            try:
                folder = choose_windows_folder()

                if not folder:
                    self.send_json(
                        {
                            "cancelled": True
                        }
                    )

                    return

                if (
                    not folder.exists()
                    or not folder.is_dir()
                ):
                    raise RuntimeError(
                        "Выбрана недоступная папка."
                    )

                set_folder(
                    kind,
                    folder
                )

                status = folder_status(kind)

                if not status.get(
                    "selected"
                ):
                    raise RuntimeError(
                        "Выбранная папка не сохранилась."
                    )

                self.send_json(
                    status
                )

            except Exception as exc:
                self.send_json(
                    {
                        "error": str(exc)
                    },
                    500
                )

            return


        if self.path == "/api/rename-csv":
            try:
                data = self.read_json()
                old_name = str(data.get("name", "") or "").strip()
                new_name = str(data.get("newName", "") or "").strip()
                # Принимаем только имя файла, без пути и управляющих символов.
                if not new_name or Path(new_name).name != new_name:
                    raise ValueError("Некорректное новое имя CSV-файла.")
                if not new_name.lower().endswith(".csv"):
                    raise ValueError("Новое имя должно иметь расширение .csv.")
                if re.search(r'[<>:"/\\|?*\x00-\x1f]', new_name):
                    raise ValueError("В новом имени есть недопустимые символы.")

                try:
                    source = safe_csv_path(old_name)
                except FileNotFoundError:
                    # Повторный запрос после уже выполненного переименования:
                    # если старого имени больше нет, но целевой файл существует,
                    # возвращаем его метаданные вместо ложной ошибки.
                    target = safe_csv_path(new_name)
                    self.send_json({"ok": True, "file": inspect_csv(target), "alreadyRenamed": True})
                    return

                target = source.with_name(new_name)
                if target != source and target.exists():
                    raise FileExistsError(f"Файл с таким именем уже существует: {new_name}")
                if target != source:
                    source.rename(target)
                self.send_json({"ok": True, "file": inspect_csv(target)})
            except FileNotFoundError as exc:
                self.send_json({"error": str(exc)}, 404)
            except FileExistsError as exc:
                self.send_json({"error": str(exc)}, 409)
            except Exception as exc:
                self.send_json({"error": str(exc)}, 400)
            return


        if self.path == "/api/transfer-server-config":
            try:
                data = self.read_json()
                self.send_json(set_transfer_server_config(data))
            except Exception as exc:
                self.send_json({"error": str(exc)}, 400)
            return


        if self.path == "/api/save-backup":

            try:
                data = self.read_json()

                result = save_backup_on_server(
                    data.get("payload"),
                    data.get(
                        "fileName",
                        ""
                    ),
                    data.get(
                        "retentionDays",
                        30
                    )
                )

                self.send_json(
                    result
                )

            except Exception as exc:
                self.send_json(
                    {
                        "error": str(exc)
                    },
                    500
                )

            return


        self.send_error(
            404
        )


    # ========================================================
    # Google Sheets proxy
    # ========================================================

    def handle_google_public(self):

        try:
            parsed = urlparse(
                self.path
            )

            target = parse_qs(
                parsed.query
            ).get(
                "url",
                [""]
            )[0]

            target_parsed = urlparse(
                target
            )

            allowed_hosts = {
                "docs.google.com",
                "sheets.googleapis.com"
            }

            if (
                target_parsed.scheme != "https"
                or target_parsed.hostname
                not in allowed_hosts
            ):
                self.send_error(
                    400,
                    "Only Google Sheets URLs are allowed"
                )

                return

            req = Request(
                target,
                headers={
                    "User-Agent":
                        f"{APP_NAME}/{APP_VERSION}",

                    "Cache-Control":
                        "no-cache, no-store, max-age=0",

                    "Pragma":
                        "no-cache"
                }
            )

            with urlopen(
                req,
                timeout=30
            ) as response:

                data = response.read()

                content_type = response.headers.get(
                    "Content-Type",
                    "text/plain; charset=utf-8"
                )

            self.send_response(
                200
            )

            self.send_header(
                "Content-Type",
                content_type
            )

            self.send_header(
                "Cache-Control",
                "no-store"
            )

            self.send_header(
                "Access-Control-Allow-Origin",
                "*"
            )

            self.send_header(
                "Content-Length",
                str(len(data))
            )

            self.end_headers()

            self.wfile.write(
                data
            )

        except Exception as exc:

            body = str(exc).encode(
                "utf-8",
                "replace"
            )

            self.send_response(
                502
            )

            self.send_header(
                "Content-Type",
                "text/plain; charset=utf-8"
            )

            self.send_header(
                "Access-Control-Allow-Origin",
                "*"
            )

            self.send_header(
                "Content-Length",
                str(len(body))
            )

            self.end_headers()

            self.wfile.write(
                body
            )


    # ========================================================
    # Handler initialization
    # ========================================================

    def __init__(
        self,
        *args,
        **kwargs
    ):
        super().__init__(
            *args,
            directory=str(BASE_DIR),
            **kwargs
        )


# ============================================================
# Открытие браузера
# ============================================================

def open_browser():
    time.sleep(1)

    webbrowser.open(
        f"http://{HOST}:{PORT}/"
    )


# ============================================================
# Запуск
# ============================================================

if __name__ == "__main__":

    url = f"http://{HOST}:{PORT}/"

    print(
        "=========================================="
    )

    print(
        f"       {APP_NAME} v{APP_VERSION}"
    )

    print(
        "=========================================="
    )

    print()

    print(
        f"Сервер запущен: {url}"
    )

    print(
        "Сервер работает до ручной остановки."
    )

    print(
        "Открытие браузера..."
    )

    print()

    print(
        "Для остановки сервера нажмите Ctrl+C"
    )

    print()

    server = ThreadingHTTPServer(
        (HOST, PORT),
        Handler
    )

    threading.Thread(
        target=open_browser,
        daemon=True
    ).start()

    try:
        server.serve_forever()

    except KeyboardInterrupt:
        print(
            "\nСервер остановлен."
        )

    finally:
        server.server_close()