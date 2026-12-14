#!/usr/bin/env bash
set -euo pipefail
read -r digest _ < <(sha256sum /var/lib/playbound-master-catalog/server-masters.json.gz)
exec /usr/local/sbin/pb-register-rogly-catalog "$digest"
