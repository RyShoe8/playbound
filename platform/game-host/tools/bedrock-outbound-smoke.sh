#!/bin/bash
# Run as the staging operator, from a reviewed copy of game-host.
# Only a short-lived Ubuntu network holder gets a Docker bridge. No -p,
# host networking, Docker socket in the room or production lease helpers.
set -euo pipefail
stage=$(realpath "${1:?Pass the isolated staging directory}")
[[ "$stage" =~ ^/opt/playbound-host/staging/[a-zA-Z0-9_-]+$ ]]
master=/opt/playbound-host/staging/minecraft-bedrock/master
[[ "$(realpath "$master")" == "$master" && -x "$master/bedrock_server" ]]
[[ -f "$stage/agent/tools/check-private-minecraft.py" && "$(realpath "$stage/agent")" == "$stage/agent" ]]
holder=$(docker run --rm -d --network=bridge --pull=never --read-only --user=65534:65534 \
  --cap-drop=ALL --pids-limit=6 --memory=32m --security-opt=no-new-privileges ubuntu:24.04 sleep 340)
trap 'docker stop -t 1 "$holder" >/dev/null || true' EXIT
[[ "$(docker inspect -f '{{.HostConfig.NetworkMode}} {{len .NetworkSettings.Ports}} {{.HostConfig.PublishAllPorts}}' "$holder")" == "bridge 0 false" ]]
net=$(docker inspect -f '{{.NetworkSettings.SandboxKey}}' "$holder")
net=$(realpath "$net")
resolver=$(docker inspect -f '{{.ResolvConfPath}}' "$holder")
[[ "$resolver" == "/var/lib/docker/containers/$holder/resolv.conf" && -s "$resolver" ]]
[[ "$net" =~ ^/run/docker/netns/[a-f0-9]+$ && ! "$net" -ef /proc/self/ns/net ]]
systemd-run --quiet --wait --pipe --collect -p DynamicUser=yes -p PrivateTmp=yes \
  -p TemporaryFileSystem=/run -p "BindReadOnlyPaths=$resolver:/run/systemd/resolve/stub-resolv.conf" -p InaccessiblePaths=-/etc/playbound-network \
  -p "NetworkNamespacePath=$net" -p "BindReadOnlyPaths=$net:/run/netns/playbound-staging-outbound" \
  -p "BindReadOnlyPaths=$stage/agent:/srv/pb-agent $master:/srv/games/minecraft-bedrock" \
  -p ProtectSystem=strict -p ProtectHome=yes -p ProtectProc=invisible -p NoNewPrivileges=yes \
  -p TasksMax=200 -p MemoryMax=2700M -p RuntimeMaxSec=300 -p CPUQuota=150% \
  -p WorkingDirectory=/tmp -E HOME=/tmp /usr/bin/python3 -Bu /srv/pb-agent/tools/check-private-minecraft.py minecraft-bedrock
