@echo off
cd /d "%~dp0"

if not exist "node_modules" goto nao_instalado
if not exist "venv\Scripts\rembg.exe" goto nao_instalado
if not exist "config.json" goto sem_config

rem Abre o navegador alguns segundos depois de iniciar o servidor
start "" /min cmd /c "timeout /t 3 >nul & start https://anunciosml.fenixsteve.com/publicar"

node app.js

echo.
echo O servidor parou. Veja a mensagem acima.
pause
exit /b 1

:sem_config
echo Crie o config.json a partir do config.example.json
pause
exit /b 1

:nao_instalado
echo Execute primeiro o instalar.bat
pause
exit /b 1
