@echo off
setlocal EnableExtensions EnableDelayedExpansion
chcp 65001 >nul
for /f "usebackq delims=" %%V in (`powershell -NoProfile -Command "$j=Get-Content -Raw '%~dp0version.json' | ConvertFrom-Json; $j.version"`) do set "APP_VERSION=%%V"
title MarkirovkaWeb v%APP_VERSION% - INSTALL
cd /d "%~dp0"

set "LOG=%~dp0INSTALL_LOG.txt"
set "PYURL=https://www.python.org/ftp/python/3.11.9/python-3.11.9-amd64.exe"
set "PYINSTALLER=%TEMP%\MarkirovkaWeb_python311.exe"
set "PYEXE=%LocalAppData%\Programs\Python\Python311\python.exe"
set "PY="

>"%LOG%" echo MarkirovkaWeb v%APP_VERSION% - installation log
>>"%LOG%" echo Started: %date% %time%
>>"%LOG%" echo Folder: %~dp0

cls
echo.
echo ============================================================
echo       MarkirovkaWeb v%APP_VERSION% - INSTALL
 echo ============================================================
echo.
echo Папка проекта: %~dp0
echo Лог: %LOG%
echo.

rem ---------- 1. Check project files ----------
for %%F in (server.py index.html start.bat requirements.txt) do (
    if not exist "%%F" (
        echo [ERROR] Не найден %%F
        >>"%LOG%" echo ERROR: missing %%F
        goto :FAIL
    ) else (
        echo [OK] %%F
    )
)
for %%F in (js\app.js js\label-editor.js css\style.css) do (
    if not exist "%%F" (
        echo [ERROR] Не найден %%F
        >>"%LOG%" echo ERROR: missing %%F
        goto :FAIL
    ) else (
        echo [OK] %%F
    )
)
echo.

rem ---------- 2. Find Python 3.11 ----------
echo [1/4] Проверяю Python 3.11...
call :find_python
if defined PY goto :PYTHON_OK

echo Python 3.11 не найден.
echo.

rem ---------- 3. Install Python ----------
echo [2/4] Устанавливаю Python 3.11.9...
>>"%LOG%" echo Python 3.11 not found; starting installation.

where winget >nul 2>&1
if not errorlevel 1 (
    echo Использую Windows Package Manager (winget)...
    winget install --id Python.Python.3.11 -e --scope user --accept-package-agreements --accept-source-agreements
    call :find_python
    if defined PY goto :PYTHON_OK
    echo winget не дал доступный Python 3.11. Перехожу к официальному установщику.
)

echo Скачиваю официальный установщик Python 3.11.9...
where powershell.exe >nul 2>&1
if errorlevel 1 (
    echo [ERROR] PowerShell не найден.
    goto :FAIL
)

powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='Stop'; Invoke-WebRequest -UseBasicParsing -Uri '%PYURL%' -OutFile '%PYINSTALLER%'"
if errorlevel 1 (
    echo [ERROR] Не удалось скачать Python.
    >>"%LOG%" echo ERROR: download failed
    goto :FAIL
)
if not exist "%PYINSTALLER%" (
    echo [ERROR] Установщик Python не был скачан.
    goto :FAIL
)

echo Запускаю установку Python для текущего пользователя...
"%PYINSTALLER%" /quiet InstallAllUsers=0 PrependPath=1 Include_pip=1 Include_launcher=1 SimpleInstall=1
set "RC=!errorlevel!"
del /q "%PYINSTALLER%" >nul 2>&1
if not "!RC!"=="0" (
    echo [ERROR] Установка Python завершилась с кодом !RC!.
    >>"%LOG%" echo ERROR: Python installer exit code !RC!
    goto :FAIL
)

rem Refresh PATH in this CMD session
call :refresh_path
call :find_python
if not defined PY (
    echo [ERROR] Python установлен, но Python 3.11 не найден.
    echo Попробуйте закрыть это окно и запустить INSTALL.bat ещё раз.
    goto :FAIL
)

:PYTHON_OK
echo [OK] Python: %PY%
%PY% --version
>>"%LOG%" echo Python command: %PY%

rem ---------- 4. pip / requirements ----------
echo.
echo [3/4] Проверяю pip и зависимости...
%PY% -m pip --version >nul 2>&1
if errorlevel 1 (
    echo pip не найден. Запускаю ensurepip...
    %PY% -m ensurepip --upgrade
    if errorlevel 1 (
        echo [ERROR] Не удалось подготовить pip.
        goto :FAIL
    )
)

%PY% -m pip install --disable-pip-version-check --upgrade pip
if errorlevel 1 (
    echo [ERROR] Не удалось обновить pip.
    goto :FAIL
)

if exist "requirements.txt" (
    %PY% -m pip install --disable-pip-version-check -r requirements.txt
    if errorlevel 1 (
        echo [ERROR] Не удалось установить зависимости из requirements.txt.
        goto :FAIL
    )
)

rem ---------- 5. Final check ----------
echo.
echo [4/4] Проверяю запуск сервера...
%PY% -m py_compile server.py
if errorlevel 1 (
    echo [ERROR] server.py содержит ошибку.
    goto :FAIL
)

echo [OK] server.py проверен.
>>"%LOG%" echo Installation completed: %date% %time%

echo.
echo ============================================================
echo                 УСТАНОВКА ЗАВЕРШЕНА
 echo ============================================================
echo.
echo Python 3.11 установлен и проверен.
echo Зависимости проверены.
echo Проект проверен.
echo.
echo Теперь запустите START.BAT
 echo.
echo Лог: %LOG%
echo.
pause
exit /b 0

:find_python
set "PY="
py -3.11 --version >nul 2>&1
if not errorlevel 1 (
    set "PY=py -3.11"
    exit /b 0
)
if exist "%PYEXE%" (
    "%PYEXE%" --version >nul 2>&1
    if not errorlevel 1 (
        set "PY=%PYEXE%"
        exit /b 0
    )
)
for /f "delims=" %%P in ('where python 2^>nul') do (
    "%%P" --version 2>&1 | findstr /r /c:"Python 3\.11" >nul
    if not errorlevel 1 (
        set "PY=%%P"
        exit /b 0
    )
)
exit /b 0

:refresh_path
for /f "delims=" %%P in ('powershell.exe -NoProfile -Command "[Environment]::GetEnvironmentVariable('Path','User')"') do set "USERPATH=%%P"
if defined USERPATH set "PATH=%USERPATH%;%PATH%"
exit /b 0

:FAIL
echo.
echo ============================================================
echo                    УСТАНОВКА НЕ ЗАВЕРШЕНА
 echo ============================================================
echo.
echo Смотрите файл INSTALL_LOG.txt в этой папке.
echo.
>>"%LOG%" echo Installation FAILED at %date% %time%
pause
exit /b 1
