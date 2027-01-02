"""Read local copies of private server files. Never print player or save contents."""
import csv
import io
import json
import re
import sys
from pathlib import Path
from xml.etree import ElementTree


def require(condition):
    if not condition:
        raise ValueError("Incomplete or conflicting observations")


def load(name):
    path = Path(name)
    require(not path.is_symlink() and path.is_file())
    stat = path.stat()
    require(0 < stat.st_size <= 32 * 1024 * 1024)
    with path.open("rb") as stream:
        data = stream.read(stat.st_size + 1)
    require(len(data) == stat.st_size and stat.st_mtime_ns == path.stat().st_mtime_ns)
    return data.decode("utf-8-sig")


def xml(data):
    require("<!" not in data)
    return ElementTree.fromstring(data)


def voyage(text):
    root = xml(text)
    require(root.tag.lower() == "gamesession")
    campaign, = [part for part in root if part.tag.lower() == "multiplayercampaign"]
    chart, = campaign.findall("map")
    seed = chart.attrib["seed"]
    require(seed and seed == root.get("mapseed") and root.get("version"))
    links = {}
    for route in chart.findall("connection"):
        a, b = map(int, route.attrib["locations"].split(","))
        pair = tuple(sorted((a, b)))
        passed = route.attrib["passed"].lower()
        require(min(a, b) >= 0 and a != b and pair not in links and passed in ("true", "false"))
        links[pair] = passed == "true"
    return (seed, root.get("version"), int(root.attrib["savetime"]), int(chart.attrib["currentlocation"]),
            int(chart.attrib["selectedlocation"]), links)


def submarine(before, after):
    seed, build, start, departure, target, old = voyage(before)
    other, version, end, arrival, _, new = voyage(after)
    require((seed, build) == (other, version) and end > start > 0 and old.keys() == new.keys())
    require(departure >= 0 and target == arrival and target != departure)
    route = tuple(sorted((departure, target)))
    require(new.get(route) and not old[route] and all(old[p] == new[p] for p in old if p != route))
    return {"departure": departure, "arrival": arrival, "firstCrossing": True}


def journal(before, after):
    # TES3MP CoreScripts appends the packet entries to data.journal.
    # The account and the shared world are different achievement scopes.
    def read(text):
        value = json.loads(text)["journal"]
        if value == {}:
            return []
        require(isinstance(value, list))
        for entry in value:
            require(isinstance(entry["quest"], str) and type(entry["index"]) is int)
        return value
    old, new = read(before), read(after)
    require(new[:len(old)] == old)
    def reached(items):
        return any(p["quest"].lower() == "a1_1_findspymaster" and p["index"] >= 14 for p in items)
    require(not reached(old) and reached(new[len(old):]))
    return {"quest": "a1_1_findspymaster", "milestone": 14, "personalCredit": False}


def tickets(text):
    # BF1942 logs can have unbound bf: prefixes. Keep the restricted format
    # rather than trying to recover a partial XML document after rotation.
    root = xml(re.sub(r"<(/?)bf:", r"<\1", text))
    require(root.tag == "log")
    stats, = root.iter("roundstats")
    server, = root.iter("server")
    require(list(root.iter()).index(server) < list(root.iter()).index(stats))
    winner, = stats.findall("winningteam")
    outcome, = stats.findall("victorytype")
    require(outcome.text and outcome.text.strip())
    totals = {}
    for row in stats.findall("teamtickets"):
        team = int(row.attrib["team"])
        require(team in (1, 2) and team not in totals)
        totals[team] = int(row.text)
    side = int(winner.text)
    require(set(totals) == {1, 2} and side in totals and totals[side] > totals[3-side] >= 0)
    return {"tickets": [totals[1], totals[2]], "leadingTeam": side}


def race(text):
    # One Results block from RVGL -sessionlog. Never export driver names,
    # which can be reused by a different player after a disconnect.
    rows = [row for row in csv.reader(io.StringIO(text), strict=True) if row and row[0] != "#"]
    head, *cars = rows
    require(head[0] == "Results" and head[1].strip() and 2 <= len(cars) == int(head[2]) <= 64)
    names = set()
    for place, row in enumerate(cars, 1):
        rank, name, car, total, lap, finished, flagged = row[:7]
        alias = name.strip().casefold()
        require(int(rank) == place and alias and alias not in names and car.strip())
        require(total.strip() and lap.strip() and finished == "true" and flagged == "false")
        names.add(alias)
    return {"finishers": len(cars), "allClassified": True}


if __name__ == "__main__":
    try:
        game = sys.argv[1]
        read, count = {"barotrauma": (submarine, 2), "morrowind": (journal, 2), "re-volt-rvgl": (race, 1),
                       "battlefield-1942-anthology": (tickets, 1)}[game]
        require(len(sys.argv) == count + 2)
        result = read(*(load(name) for name in sys.argv[2:]))
        print("PB_SAVE_REVIEW " + json.dumps({"game": game, "accountsVerified": False, **result}))
    except Exception:
        sys.exit("Expected one closed BF1942 ticket log, a single RVGL results block or two matching save snapshots.")
