# Processa uma imagem de teste para confirmar que o modelo roda na placa de video
import sys

import onnxruntime as ort

ort.preload_dlls()

from PIL import Image
from rembg import new_session, remove

modelo = sys.argv[1] if len(sys.argv) > 1 else "birefnet-general"
try:
    sessao = new_session(modelo)
    remove(Image.new("RGB", (1024, 1024), "white"), session=sessao)
except Exception as erro:
    print(f"[FALHOU] {modelo}: {erro}")
    sys.exit(1)

if "CUDAExecutionProvider" in sessao.inner_session.get_providers():
    print(f"[OK] {modelo} rodou na GPU")
else:
    print(f"[CPU] {modelo} rodou no processador, a GPU nao foi usada")
    sys.exit(1)
