import { describe, expect, it } from 'vitest';
import { parseArmaCwrServers } from './arma-cwr';

describe('Remastered public discovery', () => {
  const now = 1000000;
  const row = {app:'CWR', address:'1.2.3.4', hostport:1985, lastSeenUnixMs:now, observedReachable:true, hostname:'FDF night', numplayers:4, maxplayers:14, mod:'fdf-mod-1.3'};
  it('selects FDF and reports human slots without transport-reserved seats', () => {
    expect(parseArmaCwrServers([row], now)[0]).toMatchObject({editionSlug:'fdfmod', players:4, maxPlayers:12, bots:null});
  });
  it('drops stale, unreachable, malformed and duplicate addresses', () => {
    expect(parseArmaCwrServers([row,row,{...row,address:'bad'},{...row,lastSeenUnixMs:0},{...row,observedReachable:false}],now)).toHaveLength(1);
  });
  it('does not turn an invalid occupancy into an empty server', () => {
    expect(parseArmaCwrServers([{...row,numplayers:99}],now)[0].players).toBeNull();
  });
});
