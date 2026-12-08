#!/bin/bash
# Bot nəzarətçisi: bot prosesi ölərsə (kəsilmə, OOM, platform restart) avtomatik qaldırılır.
# İstifadə:  bash watchdog.sh     (pm2/systemd yoxdurda)
# Dayandırmaq üçün:  pkill -f watchdog.sh
set -u
DIR="$(cd "$(dirname "$0")" && pwd)"
PORT="$(node -e "console.log(require('$DIR/config.js').port)" 2>/dev/null || echo 3000)"
echo "Watchdog işə düşdü — port: $PORT, qovluq: $DIR"

while true; do
  if ! curl -sf -m 5 "http://127.0.0.1:${PORT}/health" > /dev/null 2>&1; then
    echo "[$(date '+%Y-%m-%d %H:%M:%S')] WATCHDOG: bot prosesi yoxdur — yenidən başladılır." >> "$DIR/bot.log"
    cd "$DIR" || exit 1
    node index.js >> "$DIR/bot.log" 2>&1
  fi
  sleep 15
done
