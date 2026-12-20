"use strict";
// In-memory only. No network transport, credentials, registration or billing.
function previewProvider() {
  let instance,
    rule,
    machine,
    room = null,
    record = null;
  const calls = [];
  const aws = async (region, op, body) => {
    calls.push(op);
    switch (op) {
      case "login":
        return {};
      case "get-caller-identity":
        return { Account: "000000000000" };
      case "get-instances":
        return {
          instances: [
            {
              name: "practice-server",
              blueprintId: "ubuntu_24_04",
              state: { name: "running" },
              arn: "practice-arn",
              publicIpAddress: "203.0.113.44",
              hardware: { ramSizeInGb: 8 },
              location: { availabilityZone: region + "a" },
            },
          ],
        };
      case "get-regions":
        return {
          regions: [
            {
              name: region,
              availabilityZones: [
                { zoneName: region + "a", state: "available" },
              ],
            },
          ],
        };
      case "get-blueprints":
        return {
          blueprints: ["ubuntu_24_04", "windows_server_2022"].map(
            (blueprintId, i) => ({
              blueprintId,
              isActive: true,
              type: "os",
              platform: i ? "WINDOWS" : "LINUX_UNIX",
              minPower: 1,
            }),
          ),
        };
      case "get-bundles":
        return {
          bundles: [24, 44, 44, 74].map((price, i) => ({
            bundleId: "preview-" + i,
            isActive: true,
            power: 5,
            ramSizeInGb: i % 2 ? 8 : 4,
            cpuCount: 2,
            diskSizeInGb: i % 2 ? 160 : 80,
            price,
            publicIpv4AddressCount: 1,
            supportedPlatforms: [i < 2 ? "LINUX_UNIX" : "WINDOWS"],
          })),
        };
      case "create-instances":
        if (instance) throw Error("Instance exists");
        instance = {
          name: body.instanceNames[0],
          blueprintId: body.blueprintId,
          bundleId: body.bundleId,
          tags: body.tags,
          arn: "simulation",
          state: { name: "running" },
          publicIpAddress: "203.0.113.7",
        };
        room = { online: true, map: "oa_dm1", players: 0 };
        return {};
      case "get-instance":
        return instance ? { instance } : null;
      case "put-instance-public-ports":
        rule = body.portInfos;
        return {};
      case "get-instance-port-states":
        return { portStates: rule.map((r) => ({ ...r, state: "open" })) };
      case "delete-instance":
        instance = null;
        return {};
      default:
        throw Error("Unexpected simulation action");
    }
  };
  const api = async (body) => {
    if (body.op === "reserveCloud") machine = { id: body.id };
    if (body.op === "bindCloud")
      Object.assign(machine, {
        pairedAt: true,
        lastSeen: new Date().toISOString(),
      });
    if (body.op === "disconnect") machine = null;
    return { limit: 1, ip: "192.0.2.1", machines: machine ? [machine] : [] };
  };
  return {
    aws,
    api,
    preview: true,
    installExisting: async () => {
      instance = { name: "practice-server" };
      room = { online: false };
    },
    calls,
    release: {
      digest: "0".repeat(64),
      signer: "0".repeat(40),
      url: "https://mirror.playbound.club/test/PlayBoundPilot.exe",
    },
    record: {
      async read() {
        return structuredClone(record);
      },
      async write(d) {
        record = structuredClone(d);
      },
    },
    run: async (id, action) => {
      if (!instance || id !== machine?.id)
        throw Error("Start the simulation first.");
      if (action.action !== "status") room.online = action.action !== "stop";
      if (action.map) room.map = action.map;
      return { ...room };
    },
  };
}
module.exports = { previewProvider };
