"""Operator-side Erupe 9.4.1 provisioning. No game launch or public endpoint.

The caller supplies a trusted room identity and authorizes membership. The
admin connection stays in the host worker. No website credentials are used.
"""
from contextlib import closing
import hashlib
import os
from pathlib import Path
import re
import secrets
import stat
import tempfile

import bcrypt
from psycopg2 import sql
from psycopg2.extensions import encrypt_password
from pending_room_assets import SCHEMA_HASH, frontier_config


def identity(value):
    if not isinstance(value, str) or not re.fullmatch("[a-f0-9]{24}", value):
        raise ValueError("Expected a room or member ID")
    return value


def room_config(root, reference, room, slots, *, endpoint=None):
    """Persist only the database secret in a private operator directory."""
    room = identity(room)
    config = frontier_config(reference, room, slots, endpoint=endpoint)
    root = Path(root)
    if root.resolve() != root or root.stat().st_uid != os.geteuid() or root.stat().st_mode & 0o077:
        raise PermissionError("Use an owner-only credentials directory")
    target = root / (room + ".secret")
    # Atomic create-if-absent: concurrent starts share the winner's secret.
    if not target.exists():
        with tempfile.NamedTemporaryFile(dir=root) as f:
            f.write(config["Database"]["Password"].encode("ascii"))
            f.flush()
            os.fsync(f.fileno())
            try:
                os.link(f.name, target)
            except FileExistsError:
                pass
        fd = os.open(root, os.O_RDONLY | os.O_DIRECTORY)
        try:
            os.fsync(fd)
        finally:
            os.close(fd)
    with os.fdopen(os.open(target, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), "rb") as f:
        info = os.fstat(f.fileno())
        if not stat.S_ISREG(info.st_mode) or info.st_uid != os.geteuid() or info.st_mode & 0o077:
            raise PermissionError("Invalid database secret file")
        secret = f.read(65)
        if not re.fullmatch(b"[a-f0-9]{64}", secret):
            raise ValueError("Invalid saved database secret")
    config["Database"]["Password"] = secret.decode("ascii")
    return config


def verify_room(conn, room):
    """Do not attach a restored database to a different subscription room."""
    key = "mhf_" + identity(room)
    if conn.info.dbname != key or conn.info.user != key:
        raise ValueError("Room database mismatch")
    with conn.cursor() as cur:
        cur.execute("SELECT room, schema_digest FROM public.playbound_room")
        if cur.fetchall() != [(room, SCHEMA_HASH)]:
            raise ValueError("Room backup or version mismatch")


def provision(connect, room, db, schema):
    """connect(**kwargs) selects a trusted private cluster. No database is dropped."""
    key = "mhf_" + identity(room)
    if db["Database"] != key or db["User"] != key or not re.fullmatch("[a-f0-9]{64}", db["Password"]):
        raise ValueError("Invalid room database settings")
    schema_bytes = schema.read_bytes()
    if hashlib.sha256(schema_bytes).hexdigest() != SCHEMA_HASH:
        raise ValueError("Unexpected Erupe schema")
    identifier = sql.Identifier(key)
    with closing(connect(dbname="postgres")) as admin:
        admin.autocommit = True
        with admin.cursor() as cur:
            cur.execute("SELECT pg_advisory_lock(hashtext(%s))", (key,))
            cur.execute("""SELECT rolcanlogin, rolsuper, rolcreatedb, rolcreaterole,
                           rolreplication, rolbypassrls, rolinherit,
                           EXISTS (SELECT 1 FROM pg_auth_members WHERE member=r.oid)
                           FROM pg_roles r WHERE rolname=%s""", (key,))
            row = cur.fetchone()
            if row is None:
                verifier = encrypt_password(db["Password"], key, scope=admin, algorithm="scram-sha-256")
                cur.execute(sql.SQL("CREATE ROLE {} LOGIN NOINHERIT PASSWORD %s").format(identifier), (verifier,))
            elif row != (True, False, False, False, False, False, False, False):
                raise ValueError("Unexpected privileges on room role")
            cur.execute("SELECT pg_get_userbyid(datdba), datallowconn FROM pg_database WHERE datname=%s", (key,))
            existing = cur.fetchone()
            if not existing:
                cur.execute(sql.SQL("CREATE DATABASE {0} OWNER {0} ALLOW_CONNECTIONS false").format(identifier))
            elif existing[0] != key:
                raise ValueError("Database belongs to another role")
            cur.execute(sql.SQL("REVOKE ALL ON DATABASE {} FROM PUBLIC").format(identifier))
            if not existing or not existing[1]:
                cur.execute(sql.SQL("ALTER DATABASE {} ALLOW_CONNECTIONS true").format(identifier))
        with closing(connect(dbname=key, user=key, password=db["Password"])) as conn, conn, conn.cursor() as cur:
            cur.execute("SELECT to_regclass('public.playbound_members')")
            if cur.fetchone()[0] is None:
                cur.execute("SELECT count(*) FROM pg_tables WHERE schemaname='public'")
                if cur.fetchone()[0]:
                    raise ValueError("Refusing to adopt an unrecognized existing database")
                cur.execute(schema_bytes.decode("utf-8"))
                cur.execute("""CREATE TABLE public.playbound_room (
                    room text PRIMARY KEY, schema_digest text NOT NULL)""")
                cur.execute("INSERT INTO public.playbound_room VALUES (%s,%s)", (room, SCHEMA_HASH))
                cur.execute("""CREATE TABLE public.playbound_members (
                    room text NOT NULL REFERENCES public.playbound_room(room), member text PRIMARY KEY,
                    user_id integer NOT NULL UNIQUE REFERENCES public.users(id))""")
            verify_room(conn, room)


def invalidate_restored_logins(conn, room):
    """Run while offline after restoring a backup. Never revive an old password."""
    with conn, conn.cursor() as cur:
        verify_room(conn, room)
        cur.execute("LOCK TABLE playbound_members IN ACCESS EXCLUSIVE MODE")
        cur.execute("SELECT count(*) FROM users u LEFT JOIN playbound_members p ON p.user_id=u.id WHERE p.member IS NULL")
        if cur.fetchone()[0]:
            raise ValueError("Unknown game account in backup")
        cur.execute("DELETE FROM sign_sessions")
        cur.execute("UPDATE users SET password='', psn_id=NULL, wiiu_key=NULL, discord_token=NULL")


def revoke(conn, room, member):
    """Operator removal, preserving the account, characters, bans and inventory."""
    identity(member)
    with conn, conn.cursor() as cur:
        verify_room(conn, room)
        cur.execute("SELECT pg_advisory_xact_lock(hashtext(%s))", (member,))
        cur.execute("SELECT user_id, psn_id FROM playbound_members JOIN users ON users.id=user_id WHERE member=%s FOR UPDATE", (member,))
        row = cur.fetchone()
        if row is None:
            return False
        cur.execute("DELETE FROM sign_sessions WHERE user_id=%s OR psn_id=%s", row)
        cur.execute("UPDATE users SET password='', psn_id=NULL, wiiu_key=NULL, discord_token=NULL WHERE id=%s", (row[0],))
        return True


def reconcile_members(conn, room, members):
    """Apply an authoritative roster while the room is stopped. Never delete characters."""
    if not isinstance(members, (list, tuple, set, frozenset)):
        raise ValueError("Complete member roster required")
    allowed = [identity(member) for member in members]
    with conn, conn.cursor() as cur:
        verify_room(conn, room)
        cur.execute("LOCK TABLE playbound_members IN ACCESS EXCLUSIVE MODE")
        cur.execute("SELECT count(*) FROM users u LEFT JOIN playbound_members p ON p.user_id=u.id WHERE p.member IS NULL")
        if cur.fetchone()[0]:
            raise ValueError("Unknown game account in room")
        cur.execute("""SELECT u.id, u.psn_id FROM users u JOIN playbound_members p ON p.user_id=u.id
                       WHERE NOT (p.member = ANY(%s::text[])) FOR UPDATE""", (allowed,))
        removed = cur.fetchall()
        for uid, psn in removed:
            cur.execute("DELETE FROM sign_sessions WHERE user_id=%s OR psn_id=%s", (uid, psn))
            cur.execute("UPDATE users SET password='', psn_id=NULL, wiiu_key=NULL, discord_token=NULL WHERE id=%s", (uid,))
        return len(removed)


def enroll(conn, room, member, authorize):
    """Return the new login once. Never change credentials on a duplicate request."""
    identity(member)
    with conn, conn.cursor() as cur:
        verify_room(conn, room)
        cur.execute("SELECT pg_advisory_xact_lock(hashtext(%s))", (member,))
        if authorize(room, member) is not True:
            raise PermissionError("Active room membership required")
        cur.execute("""SELECT u.id, u.username, u.password <> '' FROM users u
                       JOIN playbound_members p ON p.user_id=u.id WHERE p.member=%s FOR UPDATE""", (member,))
        existing = cur.fetchone()
        if existing and existing[2]:
            return None
        name = "pb" + secrets.token_hex(6)
        password = secrets.token_urlsafe(15)
        hashed = bcrypt.hashpw(password.encode(), bcrypt.gensalt(rounds=10, prefix=b"2a")).decode()
        if existing:
            cur.execute("UPDATE users SET password=%s WHERE id=%s", (hashed, existing[0]))
            return existing[1], password
        cur.execute("""INSERT INTO public.users(username,password,return_expires)
                       VALUES (%s,%s,now()+interval '30 days') RETURNING id""", (name, hashed))
        uid = cur.fetchone()[0]
        cur.execute("""INSERT INTO public.characters
                       (user_id,is_female,is_new_character,name,unk_desc_string,hr,gr,weapon_type,last_login)
                       VALUES (%s,false,true,'','',0,0,0,extract(epoch from now())::integer) RETURNING id""", (uid,))
        cur.execute("INSERT INTO public.user_binary(id) VALUES (%s)", (cur.fetchone()[0],))
        cur.execute("INSERT INTO public.playbound_members(room,member,user_id) VALUES (%s,%s,%s)", (room,member,uid))
    return name, password
