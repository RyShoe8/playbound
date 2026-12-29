"""Optional Piqueserver 1.4.2 observer for private CTF tests. No credit writer."""
import json

# See pyspades/player.py capture_flag and pyspades/server.py reset_game.
# on_flag_capture runs after the increment. By on_game_end scores are zero.
CTF_MODE = 0


def apply_script(protocol, connection, config):
    class ReviewProtocol(protocol):
        _captures = None
        _roster = None
        _pending = None
        _blocked = False

        def _clear_review(self, blocked=False):
            self._blocked = blocked
            self._captures = self._roster = self._pending = None

        def on_map_change(self, the_map):
            self._clear_review()
            return super().on_map_change(the_map)

        def on_map_leave(self):
            self._clear_review(True)
            return super().on_map_leave()

        def _capture(self, player):
            if self._blocked or self.game_mode != CTF_MODE:
                return
            # Never log names, IPs or reused numeric player slots. Keep the
            # actual connection objects only until this game ends.
            roster = {p: p.team.id for p in self.players.values()
                      if p.team is not None and not p.team.spectator}
            limit = self.max_score
            if (player not in roster or set(roster.values()) != {0, 1}
                    or any(p.local for p in roster) or not isinstance(limit, int)
                    or not 1 <= limit <= 100):
                self._clear_review(True)
                return
            if self._roster is None:
                self._roster = roster
                self._limit = limit
                self._captures = [0, 0]
            self._captures[roster[player]] += 1
            if (self._roster != roster or self._limit != limit or self._pending
                    or self._captures != [self.team_1.score, self.team_2.score]):
                self._clear_review(True)
                return
            if self._captures[roster[player]] == limit:
                self._pending = player

        def reset_game(self, player=None, territory=None):
            if self._pending is None or player is not self._pending or territory is not None:
                self._clear_review(True)
            return super().reset_game(player, territory)

        def on_game_end(self):
            if self._pending is not None and self.team_1.score == self.team_2.score == 0:
                result = dict(mode="ctf", score=self._captures, limit=self._limit,
                              winningTeam=self._roster[self._pending] + 1,
                              seats=[list(self._roster.values()).count(i) for i in (0, 1)],
                              accountsVerified=False)
                print("PB_CTF_REVIEW " + json.dumps(result), flush=True)
            self._clear_review()
            return super().on_game_end()

    class ReviewConnection(connection):
        def on_flag_capture(self):
            self.protocol._capture(self)
            return super().on_flag_capture()

        def on_login(self, name):
            if self.protocol._roster and self.team is not None and not self.team.spectator:
                self.protocol._clear_review(True)
            return super().on_login(name)

        def on_team_changed(self, old_team):
            if self.protocol._roster and old_team is not self.team:
                self.protocol._clear_review(True)
            return super().on_team_changed(old_team)

        def on_disconnect(self):
            if self.protocol._roster and self in self.protocol._roster:
                self.protocol._clear_review(True)
            return super().on_disconnect()

    return ReviewProtocol, ReviewConnection
