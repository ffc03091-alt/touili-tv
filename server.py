"""Serveur local Touili.TV + proxy Xtream same-origin, flux live streamés sans tampon."""

import functools
import os
import re
import shutil
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from ipaddress import ip_address, ip_network
from urllib.parse import parse_qs, quote, unquote, urljoin, urlparse
from urllib.request import ProxyHandler, Request, build_opener

HOST = os.environ.get("TOUILI_HOST", "127.0.0.1")
PORT = int(os.environ.get("PORT", "8080"))
OPENER = build_opener(ProxyHandler({}))  # ignore le proxy système qui exige un identifiant

PRIVATE_NETS = [
    ip_network("10.0.0.0/8"), ip_network("127.0.0.0/8"),
    ip_network("169.254.0.0/16"), ip_network("172.16.0.0/12"),
    ip_network("192.168.0.0/16"), ip_network("::1/128"),
    ip_network("fc00::/7"), ip_network("fe80::/10")
]
XT_PATHS = ("/player_api.php", "/live/", "/hls/", "/get.php", "/xmltv.php", "/epg")


def xt_allowed(target: str) -> bool:
    """Autorise seulement des URL qui ressemblent à du Xtream, jamais le réseau local."""
    u = urlparse(target)
    if u.scheme not in ("http", "https") or not u.hostname:
        return False
    if u.port not in (None, 80, 443):
        return False
    try:
        ip = ip_address(u.hostname)
        if any(ip in net for net in PRIVATE_NETS):
            return False
    except ValueError:
        pass
    path = u.path.lower()
    return any(part in path for part in XT_PATHS)


def proxy_url(url: str) -> str:
    return "/xt/p?u=" + quote(url, safe="")


def rewrite_playlist(text: str, base: str) -> str:
    out = []
    for line in text.splitlines():
        stripped = line.strip()
        if not stripped:
            out.append(line)
            continue
        if stripped.startswith("#"):
            m = re.search(r'(URI=")([^"]+)(")', stripped)
            if m and not m.group(2).startswith(("data:", "skd://")):
                absolute = urljoin(base, m.group(2))
                stripped = stripped[:m.start(2)] + proxy_url(absolute) + stripped[m.end(2):]
            out.append(stripped)
            continue
        out.append(proxy_url(urljoin(base, stripped)))
    return "\n".join(out) + "\n"


class Handler(SimpleHTTPRequestHandler):
    def do_GET(self):
        parsed = urlparse(self.path)
        if parsed.path == "/xt/p":
            self.proxy(unquote(parse_qs(parsed.query).get("u", [""])[0]))
            return
        super().do_GET()

    def proxy(self, target: str):
        if not xt_allowed(target):
            self.send_error(403, "Proxy réservé aux flux Xtream")
            return

        # Les segments TS sont envoyés au fur et à mesure : moins de latence et
        # moins de mémoire que lecture complète + écriture d'un seul bloc.
        req = Request(target, headers={
            "User-Agent": "Mozilla/5.0 (Linux; Android TV) TOUILI.TV/1.0",
            "Accept": "*/*",
            "Accept-Encoding": "identity",
            "Connection": "close"
        })
        headers_sent = False
        try:
            with OPENER.open(req, timeout=20) as response:
                final_url = response.geturl()
                content_type = response.headers.get("Content-Type", "application/octet-stream")
                is_playlist = ("mpegurl" in content_type.lower()
                               or urlparse(final_url).path.lower().endswith(".m3u8"))

                self.send_response(200)
                self.send_header("Content-Type",
                                 "application/vnd.apple.mpegurl" if is_playlist else content_type)
                self.send_header("Access-Control-Allow-Origin", "*")
                self.send_header("Cache-Control", "no-cache, no-store, must-revalidate")
                self.send_header("Pragma", "no-cache")
                self.send_header("X-Accel-Buffering", "no")
                self.send_header("X-Content-Type-Options", "nosniff")
                self.send_header("Connection", "close")
                self.close_connection = True
                headers_sent = True

                if is_playlist:
                    data = response.read()
                    if data.lstrip()[:7] == b"#EXTM3U":
                        try:
                            data = rewrite_playlist(data.decode("utf-8", "replace"), final_url).encode("utf-8")
                        except Exception:  # noqa: BLE001 - garde le flux d'origine
                            pass
                    self.send_header("Content-Length", str(len(data)))
                    self.end_headers()
                    self.wfile.write(data)
                else:
                    length = response.headers.get("Content-Length")
                    if length:
                        self.send_header("Content-Length", length)
                    self.end_headers()
                    shutil.copyfileobj(response, self.wfile, 64 * 1024)
                    self.wfile.flush()
        except Exception as exc:  # noqa: BLE001 - simple local prototype
            if not headers_sent:
                self.send_error(502, str(exc))

    def log_message(self, fmt, *args):
        pass


class QuietServer(ThreadingHTTPServer):
    def handle_error(self, request, client_address):
        pass  # évite les tracebacks quand le navigateur coupe un segment vidéo


if __name__ == "__main__":
    handler = functools.partial(Handler, directory=".")
    QuietServer((HOST, PORT), handler).serve_forever()
