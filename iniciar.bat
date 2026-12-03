@echo off
setlocal
cd /d "%~dp0"

if not exist "node_modules" goto nao_instalado
if not exist "venv\Scripts\rembg.exe" goto nao_instalado
if not exist "config.json" goto criar_config

set "REMBG_MODE=CPU"
venv\Scripts\python.exe -m pip show onnxruntime-gpu >nul 2>&1
if not errorlevel 1 set "REMBG_MODE=GPU"

set "USE_GPU_JSON=false"
if /i "%REMBG_MODE%"=="GPU" set "USE_GPU_JSON=true"

echo Modo rembg detectado: %REMBG_MODE% (use_gpu: %USE_GPU_JSON%)
powershell -NoProfile -ExecutionPolicy Bypass -Command "$p = 'config.json'; $val = [bool]::Parse('%USE_GPU_JSON%'); $raw = Get-Content -LiteralPath $p -Raw -Encoding UTF8; $obj = $raw | ConvertFrom-Json; $obj.use_gpu = $val; $out = $obj | ConvertTo-Json -Depth 10; Set-Content -LiteralPath $p -Value $out -Encoding UTF8"
if errorlevel 1 (
    echo AVISO: nao foi possivel atualizar use_gpu no config.json.
)

rem Abre o navegador alguns segundos depois de iniciar o servidor
start "" /min cmd /c "timeout /t 3 >nul & start https://anunciosml.fenixsteve.com/publicar"

node app.js

echo.
echo O servidor parou. Veja a mensagem acima.
pause
exit /b 1

:criar_config
if not exist "config.example.json" goto sem_exemplo
copy /y "config.example.json" "config.json" >nul
if errorlevel 1 goto erro_copia
echo.
echo "Configure config.json"
echo O arquivo config.json foi criado a partir de config.example.json. Edite-o antes de iniciar novamente.
echo.
pause
exit /b 1

:sem_exemplo
echo ERRO: config.json nao encontrado e config.example.json tambem nao existe na pasta.
pause
exit /b 1

:erro_copia
echo ERRO: nao foi possivel copiar config.example.json para config.json.
pause
exit /b 1

:nao_instalado
echo Execute primeiro o instalar.bat
pause
exit /b 1
