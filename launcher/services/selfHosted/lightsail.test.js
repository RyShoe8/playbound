const test = require("node:test");
const assert = require("node:assert/strict");
const { gunzipSync } = require("node:zlib");
const { previewProvider } = require("./cloudPreview");
const { provision, choices } = require("./lightsail");
const { cloudBoot, ubuntuBundle, verifyUbuntuBundle } = require("./cloudBoot");
const { randomUUID } = require("node:crypto");

function setup(os = "ubuntu", overrides = {}) {
  const provider = previewProvider();
  Object.assign(provider, overrides);
  const { dispatch } = provision(provider);
  const quote = () => dispatch({ op: "cloudQuote", os, region: "us-east-1" });
  const create = async () =>
    dispatch({ op: "cloudCreate", bundle: (await quote()).plans[0].id });
  const refresh = () => dispatch({ op: "cloudRefresh" });
  return { provider, dispatch, quote, create, refresh };
}
test("Windows verifies the pinned service before spending a seat or ordering", async () => {
  const { verifyWindowsBundle } = require("./cloudBoot");
  const release = { ...require("./forge").release, bytes: 100 };
  const head = (size, status = 200, type = "application/octet-stream") => async (url, opts) => {
    assert.equal(url, release.url);
    assert.equal(opts.method, "HEAD");
    assert.equal(opts.redirect, "error");
    return new Response(null, { status, headers: { "Content-Length": String(size), "Content-Type": type } });
  };
  await verifyWindowsBundle(release, head(100));
  for (const check of [head(0),head(99),head(100,404),head(100,200,"text/html"),async()=>{throw Error("offline");}])
    await assert.rejects(verifyWindowsBundle(release,check), /No machine was created/);
  await assert.rejects(verifyWindowsBundle({...release, profiles: []},head(100)), /matching signed/);
  const base = previewProvider();
  let reserves = 0;
  const { create, provider } = setup("windows", {
    preview:false, release, confirm:async()=>true,
    checkWindows: async pin => verifyWindowsBundle(pin,head(99)),
    api: async action => { if (action.op === "reserveCloud") reserves++; return base.api(action); },
  });
  await assert.rejects(create(), /incomplete/);
  assert.equal(reserves,0);
  assert.ok(!provider.calls.includes("create-instances"));
});

for (const os of ["ubuntu", "windows"]) {
  test(
    os + " creates once, resumes after relaunch and confirms deletion",
    async () => {
      const { create, provider } = setup(os);
      const d = await create();
      const { dispatch } = provision(provider);
      assert.equal((await dispatch({ op: "cloudRefresh" })).stage, "connected");
      await assert.rejects(dispatch({ op: "cloudCreate", bundle: d.plan.id }));
      assert.equal(
        provider.calls.filter((op) => op === "create-instances").length,
        1,
      );
      await assert.rejects(dispatch({ op: "cloudDelete", id: "wrong" }));
      const remove = () => dispatch({ op: "cloudDelete", id: d.id });
      assert.match((await remove()).stage, /Deletion/);
      assert.equal(await remove(), null);
    },
  );
}
test("Orbit checks the exact published Ubuntu installer before provisioning", async () => {
  const { artifact } = require("../../scripts/prepare-forge-ubuntu.cjs");
  const published = require("node:fs").readFileSync(artifact, "utf8");
  await verifyUbuntuBundle(async () => new Response(published));
  await assert.rejects(
    verifyUbuntuBundle(async () => new Response(published + "# stale")),
    /unavailable/,
  );
  await assert.rejects(
    verifyUbuntuBundle(async () => new Response("", { status: 404 })),
    /unavailable/,
  );
});
test("cloud launch scripts contain no owner, gateway or provider secrets", () => {
  const id = randomUUID(),
    ip = "192.0.2.1";
  const linux = cloudBoot("ubuntu", id, ip);
  const { script: text, url, digest } = ubuntuBundle();
  assert.ok(
    linux.includes(url) &&
      linux.includes(digest + "  $file") &&
      linux.includes(id),
  );
  assert.ok(linux.indexOf("sha256sum -c") < linux.indexOf('bash "$file"'));
  const inline = cloudBoot("ubuntu", id, ip, {}, true);
  assert.equal(
    gunzipSync(Buffer.from(inline.split("'")[3], "base64")).toString(),
    text,
  );
  assert.ok(!text.includes(id));
  assert.ok(text.includes("ReadWritePaths=/var/lib/playbound-connector"));
  assert.match(text, /ExecStart=\/usr\/local\/bin\/playbound-connector cloud/);
  const windows = cloudBoot("windows", id, ip, previewProvider().release);
  assert.ok(windows.includes("--install-cloud " + id));
  assert.match(windows, /Get-AuthenticodeSignature/);
  const manifest = windows.match(/FromBase64String\('([^']+)'\)/)[1];
  assert.deepEqual(JSON.parse(gunzipSync(Buffer.from(manifest,"base64")).toString()), [
    ...require("./windowsServers").packages.map(([file,url,hash])=>({file:"game\\"+file,url,hash})),
    ...require("./windowsStrategy.json").map(p=>({file:"game\\"+p.mod+".zip",url:p.url,hash:p.sha256})),
  ]);
  assert.ok(windows.includes("Get-VerifiedPackage $record.file $record.url $record.hash"));
  const names = Array.from(windows.matchAll(/^Add-GameRule '([^']+)'/gm), match => match[1]);
  const rules = require("./windowsServers").rules;
  assert.equal(names.length, 3 + require("./windowsStrategy.json").length + rules.length);
  assert.equal(new Set(names).size, names.length);
  const lines = windows.split("\r\n");
  for (const {slug,program,protocol,port} of rules) {
    assert.ok(lines.includes("Add-GameRule '" + slug + "-" + protocol + "-" + port +
      "' '" + program + "' " + protocol.toUpperCase() + " " + port));
  }
  assert.ok(windows.includes("-Program $program -Direction Inbound -Action Allow -Protocol $protocol -LocalPort $port -RemoteAddress " + ip));
  assert.ok(!windows.includes("TCP 14005"));
  for (const data of [linux, windows]) {
    assert.ok(Buffer.byteLength(data) < 16384);
    assert.doesNotMatch(
      data,
      /AWS_SECRET|GAME_HOST_SECRET|MONGODB_URI|Bearer /,
    );
  }
  assert.throws(() => cloudBoot("windows", id, ip), /signed/);
  assert.throws(() => cloudBoot("ubuntu", "bad", ip));
  assert.throws(() =>
    cloudBoot("windows", id, "0.0.0.0/0", previewProvider().release),
  );
});
test("approval and entitlement are required before a paid create", async () => {
  const { create, provider } = setup("ubuntu", {
    preview: false,
    confirm: async () => false,
  });
  await assert.rejects(create(), /Canceled/);
  assert.equal(provider.calls.includes("create-instances"), false);
  const full = setup("ubuntu", {
    api: async () => ({ ip: "192.0.2.1", limit: 1, machines: [{}] }),
  });
  await assert.rejects(full.create(), /available/);
  assert.ok(!full.provider.calls.includes("create-instances"));
});
test("unavailable Ubuntu bundle blocks reservation and instance creation", async () => {
  const base = previewProvider();
  const operations = [];
  const { create } = setup("ubuntu", {
    preview: false,
    confirm: async () => true,
    aws: base.aws,
    api: async (request) => {
      operations.push(request.op);
      return base.api(request);
    },
    checkBundle: async () => {
      throw new Error("Bundle unavailable");
    },
  });
  await assert.rejects(create(), /Bundle unavailable/);
  assert.ok(!operations.includes("reserveCloud"));
  assert.ok(!base.calls.includes("create-instances"));
});
test("changed price fails before deployment", async () => {
  const base = previewProvider();
  let count = 0;
  const { create } = setup("ubuntu", {
    aws: async (...args) => {
      const result = await base.aws(...args);
      if (result.bundles) result.bundles[0].price += count++;
      return result;
    },
  });
  await assert.rejects(create(), /Pricing/);
  assert.ok(!base.calls.includes("create-instances"));
});
test("unknown provider outcome is resumed rather than purchased twice", async () => {
  const base = previewProvider();
  const { create, refresh, provider } = setup("ubuntu", {
    aws: async (...args) => {
      const result = await base.aws(...args);
      if (args[1] === "create-instances") throw Error("Timed out");
      return result;
    },
  });
  await assert.rejects(create(), /Timed out/);
  assert.equal((await refresh()).stage, "connected");
  assert.equal(base.calls.filter((c) => c === "create-instances").length, 1);
  assert.ok((await provider.record.read()).bound);
});
test("never configure or delete a mismatched cloud machine", async () => {
  const base = previewProvider();
  const { create, refresh, dispatch } = setup("ubuntu", {
    aws: async (...args) => {
      const result = await base.aws(...args);
      if (result?.instance) result.instance.tags = [];
      return result;
    },
  });
  const d = await create();
  await assert.rejects(refresh(), /ownership/);
  await assert.rejects(dispatch({ op: "cloudDelete", id: d.id }), /ownership/);
  assert.ok(!base.calls.includes("delete-instance"));
  assert.ok(!base.calls.includes("put-instance-public-ports"));
});
test("Steam relay rooms skip public port probing and firewall checks", async () => {
  const base = previewProvider();
  const { create, refresh, dispatch } = setup("ubuntu", {
    aws: base.aws,
    probe: async () => assert.fail("Relay-only game has no public port"),
    run: async (_, action) => {
      assert.equal(action.game, "aneurism-iv");
      return { online: true, port: 27016 };
    },
    api: async (action) => {
      const reply = await base.api(action);
      for (const machine of reply.machines)
        machine.capabilities = { games: ["aneurism-iv"], rooms: 1 };
      return reply;
    },
  });
  const { id } = await create();
  await refresh();
  const count = base.calls.length;
  const result = await dispatch({ op: "cloudCheck", id, port: 27016 });
  assert.match(result.message, /own connection service/);
  assert.equal(base.calls.length, count);
});
test("Windows rules and room probes only target the configured Windows server ports", async () => {
  const base = previewProvider();
  const ports = [];
  const { create, refresh, dispatch } = setup("windows", {
    aws: base.aws,
    probe: async (ip, port) => {
      ports.push([ip, port]);
      return true;
    },
    run: async (_, action) => {
      assert.equal(action.game, "teeworlds");
      assert.equal(action.room, 1);
      return { port: 8303, online: true };
    },
    api: async (action) => {
      const reply = await base.api(action);
      for (const m of reply.machines)
        m.capabilities = { games: ["openarena", "teeworlds"], rooms: 1 };
      return reply;
    },
  });
  const { id } = await create();
  const refreshed = await refresh();
  assert.deepEqual(refreshed.installedGames, ["openarena", "teeworlds"]);
  assert.deepEqual((await dispatch({ op: "cloudInfo" })).deployment.installedGames, refreshed.installedGames);
  const { portStates } = await base.aws(
    "us-east-1",
    "get-instance-port-states",
    {},
  );
  assert.deepEqual(
    portStates.map((p) => p.fromPort),
    [
      27960,
      8303,
      28460,
      ...require("./windowsStrategy.json").map((p) => p.port),
      6567,6567,24500,24500,25590,30000,11753,2759,2100,27976,28801,28802,25565,32887,28763,28764,14004,1212,1212,5029,5155,5155,46631,15000,20595,26000,7777,5000,27032,8412,5556,3979,3979,18300,43210,27950,10666,
    ],
  );
  for (const rule of portStates) {
    assert.deepEqual(rule.cidrs, ["192.0.2.1/32"]);
    assert.equal(rule.fromPort, rule.toPort);
    if ([6567,24500,1212,5155,3979].includes(rule.fromPort)) {
      assert.deepEqual(portStates.filter(p=>p.fromPort===rule.fromPort).map(p=>p.protocol).sort(),["tcp","udp"]);
      continue;
    }
    assert.equal(
      rule.protocol,
      [27960, 8303, 28460, 30000, 2759, 27976, 28801, 28802, 25565, 32887, 28763, 28764, 5029, 20595, 26000, 5000, 8412, 18300, 43210, 27950, 10666].includes(rule.fromPort) ? "udp" : "tcp",
    );
  }
  for (const port of [8304, 30000, 22])
    await assert.rejects(dispatch({ op: "cloudCheck", id, port }));
  await dispatch({ op: "cloudCheck", id, port: 8303 });
  assert.deepEqual(ports, [["203.0.113.7", 8303]]);
});
test("additional public ports prevent enrollment", async () => {
  const base = previewProvider();
  const { create, refresh, provider } = setup("windows", {
    aws: async (...args) => {
      const result = await base.aws(...args);
      if (result?.portStates)
        result.portStates.push({ state: "open", fromPort: 3389 });
      return result;
    },
  });
  await create();
  assert.match((await refresh()).stage, /firewall/);
  assert.ok(!(await provider.record.read()).bound);
});
test("excludes private-only and incompatible offers", () => {
  assert.throws(
    () =>
      choices(
        "windows",
        [
          {
            platform: "WINDOWS",
            isActive: true,
            blueprintId: "windows_server_2022",
            type: "os",
            minPower: 1,
          },
        ],
        [{ isActive: true, publicIpv4AddressCount: 0 }],
      ),
    /IPv4/,
  );
});

test("offers machines of every size from 4 GB up", () => {
  const plan = (ramSizeInGb) => ({
    bundleId: "ram-" + ramSizeInGb,
    isActive: true,
    publicIpv4AddressCount: 1,
    supportedPlatforms: ["LINUX_UNIX"],
    power: 5,
    ramSizeInGb,
    price: ramSizeInGb * 5,
  });
  const image = {
    platform: "LINUX_UNIX",
    isActive: true,
    blueprintId: "ubuntu_24_04",
    type: "os",
    minPower: 1,
  };
  assert.deepEqual(
    choices("ubuntu", [image], [64, 2, 16, 32, 4].map(plan)).plans.map((p) => p.ram),
    [4, 16, 32, 64],
  );
});

test("a disabled provider cannot start the AWS CLI", async () => {
  const { cli } = require("./lightsail");
  const original = process.env.PLAYBOUND_LIGHTSAIL_LIVE;
  const programFiles = process.env.ProgramFiles;
  try {
    process.env.PLAYBOUND_LIGHTSAIL_LIVE = "0";
    process.env.ProgramFiles = "unused";
    await assert.rejects(cli()("us-east-1", "login"), /disabled/);
  } finally {
    if (original === undefined) delete process.env.PLAYBOUND_LIGHTSAIL_LIVE;
    else process.env.PLAYBOUND_LIGHTSAIL_LIVE = original;
    if (programFiles === undefined) delete process.env.ProgramFiles;
    else process.env.ProgramFiles = programFiles;
  }
});
test("deletion waits for provider confirmation before releasing the reserved seat", async () => {
  const { provider, dispatch, create, refresh } = setup();
  const d = await create();
  await refresh();
  await dispatch({ op: "cloudDelete", id: d.id });
  assert.equal((await provider.api({ op: "list" })).machines.length, 1);
  assert.equal(await refresh(), null);
  assert.equal((await provider.api({ op: "list" })).machines.length, 0);
});
test("provider login change blocks ordering even after confirmation", async () => {
  let switched = false;
  const p = previewProvider();
  const { create } = setup("ubuntu", {
    preview: false,
    confirm: async () => {
      switched = true;
      return true;
    },
    aws: (...args) =>
      switched && args[1] === "get-caller-identity"
        ? { Account: "999999999999" }
        : p.aws(...args),
  });
  await assert.rejects(create(), /account changed/);
  assert.ok(!p.calls.includes("create-instances"));
});

test("Ubuntu import only installs after confirmation and never changes firewall or deletes AWS resources", async () => {
  const p = previewProvider();
  let approved = false,
    installs = 0;
  const service = provision({
    ...p,
    preview: false,
    confirm: async () => approved,
    installExisting: async (ip, script) => {
      assert.equal(ip, "203.0.113.44");
      assert.match(script, /gzip/);
      installs++;
    },
  });
  const { dispatch } = service;
  const result = await dispatch({ op: "cloudDiscover", region: "us-east-1" });
  assert.equal(result.hosts.length, 1);
  await assert.rejects(dispatch({ op: "cloudImport", name: "another-host" }));
  const request = { op: "cloudImport", name: result.hosts[0].name };
  await assert.rejects(dispatch(request), /canceled/);
  assert.equal(installs, 0);
  approved = true;
  const d = await dispatch(request);
  assert.equal(installs, 1);
  assert.equal((await dispatch({ op: "cloudRefresh" })).stage, "connected");
  await assert.rejects(dispatch({ op: "cloudDelete", id: d.id }));
  assert.equal(await dispatch({ op: "cloudDetach", id: d.id }), null);
  assert.equal((await p.api({ op: "list" })).machines.length, 0);
  assert.ok(
    p.calls.every((op) =>
      ["get-instances", "get-caller-identity"].includes(op),
    ),
  );
});

test("rejects a changed price even after the owner opens confirmation", async () => {
  const base = previewProvider();
  let approved = false;
  const { create } = setup("ubuntu", {
    preview: false,
    confirm: async () => {
      approved = true;
      return true;
    },
    aws: async (...args) => {
      const value = await base.aws(...args);
      if (value.bundles && approved) value.bundles[0].price += 5;
      return value;
    },
  });
  await assert.rejects(create(), /during approval/);
  assert.ok(!base.calls.includes("create-instances"));
});
