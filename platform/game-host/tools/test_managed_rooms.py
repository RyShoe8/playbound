"""Offline contracts only. No game binary, service or socket is started."""
import json
from pathlib import Path
import runpy
import shutil
import tempfile
import unittest

room=runpy.run_path(str(Path(__file__).with_name('customer-managed-rooms.py')))

class ManagedRooms(unittest.TestCase):
    def party_engine(self,game,port,last,cap,c,root,work):
        c['map']='default'
        if game=='soldat':
            self.assertRaises(ValueError,room['encode'],game,port,c)
            self.assertRaises(ValueError,room['encode'],game,port,{**c,'rconPassword':'short'})
            c['rconPassword']='x'*24
        self.assertTrue(room['encode'](game,port,c))
        for patch in ({'maxPlayers':True},{'maxPlayers':cap+1},{'map':'ndu'},{'name':'a;quit'},{'name':'a\nb'},{'script':'code'}):
            self.assertRaises(ValueError,room['encode'],game,port,{**c,**patch})
        self.assertRaises(ValueError,room['encode'],game,last+1,c)
        files={'cs2d':{'cs2d_dedicated':'engine','sys/server.cfg':'sv_name "Old"\r\nsv_lan 1\r\nsv_maptransfer 1\r\nbot_autofill 1\r\nbot_keepfreeslots 0\r\nbot_count 5\r\nsv_rcon ""\r\n'},
            'soldat':{'soldatserver':'engine','soldat.ini':'[NETWORK]\nPort=23073\nMax_Players=16\nAdmin_Password=\nConnection=LAN\nLobby_Register=1\nASE_Register=1\nServer_Name=Old\nRandom_Bots=4\nRandom_Bots_1=1\nRandom_Bots_2=1\nRandom_Bots_3=1\nRandom_Bots_4=1\n'}}.get(game,{'engine':''})
        for name,text in files.items():
            (root/name).parent.mkdir(parents=True,exist_ok=True)
            (root/name).write_bytes(text.encode())
            (root/name).chmod(0o444)
        cwd,args,env=room['launch'](game,last,c,root,work,work)
        text=' '.join(args)
        self.assertNotIn('x'*24,text)
        if game=='soldat':
            ini=(cwd/'soldat.ini').read_text()
            self.assertIn(f'\nPort={last}\nMax_Players={cap}\nAdmin_Password={"x"*24}\nConnection=Internet\n',ini)
            self.assertIn('\nRandom_Bots_4=0\n',ini)
            self.assertTrue((cwd/'logs/kills').is_dir())
            self.assertFalse((cwd/'rvgl.64').is_symlink())
            self.assertEqual(cwd.name,'runtime')
            room['launch'](game,last,c,root,work,work)
        elif game=='cube-2-sauerbraten':
            self.assertEqual((cwd/'server-init.cfg').read_text(),f'updatemaster 0\nserverport {last}\nserverdesc "Friends"\nmaxclients {cap}\n')
        else:
            self.assertIn('-port '+str(last),text)
            self.assertIn(str(cap),args)
        if game=='cs2d':
            self.assertEqual(Path(args[0]).resolve(),(root/'cs2d_dedicated').resolve())
            self.assertIn(b'sv_name "Friends"\r\nsv_lan 0\r\n',(cwd/'sys/server.cfg').read_bytes())
        if files.get('engine')!='':
            self.assertEqual(Path(args[0]).parent,cwd)
            self.assertNotEqual(cwd,root)
            (root/list(files)[1]).chmod(0o644)
            (root/list(files)[1]).write_text('another version')
            shutil.rmtree(cwd)
            self.assertRaises(ValueError,room['launch'],game,last,c,root,work,work)

    def test_all_games(self):
        for game,(port,last,stride,cap) in room['LIMITS'].items():
            with self.subTest(game=game), tempfile.TemporaryDirectory() as temp:
                root=Path(temp)/'master'
                work=Path(temp)/'private'
                work.mkdir()
                c={'name':'Friends','maxPlayers':cap}
                if game in room['WORLDS'] or game in ('valheim','sonic-robo-blast-2-kart'):
                    c['map']='default'
                    self.assertTrue(room['encode'](game,port,c))
                    for patch in ({'maxPlayers':True},{'maxPlayers':cap+1},{'map':'../../../bad'},{'script':'code'}):
                        self.assertRaises(ValueError,room['encode'],game,port,{**c,**patch})
                    self.assertRaises(ValueError,room['encode'],game,last+1,c)
                    if game in room['PASSWORDS']:
                        self.assertRaises(ValueError,room['launch'],game,last,c,root,work)
                    continue
                if game=='renegade-x':
                    c.update(map='CNC-Canyon')
                    self.assertTrue(room['encode'](game,last,c))
                    self.assertRaises(ValueError,room['encode'],game,port+1,c)
                    self.assertRaises(ValueError,room['encode'],game,port,{**c,'map':'CNC-Canyon?exec'})
                    self.assertRaises(ValueError,room['encode'],game,port,{**c,'maxPlayers':9})
                    continue
                if game=='firestorm':
                    c.update(map='CQ-Rift')
                    self.assertTrue(room['encode'](game,last,c))
                    self.assertRaises(ValueError,room['encode'],game,port+1,c)
                    for bad in ({'map':'CQ-Rift?exec'},{'map':'CQ-TestMap_MP'},{'maxPlayers':17}):
                        self.assertRaises(ValueError,room['encode'],game,port,{**c,**bad})
                    boot=runpy.run_path(str(Path(__file__).with_name('customer-firestorm.py')))
                    self.assertEqual((boot['FIRST_PORT'],boot['LAST_PORT'],boot['STRIDE'],boot['MAX_PLAYERS']),room['LIMITS'][game])
                    self.assertEqual(list(boot['MAPS']),room['FIRESTORM_MAPS'])
                    continue
                if game=='unfortunate-spacemen':
                    from unittest.mock import patch
                    c.update(map='default')
                    self.assertRaises(ValueError,room['launch'],game,port,c,root,work)
                    self.assertRaises(ValueError,room['encode'],game,port+1,c)
                    self.assertRaises(ValueError,room['encode'],game,port,{**c,'privateToken':'b'*32})
                    (root/'UnfortunateSpacemen/Binaries/Win64').mkdir(parents=True)
                    with patch('os.getuid',return_value=40020),patch('subprocess.Popen') as display,patch.object(Path,'is_socket',return_value=True):
                        display.return_value.poll.return_value=None
                        cwd,args,env=room['launch'](game,last,{**c,'privateToken':'b'*32},root,work)
                        self.assertIn('-queryport='+str(last+1),args)
                        self.assertEqual(env['WINEARCH'],'win64')
                        ini=(cwd/'UnfortunateSpacemen/Saved/Config/WindowsServer/Game.ini').read_text()
                        self.assertIn('UseLAN=false',ini)
                        self.assertNotIn('b'*32,ini)
                    continue
                if game in ('ddnet','openrct2'):
                    root.mkdir()
                    c['map']='Tutorial' if game=='ddnet' else 'default'
                    if game=='openrct2':
                        self.assertRaises(ValueError,room['encode'],game,port,c)
                        c['startingPark']='sv6.'+'QUFB'*6
                    for patch in ({'map':'../park'}, {'name':'bad;quit'}, {'maxPlayers':cap+1}, {'maxPlayers':True}):
                        self.assertRaises(ValueError,room['encode'],game,port,{**c,**patch})
                    self.assertRaises(ValueError,room['encode'],game,last+1,c)
                    cwd,args,env=room['launch'](game,last,c,root,work,work)
                    self.assertIn(str(last),' '.join(args))
                    if game=='ddnet':
                        self.assertIn('sv_map Tutorial', args[1])
                    else:
                        self.assertIn('maxplayers = 16',(cwd/'config.ini').read_text())
                        (cwd/'start.sv6').write_bytes(b'changed')
                        room['launch'](game,last,c,root,work,work)
                        self.assertEqual((cwd/'start.sv6').read_bytes(),b'changed')
                    continue
                if game in room['PARTY_ENGINES']:
                    self.party_engine(game,port,last,cap,c,root,work)
                    continue
                if game in room['SOURCE']:
                    folder,engine,maps=room['SOURCE'][game]
                    definitions=json.loads((Path(__file__).parents[1]/'sourceRooms.json').read_text())
                    if game in room['SOURCE_LIBRARIES']:
                        # partyRentals.test.js compares these with the agent.
                        definitions[game]={'maps':maps}
                    elif game not in definitions:
                        definitions={r['slug']:r for r in json.loads((Path(__file__).parents[1]/'stagingGames.json').read_text())}
                    self.assertEqual(maps,definitions[game]['maps'])
                    c.update(map=maps[0],mp_timelimit=24,rconPassword='x'*24)
                    (root/folder/'maps').mkdir(parents=True)
                    (root/folder/'maps'/(maps[0]+'.bsp')).touch()
                    (root/folder/'cfg').mkdir()
                    (root/folder/'cfg/server.cfg').write_text('original')
                elif game=='unreal-tournament':
                    c.update(map='CTF-Face')
                    (root/'System').mkdir(parents=True)
                    (root/'Maps').mkdir()
                    (root/'Maps/CTF-Face.unr').touch()
                    (root/'System/Default.ini').write_text('[Engine.GameInfo]\nServerName=Old\nAdminPassword=unsafe')
                else:
                    c.update(map='random',gameMode='tc')
                    (root/'lib/piqueserver/config/maps').mkdir(parents=True)
                    (root/'lib/piqueserver/config/maps/random.txt').touch()
                if game in ('unreal-tournament','fistful-of-frags','tf2-classified'):
                    for invalid in (True,-1,cap,'4'):
                        self.assertRaises(ValueError,room['encode'],game,port,{**c,'botFill':invalid})
                    c['botFill']=cap//2
                    self.assertTrue(room['encode'](game,port,c))
                for patch in ({'maxPlayers':True},{'maxPlayers':cap+1},{'map':'../../../bad'},{'script':'code'}):
                    self.assertRaises(ValueError,room['encode'],game,port,{**c,**patch})
                self.assertRaises(ValueError,room['encode'],game,last+1,c)
                if stride==2:self.assertRaises(ValueError,room['encode'],game,port+1,c)
                from unittest.mock import patch
                if game=='tf2-classified':
                    (root/folder/'gameinfo.txt').write_text('original')
                if game in ('no-more-room-in-hell',*room['SOURCE_LIBRARIES']):
                    (root/'steam_appid.txt').write_text('original')
                if game=='pre-fortress-2':
                    for target in room['PF2_LINKS'].values():
                        (root/target).parent.mkdir(parents=True,exist_ok=True)
                        (root/target).touch()
                with patch('os.getuid',return_value=40001),patch('subprocess.Popen') as display,patch.object(Path,'is_socket',return_value=True):
                    display.return_value.poll.return_value=None
                    cwd,args,env=room['launch'](game,last,c,root,work,work)
                    if game=='alien-swarm-reactive-drop':
                        self.assertEqual(env['DISPLAY'],':1001')
                        display.assert_called_once()
                self.assertNotIn('x'*24,repr([args,env]))
                if game in room['SOURCE']:
                    if game=='tf2-classified':
                        self.assertIn('tf_bot_quota_mode fill\ntf_bot_quota 16',(cwd/folder/'cfg/playbound-private.cfg').read_text())
                    if game=='fistful-of-frags':
                        self.assertIn('fof_sv_bot_dynamicjoin 1\nfof_sv_bot_slotpct 0.5',(cwd/folder/'cfg/playbound-private.cfg').read_text())
                    if game=='no-more-room-in-hell':
                        self.assertFalse((cwd/'steam_appid.txt').is_symlink())
                        self.assertEqual((cwd/'steam_appid.txt').read_text(),'224260')
                        self.assertEqual((root/'steam_appid.txt').read_text(),'original')
                    if game in room['SOURCE_LIBRARIES']:
                        self.assertFalse((cwd/'steam_appid.txt').is_symlink())
                        self.assertEqual((cwd/'steam_appid.txt').read_text(),'original')
                    if game=='pre-fortress-2':
                        # The engine must meet each library once, whichever name it asks for.
                        first=Path(env['LD_LIBRARY_PATH'].split(':')[0])
                        self.assertTrue((first/'engine.so').samefile(root/'bin/engine_srv.so'))
                    self.assertIn('sv_lan 0',(cwd/folder/'cfg/playbound-private.cfg').read_text())
                    self.assertFalse((root/folder/'cfg/playbound-private.cfg').exists())
                    self.assertIn(str(last+1000),args)
                elif game=='unreal-tournament':
                    self.assertEqual(args[1],'Engine.ServerCommandlet')
                    self.assertIn('ini='+str(cwd/'PlayBound.ini'),args)
                    self.assertIn('Botpack.CTFGame',args[2])
                    self.assertIn('?MinPlayers=8',args[2])
                    self.assertNotIn('unsafe',(cwd/'PlayBound.ini').read_text())
                else:
                    cfg=json.loads((work/'config.json').read_text())
                    self.assertEqual(cfg['status_server']['host'],'127.0.0.1')
                    self.assertEqual(cfg['status_server']['port'],last-1)
                    self.assertEqual(cfg['network_interface'],'0.0.0.0')

if __name__=='__main__':unittest.main()
