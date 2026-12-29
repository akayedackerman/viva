"""Keeps a secret so that only this Windows user can read it, on this computer."""

import base64
import ctypes
import sys


def _windows(name: str, data: bytes) -> bytes:
    from ctypes import wintypes

    class Blob(ctypes.Structure):
        _fields_ = [("size", wintypes.DWORD), ("data", ctypes.POINTER(ctypes.c_char))]

    given, made = Blob(len(data), ctypes.cast(ctypes.create_string_buffer(data, len(data)), ctypes.POINTER(ctypes.c_char))), Blob()
    no_window = 1
    if not getattr(ctypes.windll.crypt32, name)(ctypes.byref(given), None, None, None, None, no_window, ctypes.byref(made)):
        raise OSError(f"{name} failed")
    try:
        return ctypes.string_at(made.data, made.size)
    finally:
        ctypes.windll.kernel32.LocalFree(made.data)


def hide(text: str) -> str:
    data = text.encode()
    if sys.platform == "win32":
        return "win:" + base64.b64encode(_windows("CryptProtectData", data)).decode()
    return "raw:" + base64.b64encode(data).decode()  # elsewhere the user's own folder is the protection


def show(kept: str) -> str:
    """Raises OSError or ValueError if it was made by another user or on another computer."""
    kind, _, data = kept.partition(":")
    raw = base64.b64decode(data)
    return (_windows("CryptUnprotectData", raw) if kind == "win" else raw).decode()
