"""Profiles on this computer: sign up, sign in, and staying signed in.

Nothing here leaves the computer. Passwords are stored only as salted scrypt hashes, and
sign-in tokens only as hashes, so the file does not contain anything that signs a person in.
"""

import hashlib
import hmac
import re
import secrets
import sqlite3
import time
import uuid
from collections import defaultdict
from collections.abc import Callable
from dataclasses import asdict, dataclass

from .store import Store, now

STAY_SIGNED_IN_S = 30 * 24 * 3600
TRIES, TRIES_WINDOW_S = 5, 600
CODE_LASTS_S, CODE_AGAIN_S = 300, 60
SHORTEST_PASSWORD = 8


class ProfileError(Exception):
    """code: bad_username, bad_email, bad_phone, weak_password, username_taken, email_taken, phone_taken,
    wrong_sign_in, wrong_password, wrong_code, too_many_tries, code_too_soon or codes_off."""

    def __init__(self, code: str):
        super().__init__(code)
        self.code = code


@dataclass(frozen=True)
class Profile:
    id: str
    username: str
    email: str | None
    phone: str | None

    def public(self) -> dict:
        return {k: v for k, v in asdict(self).items() if k != "id"}


def tidy_email(text: str) -> str:
    text = text.strip().lower()
    if len(text) > 254 or not re.fullmatch(r"[^@\s]+@[^@\s.]+(\.[^@\s.]+)+", text):
        raise ProfileError("bad_email")
    return text


def tidy_phone(text: str) -> str:
    """+86 is assumed for an 11-digit Chinese mobile number. Others need their country code."""
    digits = re.sub(r"[\s()-]", "", text)
    if re.fullmatch(r"1[3-9]\d{9}", digits):
        digits = "+86" + digits
    if not re.fullmatch(r"\+[1-9]\d{7,14}", digits):
        raise ProfileError("bad_phone")
    return digits


def _hash(password: str, salt: bytes) -> bytes:
    return hashlib.scrypt(password.encode(), salt=salt, n=2**15, r=8, p=1, maxmem=64 * 1024 * 1024)


def _token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


class Tries:
    """Slows down guessing: a few wrong tries for one name, then a wait."""

    def __init__(self):
        self._failed: dict[str, list[float]] = defaultdict(list)

    def check(self, name: str) -> None:
        recent = [t for t in self._failed.pop(name, []) if time.monotonic() - t < TRIES_WINDOW_S]
        if recent:
            self._failed[name] = recent
        if len(recent) >= TRIES:
            raise ProfileError("too_many_tries")

    def failed(self, name: str) -> None:
        self._failed[name].append(time.monotonic())

    def clear(self, name: str) -> None:
        self._failed.pop(name, None)


class Codes:
    """One-time codes for phone numbers. send(phone, code) delivers one; None means no SMS service is set up."""

    def __init__(self, send: Callable[[str, str], None] | None):
        self.send = send
        self._live: dict[str, tuple[str, float]] = {}
        self._tries = Tries()

    def request(self, phone: str) -> str:
        if self.send is None:
            raise ProfileError("codes_off")
        phone = tidy_phone(phone)
        if phone in self._live and time.monotonic() - self._live[phone][1] < CODE_AGAIN_S:
            raise ProfileError("code_too_soon")
        code = f"{secrets.randbelow(10**6):06}"
        self.send(phone, code)
        self._live[phone] = (code, time.monotonic())
        return code

    def check(self, phone: str, code: str) -> None:
        """Raises unless the code is right. A code works once."""
        if self.send is None:
            raise ProfileError("codes_off")
        self._tries.check(phone)
        live, made = self._live.get(phone, ("", 0.0))
        if not live or time.monotonic() - made > CODE_LASTS_S or not hmac.compare_digest(live.encode(), code.strip().encode()):
            self._tries.failed(phone)
            raise ProfileError("wrong_code")
        del self._live[phone]
        self._tries.clear(phone)


class Profiles:
    def __init__(self, store: Store, codes: Codes):
        self._store, self.codes, self._tries = store, codes, Tries()
        with store.db() as db:
            db.execute(
                "CREATE TABLE IF NOT EXISTS profiles (id TEXT PRIMARY KEY, username TEXT UNIQUE COLLATE NOCASE NOT NULL,"
                " email TEXT UNIQUE, phone TEXT UNIQUE, salt BLOB NOT NULL, hash BLOB NOT NULL, created TEXT NOT NULL)"
            )
            if "recovery" not in [row[1] for row in db.execute("PRAGMA table_info(profiles)")]:
                db.execute("ALTER TABLE profiles ADD COLUMN recovery TEXT")
            db.execute("CREATE TABLE IF NOT EXISTS sign_ins (token TEXT PRIMARY KEY, profile TEXT NOT NULL, until REAL NOT NULL)")

    def sign_up(self, username: str, password: str, email: str = "", phone: str = "", code: str = "") -> Profile:
        """With an email address, or with a phone number and the code sent to it."""
        username = username.strip()
        if not re.fullmatch(r"[\w.-]{3,24}", username) or username.isdigit():
            raise ProfileError("bad_username")
        if not SHORTEST_PASSWORD <= len(password) <= 200 or password.lower() == username.lower():
            raise ProfileError("weak_password")
        email = None if phone else tidy_email(email)
        phone = tidy_phone(phone) if phone else None
        for column, value in (("username", username), ("email", email), ("phone", phone)):
            if value and self._find(column, value):
                raise ProfileError(f"{column}_taken")
        if phone:
            self.codes.check(phone, code)
        profile = Profile(uuid.uuid4().hex, username, email, phone)
        salt = secrets.token_bytes(16)
        try:
            with self._store.db() as db:
                row = (profile.id, username, email, phone, salt, _hash(password, salt), now())
                db.execute("INSERT INTO profiles (id, username, email, phone, salt, hash, created) VALUES (?, ?, ?, ?, ?, ?, ?)", row)
        except sqlite3.IntegrityError as error:  # two sign-ups at the same moment
            raise ProfileError("username_taken") from error
        return profile

    def sign_in(self, who: str, password: str) -> Profile:
        """who: username, email address or phone number."""
        who = who.strip()
        if "@" in who:
            column, value = "email", who.lower()
        else:
            try:
                column, value = "phone", tidy_phone(who)
            except ProfileError:
                column, value = "username", who.lower()
        self._tries.check(value)
        row = self._find(column, value)
        # The same work is done for a name that does not exist, so the time taken gives nothing away.
        salt, known = (row[4], row[5]) if row else (bytes(16), bytes(64))
        if not hmac.compare_digest(_hash(password, salt), known) or not row:
            self._tries.failed(value)
            raise ProfileError("wrong_sign_in")
        self._tries.clear(value)
        return Profile(*row[:4])

    def sign_in_with_code(self, phone: str, code: str) -> Profile:
        phone = tidy_phone(phone)
        self.codes.check(phone, code)
        row = self._find("phone", phone)
        if not row:
            raise ProfileError("wrong_sign_in")
        return Profile(*row[:4])

    def _set_password(self, profile: str, username: str, password: str) -> None:
        if not SHORTEST_PASSWORD <= len(password) <= 200 or password.lower() == username.lower():
            raise ProfileError("weak_password")
        salt = secrets.token_bytes(16)
        with self._store.db() as db:
            db.execute("UPDATE profiles SET salt = ?, hash = ? WHERE id = ?", (salt, _hash(password, salt), profile))
            db.execute("DELETE FROM sign_ins WHERE profile = ?", (profile,))

    def change_password(self, profile: Profile, old: str, new: str) -> None:
        """Signs out everywhere. Raises wrong_password."""
        self.check_password(profile, old)
        self._set_password(profile.id, profile.username, new)

    def check_password(self, profile: Profile, password: str) -> None:
        try:
            self.sign_in(profile.username, password)
        except ProfileError as error:
            raise ProfileError("wrong_password" if error.code == "wrong_sign_in" else error.code) from error

    def new_recovery_code(self, profile: Profile) -> str:
        """Shown once. There is no email service, so this is the way back in after a forgotten password."""
        letters = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
        code = "-".join("".join(secrets.choice(letters) for _ in range(4)) for _ in range(4))
        with self._store.db() as db:
            db.execute("UPDATE profiles SET recovery = ? WHERE id = ?", (_token_hash(code), profile.id))
        return code

    def reset(self, username: str, code: str, password: str) -> Profile:
        """A new password for someone with the recovery code. The code works once."""
        username = username.strip().lower()
        self._tries.check(username)
        with self._store.db() as db:
            row = db.execute("SELECT id, username, email, phone, recovery FROM profiles WHERE username = ?", (username,)).fetchone()
        if not hmac.compare_digest(_token_hash(code.strip().upper()), (row and row[4]) or "-"):
            self._tries.failed(username)
            raise ProfileError("wrong_code")
        self._set_password(row[0], row[1], password)
        with self._store.db() as db:
            db.execute("UPDATE profiles SET recovery = NULL WHERE id = ?", (row[0],))
        self._tries.clear(username)
        return Profile(*row[:4])

    def remove(self, profile: Profile) -> None:
        with self._store.db() as db:
            db.execute("DELETE FROM profiles WHERE id = ?", (profile.id,))
            db.execute("DELETE FROM sign_ins WHERE profile = ?", (profile.id,))

    def remember(self, profile: Profile) -> str:
        """A token for the page to keep."""
        token = secrets.token_urlsafe(32)
        with self._store.db() as db:
            db.execute("DELETE FROM sign_ins WHERE until < ?", (time.time(),))
            db.execute("INSERT INTO sign_ins VALUES (?, ?, ?)", (_token_hash(token), profile.id, time.time() + STAY_SIGNED_IN_S))
        return token

    def recognise(self, token: str | None) -> Profile | None:
        if not token:
            return None
        with self._store.db() as db:
            row = db.execute(
                "SELECT p.id, username, email, phone FROM sign_ins s JOIN profiles p ON p.id = s.profile WHERE token = ? AND until > ?",
                (_token_hash(token), time.time()),
            ).fetchone()
        return Profile(*row) if row else None

    def forget(self, token: str | None) -> None:
        with self._store.db() as db:
            db.execute("DELETE FROM sign_ins WHERE token = ?", (_token_hash(token or ""),))

    def _find(self, column: str, value: str) -> tuple | None:
        with self._store.db() as db:
            query = f"SELECT id, username, email, phone, salt, hash FROM profiles WHERE {column} = ?"
            return db.execute(query, (value,)).fetchone()
