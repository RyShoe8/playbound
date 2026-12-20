const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { checkOpenArena } = require("./arenaReachability");
const { previewProvider } = require("./cloudPreview");
const { provision } = require("./lightsail");
test("DDNet requires a matching challenge, configured map and correct port", async () => {
  for (const wrong of ["port", "challenge", "map", null]) {
    const socket = new EventEmitter();
    socket.close = () => {};
    socket.send = (request, port, address) => {
      assert.equal(request.subarray(10, 14).toString(), "gie3");
      const fields = [
        String(request[14] + (wrong === "challenge" ? 1 : 0)),
        "0.6",
        "PlayBound",
        wrong === "map" ? "dm9" : "Gold Mine",
        "DDRace",
        "0",
        "0",
        "6",
        "0",
        "6",
      ];
      socket.emit(
        "message",
        Buffer.concat([
          Buffer.alloc(10, 255),
          Buffer.from("inf3" + fields.join("\0") + "\0"),
        ]),
        { address, port: wrong === "port" ? 8303 : port },
      );
    };
    assert.equal(
      await checkOpenArena("203.0.113.7", () => socket, 30, 28460),
      !wrong,
    );
  }
});
test("Teeworlds handshake verifies the exact room, challenge and map", async () => {
  for (const good of [true, false]) {
    const s = new EventEmitter();
    s.close = () => {};
    s.send = (packet, port, address) => {
      assert.equal(port, 8305);
      if (packet.length === 519) {
        const token = packet.subarray(8, 12);
        s.emit(
          "message",
          Buffer.concat([
            Buffer.from([4, 0, 0]),
            token,
            Buffer.from([5, 1, 2, 3, 4]),
          ]),
          { port, address },
        );
      } else {
        const reply = Buffer.concat([
          Buffer.from([33]),
          packet.subarray(5, 9),
          packet.subarray(1, 5),
          Buffer.from("ffffffff696e663301", "hex"),
          Buffer.from("0.7.5\0PlayBound\0\0dm6\0DM\0"),
        ]);
        s.emit("message", reply, { port: 8303, address });
        if (!good) reply[1] ^= 1;
        s.emit("message", reply, { port, address });
      }
    };
    assert.equal(await checkOpenArena("203.0.113.7", () => s, 30, 8305), good);
  }
  assert.throws(() => checkOpenArena("203.0.113.7", undefined, 30, 22));
});
test("requires a matching OpenArena reply and releases the socket on timeout", async () => {
  for (const expected of [true, false]) {
    const s = new EventEmitter();
    let closed = false;
    s.close = () => {
      closed = true;
    };
    s.send = (buffer, port, address) => {
      assert.equal(port, 27960);
      const [, challenge] = buffer.subarray(4).toString().trim().split(" ");
      const response = (value) =>
        Buffer.concat([
          Buffer.alloc(4, 255),
          Buffer.from(
            "statusResponse\n\\mapname\\oa_dm1\\challenge\\" + value + "\n",
          ),
        ]);
      s.emit("message", response(challenge), { port: 1, address });
      s.emit("message", response(expected ? challenge : "wrong"), {
        port,
        address,
      });
    };
    assert.equal(await checkOpenArena("203.0.113.7", () => s, 20), expected);
    assert.equal(closed, true);
  }
  for (const host of ["127.0.0.1", "172.16.0.1", "169.254.169.254", "::1"])
    assert.throws(() => checkOpenArena(host));
});
test("checks only the current instance IP after verifying the owner and game", async () => {
  const fake = previewProvider(),
    hits = [];
  const { dispatch } = provision({
    ...fake,
    probe: async (ip) => {
      hits.push(ip);
      return true;
    },
  });
  const q = await dispatch({
    op: "cloudQuote",
    region: "us-east-1",
    os: "ubuntu",
  });
  const { id } = await dispatch({ op: "cloudCreate", bundle: q.plans[0].id });
  await dispatch({ op: "cloudRefresh" });
  await assert.rejects(dispatch({ op: "cloudCheck", id: "wrong" }));
  const reply = await dispatch({ op: "cloudCheck", id, address: "127.0.0.1" });
  assert.match(reply.message, /replied/);
  assert.deepEqual(hits, ["203.0.113.7"]);
});
