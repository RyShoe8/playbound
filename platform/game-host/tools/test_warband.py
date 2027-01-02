import runpy
import unittest
from pathlib import Path

room = runpy.run_path(str(Path(__file__).parents[1] / "warbandRoom.py"))
SAMPLE = "set_pass_admin samplepass\r\nset_server_name Sample\r\nset_max_players 64 64\r\nset_bot_count 1 10\r\nset_num_bots_voteable 20\r\nset_port 7240\r\nset_steam_port 7241\r\nset_enable_valve_anti_cheat 1\r\nadd_map multi_scene_1\r\nstart\r\n"
CONFIG = {"name": "Friday Room", "maxPlayers": 16}


class Warband(unittest.TestCase):
    def test_settings(self):
        lines = room["settings"](SAMPLE, 29322, CONFIG).splitlines()
        self.assertEqual(lines[-1], "start")
        for line in ("set_port 29322", "set_steam_port 29323", "set_max_players 16 16", "set_server_name Friday_Room",
                     "set_add_to_game_servers_list 0", "set_enable_valve_anti_cheat 0", "set_bot_count 1 0", "set_num_bots_voteable 0", "add_map multi_scene_1"):
            self.assertEqual(lines.count(line), 1, line)
        self.assertEqual(sum(line.startswith("set_pass_admin ") for line in lines), 1)
        self.assertNotIn("set_pass_admin samplepass", lines)

    def test_refuses_unexpected_input(self):
        for port, config in ((29321, CONFIG), (29340, CONFIG), (29320, {**CONFIG, "maxPlayers": 64}),
                             (29320, {**CONFIG, "name": "a\nstart"}), (29320, {**CONFIG, "extra": 1})):
            with self.assertRaises(ValueError):
                room["settings"](SAMPLE, port, config)
        with self.assertRaises(ValueError):
            room["settings"]("set_port 1\r\n", 29320, CONFIG)


if __name__ == "__main__":
    unittest.main()
