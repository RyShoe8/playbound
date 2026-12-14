"""Build a private room config using the settings shipped with the installed depot."""
import os
from pathlib import Path
import sys
import tempfile
import xml.etree.ElementTree as ET


def prepare(depot, room, port, slots, name):
    config = room / "serverconfig.xml"
    source = config if config.exists() else depot / "serverconfig.xml"
    tree = ET.parse(source, parser=ET.XMLParser(target=ET.TreeBuilder(insert_comments=True)))
    root = tree.getroot()
    if root.tag != "ServerSettings":
        raise ValueError("Invalid 7 Days to Die server configuration")
    managed = {
        "ServerName": name, "ServerPort": str(port), "ServerMaxPlayerCount": str(slots),
        "ServerVisibility": "0", "TelnetEnabled": "false", "WebDashboardEnabled": "false",
        "UserDataFolder": str(room / "data"), "GameWorld": "Navezgane", "GameName": "PlayBound",
    }
    for key, value in managed.items():
        matches = [item for item in root.findall("property") if item.get("name") == key]
        if len(matches) > 1:
            raise ValueError("Duplicate server property: " + key)
        item = matches[0] if matches else ET.SubElement(root, "property", name=key)
        item.set("value", value)
    fd, filename = tempfile.mkstemp(dir=room)
    try:
        with os.fdopen(fd, "wb") as staging:
            tree.write(staging, encoding="utf-8", xml_declaration=True)
            staging.flush()
            os.fsync(staging.fileno())
        os.replace(filename, config)
    finally:
        Path(filename).unlink(missing_ok=True)


if __name__ == "__main__":
    prepare(Path(sys.argv[1]), Path(sys.argv[2]), int(sys.argv[3]), int(sys.argv[4]), sys.argv[5])
