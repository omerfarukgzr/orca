#!/usr/bin/env bash
# Orca olay günlüğünü okunur tek satır biçimde gösterir.
#   olaylar.sh [-n 50] [-f] [--kind tab,click] [--src custom] [--dev] [--file yol]
#   --src önek eşler: "custom" bütün özel kancaları, "custom:project-view" yalnız birini seçer.
set -euo pipefail

n=50
follow=0
kinds=""
src=""
file=""
dev=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    -n) n="$2"; shift 2 ;;
    -f) follow=1; shift ;;
    --kind) kinds="$2"; shift 2 ;;
    --src) src="$2"; shift 2 ;;
    --dev) dev=1; shift ;;
    --file) file="$2"; shift 2 ;;
    -h|--help) sed -n '2,4p' "$0"; exit 0 ;;
    *) echo "bilinmeyen seçenek: $1" >&2; exit 2 ;;
  esac
done

if [[ -z "$file" ]]; then
  case "$(uname -s)" in
    Darwin) base="$HOME/Library/Application Support" ;;
    *) base="${XDG_CONFIG_HOME:-$HOME/.config}" ;;
  esac
  app="orca"
  if [[ $dev -eq 1 ]]; then app="orca-dev"; fi
  file="$base/$app/custom-logs/events.jsonl"
fi

if [[ ! -f "$file" ]]; then
  echo "günlük yok: $file" >&2
  exit 1
fi

render_py='
import json, sys
from datetime import datetime
kinds = set(filter(None, sys.argv[1].split(",")))
src = sys.argv[2]
for raw in sys.stdin:
    try:
        e = json.loads(raw)
    except ValueError:
        continue
    if kinds and e.get("kind") not in kinds:
        continue
    if src and not str(e.get("src", "")).startswith(src):
        continue
    raw_ts = str(e.get("ts", ""))
    try:
        # The file keeps UTC; the reader shows local time.
        local = datetime.fromisoformat(raw_ts.replace("Z", "+00:00")).astimezone()
        ts = local.strftime("%H:%M:%S.") + "%03d" % (local.microsecond // 1000)
    except ValueError:
        ts = raw_ts[11:23]
    who = str(e.get("proc", "?"))[:1] + str(e.get("win", ""))
    data = e.get("data") or {}
    tail = " ".join(
        "%s=%s" % (k, json.dumps(v, ensure_ascii=False, separators=(",", ":")))
        for k, v in data.items() if v is not None
    )
    print("%s #%-5s %-3s %-22s %-8s %-20s %s" % (
        ts, e.get("seq", ""), who, e.get("src", ""), e.get("kind", ""), e.get("event", ""), tail
    ), flush=True)
'

render() {
  # python3 first: it shows local time; jq only prints the file's UTC stamp.
  if command -v python3 >/dev/null 2>&1; then
    python3 -c "$render_py" "$kinds" "$src"
  elif command -v jq >/dev/null 2>&1; then
    jq -rR --unbuffered --arg kinds "$kinds" --arg src "$src" '
      def pad($n): tostring | . + (" " * ($n - length));
      fromjson? // empty
      | select($kinds == "" or (.kind as $k | ($kinds | split(",") | index($k)) != null))
      | select($src == "" or ((.src // "") | startswith($src)))
      | "\(.ts[11:23]) #\(.seq | pad(5)) \("\(.proc[0:1])\(.win // "")" | pad(3)) \(.src | pad(22)) \(.kind | pad(8)) \(.event | pad(20)) \((.data // {}) | to_entries | map(select(.value != null) | "\(.key)=\(.value | tojson)") | join(" "))"'
  else
    cat
  fi
}

if [[ $follow -eq 1 ]]; then
  tail -n "$n" -F "$file" | render
else
  # Filter first, then take the last N, so --kind/--src still show N lines.
  render < "$file" | tail -n "$n"
fi
