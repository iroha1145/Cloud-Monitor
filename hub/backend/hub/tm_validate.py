"""token-monitor ingest 载荷的严格校验（转发官方 Node hub 之前执行）。

官方 readJsonBody 只限制体积（1 MiB）；数字与结构的规范化发生在
mergeDeviceRecord 内。本层在转发前拒绝明显恶意/损坏的载荷（负数、bool、
NaN/Infinity、超 2^53-1、非法时区、原型污染键、数量超限、过度未来时间），
避免污染官方聚合与 SQLite 快照。任何拒绝都返回明确的 400 错误，不静默
截断。官方 merge 仍是字段语义（合并/归属/unclassified）的唯一权威。
"""

from __future__ import annotations

import json
import math
from datetime import datetime, timedelta, timezone
from typing import Any, Optional
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from .constants import MAX_INT
from .time_utils import iso_to_utc

MIN_TIMESTAMP = datetime(2000, 1, 1, tzinfo=timezone.utc)
MAX_COST = 1e12
MAX_INGEST_FUTURE_SKEW = timedelta(hours=24)
# 配额窗口 resetsAt 常为数天到数周后（周/月重置），不能套用 ingest 时钟的 24h 上限。
MAX_RESET_SKEW = timedelta(days=400)
MAX_DEPTH = 12

LIMITS = {
    "deviceId": 128,
    "hostname": 128,
    "platform": 64,
    "osName": 64,
    "osVersion": 64,
    "agentVersion": 64,
    "agentRuntime": 64,
    "generic_key": 256,
}

# 官方核心对条数不设上限，只限正文体积。这里的条数上限只为挡住畸形载荷，
# 必须宽于 2 MiB 正文装得下的真实条数：官方上报端在体积预算内尽量多带会话
# （一条约 150 字节起），预算从 1 MiB 提到 2 MiB 后一次可带上万条。配额行在
# v0.94 起按账户分行，一台设备可以有几十个服务商各带多个账户。
COUNT_LIMITS = {
    "trackedClients": 64,
    "clients": 256,
    "models": 512,
    "clientModels": 64,      # client 个数
    "sessions": 16384,
    "projects": 8192,
    "history_rows": 740,
    "limits_providers": 256,
}

PROTOTYPE_KEYS = {"__proto__", "constructor", "prototype"}
PERIOD_NAMES = ("today", "month", "allTime")
TOKEN_INT_SUFFIXES = ("tokens", "Tokens")

# 旧别名：官方 normalizePeriod 读 costUsd ?? cost_usd ?? cost，因此金额别名
# 在校验层改写为 costUsd。其余别名仍会静默产生错误聚合，继续拒绝。
LEGACY_ALIAS_FIELDS = {
    "input": "totalTokens/cacheReadTokens 等规范字段",
    "output": "outputTokens",
    "cacheRead": "cacheReadTokens",
    "cacheWrite": "cacheWriteTokens",
    "totalInput": "unclassifiedTokens + cacheReadTokens",
    "totalOutput": "outputTokens",
}

# 周期内必须做数值校验的映射字段（key→数值）
PERIOD_NUMERIC_MAPS = (
    "clients", "clientCosts", "clientCacheReads", "clientCacheWrites",
    "clientOutputs", "clientUnclassifiedTokens", "clientUnpricedTokens",
    "models", "modelCosts", "modelCacheReads", "modelCacheWrites",
    "modelOutputs", "modelUnclassifiedTokens", "modelUnpricedTokens",
)

PERIOD_NESTED_NUMERIC_MAPS = (
    "clientModels", "clientModelCosts", "clientModelUnpricedTokens",
)


def valid_day_key(key: Any) -> Optional[str]:
    """合法的 YYYY-MM-DD 原样返回，否则返回 None。"""
    if not isinstance(key, str) or len(key) != 10:
        return None
    try:
        datetime.strptime(key, "%Y-%m-%d")
    except ValueError:
        return None
    return key


def _valid_month_key(key: Any) -> bool:
    if not isinstance(key, str) or len(key) != 7:
        return False
    try:
        datetime.strptime(key, "%Y-%m")
    except ValueError:
        return False
    return True


class PayloadValidationError(ValueError):
    pass


def _reject(message: str) -> None:
    raise PayloadValidationError(message)


def _path_text(path: Any) -> str:
    """把 _walk 的惰性路径展开成 $.a.b[0] 形式；字符串路径原样返回。"""
    steps = []
    while isinstance(path, tuple):
        path, step = path
        steps.append(f"[{step}]" if isinstance(step, int) else f".{step}")
    return path + "".join(reversed(steps))


def _check_int(value: Any, path: Any) -> int:
    if isinstance(value, bool):
        _reject(f"{_path_text(path)}: 布尔值不是合法 token 数")
    if isinstance(value, float):
        if not math.isfinite(value):
            _reject(f"{_path_text(path)}: 非有限数值")
        if not value.is_integer():
            _reject(f"{_path_text(path)}: token 数必须为整数（得到 {value}）")
        value = int(value)
    if not isinstance(value, int):
        _reject(f"{_path_text(path)}: token 数必须是数字（得到 {type(value).__name__}）")
    if value < 0:
        _reject(f"{_path_text(path)}: 负数不被接受（{value}）")
    if value > MAX_INT:
        _reject(f"{_path_text(path)}: 超出 2^53-1 安全整数范围（{value}）")
    return value


def _check_cost(value: Any, path: Any) -> None:
    if value is None:
        return
    if isinstance(value, bool):
        _reject(f"{_path_text(path)}: 布尔值不是合法金额")
    if not isinstance(value, (int, float)):
        _reject(f"{_path_text(path)}: 金额必须是数字")
    if not math.isfinite(float(value)):
        _reject(f"{_path_text(path)}: NaN/Infinity 不被接受")
    if float(value) < 0:
        _reject(f"{_path_text(path)}: 负金额不被接受")
    if float(value) > MAX_COST:
        _reject(f"{_path_text(path)}: 金额超出合理上限")


def _check_timestamp(value: Any, path: Any, *, allow_future: timedelta) -> None:
    if not isinstance(value, str) or not value:
        return  # 缺失交给官方规范化
    try:
        dt = iso_to_utc(value)
    except (ValueError, OverflowError):
        _reject(f"{_path_text(path)}: 非法时间戳 {value!r}")
    if dt < MIN_TIMESTAMP:
        _reject(f"{_path_text(path)}: 时间早于 {MIN_TIMESTAMP.date().isoformat()}（{value}）")
    if dt > datetime.now(timezone.utc) + allow_future:
        _reject(f"{_path_text(path)}: 时间过度超前（{value}）")


def _check_tz(name: Any, path: str) -> None:
    if not isinstance(name, str) or not name:
        return
    try:
        ZoneInfo(name)
    except (ZoneInfoNotFoundError, ValueError, KeyError, OSError):  # 区域名如 Asia 是目录
        _reject(f"{path}: 非法 IANA 时区 {name!r}")


def _is_token_key(key: str) -> bool:
    return key.endswith(TOKEN_INT_SUFFIXES) or key in (
        "timedDurationMs", "amountMinor", "ttlSeconds",
    )


def _walk(value: Any, path: Any, depth: int) -> None:
    """通用遍历：深度、原型键、键长、token/金额叶子、时间戳。

    path 是 (父路径, 键或下标) 的嵌套二元组，只在拒绝时才由 _path_text 拼成字符串；
    大载荷里每个键都先拼一遍路径串的开销比校验本身还大。
    """
    if depth > MAX_DEPTH:
        _reject(f"{_path_text(path)}: JSON 嵌套超过 {MAX_DEPTH} 层")
    if isinstance(value, dict):
        for key, item in value.items():
            if not isinstance(key, str):
                _reject(f"{_path_text(path)}: 非字符串键 {key!r}")
            if key in PROTOTYPE_KEYS:
                _reject(f"{_path_text(path)}.{key}: 原型敏感键被拒绝")
            if len(key) > LIMITS["generic_key"]:
                _reject(f"{_path_text(path)}.{key}: 键过长（>{LIMITS['generic_key']}）")
            child = (path, key)
            if _is_token_key(key):
                if isinstance(item, bool):
                    _reject(f"{_path_text(child)}: 布尔值不是合法 token 数")
                if isinstance(item, (int, float)):
                    _check_int(item, child)
                elif item is not None and not isinstance(item, (dict, list)):
                    _reject(f"{_path_text(child)}: token 数必须是数字")
            elif key in ("costUsd", "balanceUsd", "usedPercent"):
                _check_cost(item, child)
            elif key in ("updatedAt", "receivedAt", "startedAt", "lastUsedAt", "observedAt"):
                if item is not None and not isinstance(item, str):
                    _reject(f"{_path_text(child)}: 时间戳必须是字符串")
                else:
                    _check_timestamp(item, child, allow_future=MAX_INGEST_FUTURE_SKEW)
            elif key == "resetsAt":
                if item is not None and not isinstance(item, str):
                    _reject(f"{_path_text(child)}: 时间戳必须是字符串")
                else:
                    _check_timestamp(item, child, allow_future=MAX_RESET_SKEW)
            elif key == "date" and item is not None:
                if not isinstance(item, str) or valid_day_key(item[:10]) is None:
                    _reject(f"{_path_text(child)}: 非法日期 {item!r}")
            _walk(item, child, depth + 1)
    elif isinstance(value, list):
        for i, item in enumerate(value):
            _walk(item, (path, i), depth + 1)
    elif isinstance(value, float):
        if not math.isfinite(value):
            _reject(f"{_path_text(path)}: NaN/Infinity 不被接受")


def _periods_of(payload: dict) -> dict:
    periods = payload.get("periods") if isinstance(payload.get("periods"), dict) else {}
    out = {}
    for name in PERIOD_NAMES:
        raw = payload.get(name)
        out[name] = raw if isinstance(raw, dict) else periods.get(name)
    return out


def _count_dict(value: Any) -> int:
    return len(value) if isinstance(value, dict) else 0


def validate_ingest_payload(payload: Any) -> dict:
    """入口：校验失败抛 PayloadValidationError（路由转 400）。"""
    if not isinstance(payload, dict):
        _reject("请求体必须是 JSON 对象")

    device_id = payload.get("deviceId") or payload.get("id")
    if not isinstance(device_id, str) or not device_id.strip():
        _reject("缺少有效 deviceId")
    if device_id in PROTOTYPE_KEYS:
        _reject(f"deviceId 使用了原型敏感值 {device_id!r}")
    if len(device_id) > LIMITS["deviceId"]:
        _reject(f"deviceId 过长（>{LIMITS['deviceId']}）")
    try:
        json.dumps(payload, ensure_ascii=False).encode("utf-8")
    except (TypeError, UnicodeEncodeError, ValueError):
        _reject("载荷包含无法 UTF-8 编码的孤立代理项")
    for field in ("hostname", "platform", "osName", "osVersion", "agentVersion", "agentRuntime"):
        value = payload.get(field)
        if value is not None and not isinstance(value, str):
            _reject(f"{field}: 必须是字符串")
        if isinstance(value, str) and len(value) > LIMITS[field]:
            _reject(f"{field}: 过长（>{LIMITS[field]}）")

    title_gen = payload.get("sessionTitleSyncGeneration")
    if title_gen is not None:
        if _check_int(title_gen, "sessionTitleSyncGeneration") < 1:
            _reject("sessionTitleSyncGeneration: 必须是正整数")

    tracked = payload.get("trackedClients")
    if tracked is not None:
        if not isinstance(tracked, list) or len(tracked) > COUNT_LIMITS["trackedClients"]:
            _reject(f"trackedClients 必须是不超过 {COUNT_LIMITS['trackedClients']} 项的数组")
        for name in tracked:
            if not isinstance(name, str) or len(name) > LIMITS["generic_key"]:
                _reject("trackedClients 条目必须是短字符串")

    # 结构类型门：官方核心对非对象周期/容器一律宽容丢弃，但那属于"损坏
    # 载荷静默降级"——校验层声明拒绝损坏载荷，这里必须显式 400 而不是放行
    periods_container = payload.get("periods")
    if periods_container is not None and not isinstance(periods_container, dict):
        _reject("periods: 必须是对象")
    for name in PERIOD_NAMES:
        raw_period = payload.get(name)
        if raw_period is not None and not isinstance(raw_period, dict):
            _reject(f"{name}: 周期必须是对象")
    for container in ("periodWindows", "history", "limits"):
        raw_container = payload.get(container)
        if raw_container is not None and not isinstance(raw_container, dict):
            _reject(f"{container}: 必须是对象")

    periods = _periods_of(payload)
    for name, period in periods.items():
        if period is None:
            continue
        if not isinstance(period, dict):
            _reject(f"{name}: 周期必须是对象")
        for alias, canonical in LEGACY_ALIAS_FIELDS.items():
            if alias in period:
                _reject(
                    f"{name}.{alias}: 旧别名不被接受（官方核心不识别，会产生错误"
                    f"聚合），请改用 {canonical}"
                )
        if "costUsd" not in period:
            for alias in ("cost_usd", "cost"):
                if alias in period:
                    period["costUsd"] = period[alias]
                    break
        for map_name in PERIOD_NUMERIC_MAPS:
            values = period.get(map_name)
            if values is None:
                continue
            if not isinstance(values, dict):
                _reject(f"{name}.{map_name}: 必须是对象")
            for entry_key, entry_value in values.items():
                if not isinstance(entry_key, str) or len(entry_key) > LIMITS["generic_key"]:
                    _reject(f"{name}.{map_name}: 非法键")
                if isinstance(entry_value, bool):
                    _reject(f"{name}.{map_name}[{entry_key}]: 布尔值不是数值")
                if entry_value is not None and not isinstance(entry_value, (int, float)):
                    _reject(f"{name}.{map_name}[{entry_key}]: 数值必须是数字")
                if isinstance(entry_value, (int, float)):
                    target = f"{name}.{map_name}[{entry_key}]"
                    if map_name.endswith(("Cost", "Costs")):
                        _check_cost(entry_value, target)
                    else:
                        _check_int(entry_value, target)
        for nested_name in PERIOD_NESTED_NUMERIC_MAPS:
            nested = period.get(nested_name)
            if nested is None:
                continue
            if not isinstance(nested, dict):
                _reject(f"{name}.{nested_name}: 必须是对象")
            is_cost_map = nested_name.endswith(("Cost", "Costs"))
            for client_key, model_map in nested.items():
                if not isinstance(client_key, str) or len(client_key) > LIMITS["generic_key"]:
                    _reject(f"{name}.{nested_name}: 非法键")
                if not isinstance(model_map, dict):
                    _reject(f"{name}.{nested_name}[{client_key}]: 必须是对象")
                for model_key, entry_value in model_map.items():
                    if not isinstance(model_key, str) or len(model_key) > LIMITS["generic_key"]:
                        _reject(f"{name}.{nested_name}[{client_key}]: 非法键")
                    target = f"{name}.{nested_name}[{client_key}][{model_key}]"
                    if isinstance(entry_value, bool):
                        _reject(f"{target}: 布尔值不是数值")
                    if entry_value is not None and not isinstance(entry_value, (int, float)):
                        _reject(f"{target}: 数值必须是数字")
                    if isinstance(entry_value, (int, float)):
                        if is_cost_map:
                            _check_cost(entry_value, target)
                        else:
                            _check_int(entry_value, target)
        for dict_field in ("modelThroughput", "sessionActivity"):
            sub = period.get(dict_field)
            if sub is not None and not isinstance(sub, dict):
                _reject(f"{name}.{dict_field}: 必须是对象")
        if _count_dict(period.get("clients")) > COUNT_LIMITS["clients"]:
            _reject(f"{name}.clients 超过 {COUNT_LIMITS['clients']} 项")
        if _count_dict(period.get("models")) > COUNT_LIMITS["models"]:
            _reject(f"{name}.models 超过 {COUNT_LIMITS['models']} 项")
        client_models = period.get("clientModels")
        if isinstance(client_models, dict) and len(client_models) > COUNT_LIMITS["clientModels"]:
            _reject(f"{name}.clientModels 客户端数超过 {COUNT_LIMITS['clientModels']}")
        sessions = period.get("sessions")
        if isinstance(sessions, dict) and len(sessions) > COUNT_LIMITS["sessions"]:
            _reject(f"{name}.sessions 超过 {COUNT_LIMITS['sessions']} 项")
        projects = period.get("projects")
        if isinstance(projects, dict) and len(projects) > COUNT_LIMITS["projects"]:
            _reject(f"{name}.projects 超过 {COUNT_LIMITS['projects']} 项")

    windows = payload.get("periodWindows")
    if isinstance(windows, dict):
        _check_tz(windows.get("timeZone"), "periodWindows.timeZone")
        for name in PERIOD_NAMES[:2]:
            window = windows.get(name)
            if isinstance(window, dict):
                key = window.get("key")
                if key is not None:
                    valid = (valid_day_key(key) is not None) if name == "today" else _valid_month_key(key)
                    if not valid:
                        _reject(f"periodWindows.{name}.key 格式非法（{key!r}）")
                _check_timestamp(
                    window.get("endsAt"), f"periodWindows.{name}.endsAt",
                    allow_future=timedelta(days=45),
                )

    history = payload.get("history")
    if isinstance(history, dict):
        daily = history.get("daily")
        if isinstance(daily, list) and len(daily) > COUNT_LIMITS["history_rows"]:
            _reject(f"history.daily 超过 {COUNT_LIMITS['history_rows']} 行")

    limits_raw = payload.get("limits")
    if isinstance(limits_raw, dict):
        providers = limits_raw.get("providers")
        if isinstance(providers, list) and len(providers) > COUNT_LIMITS["limits_providers"]:
            _reject(f"limits.providers 超过 {COUNT_LIMITS['limits_providers']} 项")

    _check_timestamp(payload.get("updatedAt"), "updatedAt", allow_future=MAX_INGEST_FUTURE_SKEW)
    _walk(payload, "$", 0)
    return payload


def is_limits_only_update(payload: dict) -> bool:
    """仅 limits / 订阅类更新：不产生 token 历史点。"""
    if not isinstance(payload, dict):
        return False
    periods = _periods_of(payload)
    has_usage = any(isinstance(p, dict) for p in periods.values())
    has_limits = isinstance(payload.get("limits"), dict)
    return has_limits and not has_usage
