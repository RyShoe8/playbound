#!/bin/bash
# Offline Erupe schema and save recovery check. The single input is the v9.4.1 release schema.
set -euo pipefail
schema=${1:?Provide SCHEMA.sql}
[[ $(sha256sum -- "$schema" | cut -d' ' -f1) == 8d10a0c58f6b402150c0da6eed70f5948e3ae36f63a1d44404ebc4c0ece06de2 ]] || exit 1
image=postgres:16-alpine@sha256:e7642ac3e515e24afb33f63eb6a21f3326e4c0ae6110129f5ef206ee48502c93
id=$(docker run --detach --rm --network none --user postgres --memory 512m --cpus 1 --pids-limit 80 \
  --cap-drop ALL --security-opt no-new-privileges --tmpfs /var/lib/postgresql/data:rw,nosuid,nodev,size=256m,uid=70,gid=70,mode=0700 \
  -e POSTGRES_HOST_AUTH_METHOD=trust "$image" postgres -c listen_addresses=)
trap 'docker stop -t 4 "$id" >/dev/null' EXIT
pg(){ docker exec -i "$id" "$@"; }
for i in {1..40}; do
  if pg sh -c 'test "$(cat /proc/1/comm)" = postgres && pg_isready -q'; then break; fi
  sleep 1
done
pg psql -Xq -v ON_ERROR_STOP=1 <<'SQL'
CREATE ROLE room_one LOGIN;
CREATE ROLE room_two LOGIN;
CREATE DATABASE original OWNER room_one;
CREATE DATABASE recovered OWNER room_one;
REVOKE ALL ON DATABASE original, recovered FROM PUBLIC;
SQL
pg psql -Xq -U room_one -d original -v ON_ERROR_STOP=1 < "$schema"
pg psql -Xq -U room_one -d original -v ON_ERROR_STOP=1 <<'SQL'
INSERT INTO users (username,password) VALUES ('sample','fixture');
INSERT INTO characters (user_id,name,savedata) SELECT id,'Hunter',decode('ab00cd','hex') FROM users WHERE username='sample';
SQL
pg pg_dump -Fc -U room_one original | pg pg_restore --exit-on-error --no-owner -U room_one -d recovered
for db in original recovered;do
  [[ $(pg psql -XAt -U room_one -d "$db" -c "SELECT count(*) FROM users u JOIN characters c ON u.id=c.user_id WHERE u.username='sample' AND c.name='Hunter' AND c.savedata=decode('ab00cd','hex')") == 1 ]]
  [[ $(pg psql -XAt -d postgres -c "SELECT has_database_privilege('room_two','$db','connect')") == f ]]
done
pg psql -XAt -U room_one -d recovered -c "SELECT count(*) || ' tables restored' FROM pg_tables WHERE schemaname='public'"
echo 'Account, character, binary save and independent role checks passed.'
