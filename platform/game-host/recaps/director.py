"""Deterministic battle selection. Time is always measured in simulation ticks."""
import csv
from dataclasses import asdict, dataclass
from math import hypot


@dataclass
class Shot:
    start: int
    end: int
    x: int
    y: int
    zoom: int
    stride: int
    label: str
    score: int = 0

    def row(self):
        return list(asdict(self).values())[:6]

    def frames(self):
        return len(range(self.start, self.end, self.stride))


def direct(rows, last, ms):
    """Rank distinct geographic engagements without assuming that a kill won the game."""
    if not 10 <= ms <= 100 or not 0 < last <= 500000:
        raise ValueError("Unsupported clock")
    ticks = lambda seconds: round(seconds * 1000 / ms)
    openings, clusters = {}, []
    for tick, x, y, ax, ay, damage, killed, victim, attacker in rows:
        if attacker == -1:
            openings.setdefault(victim, (x, y))
            continue
        if damage <= 0 or victim == attacker or tick > last:
            continue
        # Put the camera between combatants. Keep the target in frame on long-range shots.
        weight = min(0.5, 7000 / max(1, hypot(ax-x, ay-y)))
        cx, cy = x + (ax-x)*weight, y + (ay-y)*weight
        cost = min(damage, 4000) + 90*killed
        for c in reversed(clusters[-24:]):
            if tick-c["last"] <= ticks(3) and tick-c["first"] < ticks(14) and hypot(cx-c["x"], cy-c["y"]) < 10500:
                break
        else:
            c = dict(first=tick, last=tick, x=cx, y=cy, value=0, sides=set())
            clusters.append(c)
        c["last"] = tick
        c["sides"].add(attacker)
        c["value"] += cost
        c["x"] += (cx-c["x"])*cost/c["value"]
        c["y"] += (cy-c["y"])*cost/c["value"]
    if not clusters or last < ticks(6):
        return []
    shots = []

    def add(c, seconds, label):
        length = min(last-1, ticks(seconds))
        start = max(1, min(last-length, c["first"]-ticks(2)))
        if any(start < s.end+ticks(1) and start+length > s.start for s in shots):
            return False
        score = c["value"] * min(2, len(c["sides"]))
        shots.append(Shot(start, start+length, round(c["x"]), round(c["y"]),
                          165 if label == "Main engagement" else 190, 1, label, score))
        return True

    ranked = sorted(clusters, key=lambda c: (-c["value"]*min(2, len(c["sides"])), c["first"]))
    add(ranked[0], 17, "Main engagement")
    add(clusters[0], 10, "First contact")
    for c in reversed(clusters):
        if c["last"] < last-ticks(60):
            break
        if add(c, 15, "Closing exchange"):
            break
    for c in ranked[1:]:
        if len(shots) >= 3:
            break
        add(c, 15 if len(shots) == 2 else 10, "Front line")
    shots.sort(key=lambda s: s.start)
    # 12s intro over opening play, up to 42s combat, 6s score over a held frame.
    early = []
    for i, (x, y) in enumerate(list(openings.values())[:2]):
        start = ticks(1 + 24*i)
        if start + ticks(24) < shots[0].start:
            early.append(Shot(start, start+ticks(24), x, y, 175, 4, "Deployment  /  4x"))
    return early + shots


def load_shots(folder):
    ticks, ms, width, height = map(int, (folder/"analyzed").read_text().split(","))
    with (folder/"events.csv").open() as src:
        shots = direct((list(map(int, row)) for row in csv.reader(src)), ticks, ms)
    if not shots:
        raise ValueError("No distinct engagement to show")
    with (folder/"shots.csv").open("w", newline="") as out:
        csv.writer(out).writerows(s.row() for s in shots)
    return shots, ms, width, height
