from http.server import BaseHTTPRequestHandler
import json
import os
import sys
import urllib.parse

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PYTHON_MODEL_DIR = os.path.join(ROOT_DIR, "python_model")
for _p in (ROOT_DIR, PYTHON_MODEL_DIR):
    if _p not in sys.path:
        sys.path.insert(0, _p)

import catalog_refresher  # noqa: E402

MAX_BODY_BYTES = 512 * 1024


def _parse_route(raw_path: str) -> str:
    parsed = urllib.parse.urlparse(raw_path or "")
    path = parsed.path.rstrip("/")
    query = urllib.parse.parse_qs(parsed.query)
    if "route" in query and query["route"]:
        return str(query["route"][0]).strip("/").lower()
    prefix = "/api/catalog/"
    if path.startswith(prefix):
        return path[len(prefix) :].strip("/").lower()
    return "online"


class handler(BaseHTTPRequestHandler):
    def _send_json(self, status: int, payload: dict) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _read_json_body(self) -> dict:
        try:
            length = int(self.headers.get("Content-Length") or "0")
        except ValueError:
            length = 0
        if length <= 0:
            return {}
        if length > MAX_BODY_BYTES:
            raise ValueError("Request payload too large.")
        raw = self.rfile.read(length)
        data = json.loads(raw.decode("utf-8"))
        return data if isinstance(data, dict) else {}

    def do_GET(self) -> None:
        route = _parse_route(self.path)
        try:
            if route == "health":
                self._send_json(
                    200,
                    {
                        "ok": True,
                        "backend": "python-vercel",
                        "pythonVersion": sys.version.split()[0],
                    },
                )
                return

            if route == "cron":
                result = catalog_refresher.handle_payload({"action": "refresh", "force": True})
                self._send_json(
                    200,
                    {
                        "ok": True,
                        "lastRefreshedAt": result.get("lastRefreshedAt"),
                        "totalProducts": result.get("totalProducts", 0),
                    },
                )
                return

            if route in ("online", ""):
                result = catalog_refresher.handle_payload({"action": "get"})
                self._send_json(200, result)
                return

            self._send_json(404, {"error": "Catalog route not found."})
        except Exception as exc:
            self._send_json(500, {"error": str(exc) or "Unable to load catalog."})

    def do_POST(self) -> None:
        route = _parse_route(self.path)
        try:
            body = self._read_json_body()
        except ValueError as exc:
            self._send_json(400, {"error": str(exc)})
            return
        except Exception:
            self._send_json(400, {"error": "Invalid JSON body."})
            return

        try:
            if route == "refresh":
                result = catalog_refresher.handle_payload({"action": "refresh", "force": True})
                self._send_json(200, result)
                return

            if route == "auto-discover":
                query_str = str(body.get("query") or "").strip()[:120]
                category_str = str(body.get("category") or "").strip()[:60]
                if not query_str and (not category_str or category_str == "All"):
                    self._send_json(
                        400,
                        {"error": "Provide a search query or category to auto-add models."},
                    )
                    return

                res = catalog_refresher.handle_payload(
                    {
                        "action": "search_github",
                        "query": query_str,
                        "category": category_str,
                        "limit": 18,
                    }
                )
                catalog = catalog_refresher.load_cached_catalog()
                self._send_json(
                    200,
                    {
                        "ok": True,
                        "addedCount": int(res.get("addedCount") or 0),
                        "addedProducts": res.get("addedProducts") or [],
                        "totalProducts": int(
                            (catalog or {}).get("totalProducts")
                            or res.get("totalProducts")
                            or 0
                        ),
                        "catalog": catalog,
                    },
                )
                return

            if route == "resolve-images":
                raw_ids = body.get("productIds")
                product_ids = (
                    [str(x)[:80] for x in raw_ids[:48]]
                    if isinstance(raw_ids, list)
                    else None
                )
                batch_limit = max(1, min(40, int(body.get("batchLimit") or 24)))
                result = catalog_refresher.handle_payload(
                    {
                        "action": "resolve_images",
                        "productIds": product_ids,
                        "batchLimit": batch_limit,
                    }
                )
                self._send_json(200, result)
                return

            self._send_json(404, {"error": "Catalog route not found."})
        except Exception as exc:
            self._send_json(500, {"error": str(exc) or "Catalog Python operation failed."})
