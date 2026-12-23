const test = require("node:test");
const assert = require("node:assert/strict");
const { spawn, spawnSync } = require("node:child_process");
const { once } = require("node:events");
const { createInterface } = require("node:readline");
const path = require("node:path");
const { exercise, profiles } = require("./rooms.cjs");
const catalog = require("../../launcher/services/selfHosted/games.json");

test("Ubuntu control and snapshot protocol covers every standard profile", async () => {
  const child = spawn(process.platform === "win32" ? "python" : "python3", ["-B", path.join(__dirname, "room_fixture.py")], {
    stdio: ["pipe", "pipe", "inherit"],
  });
  const end = once(child, "close");
  const replies = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  const rows = profiles("linux");
  assert.deepEqual(rows.map(row=>row.game).sort(), [...Object.keys(catalog).filter(k => !catalog[k].steam?.key),
    "bombsquad","freedoom:zandronum","wolfenstein-enemy-territory","quake-ii-enhanced:original","vintage-story",
    "star-wars-jedi-knight-ii","medal-of-honor-allied-assault","unreal-tournament",
    "triplea","trackmania","team-fortress-2:open-fortress","goldeneye-source","arma-3",
    "deus-ex-goty-edition:hx-coop","soldier-of-fortune-platinum-edition","re-volt-rvgl:rvgl-online",
    "battlefield-1942-anthology","soldier-of-fortune-platinum-edition:openmerc",
    "arma-cold-war-assault-remastered","arma-cold-war-assault-remastered:csla-ii","arma-cold-war-assault-remastered:fdfmod"].sort());
  try {
    for (const row of rows) {
      await exercise(row, async request => {
        child.stdin.write(JSON.stringify(request) + "\n");
        return JSON.parse((await replies.next()).value);
      });
    }
  } finally {
    child.stdin.end();
    assert.equal((await end)[0], 0);
  }
});

test("Windows checks exact game IDs, delayed readiness, settings, worlds and lobby limits", async () => {
  const rows = profiles("win32");
  assert.deepEqual(rows.map(r => r.game), Object.keys(catalog).filter(k => catalog[k].windows).concat("bombsquad","wolfenstein-enemy-territory","freedoom:zandronum"));
  for (const row of rows) {
    let limit, map = row.maps[0], state = "stopped", backup = false;
    const actions = [];
    await exercise(row, request => {
      assert.equal(request.game, row.game);
      const {action} = request;
      actions.push(action);
      if (action === "configure") limit = request.limit;
      if (action === "start" || action === "restart") state = "starting";
      if (action === "status" && state === "starting") state = "online";
      if (action === "map") map = request.map;
      if (action === "stop") state = "stopped";
      if (action === "backup") backup = true;
      if (action === "restore" && !row.world) limit = 6;
      const port = row.game === "openarena" ? 27969 : catalog[row.game]?.port ?? {bombsquad:43210, "wolfenstein-enemy-territory":27950, "freedoom:zandronum":10666}[row.game];
      return { port, native:true, forge:true, service:true, rooms:[{port, state, map}],
        limit, backup, worldReady: !!row.world };
    }, async () => {});
    assert.equal(actions.includes("map"), !!row.maps.length);
    assert.equal(actions.includes("backup"), !row.lobby);
    assert.equal(actions.includes("restore"), !row.lobby);
    assert.equal(state, "stopped");
  }
});

test("a failed start is stopped, but preexisting rooms are never touched", async () => {
  const row = profiles("linux").find(game => game.lobby);
  const actions = [];
  await assert.rejects(exercise(row, ({action}) => {
    actions.push(action);
    return {rooms:[{port:row.port, state:"online"}]};
  }), /empty host/);
  assert.deepEqual(actions, ["status"]);
  actions.length = 0;
  await assert.rejects(exercise(row, ({action}) => {
    actions.push(action);
    if (action === "start") throw Error("private log detail");
    return {rooms:[]};
  }), /start: service communication failed/);
  assert.deepEqual(actions, ["status", "start", "stop"]);
});

test("refuse commands outside the opted-in disposable runner", () => {
  const result = spawnSync(process.execPath, [path.join(__dirname, "rooms.cjs")], {
    encoding:"utf8", env:{...process.env, PB_ALL_ROOMS:"false"},
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /approval required/);
});

test("a paired, missing or mismatched Windows endpoint blocks every room", async () => {
  const {runRooms} = require("./rooms.cjs");
  const rows = profiles("win32").reverse();
  for (const override of [{paired:"private-token"}, {rooms:[]}, {port:27960}]) {
    const actions = [], report = [];
    await assert.rejects(runRooms(rows, request => {
      actions.push(request);
      return {native:true, service:true, forge:true, port:27969,
        rooms:[{port:27969,state:"stopped"}], ...override};
    }, line => report.push(line)), /1 failed/);
    assert.deepEqual(actions, [{game:"openarena", action:"status"}]);
    assert.equal(report.at(-1), "0 passed, 1 failed, " + (rows.length - 1) + " untested");
    assert.doesNotMatch(report.join(" "), /private-token/);
  }
});

test("machine build fingerprints match the runtime and workflow", () => {
  const {builds,target} = require("./machine-builds.cjs");
  assert.deepEqual(builds(), require(target), "Run node self-hosted/ci/machine-builds.cjs");
});

test("qualification records exact results and excludes unavailable games from execution", async () => {
  const {runRooms} = require("./rooms.cjs");
  const rows = profiles("linux").filter(p=>p.requiresData || p.game==="luanti");
  const results = {};
  const summary = [];
  await assert.rejects(runRooms(rows, () => assert.fail("missing package launched"),
    line=>summary.push(line), results, new Set()), /1 failed/);
  assert.deepEqual(results, {luanti:"missing","battlefield-1943:reborn":"missing","quake-ii-enhanced:original":"missing",
    "arma-3":"missing","goldeneye-source":"missing","team-fortress-2:open-fortress":"missing",
    "deus-ex-goty-edition:hx-coop":"missing","soldier-of-fortune-platinum-edition":"missing",
    "star-wars-jedi-knight-ii":"missing","medal-of-honor-allied-assault":"missing",
    "arma-cold-war-assault-remastered":"missing","arma-cold-war-assault-remastered:csla-ii":"missing",
    "arma-cold-war-assault-remastered:fdfmod":"missing","soldier-of-fortune-platinum-edition:openmerc":"missing"});
  assert.match(summary.join(" "), /owner files required/);
});

test("imports a complete matrix for this run only, without host details", () => {
  const {validate} = require("./qualification.cjs");
  const run = {id:123,run_attempt:2,head_sha:"abc",updated_at:"2026-01-01"};
  const image = "ubuntu-24.04";
  const expected = {ubuntu:"digest"};
  const results = Object.fromEntries(profiles("linux").map(r=>[r.game,"untested"]));
  const report = {run:"123",attempt:"2",commit:"abc",image,digest:"digest",results,logs:"private"};
  assert.deepEqual(validate(report,image,run,expected).results,results);
  assert.ok(!("logs" in validate(report,image,run,expected)));
  for (const change of [{attempt:"1"},{run:"124"},{commit:"def"},{digest:"old"},
    {results:{}},{results:{...results,luanti:"maybe"}},{results:{...results,unknown:"passed"}}])
    assert.throws(()=>validate({...report,...change},image,run,expected));
});
