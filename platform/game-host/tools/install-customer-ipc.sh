#!/bin/bash
# Run after installing the reviewed display helper. AppArmor loads this file on boot.
set -euo pipefail
cd /etc/apparmor.d
target=playbound-customer-ipc
helper=/usr/local/libexec/playbound-customer-display-policy
test "$(stat -c '%U:%a' "$helper")" = root:755
test ! -L "$helper"
for feature in network/af_unix domain/change_profile policy/versions/v8; do
  test "$(cat "/sys/kernel/security/apparmor/features/$feature")" = yes
done
tmp=$(mktemp .playbound-ipc.XXXXXXXX)
trap 'rm -f -- "$tmp"' EXIT
python3 -IB - "$helper" > "$tmp" <<'PY'
from importlib.machinery import SourceFileLoader
import sys
policy = SourceFileLoader("policy", sys.argv[1]).load_module()
for uid in range(policy.UID_FIRST, policy.UID_LAST + 1):
    source = policy.render(uid)
    if uid != policy.UID_FIRST:
        source = source.split('\n', 1)[1]
    print(source)
PY
apparmor_parser --skip-kernel-load --skip-cache --Werror "$tmp"
if [[ -e "$target" || -L "$target" ]]; then
  test ! -L "$target"
  cmp "$tmp" "$target"
else
  ln "$tmp" "$target"
fi
# Never replace an existing policy or change another service's profile.
if ! grep -q '^playbound-customer-ipc-' /sys/kernel/security/apparmor/profiles; then
  apparmor_parser --add --skip-cache --Werror "$target"
fi
python3 -IB - "$helper" <<'PY'
from importlib.machinery import SourceFileLoader
import sys
policy = SourceFileLoader("policy", sys.argv[1]).load_module()
for uid in range(policy.UID_FIRST, policy.UID_LAST + 1):
    policy.verify_enforced(uid)
print("Verified customer AppArmor labels", policy.UID_FIRST, "through", policy.UID_LAST)
PY
