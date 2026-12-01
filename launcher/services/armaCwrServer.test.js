const test = require('node:test');
const assert = require('node:assert/strict');
const dgram = require('node:dgram');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { buildLocalCwrConfig, prepareLocalCwr, waitForLocalCwr } = require('./armaCwrServer');

test('self-hosted password reaches both the server config and its internal peer', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-cwr-password-'));
  try {
    const gameDir = path.join(root,'game');
    for (const dir of ['BIN','DTA']) fs.mkdirSync(path.join(gameDir,dir),{recursive:true});
    fs.writeFileSync(path.join(gameDir,'PoseidonGame.exe'),'fixture');
    for (const password of ['', 'friends together']) {
      const result = prepareLocalCwr({gameDir,runtimeRoot:path.join(root,'runtime'),partyId:'test',port:1985,
        settings:{password},platform:'win32'});
      assert.equal(result.args[result.args.indexOf('--password')+1],password);
      const config = fs.readFileSync(result.args[result.args.indexOf('--config')+1],'utf8');
      assert.ok(config.includes(`password="${password}";`));
    }
  } finally { fs.rmSync(root,{recursive:true,force:true}); }
});
test('self-hosted and VPS ARMA settings produce the same native configuration', async () => {
  const { buildCwrConfig } = await import('../../platform/game-host/armaCwr.js');
  for (const settings of [{}, {maxPlayers:12,mission:'01Cooperative.Abel',difficulty:'veteran',password:'friends',voiceOverNet:false,votePercent:75,voteMissionPlayers:3}]) {
    assert.equal(buildLocalCwrConfig(settings,"Alice's party"), buildCwrConfig({name:"Alice's party",settings:{ maxPlayers:16, ...settings }},64));
  }
  for (const settings of [{mission:'../elsewhere'}, {password:'";shutdown;'}, {voiceOverNet:'yes'}, {maxPlayers:999}, {exec:'evil'}]) assert.throws(() => buildLocalCwrConfig(settings));
});
test('local readiness needs a valid Remastered response, not merely a process', async () => {
  const { frameCwrPacket } = await import('../../platform/game-host/armaCwrQuery.js');
  const socket=dgram.createSocket('udp4');
  await new Promise(resolve=>socket.bind(0,'127.0.0.1',resolve));
  const port=socket.address().port;
  try {
    socket.on('message',(request,remote)=>{
      const reply=Buffer.alloc(434);
      reply.writeUInt32LE(0xfff1e8ac,0); reply.writeInt32LE(305,260); reply.writeUInt32LE(request.readUInt32LE(8),324); reply.writeUInt16LE(port,318);
      socket.send(frameCwrPacket(reply,42),remote.port,remote.address);
    });
    assert.equal(await waitForLocalCwr(port,()=>true,1000),true);
    assert.equal(await waitForLocalCwr(port,()=>false,1000),false);
    socket.removeAllListeners('message');
    assert.equal(await waitForLocalCwr(port,()=>true,20),false);
  } finally { socket.close(); }
});
