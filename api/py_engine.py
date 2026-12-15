from http.server import BaseHTTPRequestHandler
import hashlib
import hmac
import json
import os
import sys

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PYTHON_MODEL_DIR = os.path.join(ROOT_DIR, "python_model")
for _p in (ROOT_DIR, PYTHON_MODEL_DIR):
    if _p not in sys.path:
        sys.path.insert(0, _p)

import catalog_refresher  # noqa: E402
import dzone_model  # noqa: E402

MAX_BODY_BYTES = 1024 * 1024


def _expected_bridge_secret() -> str:
    explicit = (os.environ.get("INTERNAL_PY_BRIDGE_SECRET") or "").strip()
    if explicit:
        return explicit
    deployment_id = (
        os.environ.get("VERCEL_DEPLOYMENT_ID")
        or os.environ.get("VERCEL_PROJECT_ID")
        or "local"
    ).strip()
    project_id = (os.environ.get("FIREBASE_PROJECT_ID") or "dzone-777").strip()
    return hashlib.sha256(
        f"dzone-py-bridge:{deployment_id}:{project_id}".encode("utf-8")
    ).hexdigest()


class handler(BaseHTTPRequestHandler):
    def _send_json(self, status: int, payload: dict) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self) -> None:
        self._send_json(
            200,
            {
                "ok": True,
                "backend": "python-vercel-engine",
                "pythonVersion": sys.version.split()[0],
            },
        )

    def do_POST(self) -> None:
        provided = (self.headers.get("x-dzone-py-secret") or "").strip()
        expected = _expected_bridge_secret()
        if not provided or not hmac.compare_digest(provided, expected):
            self._send_json(403, {"error": "Forbidden"})
            return

        try:
            length = int(self.headers.get("Content-Length") or "0")
        except ValueError:
            length = 0
        if length <= 0 or length > MAX_BODY_BYTES:
            self._send_json(400, {"error": "Invalid request body size."})
            return

        try:
            body = json.loads(self.rfile.read(length).decode("utf-8"))
        except Exception:
            self._send_json(400, {"error": "Invalid JSON body."})
            return

        if not isinstance(body, dict):
            self._send_json(400, {"error": "Request body must be a JSON object."})
            return

        target = str(body.get("target") or "").strip().lower()
        payload = body.get("payload")
        if not isinstance(payload, dict):
            self._send_json(400, {"error": "Payload must be a JSON object."})
            return

        try:
            if target == "model":
                result = dzone_model.handle_payload(payload)
            elif target == "catalog":
                result = catalog_refresher.handle_payload(payload)
            else:
                self._send_json(400, {"error": "Unsupported Python target."})
                return
            self._send_json(200, result)
        except Exception as exc:
            self._send_json(500, {"error": str(exc) or "Python execution failed."})
