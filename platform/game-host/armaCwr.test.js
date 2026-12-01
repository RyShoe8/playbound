import test from 'node:test';
import assert from 'node:assert/strict';
import dgram from 'node:dgram';
import { cwrCrc32, frameCwrPacket, parseCwrReply, queryArmaCwr } from './armaCwrQuery.js';
import { buildCwrConfig, cwrEditionFolder, createCwrRecipe } from './armaCwr.js';

function reply(serial, players = 3, port = 1985) {
  const body = Buffer.alloc(434);
  body.writeUInt32LE(0xfff1e8ac, 0);
  body.write('PlayBound', 4);
  body.writeInt32LE(305, 260);
  body.writeInt32LE(16, 312);
  body.writeUInt16LE(port, 318);
  body.writeInt32LE(players, 320);
  body.writeUInt32LE(serial, 324);
  body.write('fdf-mod-1.3', 328);
  return frameCwrPacket(body, 42);
}
test('validates Remastered wire CRC, serial, length and human counts', () => {
  assert.equal(cwrCrc32(Buffer.from('123456789')), 0xcbf43926);
  assert.equal(parseCwrReply(reply(7), 7).players, 3);
  assert.equal(parseCwrReply(reply(7), 7).maxPlayers, 14);
  assert.equal(parseCwrReply(reply(7), 8), null);
  assert.equal(parseCwrReply(reply(7, -1), 7), null);
  assert.equal(parseCwrReply(reply(7, 99), 7), null);
  const corrupt = reply(7); corrupt[40] ^= 1;
  assert.equal(parseCwrReply(corrupt, 7), null);
  assert.equal(parseCwrReply(Buffer.alloc(4), 7), null);
});
test('asks a real UDP responder and retains timeout as unknown', async () => {
  const server = dgram.createSocket('udp4');
  await new Promise(resolve => server.bind(0, '127.0.0.1', resolve));
  const port = server.address().port;
  try {
    server.on('message', (request, remote) => {
      assert.equal(request.readUInt32LE(24), 0xeee191ae);
      server.send(reply(request.readUInt32LE(8), 0, port), remote.port, remote.address);
    });
    assert.equal((await queryArmaCwr(port)).players, 0);
    server.removeAllListeners('message');
    assert.equal(await queryArmaCwr(port, '127.0.0.1', 30), null);
  } finally { server.close(); }
});
test('selects reviewed editions, caps slots and rejects config injection', () => {
  assert.equal(cwrEditionFolder('fdfmod'), 'finmod');
  assert.equal(cwrEditionFolder('csla-ii'), '@CSLA');
  assert.throws(() => cwrEditionFolder('../evil'));
  assert.match(buildCwrConfig({ settings: { maxPlayers: 32 } }, 16), /maxPlayers=16;/);
  assert.match(buildCwrConfig({ settings: { voiceOverNet: false, votePercent: 75, voteMissionPlayers: 2 } }), /voiceOverNet=0;\nvoteThreshold=0.75;\nvoteMissionPlayers=2;/);
  assert.throws(() => buildCwrConfig({ settings: { votePercent: 101 } }));
  assert.throws(() => buildCwrConfig({ settings: { voiceOverNet: 'true;shutdown' } }));
  assert.match(buildCwrConfig({ settings: { mission: '01Cooperative.Abel', difficulty: 'veteran' } }), /cadetMode=0/);
  assert.throws(() => buildCwrConfig({ name: 'bad";maxPlayers=99;' }));
  assert.throws(() => buildCwrConfig({ settings: { mission: '../world' } }));
  assert.throws(() => createCwrRecipe({ gamesRoot: '/games', homeRoot: '/data', playerLimit: () => 16 }).prepareSpawn(1985, { customerOwned: true }), /isolation/);
});

test('password-protected startup authenticates the native internal peer too', () => {
  const recipe = createCwrRecipe({ gamesRoot: '/games', homeRoot: '/data', playerLimit: () => 8 });
  for (const password of ['', 'friends together']) {
    const ctx = { partyId: 'password-test', settings: { password } };
    assert.match(buildCwrConfig(ctx), new RegExp(`password="${password}";`));
    const args = recipe.args(1985, ctx);
    assert.equal(args[args.indexOf('--password') + 1], password);
  }
});
