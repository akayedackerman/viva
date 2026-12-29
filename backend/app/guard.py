"""Keeps other websites and other computers away from the learner's data."""

from urllib.parse import urlsplit

LOCAL = {"127.0.0.1", "localhost"}
# The page may load nothing from outside, and no other page may show it in a frame.
_RULES = "default-src 'self'; img-src 'self' data: blob:; media-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; connect-src 'self' ws://127.0.0.1:* ws://localhost:*; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"
HEADERS = [
    (b"content-security-policy", _RULES.encode()),
    (b"x-content-type-options", b"nosniff"),
    (b"referrer-policy", b"no-referrer"),
    (b"permissions-policy", b"microphone=(self), camera=(), geolocation=()"),
]


class LocalOnly:
    """The server already listens on 127.0.0.1 only. This also stops a web page the learner
    has open from talking to it, directly or by pointing its own name at 127.0.0.1."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] in ("http", "websocket"):
            headers = {k: v.decode("latin-1") for k, v in scope["headers"] if k in (b"host", b"origin")}
            host, origin = headers.get(b"host", ""), headers.get(b"origin")
            if urlsplit(f"//{host}").hostname not in LOCAL or (origin is not None and origin != f"http://{host}"):
                if scope["type"] == "http":
                    await send({"type": "http.response.start", "status": 403, "headers": [(b"content-type", b"text/plain")]})
                    await send({"type": "http.response.body", "body": b"Local use only"})
                else:
                    await send({"type": "websocket.close", "code": 1008})
                return

        async def guarded(message):
            if message["type"] == "http.response.start":
                message = message | {"headers": [*message.get("headers", []), *HEADERS]}
            await send(message)

        await self.app(scope, receive, guarded if scope["type"] == "http" else send)
