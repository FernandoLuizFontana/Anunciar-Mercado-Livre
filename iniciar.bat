@echo off
cd /d "%~dp0"

if not exist "node_modules" goto nao_instalado
if not exist "venv\Scripts\rembg.exe" goto nao_instalado
if not exist "config.json" goto criar_config

rem Abre o navegador alguns segundos depois de iniciar o servidor
start "" /min cmd /c "timeout /t 3 >nul & start http://localhost:5000/publicar""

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
