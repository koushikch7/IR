"""Local identities and group-scoped grants. Device ownership is managed by the device store."""
import hashlib
import hmac
import re
import secrets
import sqlite3
import time
from contextlib import contextmanager

from fastapi import HTTPException


@contextmanager
def connection(dbpath, write=False):
    db = sqlite3.connect(dbpath)
    try:
        db.execute('PRAGMA foreign_keys=ON')
        with db:
            db.execute('BEGIN IMMEDIATE' if write else 'BEGIN')
            yield db
    finally:
        db.close()


def initialize(dbpath):
    with connection(dbpath, True) as db:
        db.executescript('''
            CREATE TABLE IF NOT EXISTS accounts (
                username TEXT PRIMARY KEY, role TEXT NOT NULL CHECK(role IN ('owner','admin','user')),
                salt BLOB, digest BLOB);
            INSERT OR IGNORE INTO accounts(username,role) VALUES ('admin','owner');
            CREATE TABLE IF NOT EXISTS account_sessions (
                fingerprint BLOB PRIMARY KEY, username TEXT NOT NULL REFERENCES accounts(username), expires REAL NOT NULL);
            CREATE TABLE IF NOT EXISTS account_members (
                manager TEXT REFERENCES accounts(username), username TEXT REFERENCES accounts(username),
                PRIMARY KEY(manager,username));
            CREATE TABLE IF NOT EXISTS account_grants (
                manager TEXT, username TEXT, device_id TEXT REFERENCES devices(id) ON DELETE CASCADE,
                PRIMARY KEY(manager,username,device_id), FOREIGN KEY(manager,username)
                REFERENCES account_members(manager,username) ON DELETE CASCADE);
        ''')


def owned_device_ids(dbpath, username):
    with connection(dbpath) as db:
        return {r[0] for r in db.execute('SELECT id FROM devices WHERE owner=?', (username,))}


def allowed_device_ids(dbpath, username):
    with connection(dbpath) as db:
        return {r[0] for r in db.execute('''SELECT id FROM devices WHERE owner=? UNION
            SELECT d.id FROM devices d JOIN account_grants g ON g.device_id=d.id AND g.manager=d.owner
            JOIN account_members m USING(manager,username) WHERE m.username=?''', (username, username))}


def account_identity(dbpath, username):
    with connection(dbpath) as db:
        row = db.execute('SELECT username,role FROM accounts WHERE username=?', (username,)).fetchone()
    return dict(zip(('username','role'),row)) if row else None


def digest(password, salt):
    return hashlib.scrypt(password.encode(), salt=salt, n=16384, r=8, p=1)


def verify(dbpath, username, password, legacy_owner):
    if not isinstance(password,str) or not 0 < len(password) <= 256:
        return False
    with connection(dbpath) as db:
        row = db.execute('SELECT salt,digest FROM accounts WHERE username=?',(username,)).fetchone()
    if row and row[1] is not None:
        return hmac.compare_digest(digest(password,row[0]),row[1])
    return bool(row and username == 'admin' and legacy_owner(password))


def password_fields(password):
    if not 8 <= len(password) <= 128:
        raise HTTPException(400,'Choose a password of 8–128 characters')
    salt = secrets.token_bytes(16)
    return salt, digest(password,salt)


def create(dbpath, manager, username, password, role):
    if not re.fullmatch(r'[a-zA-Z0-9_.-]{1,64}',username):
        raise HTTPException(400,'Invalid username')
    if role not in ('admin','user') or manager['role'] not in ('admin','owner') or (role=='admin' and manager['role']!='owner'):
        raise HTTPException(403,'Insufficient permission')
    with connection(dbpath, True) as db:
        if db.execute('SELECT 1 FROM accounts WHERE username=?',(username,)).fetchone():
            raise HTTPException(409,'Account already exists')
        db.execute('INSERT INTO accounts VALUES (?,?,?,?)',(username,role,*password_fields(password)))
        if role=='user':
            db.execute('INSERT INTO account_members VALUES (?,?)',(manager['username'],username))


def access(dbpath, manager):
    with connection(dbpath) as db:
        def rows(sql): return db.execute(sql,(manager,))
        members = [r[0] for r in rows('SELECT username FROM account_members WHERE manager=? ORDER BY username')]
        grants = {name:[] for name in members}
        for name, dev in rows('''SELECT g.username,d.id FROM account_grants g JOIN devices d
                            ON d.owner=g.manager AND d.id=g.device_id WHERE g.manager=? ORDER BY d.id'''):
            grants[name].append(dev)
        return dict(users=[dict(username=n,role=r) for n,r in db.execute("SELECT username,role FROM accounts WHERE ?='admin' OR username IN (SELECT username FROM account_members WHERE manager=?) ORDER BY username",(manager,manager))],
                    members=members, devices=[dict(id=i,name=n) for i,n in rows('SELECT id,name FROM devices WHERE owner=? ORDER BY id')],grants=grants)


def set_access(dbpath, manager, username, member, devices):
    with connection(dbpath, True) as db:
        if username==manager or not db.execute('SELECT 1 FROM accounts WHERE username=? AND role=\'user\'',(username,)).fetchone():
            raise HTTPException(400,'Invalid member')
        if (devices and not member) or not set(devices) <= {r[0] for r in db.execute('SELECT id FROM devices WHERE owner=?',(manager,))}:
            raise HTTPException(400,'Invalid device selection')
        db.execute('DELETE FROM account_members WHERE manager=? AND username=?',(manager,username))
        if member:
            db.execute('INSERT INTO account_members VALUES (?,?)',(manager,username))
            db.executemany('INSERT INTO account_grants VALUES (?,?,?)',((manager,username,d) for d in set(devices)))


def fingerprint(token):
    return hashlib.sha256(token.encode()).digest()


def session_identity(dbpath, token):
    if len(token)!=43: return None
    with connection(dbpath) as db:
        row = db.execute('''SELECT a.username,a.role FROM account_sessions s JOIN accounts a USING(username)
                           WHERE s.fingerprint=? AND s.expires>?''',(fingerprint(token),time.time())).fetchone()
        return dict(zip(('username','role'),row)) if row else None


def issue(dbpath, username, new_password=None):
    token = secrets.token_urlsafe(32)
    with connection(dbpath, True) as db:
        if new_password is not None:
            db.execute('UPDATE accounts SET salt=?,digest=? WHERE username=?',(*password_fields(new_password),username))
            db.execute('DELETE FROM account_sessions WHERE username=?',(username,))
        db.execute('DELETE FROM account_sessions WHERE expires<=?',(time.time(),))
        db.execute('INSERT INTO account_sessions VALUES (?,?,?)',(fingerprint(token),username,time.time()+8*3600))
    return token


def revoke(dbpath, token):
    if len(token)==43:
        with connection(dbpath, True) as db:
            db.execute('DELETE FROM account_sessions WHERE fingerprint=?',(fingerprint(token),))
