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
  return {
    'get-party-version': () => ({ version: 'fixed' }),
    'get-party-chat': () => ({ messages: [] }),
    'get-party-content': () => ({ mods: [], editions: [] }),
    'get-party-sync': () => {
      record({ event: 'party-read', published });
      return { friends: [], incoming: [], outgoing: [], discoverable: [], myParties: [{
        id: 'version-party', name: 'Version test party', gameSlug: 'smoke-fixture', gameTitle: 'Smoke Fixture Game',
        status: 'forming', visibility: 'private', leaderId: 'smoke-host', leaderUsername: 'Fixture Host',
        maxSize: 4, members, editionSlug: 'official', hostMode: 'self', voiceEnabled: false,
        configSync: { allInSync: true, hostUserId: 'smoke-host', hostUsername: 'Fixture Host', referenceSource: 'host',
          editionSlug: 'official', modSlugs: ['fixture-mod'], members: members.map(member => ({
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
