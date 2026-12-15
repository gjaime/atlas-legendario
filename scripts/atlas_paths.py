"""Locate the public data folder in either repository layout.

The same scripts run in kraken-lab (Hugo: static/data/leyendas-legendarias)
and in the standalone atlas-legendario repository (web/data). Set
ATLAS_DATA_DIR to override both.
"""
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
STANDALONE = (ROOT / 'web' / 'index.html').exists()
DATA_DIR = Path(os.environ['ATLAS_DATA_DIR']) if os.environ.get('ATLAS_DATA_DIR') else (
    ROOT / 'web' / 'data' if STANDALONE else ROOT / 'static' / 'data' / 'leyendas-legendarias')
