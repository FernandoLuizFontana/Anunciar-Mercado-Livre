# Carrega as DLLs do CUDA instaladas pelo pip e depois chama o rembg normalmente
import contextlib
import sys

import onnxruntime as ort

# Mensagens vao para o stderr, porque o stdout leva a imagem
with contextlib.redirect_stdout(sys.stderr):
    ort.preload_dlls()

from rembg.cli import main

main()
