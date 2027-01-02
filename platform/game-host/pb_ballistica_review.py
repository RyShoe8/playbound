"""Call observe(results) in the test activity when GameResults is final."""
import json


def observe(results):
    teams = list(results.sessionteams)
    if len(teams) != 2 or teams[0] is teams[1]:
        raise ValueError("Need two session teams")
    scores = []
    for team in teams:
        score = results.get_sessionteam_score(team)
        if not results.has_score_for_sessionteam(team) or type(score) is not int:
            raise ValueError("Missing score")
        scores.append(score)
    lower = results.lower_is_better
    winner = results.winning_sessionteam
    expected = None if scores[0] == scores[1] else teams[0 if (scores[0] < scores[1]) == lower else 1]
    if winner is not expected:
        raise ValueError("Result disagrees with scoreboard")
    print("PB_BALLISTICA_REVIEW " + json.dumps({
        "scores": scores, "lower": lower, "winner": None if winner is None else teams.index(winner),
        "accountsVerified": False,
    }), flush=True)
