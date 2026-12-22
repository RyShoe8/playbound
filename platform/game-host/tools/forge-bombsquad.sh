#!/usr/bin/env bash
set -euo pipefail
BASE="$(cd "$(dirname "$0")" && pwd)"
PORT="${1:?port required}"
PARTY_NAME="${2:-PlayBound Party}"
MAX_PLAYERS="${3:-8}"
ROOM="$(printf '%s' "${4:-room}" | tr -cd 'A-Za-z0-9_-')"
[[ "$PORT" =~ ^[0-9]+$ ]] || { echo "invalid BombSquad port" >&2; exit 2; }
[[ "$MAX_PLAYERS" =~ ^[0-9]+$ ]] || MAX_PLAYERS=8
(( MAX_PLAYERS < 1 )) && MAX_PLAYERS=1
(( MAX_PLAYERS > 8 )) && MAX_PLAYERS=8
STATE_DIR="$BASE/state/${ROOM:-room}"
mkdir -p "$STATE_DIR/root"
CONFIG="$STATE_DIR/config.json"
jq -n \
  --arg party_name "$PARTY_NAME" \
  --argjson port "$PORT" \
  --argjson max_players "$MAX_PLAYERS" \
  '{party_name:$party_name,party_is_public:false,port:$port,max_party_size:($max_players+1),session_max_players_override:$max_players,session_type:"teams",show_tutorial:false}' \
  > "$CONFIG"
cd "$BASE"
# Ballistica 1.8 links libpython3.14 and uses 3.14 deferred annotations;
# the distro python3 (3.12 on the VPS) fails with NameError: Self.
export LD_LIBRARY_PATH=/opt/playbound-host/python314/lib${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}
CONTROLLER="$BASE/bombsquad_server"
if [[ -d "$BASE/runtime" ]]; then CONTROLLER="$BASE/runtime/bombsquad_server"; fi
exec /opt/playbound-host/python314/bin/python3 -OB "$CONTROLLER" \
  --config "$CONFIG" --root "$STATE_DIR/root" --noninteractive
