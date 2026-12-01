"""v0.88–v0.102 kernel changes, checked through the cloud gateway."""
from __future__ import annotations

import copy
import json
import subprocess
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

import httpx
import pytest

from conftest import HUB_ROOT, READ_KEY, agent_style_payload, requires_node, widget_style_payload

from hub.body_limit import MAX_TM_BODY_BYTES
from hub.tm_overview import _collect_limits, calendar_blockers, history_calendar
from hub.tm_snapshots import now_z

READ = {"Authorization": f"Bearer {READ_KEY}"}
MINIMAL = {"X-Token-Monitor-Response": "minimal"}
KEY_A = "sha256:" + "a" * 64
KEY_B = "sha256:" + "b" * 64


def _later(payload, seconds):
    stamped = copy.deepcopy(payload)
    stamped["updatedAt"] = (datetime.now(timezone.utc) + timedelta(seconds=seconds)).isoformat()
    return stamped


def producer_body(summary: dict, **options) -> tuple[bytes, int]:
    """The wire body an official v0.102 producer builds from a local summary."""
    result = subprocess.run(
        ["node", str(HUB_ROOT / "tm-core" / "make_sync_payload.js")],
        input=json.dumps({"summary": summary, "options": options}),
        capture_output=True, text=True, timeout=60, check=True,
    )
    built = json.loads(result.stdout)
    return built["body"].encode("utf-8"), built["bytes"]


def _device(cloud, headers, device_id):
    devices = cloud.get("/api/devices", headers=headers).json()["devices"]
    return next(device for device in devices if device["deviceId"] == device_id)


@requires_node
def test_a_full_size_official_upload_keeps_its_detail(cloud, node_hub):
    # Since v0.88 producers fill a 2 MiB budget. A gateway that still stopped at
    # 1 MiB answered 413, and the producer's one retry is a reduced upload
    # without model timing, History components or all-time projects.
    summary = widget_style_payload("v102-full")
    summary["projectsEnabled"] = True
    stamp = summary["updatedAt"]
    summary["month"]["sessions"] = {
        f"codex:session-{index:05d}": {
            "client": "codex", "sessionId": f"session-{index:05d}", "totalTokens": 700 + index,
            "models": {"gpt-5.2": 700 + index}, "lastUsedAt": stamp, "startedAt": stamp,
            "projectId": f"project-{index % 40:02d}", "projectLabel": f"workspace-{index % 40:02d}",
            "latestModel": "gpt-5.2", "messageCount": 3,
        }
        for index in range(6000)
    }
    summary["allTime"]["projects"] = {
        f"project-{index:02d}": {"label": f"workspace-{index:02d}", "tokens": 1000 + index,
                                 "clients": {"codex": 1000 + index}}
        for index in range(40)
    }
    body, size = producer_body(summary)
    assert 1024 * 1024 < size <= MAX_TM_BODY_BYTES
    sent = json.loads(body)
    # The producer needed none of its reductions at this size.
    assert len(sent["month"]["sessions"]) == 6000
    assert "sessionDetailsOmitted" not in sent and "allTimeProjectsOmitted" not in sent

    headers = {**node_hub.headers(), **MINIMAL, "Content-Type": "application/json"}
    response = cloud.post("/api/ingest", content=body, headers=headers)
    assert response.status_code == 200, response.text[:300]
    assert response.json() == {"ok": True, "deviceId": "v102-full"}
    stored = _device(cloud, node_hub.headers(), "v102-full")
    assert len(stored["periods"]["month"]["sessions"]) == 6000
    assert len(stored["periods"]["allTime"]["projects"]) == 40

    oversized = b'{"deviceId":"v102-full","pad":"' + b"a" * MAX_TM_BODY_BYTES + b'"}'
    rejected = cloud.post("/api/ingest", content=oversized, headers=headers)
    assert rejected.status_code == 413
    assert rejected.json()["error"] == "payload_too_large"


@requires_node
def test_latest_model_reaches_the_dashboard_and_new_clients_keep_their_ids(cloud, node_hub):
    stamp = now_z()
    payload = {
        "deviceId": "v102-clients", "hostname": "MacStudio", "updatedAt": stamp,
        "today": {
            "totalTokens": 1500,
            "clients": {"vibe": 400, "Prime Agent": 300, "j-code": 200, "junie": 100,
                        "Open Code Review": 100, "codex": 400},
            "sessions": {"codex:s1": {"client": "codex", "sessionId": "s1", "totalTokens": 400,
                                      "models": {"gpt-5.2": 400}, "lastUsedAt": stamp,
                                      "latestModel": "gpt-5.2"}},
        },
    }
    response = cloud.post("/api/ingest", json=payload, headers=node_hub.headers())
    assert response.status_code == 200, response.text
    overview = cloud.get("/api/v1/tm/overview", headers=READ).json()
    assert set(overview["totals"]["today"]["clients"]) == {
        "mistral", "prime-agent", "jcode", "junie", "opencodereview", "codex"}
    session = next(row for row in overview["sessions_by_period"]["today"] if row["sessionId"] == "s1")
    assert session["latestModel"] == "gpt-5.2"


@requires_node
@pytest.mark.parametrize("minimal", [False, True])
def test_side_uploads_are_not_offered(cloud, node_hub, minimal):
    # Fixed ranges are negotiated by a request header, project pages by a
    # payload field. Asked directly, the vendored core offers both...
    payload = widget_style_payload(f"v102-side-{minimal}")
    payload["projectsEnabled"] = True
    payload["allTimeProjectsOmitted"] = True
    payload["allTimeProjectsRevision"] = "c" * 64
    mode = MINIMAL if minimal else {}
    asked = {**node_hub.headers(), **mode, "X-Token-Monitor-Fixed-Ranges": "1"}
    direct = httpx.post(f"{node_hub.url}/api/ingest", json=payload, headers=asked).json()
    assert direct["fixedRanges"] == 1 and direct["dailySessionRanges"] == 1
    assert direct["allTimeProjectPages"] == 1

    # ...the gateway offers neither, whichever response shape was asked for, so
    # producers keep sessions and projects inline in the ordinary upload.
    response = cloud.post("/api/ingest", json=_later(payload, 1), headers=asked)
    assert response.status_code == 200, response.text[:300]
    answer = response.json()
    assert answer["ok"] is True and ("stats" in answer) is not minimal
    for key in ("fixedRanges", "fixedRangeDelta", "fixedRangeBatch", "fixedRangeIndexDelta",
                "dailySessionRanges", "fixedRangeRevision", "allTimeProjectPages",
                "allTimeProjectsRevision", "upload"):
        assert key not in answer, key
    # The routes behind those acknowledgements do not exist here.
    device = {"deviceId": payload["deviceId"]}
    headers = node_hub.headers()
    assert cloud.put("/api/fixed-ranges", params=device, headers=headers, json={}).status_code == 404
    assert cloud.get("/api/fixed-ranges", params=device, headers=headers).status_code == 404
    assert cloud.put("/api/all-time-projects", params=device, headers=headers, json={}).status_code == 404
    assert cloud.post("/api/ingest/compact", headers=headers, json={}).status_code == 404
    # The core itself still marks the all-time project list as incomplete.
    assert cloud.get("/api/stats", headers=headers).json()["projectsIncomplete"] is True


def _claude_rows(cloud):
    return [row for row in cloud.get("/api/v1/tm/overview", headers=READ).json()["limits"]
            if row["provider"] == "claude"]


@requires_node
def test_account_names_and_order_follow_the_shared_setting(cloud, node_hub):
    stamp = now_z()
    headers = node_hub.headers()
    window = [{"kind": "weekly", "label": "7d", "usedPercent": 10}]
    payload = {
        "deviceId": "v102-accounts", "updatedAt": stamp,
        "limits": {"updatedAt": stamp, "multiAccountProviders": ["claude"], "providers": [
            {"provider": "claude", "status": "ok", "updatedAt": stamp, "accountKey": KEY_A,
             "accountLabel": "local-a", "planLabel": "Max 20x", "windows": window},
            {"provider": "claude", "status": "ok", "updatedAt": stamp, "accountKey": KEY_B,
             "accountLabel": "local-b", "planLabel": "Max 5x", "windows": window},
        ]},
    }
    assert cloud.post("/api/ingest", json=payload, headers=headers).status_code == 200
    before = _claude_rows(cloud)
    assert [row["accountKey"] for row in before] == [KEY_A, KEY_B]
    assert [row["accountLabel"] for row in before] == ["local-a", "local-b"]

    path = "/api/sync/settings/limitAccountPresentation"
    assert cloud.get(path, headers=headers).json()["revision"] == 0
    value = {"claude": {"labels": {KEY_B: "工作账户", KEY_A: ""}, "order": [KEY_B, KEY_A]}}
    stored = cloud.put(path, headers=headers, json={"baseRevision": 0, "value": value})
    assert stored.status_code == 200, stored.text
    assert stored.json()["revision"] == 1
    # A second writer holding the old revision is told so, as on the official hub.
    assert cloud.put(path, headers=headers, json={"baseRevision": 0, "value": value}).status_code == 409
    assert cloud.put(path, headers=headers,
                     json={"baseRevision": 1, "value": {"nosuchprovider": {"labels": {}, "order": []}}}
                     ).status_code == 400
    oversized = b'{"baseRevision":1,"value":{"pad":"' + b"a" * MAX_TM_BODY_BYTES + b'"}}'
    assert cloud.put(path, headers={**headers, "Content-Type": "application/json"},
                     content=oversized).status_code == 413
    assert cloud.put("/api/sync/settings/somethingElse", headers=headers,
                     json={"baseRevision": 0, "value": {}}).status_code == 404

    # Storing the setting drops the cached overview: the names show at once.
    after = _claude_rows(cloud)
    assert [row["accountKey"] for row in after] == [KEY_B, KEY_A]
    assert after[0]["accountLabel"] == "工作账户"
    # An empty shared name clears the device's own label rather than keeping it.
    assert "accountLabel" not in after[1]


def test_account_order_moves_rows_only_within_their_provider():
    stats = {"devices": [], "limits": {"providers": [
        {"provider": "codex", "accountKey": "k1"},
        {"provider": "claude", "accountKey": "k2", "accountLabel": "old"},
        {"provider": "cursor"},
        {"provider": "claude", "accountKey": "k3", "accountKeyAliases": ["alias-3"]},
        {"provider": "claude", "accountKey": "k4"},
    ]}}
    untouched = [row.get("accountKey") for row in _collect_limits(stats)]
    assert untouched == ["k1", "k2", None, "k3", "k4"]
    shaped = _collect_limits(stats, {
        "claude": {"labels": {"alias-3": "三号"}, "order": ["k4", "alias-3"]},
        "codex": {"labels": {}, "order": ["k9"]},
        "cursor": "not-an-object",
    })
    # Claude's three rows trade places among themselves: listed keys first, by
    # alias too, the unlisted account last. Other providers stay where they were.
    assert [row.get("accountKey") for row in shaped] == ["k1", "k4", None, "k3", "k2"]
    assert shaped[3]["accountLabel"] == "三号"
    assert shaped[4]["accountLabel"] == "old"
    assert _collect_limits(stats, ["not", "a", "map"]) == _collect_limits(stats)


def _history(days, *, totals=None):
    history = {
        "daily": [{"date": day, "tokens": tokens, "cost": tokens / 1000} for day, tokens in days],
        "monthly": [], "summary": {},
    }
    if totals is not None:
        history["dailyTotals"] = [{"date": day, "tokens": tokens, "cost": tokens / 1000,
                                   "activeTimeMs": 60000} for day, tokens in totals]
        history["summary"] = {"activeDaysComplete": True}
    return history


@requires_node
def test_history_calendar_is_all_time_only_when_every_device_reports_it(cloud, node_hub):
    headers = node_hub.headers()
    today = datetime.now(ZoneInfo("Asia/Tokyo")).date()
    recent = [((today - timedelta(days=offset)).isoformat(), tokens) for offset, tokens in ((2, 700), (1, 900))]
    lifetime = [("2024-03-05", 300), ("2025-01-02", 0), *recent]
    modern = widget_style_payload("v102-modern")
    modern["history"] = _history(recent, totals=lifetime)
    assert cloud.post("/api/ingest", json=modern, headers=headers).status_code == 200

    calendar = cloud.get("/api/v1/tm/history/calendar", headers=READ).json()
    assert calendar["complete"] is True and calendar["coverage"] == "all-time"
    assert [(row["day"], row["tokens"]) for row in calendar["days"]] == lifetime
    assert calendar["days"][0] == {"day": "2024-03-05", "tokens": 300, "costUsd": 0.3, "activeTimeMs": 60000}
    # Zero-token days are recorded days, not active ones.
    assert calendar["summary"]["activeDays"] == 3
    assert calendar["summary"]["peakDayTokens"] == 900
    assert calendar["day_basis"] == "device-local"
    assert "incomplete_devices" not in calendar
    assert cloud.get("/api/v1/tm/overview", headers=READ).json()["features"]["history_calendar"] is True

    # One device with usage but no compact calendar (an older client): the core
    # stops vouching for the lifetime count, and so does the dashboard.
    legacy = agent_style_payload("v102-legacy")
    legacy["historyAvailable"] = True
    legacy["history"] = _history([(recent[1][0], 50)])
    assert cloud.post("/api/ingest", json=legacy, headers=headers).status_code == 200
    mixed = cloud.get("/api/v1/tm/history/calendar", headers=READ).json()
    assert mixed["complete"] is False and mixed["coverage"] == "rolling-370-days"
    assert [(row["day"], row["tokens"]) for row in mixed["days"]] == [recent[0], (recent[1][0], 950)]
    assert mixed["summary"]["activeDays"] == 2
    # ...and names the device that stands in the way.
    assert mixed["incomplete_devices"] == [{
        "deviceId": "v102-legacy", "device": "build-server", "agentVersion": "1.8.2", "reason": "no-calendar"}]

    assert cloud.get("/api/v1/tm/history/calendar").status_code in (401, 403)


def test_history_calendar_ignores_malformed_rows():
    shaped = history_calendar({
        "summary": {"activeDaysComplete": True, "activeDays": 2, "favoriteModel": " opus-4.5 ",
                    "totalCost": 1.5, "longestStreak": -3, "currentStreak": True},
        "dailyTotals": [
            {"date": "2026-02-30", "tokens": 5}, {"date": "2026-02-03", "tokens": -1},
            {"date": "2026-02-02", "tokens": "7"}, "junk", {"date": "2026-02-01T10:00:00Z", "tokens": 9.0},
            {"date": "2026-01-31", "tokens": 4, "cost": float("nan"), "activeTimeMs": True},
        ],
    })
    assert shaped["days"] == [{"day": "2026-01-31", "tokens": 4}, {"day": "2026-02-01", "tokens": 9}]
    assert shaped["summary"] == {"activeDays": 2, "favoriteModel": "opus-4.5", "totalCostUsd": 1.5}
    empty = history_calendar(None)
    assert empty["complete"] is False and empty["days"] == [] and empty["summary"] == {}
    # The flag without the rows is not a complete calendar, nor rows without the flag.
    assert history_calendar({"summary": {"activeDaysComplete": True}})["complete"] is False
    unvouched = history_calendar({
        "summary": {"activeDaysComplete": False},
        "dailyTotals": [{"date": "2024-01-01", "tokens": 1}],
        "daily": [{"date": "2026-11-30", "tokens": 2}],
    })
    assert unvouched["complete"] is False
    assert unvouched["days"] == [{"day": "2026-11-30", "tokens": 2}]


@requires_node
def test_allowance_products_and_unknown_lifetime_totals_pass_through(cloud, node_hub):
    stamp = now_z()
    payload = {
        "deviceId": "v102-limits", "hostname": "MacStudio", "updatedAt": stamp,
        "today": {"totalTokens": 10, "clients": {"codex": 10}},
        "limits": {"updatedAt": stamp, "providers": [
            {"provider": "opencode", "status": "ok", "updatedAt": stamp, "accountKey": KEY_A, "windows": [
                {"kind": "weekly", "label": "Weekly", "usedPercent": 12, "productId": "go"},
                {"kind": "billing", "label": "Balance", "metric": "credits", "remaining": 4.2,
                 "currency": "USD", "productId": "zen"},
                {"kind": "daily", "label": "Daily", "usedPercent": 3, "productId": "Not A Product"},
            ]},
            {"provider": "mistral", "status": "ok", "updatedAt": stamp, "windows": [
                {"kind": "billing", "label": "Included Vibe Code", "usedPercent": 40}]},
            {"provider": "hark", "status": "ok", "updatedAt": stamp, "windows": [
                {"kind": "daily", "label": "Daily", "usedPercent": 5}]},
        ]},
    }
    response = cloud.post("/api/ingest", json=payload, headers=node_hub.headers())
    assert response.status_code == 200, response.text
    overview = cloud.get("/api/v1/tm/overview", headers=READ).json()
    rows = {row["provider"]: row for row in overview["limits"]}
    assert {"opencode", "mistral", "hark"} <= set(rows)
    products = {window["label"]: window.get("productId") for window in rows["opencode"]["windows"]}
    # The core keeps well-formed product ids and drops a malformed one.
    assert products == {"Weekly": "go", "Balance": "zen", "Daily": None}
    # No lifetime total was reported: flagged, so the dashboard can say so.
    device = next(d for d in overview["devices"] if d["deviceId"] == "v102-limits")
    assert device["allTimeTokensUnavailable"] is True
    known = widget_style_payload("v102-known")
    assert cloud.post("/api/ingest", json=known, headers=node_hub.headers()).status_code == 200
    overview = cloud.get("/api/v1/tm/overview", headers=READ).json()
    assert "allTimeTokensUnavailable" not in next(d for d in overview["devices"] if d["deviceId"] == "v102-known")


def test_calendar_blockers_follow_the_core_rule():
    complete = {"daily": [], "monthly": [], "dailyTotals": [{"date": "2026-01-01", "tokens": 1}],
                "summary": {"activeDaysComplete": True}}
    devices = [
        {"deviceId": "ok", "hostname": "Modern", "periods": {"allTime": {"totalTokens": 9}}, "history": complete},
        # Usage but no History at all: an older client, or History switched off.
        {"deviceId": "old", "hostname": "Old", "agentVersion": "0.87.0", "periods": {"allTime": {"totalTokens": 9}}},
        # A lifetime total nobody reported counts as usage that may own dates.
        {"deviceId": "unknown", "allTimeTokensUnavailable": True, "periods": {"allTime": {"totalTokens": 0}}},
        # A stored zero beside a positive month was a missing counter, not a zero.
        {"deviceId": "zeroed", "periods": {"allTime": {"totalTokens": 0}, "month": {"totalTokens": 5}}},
        # Confirmed zero usage owns no dates, with or without an empty History.
        {"deviceId": "idle", "periods": {"allTime": {"totalTokens": 0}}},
        {"deviceId": "idle-history", "periods": {"allTime": {"totalTokens": 0}},
         "history": {"daily": [], "monthly": [], "summary": {}}},
        # History without the compact calendar, and one that left it out for size.
        {"deviceId": "pre-v090", "hostname": "Laptop", "periods": {"allTime": {"totalTokens": 9}},
         "history": {"daily": [{"date": "2026-01-01", "tokens": 9}], "monthly": [], "summary": {}}},
        {"deviceId": "too-big", "periods": {"allTime": {"totalTokens": 9}},
         "history": {"daily": [], "monthly": [], "dailyTotalsOmitted": 900,
                     "summary": {"activeDaysComplete": False}}},
        "junk",
    ]
    assert [(row["deviceId"], row["reason"]) for row in calendar_blockers(devices)] == [
        ("old", "no-history"), ("unknown", "no-history"), ("zeroed", "no-history"),
        ("pre-v090", "no-calendar"), ("too-big", "calendar-omitted"),
    ]
    named = calendar_blockers(devices)[0]
    assert named == {"deviceId": "old", "device": "Old", "agentVersion": "0.87.0", "reason": "no-history"}
    assert calendar_blockers(None) == []
    # Without a readable device list the calendar names nobody rather than
    # claiming an empty list.
    assert "incomplete_devices" not in history_calendar({"daily": [], "summary": {}})
    assert history_calendar({"daily": [], "summary": {}}, devices)["incomplete_devices"]
