"""Link Preview Cards — Vercel serverless function (stdlib only)."""

import json
import socket
import urllib.error
import urllib.parse
import urllib.request
from html.parser import HTMLParser
from http.server import BaseHTTPRequestHandler


# ── HTML Meta Parser ──────────────────────────────────────────────────────────

class MetaParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.meta = {}
        self.title = ""
        self._in_title = False
        self._head_done = False

    def handle_starttag(self, tag, attrs):
        if self._head_done:
            return
        attrs = dict(attrs)
        tag = tag.lower()

        if tag == "body":
            self._head_done = True

        if tag == "title":
            self._in_title = True

        if tag == "meta":
            prop = (attrs.get("property") or attrs.get("name") or "").lower()
            content = attrs.get("content", "")
            if prop and content:
                self.meta[prop] = content

        if tag == "link":
            rel = (attrs.get("rel") or "").lower()
            href = attrs.get("href", "")
            if href and any(r in rel for r in ("icon", "shortcut icon", "apple-touch-icon")):
                if "favicon" not in self.meta:
                    self.meta["favicon"] = href

    def handle_endtag(self, tag):
        if tag.lower() == "title":
            self._in_title = False

    def handle_data(self, data):
        if self._in_title:
            self.title += data


def resolve_url(base, relative):
    try:
        return urllib.parse.urljoin(base, relative)
    except Exception:
        return None


def is_valid_url(url):
    try:
        parsed = urllib.parse.urlparse(url)
        return parsed.scheme in ("http", "https") and bool(parsed.netloc)
    except Exception:
        return False


def fetch_preview(url):
    if not is_valid_url(url):
        return None, "Invalid URL. Please enter a valid http or https URL.", 400

    headers = {
        "User-Agent": "Mozilla/5.0 (compatible; LinkPreviewBot/1.0)",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.5",
    }

    req = urllib.request.Request(url, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            status = resp.status
            content_type = resp.headers.get("Content-Type", "")
            final_url = resp.url

            if status >= 400:
                return None, f"URL returned status {status}. The link may be broken or unavailable.", 400

            parsed = urllib.parse.urlparse(final_url)
            base_url = f"{parsed.scheme}://{parsed.netloc}"
            domain = parsed.netloc

            if "text/html" not in content_type:
                filename = parsed.path.rstrip("/").split("/")[-1] or domain
                return {
                    "url": final_url,
                    "title": filename,
                    "description": f"{content_type} — {domain}",
                    "image": None,
                    "favicon": f"https://www.google.com/s2/favicons?domain={domain}&sz=64",
                    "domain": domain,
                }, None, 200

            html = resp.read(524288).decode("utf-8", errors="replace")

    except urllib.error.HTTPError as e:
        return None, f"URL returned status {e.code}. The link may be broken or unavailable.", 400
    except urllib.error.URLError as e:
        reason = str(e.reason)
        if "timed out" in reason.lower():
            return None, "Request timed out. The URL took too long to respond.", 408
        return None, "Could not reach that URL. Check that it exists and is accessible.", 400
    except socket.timeout:
        return None, "Request timed out. The URL took too long to respond.", 408
    except Exception as e:
        return None, f"Failed to fetch preview: {str(e)}", 500

    parser = MetaParser()
    try:
        parser.feed(html)
    except Exception:
        pass

    m = parser.meta
    og_title = m.get("og:title")
    og_desc = m.get("og:description")
    og_image = m.get("og:image")
    og_url = m.get("og:url")
    tw_title = m.get("twitter:title")
    tw_desc = m.get("twitter:description")
    tw_image = m.get("twitter:image")
    meta_desc = m.get("description")
    favicon_rel = m.get("favicon")
    page_title = parser.title.strip()

    favicon = resolve_url(base_url, favicon_rel) if favicon_rel else f"{base_url}/favicon.ico"

    image = og_image or tw_image
    if image:
        image = resolve_url(base_url, image) or image

    return {
        "url": og_url or final_url,
        "title": og_title or tw_title or page_title or domain,
        "description": og_desc or tw_desc or meta_desc,
        "image": image,
        "favicon": favicon,
        "domain": domain,
    }, None, 200


# ── Vercel Handler ────────────────────────────────────────────────────────────

class handler(BaseHTTPRequestHandler):

    def log_message(self, fmt, *args):
        pass  # suppress default access logs in Vercel

    def _json(self, obj, status=200):
        payload = json.dumps(obj).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        self.wfile.write(payload)

    def do_OPTIONS(self):
        self.send_response(200)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()

    def do_POST(self):
        content_length = int(self.headers.get("Content-Length", 0))
        body = self.rfile.read(content_length)
        try:
            data = json.loads(body)
            url = data.get("url", "").strip()
        except Exception:
            self._json({"error": "Invalid JSON body."}, 400)
            return

        result, err, status = fetch_preview(url)
        if err:
            self._json({"error": err}, status)
        else:
            self._json(result, 200)
