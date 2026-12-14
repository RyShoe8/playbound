import importlib.util
from pathlib import Path
import tempfile
import unittest
import xml.etree.ElementTree as ET

spec = importlib.util.spec_from_file_location("seven_days", Path(__file__).with_name("seven-days-config.py"))
config = importlib.util.module_from_spec(spec)
spec.loader.exec_module(config)


class RoomSettings(unittest.TestCase):
    def test_updates_only_owned_room_properties(self):
        with tempfile.TemporaryDirectory() as temp:
            depot = Path(temp)
            room = depot / "first"
            room.mkdir()
            stock = b'<ServerSettings><property name="SandboxCode" value="custom"/></ServerSettings>'
            (depot / "serverconfig.xml").write_bytes(stock)
            config.prepare(depot, room, 32900, 8, 'A & B')
            config.prepare(depot, room, 32904, 4, 'B & C')
            entries = ET.parse(room / "serverconfig.xml").getroot().findall("property")
            values = {item.get("name"): item.get("value") for item in entries}
            self.assertEqual(len(entries), len(values))
            self.assertEqual(values["SandboxCode"], "custom")
            self.assertEqual(values["ServerName"], "B & C")
            self.assertEqual(values["ServerMaxPlayerCount"], "4")
            self.assertEqual(values["ServerPort"], "32904")
            self.assertEqual(values["UserDataFolder"], str(room / "data"))
            self.assertEqual(values["TelnetEnabled"], "false")
            self.assertEqual((depot / "serverconfig.xml").read_bytes(), stock)


if __name__ == "__main__":
    unittest.main()
