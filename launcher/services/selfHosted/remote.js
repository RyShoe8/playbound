"use strict";
// Deployment to an explicitly authorized Ubuntu machine. No host,
// user, script path, credential or SSH options come from the renderer.
const { spawn } = require("../crashDiagnostics");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { randomUUID } = require("node:crypto");
const { setTimeout: delay } = require("node:timers/promises");
const source = (name) =>
  readFileSync(join(__dirname, name), "utf8").replaceAll("\r", "");
const installAdditionalGames = [
  "if ! test -x /usr/lib/minetest/minetestserver; then",
  '  test -z "$(ss -Hlun sport = :30000)"',
  "  systemctl mask minetest-server.service",
  "  export DEBIAN_FRONTEND=noninteractive",
  "  apt-get -o Acquire::Retries=2 update",
  "  apt-get -y --no-install-recommends install minetest-server minetest-data",
  "fi",
  "test -x /usr/lib/minetest/minetestserver",
  "test -f /usr/share/games/minetest/games/minetest_game/game.conf",
  "if ! test -f /etc/playbound-extra-games; then",
  '  for pkg in bzflag-server openttd ddnet-server freeciv-server; do if dpkg -s "$pkg" >/dev/null 2>&1; then echo "Existing $pkg installation. Choose a clean host." >&2; exit 1; fi; done',
  '  for port in 5155 3979 28460 5556 28763 15000 2759 6567 24500 27032 34197 7777 8412 5000 26000 28801 28802; do test -z "$(ss -Hltun sport = :$port)"; done',
  "  touch /etc/playbound-extra-games",
  "fi",
  "if ! test -x /usr/games/freeciv-server || ! test -x /usr/games/bzfs || ! test -x /usr/games/openttd || ! test -f /usr/share/games/openttd/baseset/opengfx/opengfx.obg || ! test -x /usr/games/DDNet-Server; then",
  "  systemctl mask bzflag.service",
  "  export DEBIAN_FRONTEND=noninteractive",
  "  apt-get -o Acquire::Retries=2 update",
  "  apt-get -y --no-install-recommends install freeciv-server bzflag-server openttd openttd-opengfx ddnet-server",
  "fi",
  "if ! test -x /usr/local/lib/playbound/hedgewars-server; then",
  '  test -z "$(ss -Hltn sport = :46631)"',
  "  (",
  "    work=$(mktemp -d /tmp/pb-hedgewars.XXXXXXXX)",
  "    trap 'rm -rf -- \"$work\"' EXIT",
  '    cd "$work"',
  "    apt-get -o Acquire::Retries=2 update",
  "    DEBIAN_FRONTEND=noninteractive apt-get -y --no-install-recommends install libgmp10 libffi8",
  "    apt-get download hedgewars",
  "    dpkg-deb -x hedgewars_*.deb pkg",
  "    install -D -m755 pkg/usr/lib/hedgewars/bin/hedgewars-server /usr/local/lib/playbound/hedgewars-server",
  "  )",
  "fi",
  "test -x /usr/games/freeciv-server && test -x /usr/games/bzfs && test -x /usr/games/openttd && test -x /usr/games/DDNet-Server || exit 1",
  "test -f /usr/share/games/openttd/baseset/opengfx/opengfx.obg",
  source("extra-games.sh"),
];
// Keep the initial SSH session short. The host owns the remaining downloads,
// so closing PlayBound or rebooting cannot strand a half-paired machine.
function backgroundPackages() {
  return [
    "install -d -m755 /usr/local/lib/playbound",
    "cat >/usr/local/lib/playbound/install-games <<'PB_INSTALL_GAMES'",
    "#!/bin/bash",
    "set -euo pipefail",
    "cd /",
    "exec 8>/run/playbound-games.lock",
    "flock -n 8",
    "state=/usr/local/lib/playbound/install-status",
    "export PB_FORGE_INSTALL_STATUS=$state",
    "echo installing >$state",
    "trap 'echo failed >$state' EXIT",
    ...installAdditionalGames,
    "trap - EXIT",
    "if grep -qx installing $state; then echo ready >$state; fi",
    "PB_INSTALL_GAMES",
    "cat >/etc/systemd/system/playbound-games.service <<'PB_GAMES_UNIT'",
    "[Unit]",
    "Description=PlayBound Forge additional games",
    "After=network-online.target",
    "Wants=network-online.target",
    "ConditionPathExists=/usr/local/lib/playbound/install-pending",
    "[Service]",
    "Type=oneshot",
    "TimeoutStartSec=infinity",
    "ExecStart=/bin/bash /usr/local/lib/playbound/install-games",
    "ExecStartPost=/usr/bin/unlink /usr/local/lib/playbound/install-pending",
    "[Install]",
    "WantedBy=multi-user.target",
    "PB_GAMES_UNIT",
    "echo installing >/usr/local/lib/playbound/install-status",
    "touch /usr/local/lib/playbound/install-pending",
    "systemctl daemon-reload",
    "systemctl enable playbound-games.service",
    "systemctl start --no-block playbound-games.service",
  ];
}
function bootstrap(forge = false) {
  return (
    [
      "set -euo pipefail",
      ". /etc/os-release",
      'test "$ID" = ubuntu && test "$VERSION_ID" = 24.04 && test "$(uname -m)" = x86_64 || exit 1',
      'test "$(id -u)" = 0',
      "test -d /run/systemd/system",
      "if test ! -f /etc/playbound-pilot-owned; then",
      "  if id pbhost >/dev/null 2>&1 || id pbconnector >/dev/null 2>&1 || test -e /var/lib/playbound || test -e /usr/local/bin/playbound-agent || test -e /etc/systemd/system/playbound-local.service || dpkg -s openarena-server >/dev/null 2>&1; then exit 1; fi",
      '  test -z "$(ss -Hlun sport = :27960)"',
      "  if dpkg -s minetest-server >/dev/null 2>&1; then exit 1; fi",
      '  test -z "$(ss -Hlun sport = :30000)"',
      '  for pkg in teeworlds-server bzflag-server openttd ddnet-server freeciv-server; do if dpkg -s "$pkg" >/dev/null 2>&1; then exit 1; fi; done',
      "  touch /etc/playbound-pilot-owned",
      "fi",
      "umask 022",
      "cat >/usr/local/bin/playbound-agent.new <<'PB_AGENT'",
      source("agent.py"),
      "PB_AGENT",
      "(",
      "if ! dpkg -s teeworlds-server >/dev/null 2>&1; then",
      '  test -z "$(ss -Hlun sport = :8303)"',
      "  export DEBIAN_FRONTEND=noninteractive",
      "  apt-get -o Acquire::Retries=2 update",
      "  systemctl mask teeworlds-server.service",
      "  apt-get -y --no-install-recommends install teeworlds-server",
      "fi",
      ...(forge ? [] : installAdditionalGames),
      source("install.sh"),
      ")",
      "id pbconnector >/dev/null 2>&1 || useradd --system --home-dir /var/lib/playbound-connector --shell /usr/sbin/nologin pbconnector",
      "install -d -o pbconnector -g pbconnector -m 0700 /var/lib/playbound-connector",
      "cat >/usr/local/bin/playbound-connector <<'PB_CONNECTOR'",
      source("connector.py"),
      "PB_CONNECTOR",
      "chmod 0755 /usr/local/bin/playbound-connector",
      "install -d /etc/systemd/system/playbound-local.service.d",
      "cat >/etc/systemd/system/playbound-local.service.d/connector.conf <<'PB_GROUP'",
      "[Service]",
      "RuntimeDirectoryMode=0750",
      "UMask=0007",
      "PB_GROUP",
      "cat >/etc/systemd/system/playbound-connector.service <<'PB_UNIT'",
      "[Unit]",
      "Description=PlayBound private testing connector",
      "After=network-online.target playbound-local.service",
      "Wants=network-online.target playbound-local.service",
      "[Service]",
      "User=pbconnector",
      "SupplementaryGroups=pbhost",
      "ExecStart=/usr/local/bin/playbound-connector",
      "Restart=on-failure",
      "RestartSec=10",
      "NoNewPrivileges=yes",
      "ProtectSystem=strict",
      "ProtectHome=yes",
      "PrivateTmp=yes",
      "ReadOnlyPaths=/var/lib/playbound-connector",
      "[Install]",
      "WantedBy=multi-user.target",
      "PB_UNIT",
      "systemctl daemon-reload",
      "systemctl restart playbound-local.service",
      ...(forge ? backgroundPackages() : []),
    ].join("\n") + "\n"
  );
}
function ssh(alias, command, input, ubuntu = false) {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9.-]{0,100}$/.test(alias))
    throw Error("Choose a configured SSH host.");
  return new Promise((resolve, reject) => {
    const child = spawn(
      "ssh",
      [
        "-T",
        "-o",
        "BatchMode=yes",
        "-o",
        "StrictHostKeyChecking=yes",
        "-o",
        "ConnectTimeout=10",
        "-o",
        "ForwardAgent=no",
        "-o",
        "ClearAllForwardings=yes",
        ...(ubuntu ? ["-l", "ubuntu"] : []),
        alias,
        command,
      ],
      {
        windowsHide: true,
        timeout: 1800000,
        stdio: ["pipe", "pipe", "ignore"],
      },
    );
    let stdout = "";
    child.stdout.on("data", (chunk) => {
      stdout = (stdout + chunk).slice(-512);
    });
    child.on("error", reject);
    child.on("close", (code) =>
      code === 0
        ? resolve(stdout.trim())
        : reject(
            Error(
              "Deployment stopped. Verify a clean Ubuntu 24.04 x64 host, trusted SSH key and noninteractive sudo.",
            ),
          ),
    );
    child.stdin.on("error", () => {});
    child.stdin.end(input);
  });
}
function remotePilot(api, alias, deploy = ssh) {
  const send = (body) =>
    api("/api/hosting/self-hosted", { method: "POST", body }).then((data) => {
      if (!data || data.error)
        throw Error(data?.error || "Private hosting unavailable.");
      return data;
    });
  let deploying = false;
  async function connect() {
    if (deploying) throw Error("Already connecting.");
    deploying = true;
    try {
      const { limit, machines, forgeEnrollment } = await send({ op: "list" });
      if (forgeEnrollment === false) throw Error("New Forge connections are closed.");
      if (machines.length >= limit) throw Error("No available machine slots.");
      await deploy(alias, "sudo -n bash -se", bootstrap(true));
      const { token } = await send({ op: "issue" });
      if (!/^[0-9a-f]{64}$/.test(token))
        throw Error("Invalid enrollment response.");
      const pairedId = await deploy(
        alias,
        "sudo -n -u pbconnector /usr/local/bin/playbound-connector pair && sudo -n systemctl enable --now playbound-connector.service && sudo -n systemctl restart playbound-connector.service",
        token + "\n",
      );
      const { machines: updated } = await send({ op: "list" });
      const match = updated.find((m) => m.id === pairedId);
      if (!match)
        throw Error("Pairing not confirmed. Check your machine list.");
      return match;
    } finally {
      deploying = false;
    }
  }
  async function run(id, action) {
    const key = randomUUID();
    await send({ op: "enqueue", id, key, action });
    for (let i = 0; i < 24; i++) {
      await delay(1500);
      const response = await send({ op: "result", id, key });
      if (response.state === "done") return response.output;
      if (response.state !== "queued" && response.state !== "leased")
        throw Error("The machine did not apply the operation.");
    }
    throw Error("No reply yet. Refresh before retrying.");
  }
  return {
    connect,
    run,
    list: () => send({ op: "list" }),
    disconnect: (id) => send({ op: "disconnect", id }),
  };
}
async function installExisting(address, script, configured = false) {
  if (!configured && !require("node:net").isIPv4(address))
    throw Error("Invalid host address.");
  // Only an explicitly trusted host with an existing SSH key can proceed.
  // Refuse to adopt another deployment, touch a running server or replace data.
  await ssh(
    address,
    "sudo -n bash -se",
    checkedSetup(script, configured),
    !configured,
  );
}
function checkedSetup(script, configured) {
  return [
    "set -euo pipefail",
    ...(configured
      ? [
          "exec 9>/run/playbound-upgrade.lock",
          "flock -n 9",
          "if [[ $(systemctl show -p ActiveState --value playbound-games.service) =~ ^(active|activating|deactivating)$ ]]; then echo 'Forge is still installing games.' >&2; exit 1; fi",
          "if test -f /etc/playbound-pilot-owned && test -f /etc/playbound-forge-pending; then",
          "  test ! -e /etc/playbound-cloud-id",
          "  test ! -e /var/lib/playbound-connector/connection.json",
          "  if test -f /var/lib/playbound/rooms.json; then python3 -c 'import json,sys;sys.exit(int(bool(json.load(open(\"/var/lib/playbound/rooms.json\")))))'; fi",
          "else",
        ]
      : []),
    "test ! -e /etc/playbound-pilot-owned",
    "test ! -e /etc/playbound-cloud-id",
    "test ! -e /var/lib/playbound-connector",
    "test ! -e /usr/local/bin/playbound-connector",
    "test ! -e /etc/systemd/system/playbound-connector.service",
    "test ! -e /etc/systemd/system/playbound-local.service.d",
    "if dpkg -s teeworlds-server >/dev/null 2>&1; then exit 1; fi",
    "test \"$(df -Pk /var | tail -1 | awk '{print $4}')\" -ge 20971520",
    ...(configured ? ["touch /etc/playbound-forge-pending", "fi"] : []),
    script,
  ].join("\n");
}
function connectTrusted(api, alias) {
  return remotePilot(api, alias, (host, command, body) =>
    command === "sudo -n bash -se"
      ? installExisting(host, body, true)
      : ssh(
          host,
          command + " && sudo -n rm -f /etc/playbound-forge-pending",
          body,
        ),
  ).connect();
}
function upgradeScript(id, remove = false) {
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id))
    throw Error("Invalid machine.");
  return (
    [
      "set -euo pipefail",
      ". /etc/os-release",
      '[[ "$ID" == ubuntu && "$VERSION_ID" == 24.04 && "$(id -u)" == 0 ]]',
      "test -f /etc/playbound-pilot-owned && test ! -e /etc/playbound-cloud-id || exit 1",
      "exec 9>/run/playbound-upgrade.lock",
      "flock -n 9",
      'python3 -c \'import json,sys;sys.exit(json.load(open("/var/lib/playbound-connector/connection.json"))["id"]!= "' +
        id +
        "\")'",
      "if [[ $(systemctl show -p ActiveState --value playbound-games.service) =~ ^(active|activating|deactivating)$ ]]; then echo 'Forge is still installing games.' >&2; exit 1; fi",
      "cd /usr/local/bin",
      "test -x playbound-agent && test -x playbound-connector || exit 1",
      ...(remove
        ? [
            "if systemctl is-active --quiet playbound-forge.socket playbound-forge.service playbound-forge-qualify.service; then echo 'Stop private games and disconnect the private runtime before removing Forge.' >&2; exit 1; fi",
            "systemctl stop playbound-connector",
            "trap 'systemctl restart playbound-connector' ERR",
            "python3 -c 'import json,pathlib,sys;p=pathlib.Path(\"/var/lib/playbound/rooms.json\");sys.exit(1 if p.exists() and json.loads(p.read_text()) else 0)'",
            'echo \'{"action":"status"}\' | runuser -u pbconnector -G pbhost -- /usr/local/bin/playbound-agent | python3 -c \'import json,sys;sys.exit(1 if json.load(sys.stdin)["rooms"] else 0)\'',
            "trap - ERR",
            "if test -f /etc/systemd/system/playbound-games.service; then systemctl disable --now playbound-games.service; rm -f /etc/systemd/system/playbound-games.service /usr/local/lib/playbound/{install-games,install-status,install-pending}; fi",
            "systemctl disable --now playbound-local.service playbound-connector.service",
            "rm -f /etc/systemd/system/playbound-local.service /etc/systemd/system/playbound-local.service.d/connector.conf /etc/systemd/system/playbound-connector.service",
            "systemctl daemon-reload",
            "rm -f /usr/local/bin/playbound-agent /usr/local/bin/playbound-agent.previous /usr/local/bin/playbound-connector /var/lib/playbound-connector/connection.json",
            "touch /etc/playbound-forge-pending",
            "exit 0",
          ]
        : []),
      "unit=/etc/systemd/system/playbound-local.service",
      "if ! grep -q '^KillMode=mixed$' \"$unit\"; then sed -i '/^\\[Service\\]$/a KillMode=mixed\\nTimeoutStopSec=180' \"$unit\"; fi",
      // Only replace the old fixed default. Keep a limit the owner chose.
      "sed -i 's/^MemoryMax=3G$/MemoryMax=85%/' \"$unit\"",
      "if ! grep -q '^OOMPolicy=' \"$unit\"; then sed -i '/^\\[Service\\]$/a OOMPolicy=continue' \"$unit\"; fi",
      "sed -i -E 's/^LimitFSIZE=(33554432|8589934592)$/LimitFSIZE=34359738368/' /etc/systemd/system/playbound-local.service",
      "systemctl daemon-reload",
      "work=$(mktemp -d /usr/local/bin/.playbound.XXXXXX)",
      'trap \'rm -f "$work"/{agent,connector,old-agent,old-connector}; rmdir "$work"\' EXIT',
      "cat >\"$work/agent\" <<'PB_AGENT'",
      source("agent.py"),
      "PB_AGENT",
      "cat >\"$work/connector\" <<'PB_CONNECTOR'",
      source("connector.py"),
      "PB_CONNECTOR",
      'python3 -c \'import sys; [compile(open(f).read(),f,"exec") for f in sys.argv[1:]]\' "$work/agent" "$work/connector"',
      'chmod 0755 "$work/agent" "$work/connector"',
      'cp -p playbound-agent "$work/old-agent"',
      'cp -p playbound-connector "$work/old-connector"',
      'rollback(){ trap - ERR HUP INT TERM; mv "$work/old-agent" playbound-agent; mv "$work/old-connector" playbound-connector; systemctl restart playbound-local playbound-connector; exit 1; }',
      "trap rollback ERR HUP INT TERM",
      "systemctl stop playbound-connector",
      'mv "$work/agent" playbound-agent',
      'mv "$work/connector" playbound-connector',
      "systemctl restart playbound-local",
      "for n in {1..40}; do test ! -S /run/playbound-local/control || break; sleep .25; done",
      'echo \'{"action":"status","job":"health"}\' | runuser -u pbconnector -G pbhost -- /usr/local/bin/playbound-agent | grep -q \'"rooms"\'',
      "systemctl restart playbound-connector",
      "sleep 2",
      "systemctl is-active --quiet playbound-connector",
      "trap - ERR HUP INT TERM",
      ...(remove ? [] : backgroundPackages()),
    ].join("\n") + "\n"
  );
}
async function upgradeTrusted(api, alias, id, remove = false) {
  const current = await remotePilot(api, alias).list();
  if (
    !current.machines.some(
      (m) =>
        m.id === id &&
        m.pairedAt &&
        !m.cloud &&
        m.capabilities?.basePort !== 27969,
    )
  )
    throw Error("Choose your own Ubuntu machine.");
  await ssh(alias, "sudo -n bash -se", upgradeScript(id, remove));
  if (remove) await remotePilot(api, alias).disconnect(id);
}
module.exports = {
  checkedSetup,
  upgradeScript,
  upgradeTrusted,
  remotePilot,
  bootstrap,
  installExisting,
  connectTrusted,
};
