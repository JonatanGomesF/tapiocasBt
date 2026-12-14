@echo off
setlocal

:: ============================================================
:: RESTAURANTE MODELO — Painel de Impressao Automatica
:: Abre diretamente a tela de pedidos (/admin/pedidos) no Chrome
:: com impressao silenciosa ativada (--kiosk-printing)
:: Altere APP_URL para o dominio publicado do novo restaurante.
:: ============================================================

set "RESTAURANT_SLUG=restaurante-modelo"
set "APP_URL=http://localhost:5173/admin/pedidos"

:: 1. Procurar executavel do Google Chrome
set "CHROME_EXE=%ProgramFiles%\Google\Chrome\Application\chrome.exe"

if not exist "%CHROME_EXE%" (
  set "CHROME_EXE=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
)

if not exist "%CHROME_EXE%" (
  set "CHROME_EXE=%LocalAppData%\Google\Chrome\Application\chrome.exe"
)

:: 2. Se Chrome nao for encontrado, tenta abrir no navegador padrao
if not exist "%CHROME_EXE%" (
  echo Google Chrome nao encontrado nos diretorios padroes.
  echo Abrindo Painel de Pedidos no navegador padrao...
  start "" "%APP_URL%"
  exit /b 0
)

:: 3. Iniciar Chrome com perfil dedicado e impressao automatica ativada
echo Iniciando Painel de Impressao - %RESTAURANT_SLUG%...
echo URL: %APP_URL%
start "" "%CHROME_EXE%" --kiosk-printing --user-data-dir="%LOCALAPPDATA%\%RESTAURANT_SLUG%-kiosk-printing" "%APP_URL%"
