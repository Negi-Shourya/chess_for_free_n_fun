#!/usr/bin/env bash
set -euo pipefail

# These player archives are periodically updated. Verify input checksums
# before attempting to reproduce this exact 2026 sample.
for player in Carlsen Anand Fischer Kasparov Nakamura Karpov Gukesh Praggnanandhaa Tal PolgarJ Caruana; do
    curl -fsSL --retry 2 --max-time 60 -o "$player.zip" \
        "https://www.pgnmentor.com/players/$player.zip"
done

sf=17-1
curl -fsSL --retry 2 --max-time 120 -o "$sf.deb" \
    "https://deb.debian.org/debian/pool/main/s/stockfish/stockfish_${sf}_amd64.deb"
sha256sum --check source-sha256.txt
dpkg-deb -x "$sf.deb" "$sf"
python -m pip install --target ./lib python-chess==1.999 chess==1.11.2
