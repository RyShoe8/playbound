"""Read a closed private Source 2 server demo. Only anonymous totals leave this process.
Use demoparser2==0.42.2 in a separate Python environment on trusted local demos.
"""
import json
import re
import sys
from pathlib import Path


def observe(demo):
    def events(name):
        return demo.parse_event(name).to_dict(orient="records")

    def single(name):
        (event,) = events(name)
        return event["tick"]

    start = single("round_announce_match_start")
    end = single("cs_win_panel_match")
    if not single("begin_new_match") <= start < end:
        raise ValueError("bad boundaries")
    rounds = [row for row in events("round_end") if row["tick"] >= start]
    ticks = [row["tick"] for row in rounds]
    if not 1 <= len(ticks) <= 256 or ticks != sorted(set(ticks)) or ticks[-1] >= end:
        raise ValueError("incomplete rounds")
    changes = {"player_disconnect", "bot_takeover", "cs_pre_restart"} & set(demo.list_game_events())
    interrupted = any(start <= event["tick"] <= end for name in changes for event in events(name))
    snapshots = demo.parse_ticks(["team_num", "team_rounds_total", "is_warmup_period"],
                                 ticks=ticks + [end]).to_dict(orient="records")
    frames = {t: {} for t in ticks + [end]}
    for player in snapshots:
        if player["team_num"] not in (2, 3):
            continue
        steam = str(player["steamid"])
        frame = frames[player["tick"]]
        if player["is_warmup_period"] or steam in frame or not re.fullmatch(r"7656[0-9]{13}", steam):
            raise ValueError("missing human")
        frame[steam] = player

    initial = {key: int(p["team_num"]) for key, p in frames[ticks[0]].items()}
    size = len(initial) // 2
    if size not in (2, 5) or any(list(initial.values()).count(side) != size for side in (2, 3)):
        raise ValueError("unsupported format")
    if interrupted:
        # Players can move to spectator after a disconnect, yet still appear
        # in tick snapshots. Never infer a final team or winner in that case.
        return {"rounds": len(rounds), "playersPerTeam": size,
                "interrupted": True, "accountsVerified": False}
    scores = [0, 0]
    switches = 0
    previous = 2
    for row in rounds + [{"tick": end}]:
        frame = frames[row["tick"]]
        if initial.keys() != frame.keys():
            raise ValueError("substitution")
        sides = {}
        for steam, seat in frame.items():
            side = int(seat["team_num"])
            if sides.setdefault(side, initial[steam]) != initial[steam]:
                raise ValueError("partial side switch")
        if set(sides.values()) != {2, 3}:
            raise ValueError("unbalanced sides")
        if sides[2] != previous:
            switches += 1
            previous = sides[2]
        if row["tick"] != end:
            scores[sides[row["winner"]] - 2] += 1
        if any(p["team_rounds_total"] != scores[initial[steam] - 2] for steam, p in frame.items()):
            raise ValueError("score mismatch")
    return {"rounds": len(rounds), "scores": scores, "playersPerTeam": size,
            "sideSwitches": switches, "interrupted": interrupted, "accountsVerified": False}


if __name__ == "__main__":
    try:
        from demoparser2 import DemoParser
        path = Path(sys.argv[1])
        if len(sys.argv) != 2 or path.is_symlink() or not path.is_file() or path.suffix.lower() != ".dem":
            raise ValueError("expected demo")
        before = path.stat()
        if not 0 < before.st_size <= 1024**3:
            raise ValueError("size limit")
        review = observe(DemoParser(str(path)))
        after = path.stat()
        if (before.st_size, before.st_mtime_ns) != (after.st_size, after.st_mtime_ns):
            raise ValueError("demo changed")
        print("PB_CS2_REVIEW " + json.dumps(review))
    except Exception:
        sys.exit("Expected one closed 2v2 or 5v5 server demo and demoparser2 0.42.2.")
