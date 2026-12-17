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
        self.assertNotIn('elements =',m.batch({}))
        self.assertNotIn('8741',s.split('dport { ')[1].split(' }')[0].split(', '))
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
if __name__=='__main__':unittest.main()
