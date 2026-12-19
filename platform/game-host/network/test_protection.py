import unittest
from unittest.mock import patch
import tempfile
from pathlib import Path
import protection as p
import leases


class ProtectionTest(unittest.TestCase):
    def setUp(self):
        self.row=dict(key='test',game='cs2',port=27030,ports=['27030/udp'],state='open')

    def test_rules(self):
        passive=p.rules([self.row])
        self.assertNotIn(' drop',passive)
        self.assertNotIn('set armed',passive)
        self.assertNotIn('pb_room_leases',passive)
        guarded=p.rules([self.row],True)
        self.assertIn('timeout 20s',guarded)
        self.assertIn('ip6 saddr . udp dport',guarded)
        self.assertIn(p.RATES['source'][2],guarded)
        self.assertNotIn('armed_busy',guarded)
        self.assertNotIn('add element',p.arm([self.row],set()))
        self.assertIn('armed_source { 27030 }',p.arm([self.row],{0}))

    def test_observe_and_recovery(self):
        m=dict(attempts=90,rejected=0,pps=500,invalid=0)
        base=(180,True,300,40)
        state={}
        for _ in range(10): self.assertEqual(p.decide(m,base,state,False)[0],'elevated')
        m['rejected']=200
        for _ in range(3): level,_=p.decide(m,base,state,False)
        self.assertEqual(level,'defensive')
        for _ in range(3): level,_=p.decide(m,base,state,True)
        self.assertEqual(level,'emergency')
        for args in [('observe',True,True,True),('auto',False,True,True),('auto',True,False,True),
                     ('elevate',False,True,True),('baseline',True,True,True),('auto',True,True,False)]:
            mode,ready,enabled,supported=args
            self.assertFalse(p.permitted(mode,ready,level,enabled,supported))
        self.assertTrue(p.permitted('auto',True,level,True,True))
        for i in range(12):
            self.assertEqual(p.decide(dict.fromkeys(m,0),base,state,False)[0],'normal' if i==11 else 'recovery')

    def test_non_query_surge_alerts_without_arming(self):
        s={}
        m=dict(pps=2000,rejected=900,attempts=0,invalid=200)
        for _ in range(6):level,_=p.decide(m,(180,True,300,40),s,True)
        self.assertEqual(level,'emergency')
        self.assertEqual(s['hits'],0)

    def test_history(self):
        db=p.database(':memory:')
        metrics=dict(pps=40,rx=1,tx=2,attempts=10,rejected=0,filtered=0)
        for i in range(168):
            p.record(db,i*3600,'x','a',metrics,True)
            p.record(db,i*3600,'x','a',metrics,True)
        self.assertFalse(p.baseline(db,168*3600,'a')[1])
        db.execute('update samples set n=360')
        self.assertFalse(p.baseline(db,168*3600,'a')[1])
        self.assertEqual(p.baseline(db,168*3600,'a')[0],84)
        db.execute('update samples set n=720')
        self.assertTrue(p.baseline(db,168*3600,'a')[1])
        self.assertFalse(p.baseline(db,168*3600,'b')[1])
        p.record(db,3600,'x','a',metrics,False)
        self.assertFalse(p.baseline(db,168*3600,'a')[1])
        db.close()

    def test_no_credentials_and_dual_gate(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(leases,'ROOT',Path(tmp)):
            leases.save_roster([self.row],[dict(pid=3,password='private',edition='test')],1)
            self.assertNotIn('private',str(leases.load('roster',{})))
            with self.assertRaises(ValueError):leases.configure([self.row],'auto','test','admin')
            with self.assertRaises(ValueError):leases.configure([self.row],'observe','test','')
            leases.configure([self.row],'baseline','test','admin')
            self.assertEqual(leases.load('modes',{})['test']['mode'],'baseline')
