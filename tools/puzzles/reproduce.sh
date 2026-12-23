#!/bin/bash
set -e
cd "$(dirname "$0")"
pip install --target deps chess==2.0.0 zstandard==0.26.0
curl -fL --range 0-15728639 -D headers -sS https://database.lichess.org/lichess_db_puzzle.csv.zst -o subset.csv.zst
PYTHONPATH=deps python -u build.py | tee build.log
