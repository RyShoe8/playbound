"use strict";
const path = require("node:path");
const fs = require("node:fs/promises");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const { randomUUID } = require("node:crypto");
const { isIPv4 } = require("node:net");
const { cloudBoot } = require("./cloudBoot");
const regions = [
  "us-east-1",
  "us-east-2",
  "us-west-2",
  "eu-west-2",
  "eu-central-1",
  "ap-southeast-2",
];
const supported = { ubuntu: "LINUX_UNIX", windows: "WINDOWS" };
const port = 27960;

function cli() {
  const run = promisify(execFile);
  const bin = path.join(
    process.env.ProgramFiles,
    "Amazon",
    "AWSCLIV2",
    "aws.exe",
  );
  // Never inherit PlayBound's storage credentials or fall back to an instance role.
  const env = { ...process.env };
  for (const key of Object.keys(env)) if (/^AWS_/i.test(key)) delete env[key];
  env.AWS_EC2_METADATA_DISABLED = "true";
  env.AWS_MAX_ATTEMPTS = "1";
  return async (region, operation, body = {}) => {
    if (process.env.PLAYBOUND_LIGHTSAIL_LIVE !== "1")
      throw Error("Cloud access is disabled.");
    const args = [
      "--profile",
      "playbound-hosting",
      "--region",
      region,
      "--no-cli-pager",
      "--output",
      "json",
    ];
    if (operation === "login") args.push("login");
    else
      args.push(
        operation === "get-caller-identity" ? "sts" : "lightsail",
        operation,
        "--cli-input-json",
        JSON.stringify(body),
      );
    try {
      const { stdout } = await run(bin, args, {
        env,
        windowsHide: true,
        timeout: operation === "login" ? 180000 : 45000,
        maxBuffer: 4 * 1024 * 1024,
      });
      return operation === "login" ? {} : JSON.parse(stdout);
    } catch (e) {
      if (e.code === "ENOENT")
        throw Error("Install AWS CLI v2 with browser login support first.");
      if (
        operation === "get-instance" &&
        /NotFoundException/.test(e.stderr || "")
      )
        return null;
      throw Error(
        "AWS " +
          operation +
          " failed. Check the playbound-hosting profile and its permissions.",
      );
    }
  };
}
function choices(os, blueprints, bundles) {
  const image = blueprints.find(
    (b) =>
      b.isActive &&
      b.platform === supported[os] &&
      b.type === "os" &&
      (os === "ubuntu"
        ? /^ubuntu_24_04(?:_lts)?$/i
        : /^windows_server_2022(?:_english_full_base)?$/i
      ).test(b.blueprintId),
  );
  if (!image)
    throw Error("No supported operating system image in this region.");
  const plans = bundles
    .filter(
      (b) =>
        b.isActive &&
        b.publicIpv4AddressCount === 1 &&
        b.supportedPlatforms.includes(image.platform) &&
        b.power >= image.minPower &&
        b.ramSizeInGb >= 4 &&
        b.ramSizeInGb <= 16 &&
        Number.isFinite(b.price) &&
        b.price > 0 &&
        (!b.supportedAppCategories?.length ||
          b.supportedAppCategories.includes(image.appCategory)),
    )
    .sort((a, b) => a.price - b.price)
    .map((b) => ({
      id: b.bundleId,
      ram: b.ramSizeInGb,
      cpu: b.cpuCount,
      ssd: b.diskSizeInGb,
      usd: b.price,
    }));
  if (!plans.length) throw Error("No compatible IPv4 plans are available.");
  return { image: image.blueprintId, plans };
}
function store(file) {
  return {
    async read() {
      try {
        return JSON.parse(await fs.readFile(file, "utf8"));
      } catch (e) {
        if (e.code === "ENOENT") return null;
        throw e;
      }
    },
    async write(data) {
      await fs.writeFile(file + ".tmp", JSON.stringify(data), { mode: 0o600 });
      await fs.rename(file + ".tmp", file);
    },
  };
}

function provision({
  aws,
  api,
  record,
  confirm,
  release,
  installExisting,
  run,
  probe,
  approve,
  preview = false,
  checkBundle = require("./cloudBoot").verifyUbuntuBundle,
}) {
  let quote,
    busy = false;
  async function identity(region) {
    const { Account } = await aws(region, "get-caller-identity");
    if (!/^\d{12}$/.test(Account))
      throw Error("Unable to confirm AWS account.");
    return Account;
  }
  async function catalog(region, os) {
    if (!regions.includes(region) || !Object.hasOwn(supported, os))
      throw Error("Unsupported location.");
    const account = await identity(region);
    const [zones, images, bundles, access] = await Promise.all([
      aws(region, "get-regions", { includeAvailabilityZones: true }),
      aws(region, "get-blueprints"),
      aws(region, "get-bundles"),
      api({ op: "cloudContext" }),
    ]);
    const zone = zones.regions
      .find((r) => r.name === region)
      ?.availabilityZones?.find((z) => z.state === "available")?.zoneName;
    if (!zone || !isIPv4(access.ip)) throw Error("No usable IPv4 location.");
    if (access.machines.length >= access.limit)
      throw Error("No available Self-Hosted machines.");
    return {
      region,
      zone,
      os,
      account,
      ip: access.ip,
      ...choices(os, images.blueprints, bundles.bundles),
    };
  }
  let inventory;
  async function discover(region) {
    if (!regions.includes(region)) throw Error("Unsupported location.");
    const account = await identity(region);
    const hosts = [];
    let pageToken;
    do {
      const page = await aws(
        region,
        "get-instances",
        pageToken ? { pageToken } : {},
      );
      for (const x of page.instances || []) {
        if (
          !/^ubuntu_24_04(?:_lts)?$/i.test(x.blueprintId) ||
          x.state?.name !== "running" ||
          !x.arn ||
          !isIPv4(x.publicIpAddress) ||
          x.hardware?.ramSizeInGb < 4 ||
          !Number.isFinite(x.hardware?.ramSizeInGb) ||
          x.tags?.some((t) => t.key === "PlayBoundDeployment") ||
          !/^[a-z0-9][a-z0-9.-]{0,253}$/i.test(x.name) ||
          x.name.startsWith("pb-") ||
          !x.location?.availabilityZone?.startsWith(region)
        )
          continue;
        hosts.push({
          name: x.name,
          arn: x.arn,
          address: x.publicIpAddress,
          image: x.blueprintId,
          zone: x.location.availabilityZone,
          ram: x.hardware.ramSizeInGb,
        });
      }
      pageToken = page.nextPageToken;
    } while (pageToken);
    return { account, region, hosts };
  }
  async function importHost(name) {
    const selected = inventory?.hosts.find((x) => x.name === name);
    if (!selected || !installExisting)
      throw Error("Select a compatible existing machine first.");
    const { region, account } = inventory;
    const id = randomUUID();
    const deployment = {
      name,
      region,
      account,
      id,
      imported: true,
      os: "ubuntu",
      plan: { ram: selected.ram },
      arn: selected.arn,
      address: selected.address,
      image: selected.image,
      zone: selected.zone,
      stage: "Checking existing machine",
    };
    if (!preview && !(await confirm(deployment)))
      throw Error("Connection canceled.");
    const fresh = await discover(region);
    if (
      fresh.account !== account ||
      !fresh.hosts.some((h) => JSON.stringify(h) === JSON.stringify(selected))
    )
      throw Error("Machine changed. Review the selection again.");
    const context = await api({ op: "cloudContext" });
    if (context.machines.length >= context.limit || !isIPv4(context.ip))
      throw Error("No available machine slots.");
    const script = cloudBoot("ubuntu", id, context.ip, release, true);
    await api({ op: "reserveCloud", id, os: "ubuntu" });
    deployment.stage = "Waiting for the PlayBound agent";
    await record.write(deployment);
    inventory = quote = null;
    await api({ op: "bindCloud", id, ip: selected.address });
    await installExisting(selected.address, script);
    return deployment;
  }
  async function instance(d) {
    if (
      !regions.includes(d.region) ||
      !/^[0-9a-f-]{36}$/.test(d.id) ||
      d.name !== "pb-" + d.id ||
      !isIPv4(d.ip)
    )
      throw Error("Invalid saved deployment. Inspect the AWS console.");
    if ((await identity(d.region)) !== d.account)
      throw Error("Reconnect the AWS account used for this deployment.");
    const data = await aws(d.region, "get-instance", { instanceName: d.name });
    if (!data) return null;
    const x = data.instance;
    if (
      x.name !== d.name ||
      x.bundleId !== d.plan.id ||
      x.blueprintId !== d.image ||
      !x.tags?.some(
        (t) => t.key === "PlayBoundDeployment" && t.value === d.id,
      ) ||
      (d.arn && d.arn !== x.arn)
    )
      throw Error(
        "AWS instance ownership or configuration changed. No changes made.",
      );
    return x;
  }
  async function releaseSeat(d) {
    if (record.release) await record.release(d.id);
    else if ((await api({ op: "list" })).machines.some((m) => m.id === d.id))
      await api({ op: "disconnect", id: d.id });
    await record.write(null);
    return null;
  }
  async function refresh(d) {
    if (d.imported) {
      const fresh = await discover(d.region);
      if (
        fresh.account !== d.account ||
        !fresh.hosts.some((x) => x.arn === d.arn && x.address === d.address)
      )
        throw Error(
          "Existing host unavailable or changed. Check your AWS account.",
        );
      const paired = (await api({ op: "list" })).machines.find(
        (m) => m.id === d.id,
      );
      if (!paired)
        throw Error("Enrollment expired. Disconnect before trying again.");
      d.stage =
        paired.pairedAt &&
        Date.now() - new Date(paired.lastSeen).getTime() < 90000
          ? "connected"
          : "Waiting for the PlayBound agent";
      await record.write(d);
      return d;
    }
    const x = await instance(d);
    if (d.deleting) return x ? d : releaseSeat(d);
    if (!x)
      return {
        ...d,
        stage:
          "Check AWS for the pending instance. No duplicate will be created.",
      };
    if (x.state.name !== "running" || !isIPv4(x.publicIpAddress))
      return { ...d, stage: "Waiting for AWS to start the machine" };
    if (d.address && x.publicIpAddress !== d.address)
      throw Error(
        "The public address changed. Review the host in AWS before reconnecting.",
      );
    d.arn = x.arn;
    d.address = x.publicIpAddress;
    if (!d.bound) {
      const rule = {
        fromPort: port,
        toPort: port,
        protocol: "udp",
        cidrs: [d.ip + "/32"],
        ipv6Cidrs: [],
      };
      const initialPorts =
        d.os === "windows"
          ? [
              port,
              8303,
              28460,
              ...require("./windowsStrategy.json").map((p) => p.port),
            ]
          : [port];
      const protocolFor = (p) =>
        [port, 8303, 28460].includes(p) ? "udp" : "tcp";
      const endpoints = initialPorts.map(p => ({ port:p, protocol:protocolFor(p) }));
      if (d.os === "windows") endpoints.push(...require("./windowsServers").rules);
      // This pilot owns exactly one freshly created machine. Never target an existing VPS.
      if (!d.requested) {
        await aws(d.region, "put-instance-public-ports", {
          instanceName: d.name,
          portInfos: endpoints.map(({port:p, protocol}) => ({
            ...rule,
            protocol,
            fromPort: p,
            toPort: p,
          })),
        });
        d.requested = Date.now();
        await record.write(d);
      }
      const { portStates } = await aws(d.region, "get-instance-port-states", {
        instanceName: d.name,
      });
      const open = portStates.filter((r) => r.state === "open");
      if (
        open.length !== endpoints.length ||
        !endpoints.every(({port:p,protocol}) =>
          open.some(
            (r) =>
              r.protocol === protocol &&
              r.fromPort === p &&
              r.toPort === p &&
              r.cidrs?.length === 1 &&
              r.cidrs[0] === rule.cidrs[0] &&
              !r.ipv6Cidrs?.length &&
              !r.cidrListAliases?.length,
          ),
        )
      ) {
        if (Date.now() - d.requested > 120000)
          throw Error(
            "Firewall verification failed. Review AWS networking. Enrollment is blocked.",
          );
        return { ...d, stage: "Waiting for the private game firewall" };
      }
      const paired = (await api({ op: "list" })).machines.find(
        (m) => m.id === d.id,
      );
      if (!paired)
        throw Error("Seat expired. Check the billable instance in AWS.");
      if (!paired.pairedAt)
        await api({ op: "bindCloud", id: d.id, ip: d.address });
      d.bound = true;
      await record.write(d);
    }
    const machine = (await api({ op: "list" })).machines.find(
      (m) => m.id === d.id,
    );
    if (!machine)
      throw Error(
        "Enrollment expired or revoked. AWS billing continues until deletion.",
      );
    d.stage =
      machine.pairedAt &&
      machine.lastSeen &&
      Date.now() - new Date(machine.lastSeen).getTime() < 90000
        ? "connected"
        : "Waiting for the PlayBound agent";
    await record.write(d);
    return { ...d, installedGames: machine.capabilities?.games };
  }
  async function dispatch(input) {
    if (busy) throw Error("Cloud operation already in progress.");
    busy = true;
    try {
      const d = await record.read();
      switch (input.op) {
        case "cloudInfo": {
          if (d?.stage === "connected" && d.os === "ubuntu" && !d.imported) {
            const machine = (await api({ op: "list" }).catch(() => null))?.machines?.find(
              m => m.id === d.id && m.pairedAt,
            );
            if (machine) return { preview, regions, deployment: { ...d, installedGames: machine.capabilities?.games } };
          }
          return { preview, regions, deployment: d };
        }
        case "cloudDiscover":
          if (d) throw Error("Resolve the existing deployment first.");
          inventory = await discover(input.region);
          return {
            account: inventory.account,
            hosts: inventory.hosts.map(({ name, zone, ram }) => ({
              name,
              zone,
              ram,
            })),
          };
        case "cloudImport":
          if (d) throw Error("Resolve the existing deployment first.");
          return await importHost(input.name);
        case "cloudDetach":
          if (!d?.imported || input.id !== d.id)
            throw Error("Select an imported machine.");
          if (!preview && !(await confirm(d, true)))
            throw Error("Disconnect canceled.");
          return await releaseSeat(d);
        case "cloudLogin":
          await aws(regions[0], "login");
          return { ok: true };
        case "cloudQuote":
          if (d) throw Error("Resolve the existing deployment first.");
          quote = await catalog(input.region, input.os);
          return quote;
        case "cloudCreate": {
          const plan = quote?.plans.find((p) => p.id === input.bundle);
          if (!plan || d) throw Error("Refresh the price before continuing.");
          const fresh = await catalog(quote.region, quote.os);
          if (JSON.stringify(fresh) !== JSON.stringify(quote))
            throw Error(
              "Pricing, location or account changed. Refresh your quote.",
            );
          const { plans, ...selection } = fresh;
          const id = randomUUID(),
            name = "pb-" + id;
          const userData = cloudBoot(selection.os, id, selection.ip, release);
          const deployment = {
            ...selection,
            plan,
            id,
            name,
            stage: "Awaiting AWS confirmation",
          };
          if (!preview && !(await confirm(deployment)))
            throw Error("Canceled before ordering.");
          if ((await identity(selection.region)) !== selection.account)
            throw Error("AWS account changed. Review the quote again.");
          if (
            !preview &&
            JSON.stringify(await catalog(selection.region, selection.os)) !==
              JSON.stringify(fresh)
          ) {
            quote = null;
            throw Error(
              "Pricing or availability changed during approval. Review the current offer before ordering.",
            );
          }
          if (!preview && selection.os === "ubuntu") await checkBundle();
          await api({ op: "reserveCloud", id, os: selection.os });
          await record.write(deployment);
          quote = null;
          await aws(selection.region, "create-instances", {
            instanceNames: [name],
            availabilityZone: selection.zone,
            blueprintId: selection.image,
            bundleId: plan.id,
            ipAddressType: "dualstack",
            userData,
            tags: [{ key: "PlayBoundDeployment", value: id }],
          });
          return deployment;
        }
        case "cloudGuests":
        case "cloudAccess":
          return await require("./orbitNetwork").network({
            d,
            input,
            api,
            instance,
            aws,
            approve,
          });
        case "cloudCheck": {
          if (
            !d ||
            d.imported ||
            d.deleting ||
            d.id !== input.id ||
            !d.bound ||
            d.stage !== "connected" ||
            !probe ||
            !run
          )
            throw Error("Refresh a connected deployment first.");
          const machine = (await api({ op: "list" })).machines.find(
            (m) => m.id === d.id && m.pairedAt,
          );
          if (!machine) throw Error("Reconnect the machine before testing.");
          const { catalog, endpoints } = require("./gamePorts");
          const target = input.port ?? 27960;
          const game = Object.keys(catalog).find(
            (g) =>
              Number.isInteger(target) &&
              target >= catalog[g].port &&
              target < catalog[g].port + (catalog[g].rooms ?? 10),
          );
          if (
            !game ||
            !(machine.capabilities?.games ?? ["openarena"]).includes(game)
          )
            throw Error("Choose a game installed on this machine.");
          const room = target - catalog[game].port + 1;
          if (room > (machine.capabilities?.rooms ?? 1))
            throw Error("Server number unavailable.");
          const title = catalog[game].title;
          const result = await run(d.id, {
            action: "status",
            ...(machine.capabilities ? { game, room } : {}),
          });
          if (result?.port != null && result.port !== target)
            throw Error("Unexpected game port.");
          if (!result?.online)
            return {
              message:
                title +
                " is stopped. Start server " +
                room +
                " from My Servers, then check again.",
            };
          const fresh = await instance(d);
          if (
            !fresh ||
            fresh.state?.name !== "running" ||
            fresh.publicIpAddress !== d.address
          )
            throw Error(
              "The server address or status changed. Refresh the deployment.",
            );
          const { portStates } = await aws(
            d.region,
            "get-instance-port-states",
            { instanceName: d.name },
          );
          const bindings = endpoints(game, target);
          if (!bindings.length) return {message: title + " uses the game’s own connection service."};
          for (const {protocol, port} of bindings)
            if (
              !portStates.some(
                (p) =>
                  p.protocol === protocol &&
                  p.state === "open" &&
                  p.fromPort <= port &&
                  p.toPort >= port,
              )
            )
              return {
                message:
                  "The game is running, but Lightsail blocks " +
                  protocol.toUpperCase() +
                  " " +
                  port +
                  ". Review networking in AWS.",
              };
          if (!["openarena", "teeworlds", "teeworlds:ddnet"].includes(game))
            return {
              message:
                title +
                " is listening and Lightsail has a rule for " +
                bindings.map(e => e.protocol.toUpperCase() + " " + e.port).join(" + ") +
                ". Join the game to verify this PC can reach it.",
            };
          return {
            message: (await probe(fresh.publicIpAddress, target))
              ? title +
                " replied on UDP " +
                target +
                " from this PC. Friends need their own network access."
              : "The game is running but didn’t reply to this PC. Check your public IP against the approved address, the server firewall and outbound UDP on your network.",
          };
        }
        case "cloudRefresh":
          if (!d) throw Error("No pending deployment.");
          return await refresh(d);
        case "cloudDelete": {
          if (!d || d.imported || input.id !== d.id)
            throw Error("Review the selected machine.");
          const x = await instance(d);
          if (x) {
            if (!preview && !(await confirm(d, true)))
              throw Error("Deletion canceled.");
            if (d.deleting) return d;
            const verified = await instance(d);
            if (!verified || !verified.arn || verified.arn !== x.arn)
              throw Error(
                "The server changed before deletion. Refresh and review the instance.",
              );
            await aws(d.region, "delete-instance", { instanceName: d.name });
            const pending = {
              ...d,
              deleting: true,
              stage: "Deletion submitted. Awaiting confirmation from AWS.",
            };
            await record.write(pending);
            return pending;
          }
          if (!preview && !d.deleting && !(await confirm(d, true, true)))
            throw Error("Reservation retained.");
          return await releaseSeat(d);
        }
        default:
          throw Error("Unknown cloud action.");
      }
    } finally {
      busy = false;
    }
  }
  return { dispatch };
}
module.exports = { cli, store, provision, choices };
