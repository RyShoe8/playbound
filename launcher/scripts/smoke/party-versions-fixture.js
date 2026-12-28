const fs = require('node:fs');
const path = require('node:path');

module.exports = (root, mode) => {
  let installed = false;
  let published = false;
  const record = event => fs.appendFileSync(path.join(root, 'party-version-events.jsonl'), JSON.stringify(event) + '\n');
  const members = [
    { userId: 'smoke-host', username: 'Fixture Host', role: 'leader', ready: false },
    { userId: 'smoke-user', username: 'Smoke User', role: 'member', ready: false },
  ];
  if (mode === 'showcase' || mode === 'servers') {
    members[0].username = "Rook";
    members[0].ready = true;
    members[1].username = "Juniper";
    members.push({userId:"wing",username:"Sidewinder",ready:true,role:"member"});
    published = true;
  }
  return {
    ...(mode==='servers'?{
      'get-servers':()=>({supported:true,servers:Array.from({length:60},(_,i)=>({
        // The picker measures public IPv4 rows only. The ping-hosts stub below handles all timings.
        id:'provider-'+i,host:'8.8.8.'+(1+Math.floor(i/2)),port:26000,players:2,maxPlayers:8,
        gameType:'Arena',name:'Very long multiplayer game server name for the public server browser '+Math.floor(i/2),map:'Stormkeep'
      }))}),
      'ping-hosts':(_,hosts)=>hosts.map(h=>({id:h.id,ms:34})),
    }:{}),
    'get-party-version': () => ({ version: 'fixed' }),
    'get-party-chat': () => ({ messages: [] }),
    'get-party-content': () => ({ mods: [], editions: [] }),
    'get-party-sync': () => {
      record({ event: 'party-read', published });
      return { friends: [], incoming: [], outgoing: [], discoverable: [], myParties: [{
        id: 'version-party', name: mode==='showcase'?'Friday Night Arena':'Version test party', gameSlug: 'smoke-fixture', gameTitle: mode==='showcase'?'Xonotic':'Smoke Fixture Game',
        status: 'forming', visibility: 'private', leaderId: mode==='servers'?'smoke-user':'smoke-host', leaderUsername: members[0].username,
        maxSize: mode==='showcase'?12:4, members, editionSlug: 'official', hostMode: mode==='servers'?'public':'self', voiceEnabled: false,
        ...(mode === 'showcase' ? {capacity:{cap:12,capacity:12,baseSeats:8,seatsRemaining:9,poolAvailable:15,poolTotal:18,
          source:"community",boost:{state:"available",seats:4,extraSeats:4}}} : {}),
        actions: ['servers','showcase'].includes(mode) ? {ready:{enabled:true,visible:true,label:'Ready up',icon:'check',tone:'primary'},notes:[]} : undefined,
        configSync: { allInSync: true, hostUserId: 'smoke-host', hostUsername: members[0].username, referenceSource: 'host',
          editionSlug: 'official', modSlugs: mode==='showcase'?[]:['fixture-mod'], members: members.map(member => ({
            ...member, isHost: member.userId === 'smoke-host', hasGame: true, hasEdition: true, missingMods: [],
            versionGaps: member.userId === 'smoke-user' && (!published || mode === 'still-different')
              ? [{ kind: 'mod', slug: 'fixture-mod', theirs: published ? '3.0' : '1.0', host: '2.0', behind: !published }]
              : [],
          })) },
      }] };
    },
    'install-mod': async (_event, slug) => {
      if (slug !== 'fixture-mod') throw new Error('Unexpected mod');
      record({ event: 'install' });
      installed = true;
      return { status: 'installed' };
    },
    'sync-library-now': async (_event, options) => {
      if (!options.force) return { connected: true };
      record({ event: 'sync-start', installed });
      await new Promise(resolve => setTimeout(resolve, 350));
      if (mode === 'sync-failed') return { connected: false };
      published = installed;
      record({ event: 'sync-finished', published });
      return { connected: true };
    },
  };
};
