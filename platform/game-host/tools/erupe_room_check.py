"""Exercise two rooms and their database logins on an offline disposable cluster."""
from contextlib import closing
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import sys
import subprocess
import tempfile
import unittest
import zipfile
import json

import bcrypt
import psycopg2
from erupe_rooms import enroll as issue_login, invalidate_restored_logins, revoke, provision, room_config, verify_room
from pending_room_assets import ERUPE_HASH, verify

root, socket = map(Path, sys.argv[1:3])
container = sys.argv[3]


def connect(**kw):
    return psycopg2.connect(host=str(socket), user=kw.pop("user", "postgres"), connect_timeout=5, **kw)


class RoomCheck(unittest.TestCase):
    def test_room_lifecycle(self):
        release = root / "erupe-Linux-amd64.zip"
        verify(release, ERUPE_HASH)
        with zipfile.ZipFile(release) as archive:
            ref = json.loads(archive.read("config.reference.json"))
        with tempfile.TemporaryDirectory() as tmp:
            a, b, player = "a"*24, "b"*24, "c"*24
            active = {(a, player), (b, player), (a, "d"*24)}

            def enroll(conn, room, member):
                return issue_login(conn, room, member, lambda r, m: (r, m) in active)

            def prepare(room):
                db = room_config(Path(tmp), ref, room, 8)["Database"]
                provision(connect, room, db, root / "SCHEMA.sql")
                return dict(user=db["User"], dbname=db["Database"], password=db["Password"])
            first, second = prepare(a), prepare(b)
            with self.assertRaises(psycopg2.OperationalError):
                connect(**dict(first, dbname=second["dbname"]))
            with self.assertRaises(psycopg2.OperationalError):
                connect(**dict(first, password="wrong"))
            with closing(connect(**first)) as db:
                with self.assertRaises(PermissionError):
                    enroll(db, a, "e"*24)
                username, password = enroll(db, a, player)
                with self.assertRaises(ValueError):
                    enroll(db, b, player)
                with db, db.cursor() as cur:
                    cur.execute("UPDATE characters SET savedata=decode('fafb00','hex')")
                    cur.execute("INSERT INTO sign_sessions(user_id, token) SELECT id, 'test' FROM users")
            def join(_):
                with closing(connect(**first)) as conn:
                    return enroll(conn, a, "d"*24) is not None
            with ThreadPoolExecutor(max_workers=3) as pool:
                self.assertEqual(sum(pool.map(join, range(3))), 1)
            with closing(connect(**second)) as db:
                with db, db.cursor() as cur:
                    cur.execute("SELECT count(*) FROM users")
                    self.assertEqual(cur.fetchone()[0], 0)
                self.assertNotEqual(enroll(db, b, player)[0], username)
            with closing(connect(**prepare(a))) as db:
                self.assertIsNone(enroll(db, a, player))
            # The disposable container has no production data. Hold the synthetic dump
            # in memory and restore into two empty databases, first under a wrong ID.
            self.assertRegex(container, r"^[0-9a-f]{64}$")
            cmd = ["docker", "exec", "-i", container]
            backup = subprocess.check_output(cmd + ["pg_dump", "-Fc", "-U", "postgres", first["dbname"]])
            for owned in (second, first):
                key = owned["dbname"]
                self.assertIn(key, ("mhf_" + a, "mhf_" + b))
                subprocess.run(cmd + ["psql", "-Xq", "-v", "ON_ERROR_STOP=1", "-U", "postgres",
                                      "-c", f"ALTER DATABASE {key} RENAME TO {key}_prior"], check=True)
                subprocess.run(cmd + ["createdb", "-U", "postgres", "-O", key, key], check=True)
                subprocess.run(cmd + ["pg_restore", "--exit-on-error", "--no-owner", "--role", key,
                                      "-U", "postgres", "-d", key], input=backup, check=True)
                if owned is second:
                    with self.assertRaisesRegex(ValueError, "backup or version"):
                        prepare(b)
            with closing(connect(**prepare(a))) as db:
                verify_room(db, a)
                invalidate_restored_logins(db, a)
                with db, db.cursor() as cur:
                    cur.execute("SELECT count(*) FROM sign_sessions")
                    self.assertEqual(cur.fetchone()[0], 0)
                    cur.execute("SELECT count(*) FROM users WHERE password <> ''")
                    self.assertEqual(cur.fetchone()[0], 0)
                restored, fresh = enroll(db, a, player)
                self.assertTrue(restored == username and fresh != password)
                with db, db.cursor() as cur:
                    cur.execute("UPDATE users SET psn_id='example' WHERE username=%s", (username,))
                    cur.execute("INSERT INTO sign_sessions(psn_id,token) VALUES ('example','test'), ('other','keep')")
                active.remove((a, player))
                self.assertTrue(revoke(db, a, player))
                with db, db.cursor() as cur:
                    cur.execute("SELECT token FROM sign_sessions")
                    self.assertEqual(cur.fetchall(), [("keep",)])
                with self.assertRaises(PermissionError):
                    enroll(db, a, player)
                active.add((a, player))
                restored, final = enroll(db, a, player)
                self.assertTrue(restored == username and final != fresh)
                self.assertIsNone(enroll(db, a, player))
                with db.cursor() as cur:
                    cur.execute("""SELECT username,password,encode(savedata,'hex')
                        FROM users u JOIN characters c ON c.user_id=u.id JOIN user_binary f ON c.id=f.id JOIN playbound_members p ON p.user_id=u.id WHERE p.member=%s""", (player, ))
                    rows = cur.fetchall()
                    self.assertEqual(len(rows), 1)
                    user, digest, data = rows[0]
                    self.assertTrue(username == user and bcrypt.checkpw(final.encode(), digest.encode()))
                    self.assertEqual(data, "fafb00")


if __name__ == "__main__":
    unittest.main(argv=[sys.argv[0]])
