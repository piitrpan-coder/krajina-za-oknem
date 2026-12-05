#!/bin/bash
set -euo pipefail

cd "$(dirname "$0")/.."
rm -rf www
mkdir -p www
cp -R index.html style.css manifest.json sw.js core src assets icons v1 www/
echo "Sestaveno do www/"
