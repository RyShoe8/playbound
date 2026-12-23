"""Build display-only credits from approved outcomes and engine events."""
import csv
from math import hypot
import re
import unicodedata


def clean(value):
    # Text only, no markup. Keep joining marks, remove direction overrides.
    raw = unicodedata.normalize("NFC", " ".join(str(value).split()))
    return "".join(c for c in raw if c in "\u200c\u200d" or
                   not unicodedata.category(c).startswith("C"))[:64].strip()


def bind_duel(metadata, roster):
    """One unique winner and loser in this authenticated, digest-bound duel.
    Ignore all names in the replay. Client indices stay inside the worker.
    """
    slots = re.split(r"(?m)^Player@\d+:\s*$", metadata.decode("utf8"))[1:]
    if len(slots) != 2 or len(roster) != 2 or {p["outcome"] for p in roster} != {"Won", "Lost"}:
        raise ValueError("Unresolved duel roster")
    by_index = {}
    for s in slots:
        fields = dict(re.findall(r"(?m)^\t(ClientIndex|Outcome): ([^\r\n]+)", s))
        player = next((p for p in roster if p["outcome"] == fields.get("Outcome")), None)
        if player is None or not fields.get("ClientIndex", "").isdecimal() or player in by_index.values():
            raise ValueError("Invalid outcome binding")
        by_index[int(fields["ClientIndex"])] = player
    if len(by_index) != 2:
        raise ValueError("Duplicate commander")
    return by_index


def battle(folder, roster, shots):
    # Import locally so the broker's credentials and transfer modules never
    # need to be installed inside the offline image.
    from framing import footer
    cast = bind_duel(footer((folder/"input.orarep").read_bytes()), roster)
    openings, hits = {}, []
    for p in roster:
        p.update(hits=0, losses=0)
    with (folder/"events.csv").open() as source:
        for row in csv.reader(source):
            tick, x, y, _, _, _, killed, victim, attacker = map(int, row)
            if attacker == -1 and victim in cast:
                openings[(x, y)] = cast[victim]
            elif killed == 1 and attacker != victim and attacker in cast and victim in cast:
                cast[attacker]["hits"] += 1
                cast[victim]["losses"] += 1
                hits.append((tick, x, y, attacker))
    for shot in shots:
        if shot.stride > 1:
            yield openings.get((shot.x, shot.y)), "Deployment   /   4×", None
            continue
        # Attribute only nearby lethal hits during this particular camera cut.
        count = {k:0 for k in cast}
        for tick, x, y, attacker in hits:
            if shot.start <= tick < shot.end and hypot(x-shot.x,y-shot.y) < 6400:
                count[attacker] += 1
        a, b = sorted(count, key=count.get, reverse=True)
        # Give the exchange a consequence without assigning the whole
        # battle to one engagement, or counting activity off camera.
        losses = sum(count.values())
        caption = None
        if losses == 1:
            caption = f'{cast[a]["team"]} lands the only final hit here.'
        elif count[a] > count[b]:
            caption = f'{cast[a]["team"]} lands {count[a]} of {losses} final hits here.'
        elif count[a] == 1:
            caption = "Each side lands a final hit."
        elif losses:
            caption = f'Each side lands {count[a]} final hits.'
        elif shot.label == "First contact":
            caption = "The first shots break the silence."
        yield cast[a] if count[a] > count[b] else None, shot.label, caption


def plan(folder, shots, ms, story, fps):
    et = story.get("theme") == "dead-letter"
    players = [dict(p, name=clean(p["name"]) or "Player") for p in story["roster"]]
    if len(players) != (6 if et else 2) or len({p["seat"] for p in players}) != len(players):
        raise ValueError("Unclear roster")
    if et:
        by_seat = {p["seat"]:p for p in players}
        objectives = {"Engineers":"An engineer moves in for repairs.",
                      "Charge set":"The charge is in place.",
                      "Defused":"The defenders stop the countdown.",
                      "Breach":"The objective falls."}
        credits = []
        previous = None
        for s in shots:
            player = by_seat[s.seat]
            action = "Field engineer" if s.label=="Engineers" else s.label
            caption = s.caption or objectives.get(s.label)
            if not caption and previous and previous.moments and any(
                    seat == previous.seat for _,seat in s.moments
            ) and player["team"] != by_seat[previous.seat]["team"]:
                action = "Counterattack"
                caption = f'{player["name"]} answers {by_seat[previous.seat]["name"]}’s attack.'
            credits.append((player,action,caption))
            previous = s
    else:
        credits = list(battle(folder, players, shots))
    clips, elapsed = [], 0
    for shot, (player, action, caption) in zip(shots, credits, strict=True):
        start = elapsed
        elapsed += shot.frames()*ms
        clips.append(dict(tickIn=shot.start,tickOut=shot.end,start=start/1000,end=elapsed/1000,
                          speed=shot.stride,label=action,caption=caption,seat=player["seat"] if player else None,
                          moments=[dict(time=(start+offset)/1000,opponent=seat)
                                   for offset,seat in shot.moments] if et else []))
    frames = round(elapsed*fps/1000)
    lead = 9*fps
    tail = (10 if et else 8)*fps
    if lead + frames + tail > 60*fps:
        raise ValueError("Gameplay exceeds edit budget")
    title = "Dead Letter" if et else "Northline"
    winners = [p for p in players if p["outcome"] == "Won"]
    if len(winners) != (3 if et else 1) or len({p["team"] for p in winners}) != 1:
        raise ValueError("No single victor")
    result = winners[0]["team"] if et else winners[0]["name"]
    return dict(et=et, score="dead-letter" if et else "northline", title=title, mission=int(story["mission"]), chapter=clean(story["chapter"]),
                seconds=story.get("seconds"), roster=players, winner=result,
                nextMap=clean(story.get("nextMap") or ""), clips=clips, fps=fps,
                lead=lead, gameplay=frames, tail=tail, frames=lead+frames+tail)
