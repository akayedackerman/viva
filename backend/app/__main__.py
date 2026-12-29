"""python -m app: runs the server on this computer only."""

import logging
import os

import uvicorn

from .main import create_app

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
uvicorn.run(create_app(), host="127.0.0.1", port=int(os.environ.get("VIVA_PORT", 8750)), ws_max_size=1 << 20, access_log=False)
