@echo off
setlocal
cd /d "%~dp0"

echo === Verificando o Node.js ===
where node >nul 2>&1
if errorlevel 1 goto sem_node
where npm >nul 2>&1
if errorlevel 1 goto sem_node

echo === Instalando os pacotes do Node ===
call npm install
if errorlevel 1 goto erro

if exist "venv\Scripts\python.exe" goto instalar_rembg

echo === Procurando o Python 3.11, 3.12 ou 3.13 ===
set "PY="
for %%V in (3.13 3.12 3.11) do (
    if not defined PY py -%%V -c "pass" >nul 2>&1 && set "PY=py -%%V"
)
if defined PY goto criar_venv
python -c "import sys; sys.exit(0 if (3,11) <= sys.version_info[:2] <= (3,13) else 1)" >nul 2>&1
if errorlevel 1 goto sem_python
set "PY=python"

:criar_venv
echo === Criando o ambiente virtual ===
%PY% -m venv venv
if errorlevel 1 goto erro

:instalar_rembg
echo === Instalando o rembg para GPU NVIDIA ===
venv\Scripts\python.exe -m pip install --upgrade pip
if errorlevel 1 goto erro
rem Remove as versoes anteriores para a de CPU nao conflitar com a de GPU
venv\Scripts\python.exe -m pip uninstall -y onnxruntime onnxruntime-gpu
venv\Scripts\python.exe -m pip install "rembg[cpu,cli]"
venv\Scripts\python.exe -m pip install "rembg[gpu,cli]" "onnxruntime-gpu[cuda,cudnn]"
if errorlevel 1 goto erro

echo === Baixando os modelos, pode demorar ===
venv\Scripts\rembg.exe d birefnet-general birefnet-general-lite
if errorlevel 1 goto erro

echo === Testando a GPU ===
venv\Scripts\python.exe testar_gpu.py birefnet-general
venv\Scripts\python.exe testar_gpu.py birefnet-general-lite

echo.
echo Instalacao concluida. Confira o teste da GPU acima e use o iniciar.bat
pause
exit /b 0

:sem_node
echo ERRO: Node.js nao encontrado. Instale a versao LTS em https://nodejs.org
pause
exit /b 1

:sem_python
echo ERRO: instale o Python 3.11, 3.12 ou 3.13 em https://www.python.org/downloads/
pause
exit /b 1

:erro
echo.
echo ERRO: a instalacao falhou. Veja a mensagem acima.
pause
exit /b 1
