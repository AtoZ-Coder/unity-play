#!/bin/bash
# Makes this Raspberry Pi the UNITY server, starting by itself at power on. Needs internet, once.
# ./setup-pi.sh <IP of the Resolume computer> [Wi-Fi name]
set -euo pipefail
cd "$(dirname "$0")/server"
[[ "${1:-}" =~ ^[0-9]+(\.[0-9]+){3}$ ]] || { echo "Usage: ./setup-pi.sh <IP of the Resolume computer> [Wi-Fi name]"; exit 1; }
[ ! -e .env ] || { echo "server/.env exists already. Delete it to set up again."; exit 1; }

sudo apt-get update
sudo apt-get install -y nodejs npm
node -e 'process.exit(+process.versions.node.split(".")[0]>=18?0:1)' || { echo "Node.js $(node -v) is too old, 18 or newer is needed. Update Raspberry Pi OS."; exit 1; }
npm ci --omit=dev

me=$(ip -4 route get "$1" | sed -n 's/.* src \([0-9.]*\).*/\1/p')
printf 'PORT=80\nPUBLIC_HOST=%s\nRESOLUME_HOST=%s\nWIFI_NAME="%s"\n' "$me" "$1" "${2:-unity}" > .env

sudo tee /etc/systemd/system/unity.service >/dev/null <<UNIT
[Unit]
Description=UNITY server
After=network-online.target
Wants=network-online.target

[Service]
User=$(id -un)
WorkingDirectory=$PWD
EnvironmentFile=$PWD/.env
ExecStart=$(command -v node) index.mjs
AmbientCapabilities=CAP_NET_BIND_SERVICE
Restart=always
RestartSec=1

[Install]
WantedBy=multi-user.target
UNIT
sudo systemctl daemon-reload
sudo systemctl enable --now unity
printf '\nDone. On the Resolume computer open:\n  http://%s/demo/   big screen\n  http://%s/admin   numbers\n' "$me" "$me"
