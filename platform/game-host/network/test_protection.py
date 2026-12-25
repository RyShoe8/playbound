import contextlib
import io
import json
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


class Stop(Exception):
    pass


class GameListTest(unittest.TestCase):
    """Drives the real loop with a fake firewall, since the crash was in the loop."""
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root=Path(self.tmp.name)
        self.ports=self.root/'room-ports.json'
        self.full=dict(p.PROFILES)
        def restore():
            p.PROFILES.clear()
            p.PROFILES.update(self.full)
        self.addCleanup(restore)
        self.applied=[]
        self.log=io.StringIO()

    def save(self,games):
        self.ports.write_text(json.dumps(games))

    def without_firestorm(self):
        return {k:v for k,v in self.full.items() if k!='firestorm'}

    def nft(self,*args,data=None):
        if 'list' in args:
            # Any wider listing also loads every rental guard table.
            self.assertEqual(args,('-j','-t','list','table','inet','pb_watch'))
            names=[line.split()[1] for line in self.applied[-1].splitlines() if line.startswith(' counter ') and '{ }' in line]
            return json.dumps(dict(nftables=[dict(counter=dict(table='pb_watch',family='inet',name=n,packets=0,bytes=0)) for n in names]))
        self.applied.append(data)
        return ''

    def run_loop(self,steps):
        """Runs one pass, then one more after each step."""
        rooms=[dict(key='a',game='cs2',port=27030,ports=['27030/udp'],state='open',kind='party',limits=['source']),
               dict(key='b',game='firestorm',port=28520,ports=['28520/udp'],state='open',kind='party',
                    limits=sorted(set(self.full['firestorm']['limits'].values())))]
        steps=iter(steps)
        def sleep(_):
            step=next(steps,None)
            if step is None:raise Stop
            step()
        node=([0]*4,0,0,0.0,None)
        with patch.object(leases,'ROOT',self.root),patch.object(p,'ROOT',self.root),\
             patch.object(p,'PORTS',self.ports),patch.object(p,'nft',self.nft),\
             patch.object(p,'policy_lock',contextlib.nullcontext),patch.object(p,'node_stats',lambda:node),\
             patch.object(p.time,'sleep',sleep),contextlib.redirect_stderr(self.log):
            leases.write('roster',dict(rooms=rooms,boot=p.BOOT,at=int(p.time.time())))
            with self.assertRaises(Stop):p.run()

    def test_repeated_room_changes_keep_measuring_surviving_rooms(self):
        self.save(self.full)
        clock=[100000]
        samples=[]
        # Room b alternates between counter 1 and counter 0. Room a always
        # changes identity, so its previous tenant's rates must never appear.
        def change():
            samples.append(leases.load('protection',None))
            roster=leases.load('roster',{})
            if len(roster['rooms'])==2:
                self.a=roster['rooms'].pop(0)
            else:
                roster['rooms'].insert(0,dict(self.a,instance=clock[0]))
            leases.write('roster',roster)
            clock[0]+=5
        original=p.read_counts
        def counts():
            return {k:(clock[0]*(1+int(k[1:])),0) for k in original()}
        with patch.object(p.time,'monotonic',lambda:clock[0]),patch.object(p.time,'time',lambda:clock[0]), \
             patch.object(p,'read_counts',counts):
            self.run_loop([change]*9)
        for i,sample in enumerate(samples[1:],1):
            self.assertTrue(sample['valid'])
            self.assertEqual(sample['at'],100000+i*5)
            self.assertEqual(list(sample['rooms']),['b'])
            self.assertEqual(sample['rooms']['b']['pps'],2 if i%2 else 1)

    def test_changed_instance_does_not_inherit_previous_counters(self):
        self.save(self.full)
        clock=[100000]
        def replace():
            roster=leases.load('roster',{})
            roster['rooms'][0]['instance']=999
            leases.write('roster',roster)
            clock[0]+=5
        with patch.object(p.time,'monotonic',lambda:clock[0]),patch.object(p.time,'time',lambda:clock[0]):
            self.run_loop([replace])
        self.assertEqual(list(json.loads((self.root/'protection').read_text())['rooms']),['b'])

    def test_added_game_is_picked_up_without_a_restart(self):
        self.save(self.without_firestorm())
        self.run_loop([lambda:None,lambda:self.save(self.full)])
        self.assertEqual(len(self.applied),2)
        self.assertIn('27030',self.applied[0])
        self.assertNotIn('28520',self.applied[0])
        self.assertIn('27030',self.applied[1])
        self.assertIn('28520',self.applied[1])
        self.assertEqual(self.log.getvalue(),'Not monitoring unlisted games: firestorm\n')

    def test_unusable_file_keeps_the_working_list(self):
        broken=dict(self.full,firestorm=dict(self.full['firestorm'],limits={}))
        self.save(self.full)
        self.run_loop([lambda:self.ports.write_text('{"cs2":'),lambda:self.save(broken),lambda:self.save([]),
                       self.ports.unlink])
        self.assertEqual(len(self.applied),1)
        self.assertEqual(p.PROFILES,self.full)
        self.assertEqual(self.log.getvalue().count('not reloaded'),4)

    def test_unusable_file_at_start_still_fails(self):
        self.ports.write_text('{')
        with patch.object(p,'PORTS',self.ports),self.assertRaises(ValueError):p.run()
