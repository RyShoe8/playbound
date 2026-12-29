"""Run with the same Piqueserver 1.4.2 wheel used for private staging."""
import io
import json
import unittest
from contextlib import redirect_stdout
from unittest.mock import Mock

from pb_ctf_review import apply_script

try:
    from pyspades.player import ServerConnection
    from pyspades.server import ServerProtocol
except ImportError:
    ServerConnection = ServerProtocol = None


@unittest.skipUnless(ServerConnection, "requires staging Piqueserver wheel")
class CtfReview(unittest.TestCase):
    def setUp(self):
        # Use the actual capture/reset path. Replace map geometry and network IO.
        class Host:
            game_mode = 0
            max_score = 2
            reset_game = ServerProtocol.reset_game
            broadcast_contained = Mock()
            entities = ()
            on_game_end = Mock()
            on_map_leave = Mock()
            on_map_change = Mock()

        class Player:
            capture_flag = ServerConnection.capture_flag
            add_score = Mock()
            on_flag_capture = Mock()
            on_team_changed = Mock()
            on_login = Mock()
            on_disconnect = Mock()
            spawn = Mock()
            local = False

        Protocol, Connection = apply_script(Host, Player, {})
        self.host = host = Protocol()
        self.output = io.StringIO()
        self.enterContext(redirect_stdout(self.output))
        host.team_1, host.team_2 = [Mock(id=i, spectator=False, score=0) for i in range(2)]
        host.players = {}
        for i, team in enumerate([host.team_1, host.team_2]):
            team.other = [host.team_2, host.team_1][i]
            team.initialize.side_effect = lambda t=team: setattr(t, "score", 0)
            player = host.players[i] = Connection()
            player.protocol, player.player_id, player.team = host, i, team
            team.other.flag.player = player
        self.blue, self.green = host.players.values()

    def test_final_before_reset(self):
        self.blue.capture_flag()
        self.green.capture_flag()
        self.assertEqual(self.output.getvalue(), "")
        self.green.capture_flag()
        self.host.on_game_end()
        line = self.output.getvalue().strip()
        self.assertEqual(json.loads(line.removeprefix("PB_CTF_REVIEW ")),
                         dict(mode="ctf", score=[1, 2], limit=2, seats=[1, 1],
                              winningTeam=2, accountsVerified=False))
        self.assertEqual(self.host.team_2.score, 0)

    def test_interruptions(self):
        for reason in ("disconnect", "substitute", "local", "switch", "map", "limit", "admin", "missing"):
            with self.subTest(reason=reason):
                self.host.on_map_change(None)
                self.host.max_score = 2
                self.host.team_1.score = self.host.team_2.score = 0
                self.blue.local = False
                self.blue.capture_flag()
                if reason == "disconnect":
                    self.green.on_disconnect()
                elif reason == "substitute":
                    self.green.on_login("replacement")
                elif reason == "local":
                    self.blue.local = True
                elif reason == "switch":
                    self.green.on_team_changed(self.host.team_1)
                elif reason == "map":
                    self.host.on_map_leave()
                elif reason == "limit":
                    self.host.max_score = 1
                elif reason == "admin":
                    self.host.reset_game(self.blue)
                    self.host.on_game_end()
                elif reason == "missing":
                    self.host.team_2.score += 1
                self.blue.capture_flag()
                self.assertEqual(self.output.getvalue(), "")
