"""Synthetic isolated fixtures only. Never use a real room or server."""
import importlib.util
import json
import os
from pathlib import Path
import sqlite3
import struct
import tempfile
import unittest
import zlib

if os.name == 'nt':
    raise unittest.SkipTest('Snapshot tests require Linux directory descriptors')

spec=importlib.util.spec_from_file_location("world",Path(__file__).with_name("world-snapshot.py"))
world=importlib.util.module_from_spec(spec)
spec.loader.exec_module(world)

class Snapshots(unittest.TestCase):
    def setUp(self):
        temp=tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root=Path(temp.name)/"room"
        self.root.mkdir()

    def write(self,game,name,raw):
        p=self.root/world.ROOTS[game][0]/name
        p.parent.mkdir(parents=True,exist_ok=True)
        p.write_bytes(raw)
        return p

    def read(self,game):
        fd=os.open(self.root,world.FLAGS|os.O_DIRECTORY)
        try:
            result=world.snapshot(fd,game)
            self.assertNotIn("PRIVATE",json.dumps(result))
            return result
        finally:os.close(fd)

    def test_empty_and_links(self):
        for g in world.ROOTS:
            self.assertFalse(self.read(g)["markers"])
        target=self.root.parent/"other"
        target.mkdir()
        file=target/"PRIVATE.zip"
        file.write_bytes(b"PRIVATE")
        saves=self.root/"saves"
        saves.symlink_to(target)
        with self.assertRaises(OSError):self.read("factorio")
        saves.unlink()
        saves.mkdir()
        (saves/"test.zip").symlink_to(file)
        os.link(file,saves/"another.zip")
        self.assertFalse(self.read("factorio")["markers"])

    def test_archives(self):
        for game,name in dict(palworld="X/Players/"+32*"a"+".sav",enshrouded="abcdef12-2",
                barotrauma="Boat.save",necesse="World.zip",openttd="city.sav",
                freeciv="summer.sav.gz",unturned="Vehicles.dat",factorio="factory.zip",
                **{"dont-starve-together":"shard/000001"}).items():
            with self.subTest(game=game):
                self.write(game,name,b"PRIVATE")
                result=self.read(game)
                self.assertEqual(result["markers"][0]["bytes"],7)
                self.assertEqual(result["events"][0]["at"],result["saved"])
                if game=="palworld":self.assertNotIn("aaaaaaaa",str(result))

    def test_metadata(self):
        self.write("core-keeper","ServerConfig.json",b'{"world":1,"worldName":"Cave","password":"PRIVATE"}')
        self.write("core-keeper","worlds/1.world",b"PRIVATE")
        self.assertEqual(self.read("core-keeper")["markers"][0]["name"],"Cave")
        self.write("valheim","base.fwl",bytes(8)+b"\x04BasePRIVATE")
        self.assertIn("Missing paired",str(self.read("valheim")))
        self.write("valheim","base.db",b"PRIVATE")
        self.assertIn("Data file present",str(self.read("valheim")))
        def string(s):return struct.pack("<i",len(s)+1)+s+b"\x00"
        self.write("satisfactory","auto.sav",struct.pack("<iii",14,8,456)+b"".join(map(string,[b"PRIVATE",b"Map",b"PRIVATE",b"Factory"]))+struct.pack("<i",3700))
        self.assertIn("1h 1m",str(self.read("satisfactory")))
        self.write("mindustry","game.msav",zlib.compress(b"MSAV"+bytes(8)+b"\0\1\0\4wave\0\2"+b"42"))
        self.assertIn("Wave 42",str(self.read("mindustry")))

    def test_valheim_progress(self):
        self.write("valheim","Dedicated.db",b"\x11defeated_eikthyr"+b"\x0fdefeated_gdking")
        result=self.read("valheim")
        self.assertIn("The Elder",str(result))
        self.assertNotIn("Eikthyr",str(result))
        self.write("valheim","_main.1.fwl2",bytes(8)+b"\x04Base\x07PRIVATE"+bytes(12)+b"\x10defeated_eikthyr")
        self.assertIn("Eikthyr",str(self.read("valheim")))

    def test_terraria(self):
        head=b"\x04Land\x07PRIVATE"+bytes(44)+struct.pack("<iii",1200,4200,1)+bytes(8+8+1+68)+struct.pack("<ii",2100,400)+bytes(31)+struct.pack("<ii",100,30)+b"\0\1"+bytes(10)
        npc=bytes(4)+b"\1"+struct.pack("<i",22)+b"\3Bob"+struct.pack("<ffBiiBB",320,400,0,20,25,0,0)
        end=50+len(head)
        raw=struct.pack("<i",279)+b"relogic\2"+bytes(12)+struct.pack("<H6i",6,50,end,end,end,end,end+len(npc))+head+npc
        self.write("terraria","world.wld",raw)
        result=self.read("terraria")
        self.assertEqual(result["markers"][0]["x"],50)
        self.assertEqual(result["markers"][2]["name"],"Bob")
        self.assertEqual(result["events"][0]["group"],"Defeated")

    def test_claims(self):
        self.write("7-days-to-die","players.xml",b'<players><player id="PRIVATE" playername="Bob"><bedroll position="1,2,-3"/><lpblock position="10,20,30"/></player></players>')
        result=self.read("7-days-to-die")
        self.assertEqual(result["markers"][1]["position"],"X 10 \u00b7 Z 30")

    def test_databases(self):
        for game,name,table,columns in [("luanti","players.sqlite","player","posX,posZ,posY,hp"),
                ("project-zomboid","players.db","networkPlayers","x,y,z,isDead")]:
            conn=sqlite3.connect(":memory:")
            conn.execute(f"CREATE TABLE {table}(name,{columns},secret)")
            conn.execute(f"INSERT INTO {table} VALUES ('Bob',100,200,30,0,'PRIVATE')")
            self.write(game,name,conn.serialize())
            conn.close()
            self.assertEqual(self.read(game)["markers"][0]["name"],"Bob")

    def test_corrupt(self):
        for g,name in [("terraria","world.wld"),("luanti","players.sqlite"),("7-days-to-die","players.xml"),("mindustry","file.msav"),("valheim","x.fwl"),("satisfactory","x.sav")]:
            self.write(g,name,b"<!DOCTYPE PRIVATE>")
            self.assertIn("incomplete",str(self.read(g)["warnings"]))

if __name__=="__main__":unittest.main()
