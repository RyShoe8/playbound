import importlib.util
import json
import os
from pathlib import Path
import tempfile
import unittest

spec = importlib.util.spec_from_file_location('cwr', Path(__file__).with_name('customer-arma-cwr.py'))
cwr = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cwr)

def fixture(**changes):
    return dict(name='Private ARMA', editionSlug='official', mod='', maxPlayers=12,
                mission='', difficulty='cadet', password='', voiceOverNet=True,
                votePercent=50, voteMissionPlayers=1, **{}) | changes

class ArmaContract(unittest.TestCase):
    def test_every_approved_pack_and_combination(self):
        for edition, mod, folders in [('official','',''),('fdfmod','','finmod'),('csla-ii','','@CSLA'),
                ('official','arma-cwr-mfcti','@MFCTI'),('official','arma-cwr-ffur','@ffsx85'),
                ('official','arma-cwr-ww4','@ww4mod25'),('official','arma-cwr-amazing-animation','@AmazingAnimation'),
                ('official','arma-cwr-mfcti;arma-cwr-ffur','@ffsx85;@MFCTI')]:
            value = cwr.settings(json.dumps(fixture(editionSlug=edition,mod=mod)),2005)
            args = cwr.server_args(value,2005)
            self.assertEqual(args[-1],folders)
            self.assertIn('--private',args)
            self.assertNotIn('--public',args)
    def test_rejects_undeclared_config_and_path_or_command_injection(self):
        for change in [dict(editionSlug='unknown'),dict(mod='../x'),dict(editionSlug='fdfmod',mod='arma-cwr-mfcti'),
                dict(mod='arma-cwr-ww4;arma-cwr-ffur'),dict(mission='../save'),dict(mission='x;exec'),
                dict(name='x";exec'),dict(password='x\n'),dict(maxPlayers=True),dict(maxPlayers=65),
                dict(voiceOverNet='true'),dict(executable='/bin/sh'),dict(votePercent=0),dict(mod=[]),dict(editionSlug={})]:
            with self.subTest(change=change),self.assertRaises((ValueError,TypeError)):
                cwr.settings(json.dumps(fixture(**change)),1985)
        for port in [True,1984,2006,'1985']:
            with self.assertRaises(ValueError):cwr.settings(json.dumps(fixture()),port)
    def test_native_rules_match_expected_values(self):
        value=cwr.settings(json.dumps(fixture(mission='01Cooperative.Abel',difficulty='veteran',voiceOverNet=False,votePercent=75,voteMissionPlayers=3)),1985)
        text=cwr.config(value)
        for line in ['maxPlayers=12;','equalModRequired=1;','voiceOverNet=0;','voteThreshold=0.75;','voteMissionPlayers=3;','cadetMode=0;']:
            self.assertIn(line,text)
    def test_password_is_shared_with_the_native_internal_peer(self):
        for password in ('', 'friends together'):
            value = cwr.settings(json.dumps(fixture(password=password)),1985)
            args = cwr.server_args(value,1985)
            self.assertEqual(args[args.index('--password')+1],password)
            self.assertIn('password="'+password+'";',cwr.config(value))
    @unittest.skipIf(os.name=='nt','Linux owner and symlink semantics')
    def test_private_config_refuses_links_and_preserves_existing_data(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory)
            cwr.prepare(root,fixture())
            (root/'user'/'sentinel').write_text('keep')
            cwr.prepare(root,fixture(maxPlayers=8))
            self.assertEqual((root/'user'/'sentinel').read_text(),'keep')
            target=root/'config'/'server.cfg'
            self.assertEqual(target.stat().st_mode & 0o777,0o600)
            target.unlink();target.symlink_to(root/'user'/'sentinel')
            with self.assertRaises(ValueError):cwr.prepare(root,fixture())
            self.assertEqual((root/'user'/'sentinel').read_text(),'keep')

if __name__=='__main__':unittest.main()
