"""Server local cho userscript "CVAT Annotator Toolbar" (chỉ phần Lên backlog; Điểm trắng / Cỡ điểm / Vòng bán kính chạy
hoàn toàn trong trình duyệt, không cần server).

    python server/server.py                 # nghe ở http://127.0.0.1:5055
    python server/server.py --port 5056

Không cần tài khoản CVAT: tên người phát hiện và link do userscript lấy từ chính trang CVAT đang mở.
Cần OPENAI_API_KEY (xem README) và quyền push vào repo team (git trên máy đã đăng nhập GitHub).
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from urllib.parse import urlparse

sys.path.insert(0, str(Path(__file__).resolve().parent))
import backlog  # noqa: E402

DEFAULT_CVAT = os.environ.get("CVAT_URL", "https://cvat.edufun.ai").rstrip("/")


class Handler(BaseHTTPRequestHandler):
    def _send(self, code, obj):
        body = json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if urlparse(self.path).path == "/health":
            return self._send(200, {"ok": True, "repo": backlog.REPO_URL})
        self._send(404, {"error": f"không có GET {urlparse(self.path).path}"})

    def do_POST(self):
        path = urlparse(self.path).path
        try:  # body JSON gửi dạng text/plain (userscript)
            body = json.loads(self.rfile.read(int(self.headers.get("Content-Length") or 0)) or b"{}")
        except ValueError:
            return self._send(400, {"error": "body không phải JSON"})
        # origin / username do trang CVAT gửi; không hợp lệ thì dùng mặc định (không tin dữ liệu từ ngoài)
        origin = body.get("origin") if re.fullmatch(r"https?://[\w.-]+(:\d+)?", str(body.get("origin", ""))) else DEFAULT_CVAT
        user = body.get("username") if re.fullmatch(r"[\w.@+-]{1,150}", str(body.get("username", ""))) else "chua-ro"
        try:
            if path == "/backlog/draft":
                return self._send(200, backlog.draft(body, origin, user))
            if path == "/backlog/commit":
                if not isinstance(body.get("entry"), dict):
                    return self._send(400, {"error": "thiếu entry"})
                return self._send(200, backlog.commit(body["entry"]))
            self._send(404, {"error": f"không có POST {path}"})
        except Exception as e:  # trả lỗi về cho nút hiển thị, server không chết
            self._send(500, {"error": f"{type(e).__name__}: {e}"})

    def log_message(self, fmt, *args):  # in gọn một dòng mỗi request
        sys.stderr.write(f"[server] {self.command} {urlparse(self.path).path} -> {args[1] if len(args) > 1 else ''}\n")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--port", type=int, default=5055)
    a = ap.parse_args()
    print(f"Server CVAT Annotator Toolbar: http://127.0.0.1:{a.port}  (repo backlog: {backlog.REPO_URL})")
    HTTPServer(("127.0.0.1", a.port), Handler).serve_forever()  # chỉ nghe trên máy này


if __name__ == "__main__":
    main()
