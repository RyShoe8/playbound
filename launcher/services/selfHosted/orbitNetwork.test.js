const test = require("node:test"),
  assert = require("node:assert/strict");
const { provision } = require("./lightsail");
const { previewProvider } = require("./cloudPreview");
test("Orbit guest rules require native consent and preserve the owner and unrelated game ports", async () => {
  const fake = previewProvider();
  let requests = ["203.0.113.42"];
  let accept = false,
    custom = false;
  const { dispatch } = provision({
    ...fake,
    api: async (input) => {
      if (input.op === "guestReview") return { requests };
      const r = await fake.api(input);
      for (const m of r.machines)
        m.capabilities = {
          games: [
            "openarena",
            "teeworlds",
            "luanti",
            "freeciv",
            "hedgewars",
            "bzflag",
            "space-station-14",
            "openttd",
            "teeworlds:ddnet",
          ],
          rooms: 10,
        };
      return r;
    },
    aws: async (...args) => {
      const r = await fake.aws(...args);
      if (custom === "partial" && r.portStates)
        r.portStates = r.portStates.filter((p) => p.protocol !== "tcp");
      if (custom === true && r.portStates)
        r.portStates.push({ protocol: "tcp", state: "open", fromPort: 22 });
      return r;
    },
    approve: async () => accept,
  });
  const q = await dispatch({
    op: "cloudQuote",
    region: "us-east-1",
    os: "ubuntu",
  });
  const { id } = await dispatch({ op: "cloudCreate", bundle: q.plans[0].id });
  await dispatch({ op: "cloudRefresh" });
  const read = (port) => dispatch({ op: "cloudGuests", id, port });
  const update = {
    op: "cloudAccess",
    id,
    port: 8304,
    enabled: true,
    guests: ["203.0.113.42"],
  };
  for (const change of [
    { port: 22 },
    { port: 8313 },
    { guests: ["0.0.0.0/0"] },
    { guests: ["10.0.0.1"] },
    { id: "other" },
  ])
    await assert.rejects(dispatch({ ...update, ...change }));
  await dispatch(update);
  assert.equal((await read(8304)).enabled, false);
  accept = true;
  const requested = (await read(8304)).requests;
  assert.deepEqual(requested, update.guests);
  requests = [];
  await assert.rejects(dispatch({ ...update, requested }), /withdrawn/);
  assert.equal((await read(8304)).enabled, false);
  requests = requested;
  await dispatch({ ...update, requested });
  assert.deepEqual((await read(8304)).guests, update.guests);
  assert.equal((await read(27960)).enabled, true);
  await dispatch({ ...update, guests: [], enabled: false });
  assert.equal((await read(8304)).enabled, false);
  await dispatch({ ...update, port: 30009 });
  assert.deepEqual((await read(30009)).guests, update.guests);
  await assert.rejects(read(30010));
  for (const port of [5155, 3979, 1213, 28460, 5556, 46631]) {
    await dispatch({ ...update, port });
    assert.deepEqual((await read(port)).guests, update.guests);
    if (port === 5155 || port === 3979 || port === 1213) {
      custom = "partial";
      await assert.rejects(read(port), /Custom/);
      custom = false;
    }
    await dispatch({ ...update, port, guests: [], enabled: false });
    assert.equal((await read(port)).enabled, false);
  }
  custom = true;
  await assert.rejects(dispatch(update), /Custom/);
});

test("every catalog configuration uses only its game ports in the offline Orbit preview", async () => {
  const games = require("./games.json");
  const fake = previewProvider();
  let installed = [];
  let protocol;
  const { dispatch } = provision({
    ...fake,
    api: async (input) => {
      const response = await fake.api(input);
      for (const machine of response.machines ?? [])
        machine.capabilities = { games: installed, rooms: 10 };
      return response;
    },
    approve: async (_deployment, _port, _next, _previous, protocols) => {
      protocol = protocols;
      return true;
    },
  });
  const quote = await dispatch({ op: "cloudQuote", region: "us-east-1", os: "ubuntu" });
  const { id } = await dispatch({ op: "cloudCreate", bundle: quote.plans[0].id });
  await dispatch({ op: "cloudRefresh" });
  const guests = ["203.0.113.42"];
  for (const [slug, game] of Object.entries(games)) {
    const port = game.port + (game.rooms ?? 10) - 1;
    const update = { op: "cloudAccess", id, port, enabled: true, guests };
    if (game.access?.length === 0) {
      // Players reach these through Steam, so no port opens.
      await assert.rejects(dispatch(update), /Select a game port/, slug);
      continue;
    }
    installed = [];
    await assert.rejects(dispatch(update), /unavailable/, slug);
    installed = [slug];
    protocol = undefined;
    await dispatch(update);
    assert.equal(protocol, game.access ? game.access.map(rule => rule.split("+")[0].toUpperCase()).join(" + ") : game.both ? "UDP + TCP" : game.tcp ? "TCP" : "UDP", slug);
    assert.deepEqual((await dispatch({ op: "cloudGuests", id, port })).guests, guests, slug);
    await dispatch({ ...update, enabled: false, guests: [] });
  }
});

test("optional Orbit rooms open exactly the public endpoints in the reviewed game policy", async () => {
  const optional = require("./forgeGames.json");
  const profiles = require("../../../platform/game-host/forgeGames.json");
  const policy = require("../../../platform/game-host/network/room-ports.json");
  const fake = previewProvider();
  const guests = ["203.0.113.42"];
  let installed = [], rules = [];
  const {dispatch} = provision({
    ...fake,
    api: async input => {
      const response = await fake.api(input);
      for (const machine of response.machines ?? [])
        machine.capabilities = {games:installed,rooms:10,system:"ubuntu"};
      return response;
    },
    aws: async (region,op,body) => {
      if (op === "put-instance-public-ports") rules = body.portInfos;
      return fake.aws(region,op,body);
    },
    approve: async () => true,
  });
  const quote = await dispatch({op:"cloudQuote",region:"us-east-1",os:"ubuntu"});
  const {id} = await dispatch({op:"cloudCreate",bundle:quote.plans[0].id});
  await dispatch({op:"cloudRefresh"});
  for (const [key, {port}] of Object.entries(optional)) {
    const update = {op:"cloudAccess",id,port,enabled:true,guests};
    const access = policy[profiles[key].recipe].public;
    installed = [];
    await assert.rejects(dispatch(update));
    installed = [key];
    if (!access.length) {
      await assert.rejects(dispatch(update));
      continue;
    }
    await dispatch(update);
    const expected = access.map(rule => {
      const [proto, offset] = rule.split("+");
      return proto + ":" + (port + Number(offset ?? 0));
    });
    assert.deepEqual(rules.filter(r => r.cidrs.includes(guests[0]+"/32")).map(r => r.protocol+":"+r.fromPort).sort(),expected.sort(),key);
    await dispatch({...update,enabled:false,guests:[]});
    assert.ok(!rules.some(r => r.cidrs.includes(guests[0]+"/32")));
  }
});
