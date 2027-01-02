import unittest, tempfile, json, runpy, subprocess
from pathlib import Path
from unittest.mock import patch
import leases as m

class Leases(unittest.TestCase):
    def setUp(self):
        self.room=dict(key='customer1',game='counter-strike-2',port=27030)
    def test_limits(self):
        for slug,s in m.PROFILES.items():
            self.assertRaises(ValueError,m.ports,slug,s['last']+1)
            self.assertRaises(ValueError,m.ports,slug,s['first']-1)
            if s['stride']>1:self.assertRaises(ValueError,m.ports,slug,s['first']+1)
            self.assertIsInstance(m.ports(slug,s['first']),set)
        self.assertRaises(ValueError,m.ports,'unknown',22)
        self.assertRaises(ValueError,m.ports,'openspades',True)
    def test_arma3_room_boundaries(self):
        for base in (2402,2408,2414,2420):
            self.assertEqual(m.ports("arma-3",base),{("udp",base+i) for i in range(5)})
            self.assertRaises(ValueError,m.ports,"arma-3",base+5)
    def test_private_listeners_do_not_qualify_for_port_leases(self):
        rows = [
            '0000000000000000FFFF00000100007F', # IPv4-mapped localhost
            '00000000000000000000000001000000', # IPv6 localhost
            '00000000000000000000000000000000', # wildcard
            '0000000000000000FFFF00000100000A', # IPv4-mapped non-loopback
        ]
        data='header\n'+'\n'.join(f'0: {ip}:80A2 0 0A 0 0 0 0 0 {n}' for n,ip in enumerate(rows))
        with patch.object(Path,'exists',lambda path:path.name=='tcp6'),patch.object(Path,'read_text',return_value=data):
            self.assertEqual(m.socket_owners(),{('tcp',32930):{'2','3'}})
    def test_minecraft_room_boundaries(self):
        for game,first,last,protocols in [('minecraft-java',32930,32949,{'tcp'}),('minecraft-bedrock',39132,39149,{'tcp','udp'})]:
            for port in range(first,last+1):
                row={**self.room,'game':game,'port':port}
                sockets={(p,port) for p in protocols}
                self.assertEqual(m.ports(game,port),sockets)
                leases,report=m.plan([row],set(),lambda r,e:sockets)
                self.assertEqual(set(leases),sockets)
                self.assertEqual(report[0]['state'],'open')
                for blocked,owned in [(set(),set()),({row['key']},sockets),(set(),sockets-{('tcp',port)})]:
                    self.assertFalse(m.plan([row],blocked,lambda r,e:owned)[0])
            for port in (first-1,last+1,25565,19132):
                self.assertRaises(ValueError,m.ports,game,port)
    def test_spacemen_exposes_only_the_bound_steam_query_socket(self):
        for port in range(28490,28500,2):
            self.assertEqual(m.ports("unfortunate-spacemen",port),{("udp",port+1)})
            self.assertRaises(ValueError,m.ports,"unfortunate-spacemen",port+1)
        row={**self.room,'game':'unfortunate-spacemen','port':28490}
        for blocked,owns,state in [(False,False,'unbound'),(True,True,'quarantined'),(False,True,'open')]:
            leases,report=m.plan([row],{row['key']} if blocked else set(),lambda r,e:e if owns else set())
            self.assertEqual(report[0]['state'],state)
            self.assertEqual(set(leases),{('udp',28491)} if state=='open' else set())
    def test_console_not_public(self):
        self.assertEqual(m.ports('counter-strike-2',27030),{('udp',27030)})
        self.assertEqual(m.ports('openspades',32887),{('udp',32887)})
        self.assertEqual(m.ports('unreal-tournament',27770),{('udp',27770),('udp',27771)})
        self.assertNotIn(('tcp',23521),m.ports('trackmania',23520))
        self.assertEqual(m.ports('aneurism-iv',27700),set())
    def test_conflict(self):
        self.assertRaises(ValueError,m.plan,[self.room,dict(self.room,key='party',game='cs2')],set(),lambda r,e:e)
    def test_empty_and_blocked(self):
        for leases,report in [m.plan([self.room],{'customer1'},lambda r,e:e),m.plan([self.room],set(),lambda r,e:set())]:
            self.assertEqual(leases,{})
            self.assertNotEqual(report[0]['state'],'open')
    def test_renew_only_touches_private_sets(self):
        script=m.renew({('tcp',46631):'room'})
        self.assertNotIn('delete table',script)
        self.assertIn('flush set inet pb_room_leases udp_leases',script)
        self.assertIn('add element inet pb_room_leases tcp_leases { 46631 }',script)
    def test_netbird_does_not_trigger_drift(self):
        tunnel={'rule':{'expr':[{'match':{'op':'==','left':{'meta':{'key':'iifname'}},'right':'wt0'}},{'counter':{'packets':1,'bytes':5}},{'accept':None}]}}
        def digest(rows):
            with patch.object(m,'run',return_value=json.dumps({'nftables':rows})):
                return m.fingerprint()
        self.assertEqual(digest([]),digest([tunnel]))
        tunnel['rule']['expr'][0]['match']['right']='eth0'
        self.assertNotEqual(digest([]),digest([tunnel]))
    def test_kernel_timeout_forms(self):
        self.assertEqual(m.observed_ports({'nftables':[{'set':{'name':'udp_leases','elem':[27030,{'elem':{'val':27031,'expires':61}}]}}]}),{('udp',27030),('udp',27031)})
    def test_batch(self):
        s=m.batch({('udp',27030):'customer1'})
        self.assertIn('timeout 300s',s)
        self.assertIn('elements = { 27030 }',s)
        self.assertNotIn('flush ruleset',s)
        leased=[line for line in m.batch({}).splitlines() if line.startswith((' set tcp_leases ',' set udp_leases '))]
        self.assertEqual(len(leased),2)
        self.assertTrue(all('elements =' not in line for line in leased))
        self.assertNotIn('8741',s.split('dport { ')[1].split(' }')[0].split(', '))
    def test_classes_match_game_sockets(self):
        groups=m.limit_groups()
        self.assertIn(27030,groups['source'])
        self.assertIn(27032,groups['connect'])  # Hurry Curry TCP and CS2 UDP overlap.
        self.assertIn(27032,groups['source'])
        self.assertIn(28070,groups['quake'])
        self.assertIn(27771,groups['query'])
        self.assertNotIn(27770,groups['query'])
        self.assertNotIn(32886,groups['connect'])
        self.assertFalse(groups['initial'] & groups['busy'])
        self.assertFalse(groups['query'] & (groups['initial'] | groups['busy']))
        for game,spec in m.PROFILES.items():
            self.assertEqual(set(spec['limits']),set(spec['public']),game)
        with patch.dict(m.PROFILES['cs2'],limits={'udp':'query'}):
            with self.assertRaises(ValueError):m.limit_groups()

    def test_filters_before_accept_and_counters_survive_renew(self):
        rules=m.batch({('udp',27030):'a',('tcp',27032):'b'})
        for kind,(rate,burst,selector) in m.RATES.items():
            proto='tcp' if kind=='connect' else 'udp'
            for family in ('ip','ip6'):
                marker=f'update @meter_{kind}_{family} '
                rule=next(line for line in rules.splitlines() if marker in line)
                self.assertIn(f'{proto} dport @{proto}_leases',rule)
                self.assertIn(f'{family} saddr . {proto} dport',rule)
                self.assertIn(f'limit rate over {rate}/second burst {burst} packets',rule)
                self.assertIn(selector,rule)
                self.assertLess(rules.index(marker),rules.index('meta mark set'))
                self.assertIn(f'counter name dropped_{kind} drop',rule)
        self.assertNotIn('meter_',m.renew({}))
        self.assertNotIn('counter',m.renew({}))

    def test_counter_updates_are_not_policy_drift(self):
        def snapshot(count):
            return {'nftables':[{'counter':{'name':'dropped_quake','packets':count,'bytes':count*32}}]}
        self.assertEqual(m.rate_counts(snapshot(12)),{'quake':12})
        with patch.object(m,'rules_snapshot',side_effect=[snapshot(0),snapshot(12)]):
            self.assertEqual(m.fingerprint(),m.fingerprint())

    def test_recovery(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(m,'ROOT',Path(tmp)),patch.object(m,'socket_owners',return_value={}),patch.object(m,'owns',side_effect=lambda p,i,s,e:e),patch.object(m,'run',return_value=''),patch.object(m,'bridge'),patch.object(m,'fingerprint',return_value='clean'):
            manager=m.Manager()
            req=dict(action='sync',rooms=[self.room])
            self.assertEqual(manager.dispatch(req)['rooms'][0]['state'],'open')
            manager.dispatch(dict(req,action='block',key='customer1'))
            manager=m.Manager()
            self.assertEqual(manager.dispatch(req)['rooms'][0]['state'],'quarantined')
            manager.dispatch(dict(req,action='release',key='customer1'))
            self.assertEqual(manager.dispatch(dict(req,rooms=[]))['rooms'],[])
            self.assertFalse(manager.leases)

    def test_restart_reports_no_orphans_before_the_first_sync(self):
        with patch.object(m,'load',side_effect=lambda name,default:default),patch.object(m,'audit') as audit,patch.object(m,'rules_snapshot',return_value={'nftables':[]}),patch.object(m,'observation',return_value=None),patch.object(m,'observed_ports',return_value={('udp',27030)}):
            manager=m.Manager()
            self.assertEqual(manager.dispatch(dict(action='status'))['orphans'],0)
            audit.assert_not_called()
            manager.last=1
            self.assertEqual(manager.dispatch(dict(action='status'))['orphans'],1)
            self.assertEqual([c.args[0] for c in audit.call_args_list],['ORPHANED_ACCESS','FIREWALL_DRIFT'])

if __name__=='__main__':unittest.main()
