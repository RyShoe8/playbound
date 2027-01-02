from pathlib import Path
import runpy
import tempfile
import unittest

stage = runpy.run_path(str(Path(__file__).with_name('stage-party-rentals.py')))


class StageTest(unittest.TestCase):
    def package(self, game, files, links=()):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)/'source'
            for name in (*stage['GAMES'][game], *files):
                (root/name).parent.mkdir(parents=True, exist_ok=True)
                (root/name).write_text(name)
            for name, target in links:
                (root/name).parent.mkdir(parents=True, exist_ok=True)
                (root/name).symlink_to(target)
            return [name for name, _ in stage['members'](root, game)]

    def test_keeps_the_steam_library_folder_but_not_steams_own(self):
        kept = self.package('pirates-vikings-and-knights-ii',
                            ['bin/steam/steamclient.so', 'Steam/config.vdf', '.steam/a', 'pvkii/logs/x', 'pvkii/cfg/banned_user.cfg'])
        self.assertEqual(kept, ['bin/steam/steamclient.so', 'srcds_linux32'])

    def test_leaves_out_restricted_and_private_files(self):
        self.assertEqual(self.package('nazi-zombies-portable', ['nzp/gfx/env/Sky_Waldon01BK.jpg', 'nzp/_cache/sdl/assets.cache', 'nzp/gfx/env/ndubk.jpg']),
                         ['nzp/gfx/env/ndubk.jpg', 'nzportable64'])
        self.assertEqual(self.package('soldat', ['iphist.dat', 'remote.txt', 'banned.txt', 'bannedhw.txt', 'soldatserver.exe', 'maps/Ash.pms']),
                         ['maps/Ash.pms', 'soldatserver'])

    def test_outside_links_are_refused_unless_reviewed(self):
        outside = [('runtime/libstdc++.so.6', '/usr/bin/env'), ('runtime/sdk2013/engine.so', '/usr/bin/env')]
        self.assertEqual(self.package('pre-fortress-2', [], outside), ['runtime/libstdc++.so.6', 'srcds_linux'])
        with self.assertRaises(ValueError):
            self.package('pre-fortress-2', [], [('runtime/other.so', '/usr/bin/env')])

    def test_enroll_refuses_changed_files(self):
        with tempfile.TemporaryDirectory() as temp:
            source, published = Path(temp)/'source', Path(temp)/'published'
            source.mkdir()
            published.mkdir()
            (source/'lsdlsrb2').write_text('engine')
            _, pin = stage['inspect']('srb2', source)
            (source/'lsdlsrb2').write_text('changed')
            with self.assertRaises(ValueError):
                stage['enroll']('srb2', source, pin, published)
            self.assertEqual(list(published.iterdir()), [])
            (source/'lsdlsrb2').write_text('engine')
            target = stage['enroll']('srb2', source, pin, published)
            self.assertEqual((target/'lsdlsrb2').stat().st_mode & 0o777, 0o555)


if __name__ == '__main__':
    unittest.main()
