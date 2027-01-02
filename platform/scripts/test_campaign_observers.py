"""Offline contract tests. No game, network, parser install or live accounts needed."""
import contextlib
import io
import json
from pathlib import Path
import runpy
from types import SimpleNamespace as Obj
import unittest


ROOT = Path(__file__).resolve().parent
saves = runpy.run_path(str(ROOT / "observe-saves.py"))
observe = runpy.run_path(str(ROOT / "observe-cs2.py"))["observe"]
ball = runpy.run_path(str(ROOT.parent / "game-host/pb_ballistica_review.py"))["observe"]


class Samples(list):
    def to_dict(self, orient):
        assert orient == "records"
        return self


class Demo:
    def __init__(self):
        self.events = {
            "begin_new_match": Samples([{"tick": 1}]),
            "round_announce_match_start": Samples([{"tick": 2}]),
            "round_end": Samples([{"tick": 3, "winner": 2}, {"tick": 4, "winner": 3}]),
            "cs_win_panel_match": Samples([{"tick": 5}]),
        }
        self.seats = Samples()
        for tick in (3, 4, 5):
            for i in range(4):
                team = 2 if i < 2 else 3
                self.seats.append(dict(tick=tick, steamid="7656119800000000"+str(i),
                                       team_num=team if tick == 3 else 5-team,
                                       team_rounds_total=min(tick-2, 2) if team == 2 else 0,
                                       is_warmup_period=False))

    def parse_event(self, name):
        return self.events[name]

    def list_game_events(self):
        return list(self.events)

    def parse_ticks(self, fields, ticks):
        return self.seats


class Observers(unittest.TestCase):
    def test_match_follows_original_teams(self):
        demo = Demo()
        result = observe(demo)
        self.assertEqual(result["scores"], [2, 0])
        self.assertEqual(result["sideSwitches"], 1)
        demo.events["player_disconnect"] = Samples([{"tick": 4}])
        self.assertNotIn("scores", observe(demo))
        demo.events["cs_win_panel_match"].clear()
        with self.assertRaises(ValueError):
            observe(demo)

    def test_no_substitute_or_one_sided_swap(self):
        for change in (dict(steamid="76561198000000009"), dict(team_num=2), dict(team_rounds_total=5)):
            demo = Demo()
            demo.seats[4].update(change)
            with self.assertRaises(ValueError):
                observe(demo)

    def test_repeated_quest(self):
        def world(index):
            return json.dumps({"journal": [{"quest": "a1_1_findspymaster", "index": n} for n in range(index+1)]})
        journal = saves["journal"]
        self.assertFalse(journal(world(13), world(14))["personalCredit"])
        for old, new in [(14, 15), (15, 13), (12, 13)]:
            with self.assertRaises(ValueError):
                journal(world(old), world(new))

    def test_departure_and_arrival(self):
        def session(time, current, passed, seed="x"):
            return f"""<Gamesession mapseed="{seed}" version="1" savetime="{time}">
            <MultiPlayerCampaign><map seed="{seed}" currentlocation="{current}" selectedlocation="1">
            <connection locations="1,0" passed="{passed}"/></map></MultiPlayerCampaign></Gamesession>"""
        before = session(10, 0, "false")
        after = session(20, 1, "true")
        read = saves["submarine"]
        self.assertEqual(read(before, after)["arrival"], 1)
        for bad in (session(9, 1, "true"), session(11, 0, "true"), session(11, 1, "true", "different"),
                    session(12, 1, "false")):
            with self.assertRaises(ValueError):
                read(before, bad)

    def test_ticket_win(self):
        log = """<bf:log><bf:server/><bf:roundstats><bf:winningteam>1</bf:winningteam>
          <bf:victorytype>1</bf:victorytype><bf:teamtickets team="1">20</bf:teamtickets>
          <bf:teamtickets team="2">0</bf:teamtickets></bf:roundstats></bf:log>"""
        self.assertEqual(saves["tickets"](log)["tickets"], [20, 0])
        for change in [log.replace(">20<", ">0<"), log.replace('team="2"', 'team="1"'), '<!DOCTYPE test>'+log]:
            with self.assertRaises(ValueError):
                saves["tickets"](change)

    def test_race(self):
        block = 'Results,Track,2\n1,"A,1",Car,01:40,00:48,true,false\n2,B,Car,01:44,00:50,true,false'
        self.assertEqual(saves["race"](block)["finishers"], 2)
        for bad in [block.replace("true", "false"), block.replace("false", "true"),
                    block.replace('B,Car','"A,1",Car'),block+"\n"+block]:
            with self.assertRaises(ValueError):
                saves["race"](bad)

    def test_missing_is_not_a_zero(self):
        scores = [0, 1]
        results = Obj(sessionteams=[0, 1], get_sessionteam_score=lambda i: scores[i],
                      has_score_for_sessionteam=lambda i: True, lower_is_better=True, winning_sessionteam=0)
        stream = io.StringIO()
        with contextlib.redirect_stdout(stream):
            ball(results)
            scores[1] = 0
            results.winning_sessionteam = None
            ball(results)
            scores[1] = None
            with self.assertRaises(ValueError):
                ball(results)
        self.assertEqual([json.loads(row.split(" ", 1)[1])["winner"] for row in stream.getvalue().splitlines()], [0, None])


if __name__ == "__main__":
    unittest.main()
