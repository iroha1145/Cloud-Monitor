"""ASGI receive 层的请求体大小限制（真实正文字节，覆盖所有写接口）。

不依赖 Content-Length：进入应用前把正文按实际到达字节缓冲完整
（bytearray 累加，避免不可变 bytes 拼接的平方级复制），支持任意分块
方式；一旦累计超限立即 413（connection: close），不再调用应用，剩余
正文不再消费。伪造/缺失 Content-Length 均按实际正文判定。

路径限额（P1-6 统一中间件）：
- /api/ingest、/api/subscriptions、/api/sync/*：2 MiB（与官方 hub 一致，v0.88 起由 1 MiB 提高）
- /api/v1/system/update：4 KiB（在 main.py 配置，只接收目标 ref）
"""

from __future__ import annotations

import json
from typing import Mapping

# 与官方 uploadDelta.js 的 MAX_UPLOAD_BYTES（readJsonBody 的默认上限）一致。
# 官方上报端按这个上限组装载荷；网关若仍收 1 MiB，超出的上报会先吃一次 413，
# 再退回「1 MiB 兼容档」重发，那一档不带模型计时、历史组成和累计项目。
MAX_TM_BODY_BYTES = 2 * 1024 * 1024

DEFAULT_LIMITED_PATHS: Mapping[str, int] = {
    "/api/ingest": MAX_TM_BODY_BYTES,
    "/api/subscriptions": MAX_TM_BODY_BYTES,
    "/api/sync/content": MAX_TM_BODY_BYTES,
    "/api/sync/settings/modelAliases": MAX_TM_BODY_BYTES,
    "/api/sync/settings/customPricing": MAX_TM_BODY_BYTES,
    "/api/sync/settings/limitAccountPresentation": MAX_TM_BODY_BYTES,
}
DEFAULT_LIMITED_PREFIXES: tuple[tuple[str, int], ...] = (
    ("/api/sync/settings/", MAX_TM_BODY_BYTES),
    ("/api/sync/titles/", MAX_TM_BODY_BYTES),
)


class TmBodyLimitMiddleware:
    def __init__(self, app, *, limits: Mapping[str, int] | None = None):
        self.app = app
        self.limits = dict(limits) if limits else dict(DEFAULT_LIMITED_PATHS)

    def _limit_for(self, path: str | None) -> int | None:
        if not path:
            return None
        direct = self.limits.get(path)
        if direct is not None:
            return direct
        for prefix, limit in DEFAULT_LIMITED_PREFIXES:
            if path.startswith(prefix):
                return limit
        return None

    async def __call__(self, scope, receive, send):
        if scope.get("type") != "http":
            await self.app(scope, receive, send)
            return
        limit = self._limit_for(scope.get("path"))
        if limit is None:
            await self.app(scope, receive, send)
            return

        body = bytearray()
        exceeded = False
        while True:
            message = await receive()
            mtype = message.get("type")
            if mtype == "http.request":
                chunk = message.get("body", b"") or b""
                if len(body) + len(chunk) > limit:
                    exceeded = True
                    break
                body += chunk
                if not message.get("more_body"):
                    break
            elif mtype == "http.disconnect":
                # The connection is already closed; newer ASGI servers may
                # raise OSError if we try to send a response at this point.
                return

        if exceeded:
            payload = json.dumps(
                {
                    "error": "payload_too_large",
                    "message": f"正文超过 {limit} 字节",
                }
            ).encode("utf-8")
            await send(
                {
                    "type": "http.response.start",
                    "status": 413,
                    "headers": [
                        (b"content-type", b"application/json"),
                        (b"content-length", str(len(payload)).encode()),
                        (b"connection", b"close"),
                    ],
                }
            )
            await send({"type": "http.response.body", "body": payload})
            return

        pending: list = [{"type": "http.request", "body": bytes(body), "more_body": False}]

        async def replay_receive():
            if pending:
                return pending.pop(0)
            # Preserve disconnects and blocking receive semantics after replay.
            return await receive()

        await self.app(scope, replay_receive, send)
