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
  for (const port of [5155, 3979, 28460, 5556, 46631]) {
    await dispatch({ ...update, port });
    assert.deepEqual((await read(port)).guests, update.guests);
    if (port === 5155 || port === 3979) {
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
