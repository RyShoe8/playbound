"""Exercise private world configuration without starting a game."""
import json
from pathlib import Path
import runpy
import tempfile
import unittest
import xml.etree.ElementTree as ET

HERE = Path(__file__).resolve().parent
rooms = runpy.run_path(str(HERE/'customer-managed-rooms.py'))
packages = runpy.run_path(str(HERE/'steam-room-package.py'))['PACKAGES']
ports = json.loads((HERE.parent/'network/room-ports.json').read_text())


class WorldTests(unittest.TestCase):
    def test_factory_uses_private_admin_login(self):
        from unittest.mock import patch
        with patch('http.client.HTTPSConnection') as conn, patch('time.sleep'):
            conn.return_value.sock.getsockname.return_value = ('127.0.0.1', 12345)
            with patch.object(Path,'read_text',return_value=''):
                self.assertFalse(rooms['claim_factory'](32777,1234,'My Factory','NeverSent'))
            conn.return_value.request.assert_not_called()

    def test_factory_waits_for_authenticated_ownership(self):
        from unittest.mock import patch, MagicMock
        with patch('http.client.HTTPSConnection') as conn, patch('time.sleep'):
            api = conn.return_value
            api.sock.getsockname.return_value = ('127.0.0.1', 12345)
            def response(token):
                response = MagicMock(status=200)
                response.read.return_value = json.dumps(dict(data=dict(authenticationToken=token))).encode()
                return response
            api.getresponse.side_effect = [response('initial'),response('claimed'),response('authenticated')]
            row = '0: 0100007F:8009 0100007F:3039 01 00 00 00 1234'
            with patch.object(Path,'read_text',return_value='header\n'+row):
                self.assertTrue(rooms['claim_factory'](32777,1234,'My Factory','TestOnly'))
            self.assertEqual([json.loads(c.args[2])['function'] for c in api.request.call_args_list],
                             ['PasswordlessLogin','ClaimServer','PasswordLogin'])

    def test_factory_applies_owner_settings_after_login(self):
        from unittest.mock import patch, MagicMock
        for status, expected in ((204, True), (400, 'settings refused')):
            with patch('http.client.HTTPSConnection') as conn, patch('time.sleep'):
                api = conn.return_value
                api.sock.getsockname.return_value = ('127.0.0.1', 12345)
                login = MagicMock(status=200)
                login.read.return_value = b'{"data":{"authenticationToken":"admin"}}'
                api.getresponse.side_effect = [MagicMock(status=401), login, MagicMock(status=status)]
                row = '0: 0100007F:8009 0100007F:3039 01 00 00 00 1234'
                with patch.object(Path,'read_text',return_value='header\n'+row):
                    self.assertEqual(rooms['claim_factory'](32777,1234,'My Factory','TestOnly',{'DSAutoPause':'False'}), expected)
                sent = api.request.call_args_list[-1].args
                self.assertEqual(json.loads(sent[2]), {'function':'ApplyServerOptions','data':{'updatedServerOptions':{'FG.DSAutoPause':'False'}}})
                self.assertEqual(sent[3]['Authorization'], 'Bearer admin')

    def start(self, slug, rules, before=None):
        """The files and command a world would start with."""
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root, home, work = [Path(tmp.name)/part for part in ('package','private','tmp')]
        for folder in (root, home, work):
            folder.mkdir()
        engine = root/packages[slug][1]
        engine.parent.mkdir(parents=True,exist_ok=True)
        engine.touch()
        (root/'serverconfig.xml').write_text('<ServerSettings><property name="SandboxCode" value="AAAJ"/><property name="PlayerKillingMode" value="3"/></ServerSettings>')
        (root/'Engine/Config').mkdir(parents=True, exist_ok=True)
        if before:
            before(home)
        port,_,_,slots = rooms['LIMITS'][slug]
        rooms['encode'](slug,port,dict(name='My World',map='default',maxPlayers=slots,rules=rules))
        _,args,_ = rooms['world_command'](slug,port,'My World',slots,root,work,home,{},'ExampleOnly123',rules)
        return args, home, work

    def test_rules_reach_each_engine(self):
        args,_,_ = self.start('rust',{'pve':'true','decay':'0','mapChoice':'20262'})
        self.assertEqual(args[args.index('+server.pve')+1],'true')
        self.assertEqual(args[args.index('+decay.scale')+1],'0')
        self.assertEqual((args.count('+server.seed'),args[args.index('+server.seed')+1]),(1,'20262'))
        _,_,work = self.start('7-days-to-die',{'SandboxCode':'AAAJABJAC','PlayerKillingMode':'0'})
        xml = ET.parse(work/'serverconfig.xml')
        self.assertEqual([xml.find(f"property[@name='{k}']").get('value') for k in ('SandboxCode','PlayerKillingMode')],['AAAJABJAC','0'])
        _,home,_ = self.start('palworld',{'ExpRate':'2','pvp':'on','DeathPenalty':'None'})
        text = (home/'Pal/Saved/Config/LinuxServer/PalWorldSettings.ini').read_text()
        self.assertTrue(text.endswith(',ExpRate=2,DeathPenalty=None,bIsPvP=True,bEnablePlayerToPlayerDamage=True)\n'),text)
        _,_,work = self.start('enshrouded',{'gameSettingsPreset':'Hard'})
        self.assertEqual(json.loads((work/'runtime/enshrouded_server.json').read_text())['gameSettingsPreset'],'Hard')

    def test_ark_rules_keep_the_owners_other_lines(self):
        own = '[/Script/ShooterGame.ShooterGameMode]\nBabyMatureSpeedMultiplier=2\nConfigOverrideItemMaxQuantity=(A="b")\n[Other]\nEggHatchSpeedMultiplier=9\n'
        for slug, folder in (('ark-survival-evolved','LinuxServer'),('ark-survival-ascended','WindowsServer')):
            config = Path('ShooterGame/Saved/Config')/folder
            def before(home):
                (home/config).mkdir(parents=True)
                (home/config/'Game.ini').write_text(own)
            _,home,_ = self.start(slug,{'difficulty':'official','XPMultiplier':'3','breeding':'10'},before)
            user = (home/config/'GameUserSettings.ini').read_text().splitlines()
            for line in ('ServerPassword=ExampleOnly123','OverrideOfficialDifficulty=5.0','DifficultyOffset=1.0','XPMultiplier=3','[/Script/ShooterGame.ShooterGameUserSettings]','Version=5'):
                self.assertIn(line,user)
            self.assertEqual((home/config/'Game.ini').read_text(),
                '[/Script/ShooterGame.ShooterGameMode]\nEggHatchSpeedMultiplier=10\nBabyMatureSpeedMultiplier=10\nConfigOverrideItemMaxQuantity=(A="b")\n[Other]\nEggHatchSpeedMultiplier=9\n')
            _,home,_ = self.start(slug,{},before)
            self.assertEqual((home/config/'Game.ini').read_text(),own)

    def test_each_engine(self):
        for slug in rooms['WORLDS']:
            with self.subTest(game=slug), tempfile.TemporaryDirectory() as tmp:
                root, home, work = [Path(tmp)/part for part in ('package','private','tmp')]
                for folder in (root, home, work):
                    folder.mkdir()
                engine = root/packages[slug][1]
                engine.parent.mkdir(parents=True,exist_ok=True)
                engine.touch()
                (root/'ProjectZomboid64.json').write_text(json.dumps(dict(
                    vmArgs=['-Xmx16g'],classpath=['game.jar'],mainClass='zombie/GameServer')))
                (root/'serverconfig.xml').write_text('<ServerSettings/>')
                if slug == 'ark-survival-evolved':
                    (root/'Engine/Config').mkdir(parents=True)
                    (root/'Engine/Config/BaseEngine.ini').write_text('packaged')
                port,end,stride,slots = rooms['LIMITS'][slug]
                self.assertEqual((port,end+stride-1,stride), tuple(ports[slug][x] for x in ('first','last','stride')))
                config = dict(name='My World',map='default',maxPlayers=slots)
                for invalid in (dict(maxPlayers=slots+1),dict(map='other'),dict(privateToken='bad')):
                    with self.assertRaises(ValueError):
                        rooms['encode'](slug,port,{**config,**invalid})
                with self.assertRaises(ValueError):
                    rooms['encode'](slug,port+1,config)
                secret = 'ExampleOnly123'
                if slug in rooms['PASSWORDS']:
                    with self.assertRaises(ValueError):
                        rooms['launch'](slug,port,config,root,work)
                cwd,args,env = rooms['world_command'](slug,port,'My World',slots,root,work,home,{},secret)
                self.assertNotIn(secret,repr((args,env)))
                self.assertEqual(env['HOME'],str(home))
                if slug == 'ark-survival-evolved':
                    self.assertEqual(cwd,Path('/runtime/ShooterGame/Binaries/Linux'))
                    self.assertEqual(args[0],str(cwd/engine.name))
                else:
                    self.assertTrue(cwd.is_dir())
                self.assertIn(engine.name,repr(args))
                if slug == 'project-zomboid':
                    self.assertIn('UDPPort='+str(port+1),(home/'Server/PlayBound.ini').read_text())
                    self.assertNotIn('-Xmx16g',args)
                elif slug == '7-days-to-die':
                    xml = ET.parse(work/'serverconfig.xml')
                    self.assertEqual(xml.find("property[@name='ServerMaxPlayerCount']").get('value'),str(slots))
                elif slug == 'enshrouded':
                    self.assertEqual(json.loads((work/'runtime/enshrouded_server.json').read_text())['queryPort'],port)
                elif slug == 'palworld' or slug.startswith('ark-'):
                    if slug == 'palworld':
                        self.assertEqual(args[0], '/runtime/Pal/Binaries/Linux/PalServer-Linux-Shipping')
                        self.assertTrue((work/'runtime/Pal/Binaries/Linux/steamclient.so').is_symlink())
                    project = 'Pal' if slug == 'palworld' else 'ShooterGame'
                    self.assertEqual((work/'runtime'/project/'Saved').resolve(),home/project/'Saved')
                    if slug == 'ark-survival-evolved':
                        settings = work/'runtime/Engine/Config'
                        self.assertEqual((settings/'Base.ini').read_text(),'')
                        self.assertEqual((settings/'BaseEditorLayout.ini').read_text(),'')
                        self.assertEqual((settings/'BaseEngine.ini').read_text(),'packaged')
                        self.assertFalse((root/'Engine/Config/Base.ini').exists())
                elif slug == 'rust':
                    self.assertEqual(args[0], '/runtime/RustDedicated')
                    self.assertEqual((work/'runtime/server').resolve(),home/'server')
                else:
                    self.assertIn('-ReliablePort='+str(port+1),args)
