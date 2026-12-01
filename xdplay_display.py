"""Project authenticated V2 session metadata; never expose launch/wallet secrets."""
import copy
import re
import time
from datetime import datetime
from fastapi import HTTPException

_MARKERS = ("currency_display", "xdplay_player_id", "player_fingerprint", "v2_synthetic_only")
_ID = re.compile(r"^[A-Za-z0-9_-]{3,128}$")
_CODE = re.compile(r"^[A-Z][A-Z0-9]{1,11}$")
_AMOUNT = re.compile(r"^[1-9][0-9]{0,23}$")

def display_fields(session, game_id, now_ms=None):
    if not isinstance(session, dict):
        raise HTTPException(409, "INVALID_XDPLAY_DISPLAY_SESSION")
    if not any(key in session for key in (*_MARKERS, "v2_session_kind")):
        return {}
    def require(value):
        if not value:
            raise HTTPException(409, "INVALID_XDPLAY_DISPLAY_SESSION")
    def alias(primary, alternate):
        a, b = session.get(primary), session.get(alternate)
        if primary in session and alternate in session:
            require(type(a) is type(b) and a == b)
        return a if primary in session else b
    require(all(key in session for key in _MARKERS))
    require(session.get("environment") == "sandbox")
    protected = "v2_session_kind" in session
    if protected:
        require(session.get("v2_session_kind") == "operator-sandbox" and session["v2_synthetic_only"] is False)
        require(session.get("commercial_invoice_eligible") is False and session.get("provider") == "soft-tech")
        core = alias("core_deployment_id", "deployment_id")
        require(isinstance(core, str) and _ID.fullmatch(core))
    else:
        require(session["v2_synthetic_only"] is True)
    require(session.get("status", "active") == "active" and session.get("session_expired") is not True)
    operator, sid, game = alias("operator_id", "tenant_id"), alias("session_id", "id"), alias("game_id", "game")
    scale = alias("coin_scale", "scale")
    require(game == game_id)
    require(all(isinstance(x, str) and _ID.fullmatch(x) for x in (operator, sid)))
    for key, prefix in (("xdplay_player_id", "xp_"), ("player_fingerprint", "xf_")):
        require(isinstance(session[key], str) and _ID.fullmatch(session[key]) and session[key].startswith(prefix) and len(session[key]) > len(prefix))
    require(type(scale) is int and 0 <= scale <= 8)
    config = session["currency_display"]
    require(isinstance(config, dict) and type(config.get("version")) is int and 1 <= config["version"] <= 9007199254740991)
    tx, display = config.get("transaction"), config.get("display")
    require(isinstance(tx, dict) and isinstance(display, dict))
    for currency in (tx, display):
        require(isinstance(currency.get("code"), str) and _CODE.fullmatch(currency["code"]))
        require(type(currency.get("scale")) is int and 0 <= currency["scale"] <= 8)
    require(tx["code"] == session.get("currency") and tx["scale"] == scale)
    rate = display.get("rate")
    require(isinstance(rate, dict) and all(isinstance(rate.get(k), str) and _AMOUNT.fullmatch(rate[k]) for k in ("numerator", "denominator")))
    require(tx["code"] != display["code"] or (tx["scale"] == display["scale"] and int(rate["numerator"]) == int(rate["denominator"])))
    symbol = display.get("symbol")
    require(isinstance(symbol, str) and 0 < len(symbol.strip()) and len(symbol) <= 12 and not re.search(r"[\x00-\x1f\x7f]", symbol))
    require(config.get("rounding") in ("HALF_UP", "HALF_EVEN", "DOWN"))
    require(isinstance(config.get("locale"), str) and re.fullmatch(r"[A-Za-z]{2,8}(?:-[A-Za-z0-9]{1,8})*", config["locale"]) and len(config["locale"]) <= 32)
    expires = session.get("expires_at")
    try:
        if type(expires) is int:
            require(0 < expires <= 8640000000000000)
            milliseconds = expires
        else:
            require(isinstance(expires, str) and re.fullmatch(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z", expires))
            milliseconds = int(datetime.fromisoformat(expires.replace("Z", "+00:00")).timestamp() * 1000)
    except (ValueError, TypeError, OverflowError):
        raise HTTPException(409, "INVALID_XDPLAY_DISPLAY_SESSION") from None
    require(milliseconds > (int(time.time() * 1000) if now_ms is None else now_ms))
    projected = {
        "session_id": sid, "operator_id": operator, "game_id": game,
        "xdplay_player_id": session["xdplay_player_id"], "player_fingerprint": session["player_fingerprint"],
        "environment": "sandbox", "v2_synthetic_only": True,
        "currency": tx["code"], "coin_scale": scale, "expires_at": expires,
        "currency_display": {
            "version": config["version"], "transaction": {"code": tx["code"], "scale": tx["scale"]},
            "display": {"code": display["code"], "scale": display["scale"], "symbol": symbol,
                        "rate": {"numerator": rate["numerator"], "denominator": rate["denominator"]}},
            "locale": config["locale"], "rounding": config["rounding"],
        },
    }
    if protected:
        projected.update({"provider":"soft-tech", "core_deployment_id":core,
                          "v2_session_kind":"operator-sandbox", "v2_synthetic_only":False,
                          "commercial_invoice_eligible":False})
    return {"xdplay_display_session": copy.deepcopy(projected)}
