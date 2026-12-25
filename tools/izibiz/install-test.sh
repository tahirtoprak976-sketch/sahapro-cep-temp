#!/bin/sh
set -eu
umask 077
cd "$(dirname "$0")/../.."
test -f tools/izibiz/solo-test-state/PEF601.xml || { echo 'Sentetik belge paketi eksik'; exit 1; }
test ! -e .test-env && test ! -e .test-center || { echo 'Kurulum zaten var. Üzerine yazılmadı.'; exit 1; }
python3 -c "import sys; assert sys.version_info[:2] == (3,12)"
node -e 'if(parseInt(process.versions.node)<24) process.exit(1)'
openssl version
python3 -m venv .test-env
.test-env/bin/python -m pip install --no-index --find-links wheels --require-hashes -r tools/izibiz/locked.txt
.test-env/bin/python tools/izibiz/hub.py init .test-center --bind "${SOLO_TEST_BIND:-127.0.0.1}"
.test-env/bin/python tools/izibiz/hub.py check .test-center
