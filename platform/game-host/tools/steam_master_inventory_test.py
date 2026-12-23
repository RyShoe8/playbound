"""Offline depot manifest parsing. No Steam installation is read."""
import hashlib
from importlib.machinery import SourceFileLoader
from pathlib import Path
import struct
import tempfile
import unittest
from unittest.mock import patch

inventory = SourceFileLoader('inventory', str(Path(__file__).with_name('steam-master-inventory.py'))).load_module()
EMPTY = hashlib.sha1().hexdigest()


def number(value):
    out = bytearray()
    while value > 127:
        out.append(value & 127 | 128)
        value >>= 7
    return bytes([*out, value])


def field(index, value):
    if isinstance(value, int):
        return number(index << 3) + number(value)
    return number(index << 3 | 2) + number(len(value)) + value


def manifest(*rows):
    payload = b''.join(field(1, b''.join(field(k, v) for k, v in sorted(row.items()))) for row in rows)
    return struct.pack('<II', 0x71f617d0, len(payload)) + payload


class Inventory(unittest.TestCase):
    rows = manifest(
        {1: b'Engine\\Config', 2: 0, 3: 64, 5: bytes(20)},
        {1: b'Engine\\Config\\Base.ini', 2: 0, 3: 0, 5: bytes(20)},
        {1: b'server', 2: 3, 3: 0, 5: hashlib.sha1(b'abc').digest()},
        {1: b'link', 2: 0, 3: 512, 5: bytes(20), 7: b'server'},
    )

    def test_empty_files_are_kept_but_folders_and_links_are_not(self):
        with tempfile.TemporaryDirectory() as tmp:
            file = Path(tmp)/'1.manifest'
            file.write_bytes(self.rows)
            self.assertEqual(list(inventory.read_manifest(file)), [
                ('Engine/Config/Base.ini', 0, EMPTY), ('server', 3, hashlib.sha1(b'abc').hexdigest())])

    def test_an_older_restore_without_its_empty_files_is_not_divergent(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            game = root/'game'
            (game/'steamapps').mkdir(parents=True)
            (game/'server').write_bytes(b'abc')
            (game/'steamapps/appmanifest_10.acf').write_text(
                '"AppState"\n{\n"buildid" "5"\n"InstalledDepots"\n{\n"11"\n{\n"manifest" "12"\n}\n}\n}\n')
            (root/'11_12.manifest').write_bytes(self.rows)
            with patch.object(inventory, 'DEPOTS', root):
                before = inventory.plan(game)
                (game/'Engine/Config').mkdir(parents=True)
                (game/'Engine/Config/Base.ini').touch()
                after = inventory.plan(game)
            self.assertEqual((before['divergent'], [row[0] for row in before['files']]), (0, ['server']))
            self.assertEqual((after['divergent'], [row[0] for row in after['files']]), (0, ['Engine/Config/Base.ini', 'server']))


if __name__ == '__main__':
    unittest.main()
