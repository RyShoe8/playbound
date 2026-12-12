const fs = require('node:fs');
const path = require('node:path');

module.exports = function armaFixture(root) {
  const game = 'arma-cold-war-assault-remastered';
  const options = [
    { key: 'official', label: 'Remastered — base game', editionSlug: 'official', modSlugs: [] },
    { key: 'fdfmod', label: 'FDFMOD', editionSlug: 'fdfmod', modSlugs: [] },
    { key: 'arma-cwr-mfcti', label: 'MFCTI', editionSlug: 'official', modSlugs: ['arma-cwr-mfcti'] },
    { key: 'arma-cwr-amazing-animation', label: 'Amazing Animation', editionSlug: 'official', modSlugs: ['arma-cwr-amazing-animation'] },
  ];
  let party = {
    id: 'arma-smoke-party', name: 'ARMA test party', gameSlug: game, gameTitle: 'ARMA Remastered',
    leaderId: 'smoke-user', hostMode: 'dedicated', status: 'forming', visibility: 'private',
    editionSlug: 'official', modSlugs: [], maxSize: 8, hosted: { enabled: true, status: 'none' },
    members: [{ userId: 'smoke-user', username: 'Smoke User', ready: false }],
    configSync: { gameSlug: game, editionSlug: 'official', modSlugs: [], members: [], allInSync: true, referenceSource: 'party' },
  };
  const record = value => fs.appendFileSync(path.join(root, 'arma-actions.jsonl'), JSON.stringify(value) + '\n');
  const versionTest = process.env.PLAYBOUND_SMOKE_VERSION_GAP === '1';
  let installedUpdate = false;
  if (versionTest) {
    const slug = 'arma-cwr-mfcti';
    party.leaderId = 'host';
    party.members.unshift({userId:'host', username:'Host', ready:true});
    party.modSlugs = [slug];
    party.configSync = {...party.configSync, hostUserId:'host', hostUsername:'Host', modSlugs:[slug],
      members: party.members.map(member => ({...member, hasGame:true, hasEdition:true, missingMods:[],
        isHost:member.userId === 'host', versionGaps: member.userId === 'host' ? [] :
          [{kind:'mod', slug, theirs:'1.0', host:'1.1', behind:true}]}))};
  }
  return {
    'get-parties': () => ({ myParties: [party], discoverable: [] }),
    'get-party-sync': () => ({ friends: [], incoming: [], outgoing: [], myParties: [party], discoverable: [] }),
    'get-party-content': () => ({ options }),
    'get-party-version': () => ({}),
    'get-party-chat': () => ({ messages: [] }),
    'get-saved-worlds': () => ({ worlds: [] }),
    'update-party': (_event, id, patch) => {
      const option = options.find(item => item.key === patch.cwrContent);
      if (id !== party.id || !option) throw new Error('Unexpected ARMA smoke mutation');
      record({ action: 'content', key: option.key });
      party = { ...party, editionSlug: option.editionSlug, modSlugs: option.modSlugs,
        configSync: { ...party.configSync, editionSlug: option.editionSlug, modSlugs: option.modSlugs } };
      return { party };
    },
    'install': () => { throw new Error('The owned ARMA base game must not be installed again'); },
    'install-mod': (_event, slug) => {
      record({ action: 'install-mod', slug });
      installedUpdate = true;
      return { status: 'installed' };
    },
    ...(versionTest ? {'sync-library-now': () => {
      if (installedUpdate) {
        record({action:'report-version', version:'1.1'});
        party.configSync.members.find(member => !member.isHost).versionGaps = [];
      }
      return {connected:true};
    }} : {}),
  };
};

module.exports.verifyInstallPaths = function verifyInstallPaths(root) {
  const official = path.join(root, 'owned-remastered');
  const fdf = path.join(root, 'fdf-edition');
  const binary = process.platform === 'win32' ? 'PoseidonGame.exe' : 'PoseidonGame';
  for (const dir of [official, fdf]) {
    for (const name of ['BIN', 'DTA']) fs.mkdirSync(path.join(dir, name), { recursive: true });
    fs.writeFileSync(path.join(dir, binary), 'fixture only');
  }
  const core = require('../../services/main/core');
  core.saveState({ 'arma-cold-war-assault-remastered': {
    dir: fdf, exe: path.join(fdf, binary), editionSlug: 'fdfmod',
    editions: {
      official: { dir: official, exe: path.join(official, binary), editionSlug: 'official' },
      fdfmod: { dir: fdf, exe: path.join(fdf, binary), editionSlug: 'fdfmod' },
    },
  } });
  const fixes = require('../../services/main/gameFixes');
  if (process.platform === 'darwin') {
    // The UI is cross-platform; this retail engine only ships Windows/Linux.
    require('node:assert/strict').throws(() => fixes.resolveModTargetDir(
      'arma-cold-war-assault-remastered', '.', null, 'arma-cwr-mfcti'), /supports Windows and Linux/);
    fs.writeFileSync(path.join(root, 'arma-install-paths.json'), JSON.stringify({ supported: false }));
    return;
  }
  fs.writeFileSync(path.join(root, 'arma-install-paths.json'), JSON.stringify({
    supported: true,
    target: fixes.resolveModTargetDir('arma-cold-war-assault-remastered', '.', null, 'arma-cwr-mfcti'),
    ready: fixes.isBaseGameReady('arma-cold-war-assault-remastered'), official,
  }));
};
