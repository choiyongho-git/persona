#!/usr/bin/env python3
"""로컬 미리보기 + /api/convert 실제 핸들러 서빙 (Playwright 검증용).

사용법:
    python3 tests/serve_local.py [포트=8124]

루트의 정적 파일을 서빙하고, `/api/convert` 는 실제 `api/convert.js` 서버리스
핸들러를 Node 로 그대로 실행해 응답한다(키 없는 상태 = 내장 엔진 폴백).
"""
import json
import os
import subprocess
import sys
import urllib.parse
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NODE = os.environ.get("NODE_BIN") or "/workspace/.local/node/bin/node"
if not os.path.exists(NODE):
    NODE = "node"

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8124

NODE_RUNNER = r"""
const handler = require('./api/convert.js');
let chunks = [];
process.stdin.on('data', c => chunks.push(c));
process.stdin.on('end', async () => {
  const raw = Buffer.concat(chunks).toString('utf8') || '{}';
  let body = null;
  try { body = JSON.parse(raw); } catch (e) { body = null; }
  const res = {
    statusCode: 0, headers: {},
    setHeader(k, v) { this.headers[k] = v; },
    end(s) { this.raw = s; }
  };
  const method = process.env.REQ_METHOD || 'POST';
  const req = method === 'GET' ? { method: 'GET', url: '/api/convert' } : { method: 'POST', body: body, url: '/api/convert' };
  try {
    await handler(req, res);
  } catch (e) {
    res.statusCode = 500;
    res.end(JSON.stringify({ ok: false, reason: 'handler_error' }));
  }
  process.stdout.write(JSON.stringify({ status: res.statusCode, headers: res.headers, body: res.raw }));
});
"""


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=ROOT, **kw)

    def log_message(self, fmt, *args):
        sys.stderr.write("%s - %s\n" % (self.address_string(), fmt % args))

    def _api(self, method):
        length = int(self.headers.get("Content-Length") or 0)
        raw = self.rfile.read(length) if length else b""
        env = dict(os.environ, REQ_METHOD=method)
        cp = subprocess.run(
            [NODE, "-e", NODE_RUNNER],
            input=raw, cwd=ROOT, env=env, capture_output=True,
        )
        if cp.returncode != 0:
            self.send_response(500)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.end_headers()
            self.wfile.write(json.dumps({"ok": False, "reason": "node_error",
                                         "stderr": cp.stderr.decode("utf-8", "replace")[-500:]}).encode())
            return
        out = json.loads(cp.stdout.decode("utf-8"))
        body = (out.get("body") or "").encode("utf-8")
        self.send_response(out.get("status", 200))
        for k, v in (out.get("headers") or {}).items():
            self.send_header(k, v)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        if urllib.parse.urlparse(self.path).path == "/api/convert":
            self._api("OPTIONS")
        else:
            self.send_response(204)
            self.end_headers()

    def do_GET(self):
        if urllib.parse.urlparse(self.path).path == "/api/convert":
            self._api("GET")
            return
        super().do_GET()

    def do_POST(self):
        if urllib.parse.urlparse(self.path).path == "/api/convert":
            self._api("POST")
            return
        self.send_response(404)
        self.end_headers()


if __name__ == "__main__":
    srv = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    print(f"persona local server http://127.0.0.1:{PORT}/ (Ctrl+C to stop)", flush=True)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
