import json
from pathlib import Path
import runpy
import tempfile
import unittest

room=runpy.run_path(str(Path(__file__).with_name("customer-managed-rooms.py")))

class Rules(unittest.TestCase):
    def test_contract(self):
        spec=json.loads((Path(__file__).parents[1]/"roomRules.json").read_text())
        for slug, fields in room["RULES"].items():
            self.assertEqual({key:getattr(choices,"pattern",choices) for key,choices in fields.items()},
                {field["key"]:field.get("pattern") or [o["value"] for o in field["options"] if o["value"]!="inherit"] for field in spec[slug]})
            for key,choices in fields.items():
                if hasattr(choices,"pattern"):
                    room["validate_rules"](slug,{key:"AAAJABJAC"})
                    for bad in ("", 'A"/><x', "A\n", True):self.assertRaises(ValueError,room["validate_rules"],slug,{key:bad})
                    continue
                for choice in choices:room["validate_rules"](slug,{key:choice})
                self.assertRaises(ValueError,room["validate_rules"],slug,{key:True})
                self.assertRaises(ValueError,room["validate_rules"],slug,{key:"bad"})
        self.assertRaises(ValueError,room["validate_rules"],"valheim",{"privateToken":"other"})

    def test_valheim(self):
        args=room["valheim_args"]({"raids":"none","combat":"hard","resources":"more"})
        self.assertEqual(args,["-modifier","combat","hard","-modifier","resources","more","-modifier","raids","none"])
        self.assertEqual(room["valheim_args"]({}),[])

    def test_sandbox(self):
        with tempfile.TemporaryDirectory() as tmp:
            directory=Path(tmp)
            path=directory/"PlayBound_SandboxVars.lua"
            change=room["zomboid_sandbox"]
            change(directory,{})
            self.assertFalse(path.exists())
            change(directory,{"population":"low","dayLength":"long"})
            self.assertIn("PopulationMultiplier = 0.325,",path.read_text())
            self.assertIn("DayLength = 5,",path.read_text())
            original="SandboxVars = {\n    DayLength = 2,\n    CustomField = 123,\n    ZombieConfig = {\n        PopulationMultiplier = 1.0,\n    },\n}\n"
            path.write_text(original)
            change(directory,{"population":"high"})
            self.assertEqual(path.read_text(),original.replace("1.0,","1.3,"))
            path.write_text("unsupported")
            self.assertRaises(ValueError,change,directory,{"dayLength":"long"})
            self.assertEqual(path.read_text(),"unsupported")

if __name__=="__main__":unittest.main()
