"""Frame: one private album for a small wall display."""
import asyncio
import base64
from io import BytesIO
from pathlib import Path
from uuid import uuid4

import voluptuous as vol
from PIL import Image
from homeassistant.components import frontend, panel_custom, websocket_api as ws
from homeassistant.components.http import StaticPathConfig
from homeassistant.helpers.storage import Store

DOMAIN = "panel_frame"
LIMIT = 60
ID = vol.Match(r"^[0-9a-f]{32}$")
SECONDS = vol.All(int, vol.Range(min=3, max=3600))
CONFIG = vol.Schema({
    "entity": vol.Match(r"^weather\.[a-z0-9_]+$"),
    "photo": SECONDS, "weather": SECONDS,
    "every": vol.All(int, vol.Range(min=0, max=LIMIT)),
    "night": vol.All(int, vol.Range(min=10, max=100)),
    "effect": vol.In(["slide", "fade", "instant"]),
    "shuffle": bool,
    "items": vol.All([{"id": ID, "enabled": bool}], vol.Length(max=LIMIT)),
}, required=True)


def validate_image(encoded):
    raw = base64.b64decode(encoded, validate=True)
    with Image.open(BytesIO(raw), formats=["JPEG", "WEBP"]) as img:
        if img.size != (480, 300) or getattr(img, "is_animated", False):
            raise ValueError
        img.load()
        return "data:image/" + img.format.lower() + ";base64," + encoded


def public(data, admin):
    result = {k: v for k, v in data.items() if k != "files"}
    result["items"] = [i for i in data["items"] if admin or i["enabled"]]
    return result


@ws.websocket_command({vol.Required("type"): "panel_frame/get"})
@ws.async_response
async def get_album(hass, connection, msg):
    data = hass.data[DOMAIN]["data"]
    connection.send_result(msg["id"], public(data, connection.user.is_admin))


@ws.websocket_command({vol.Required("type"): "panel_frame/image", vol.Required("key"): ID})
@ws.async_response
async def get_image(hass, connection, msg):
    data = hass.data[DOMAIN]["data"]
    allowed = public(data, connection.user.is_admin)["items"]
    if any(item["id"] == msg["key"] for item in allowed):
        connection.send_result(msg["id"], data["files"][msg["key"]])
    else:
        connection.send_error(msg["id"], "missing", "Photo unavailable")


@ws.websocket_command({
    vol.Required("type"): "panel_frame/edit",
    vol.Required("rev"): int,
    vol.Optional("add"): vol.All(str, vol.Length(max=220000)),
    vol.Optional("remove"): ID,
    vol.Optional("config"): CONFIG,
})
@ws.require_admin
@ws.async_response
async def edit(hass, connection, msg):
    state = hass.data[DOMAIN]
    async with state["lock"]:
        old = state["data"]
        if old["rev"] != msg["rev"]:
            connection.send_error(msg["id"], "conflict", "Album changed. Reload first.")
            return
        files = old["files"].copy()
        items = old["items"].copy()
        new = dict(old, files=files, items=items, rev=old["rev"] + 1)
        try:
            if len(msg.keys() & {"add", "remove", "config"}) != 1:
                raise ValueError
            if "add" in msg:
                if len(items) >= LIMIT:
                    connection.send_error(msg["id"], "full", "60 photo limit reached")
                    return
                url = await hass.async_add_executor_job(validate_image, msg["add"])
                if url in files.values():
                    connection.send_error(msg["id"], "duplicate", "Already in album")
                    return
                key = uuid4().hex
                files[key] = url
                items.append({"id": key, "enabled": True})
            elif "remove" in msg:
                del files[msg["remove"]]
                new["items"] = [i for i in items if i["id"] in files]
            else:
                ids = [i["id"] for i in msg["config"]["items"]]
                if len(ids) != len(files) or set(ids) != set(files):
                    raise ValueError
                new.update(msg["config"])
        except (ValueError, KeyError, OSError, Image.DecompressionBombError):
            connection.send_error(msg["id"], "invalid", "Invalid album or image")
            return
        await state["store"].async_save(new)
        state["data"] = new
        connection.send_result(msg["id"], public(new, True))
        hass.bus.async_fire("panel_frame_updated", {"rev": new["rev"]})


async def async_setup_entry(hass, entry):
    module = "/panel-frame-assets/frame.js"
    url = module + "?v=0.1.3"
    if DOMAIN not in hass.data:
        store = Store(hass, 1, DOMAIN)
        data = await store.async_load() or {
            "rev": 0, "files": {}, "items": [], "entity": "weather.forecast_home",
            "photo": 20, "weather": 20, "every": 0, "shuffle": False,
            "effect": "slide", "night": 55,
        }
        await hass.http.async_register_static_paths([
            StaticPathConfig(module, str(Path(__file__).with_name("frame.js")), False)
        ])
        hass.data[DOMAIN] = {"store": store, "data": data, "lock": asyncio.Lock()}
        for command in (get_album, get_image, edit):
            ws.async_register_command(hass, command)
    await _register_panel(hass, entry, url)
    frontend.add_extra_js_url(hass, url)
    entry.async_on_unload(entry.add_update_listener(_update_panel))
    return True


async def _register_panel(hass, entry, url):
    visible = entry.options.get("show_in_sidebar", False)
    await panel_custom.async_register_panel(
        hass=hass, frontend_url_path="panel-frame", webcomponent_name="panel-frame-admin",
        sidebar_title="Frame" if visible else None,
        sidebar_icon="mdi:image-multiple-outline",
        module_url=url, embed_iframe=False, require_admin=True,
    )
    hass.data[DOMAIN]["panel_url"] = url
    hass.data[DOMAIN]["sidebar_visible"] = visible


async def _update_panel(hass, entry):
    """Only re-register the navigation entry. Keep active clients and storage intact."""
    state = hass.data[DOMAIN]
    if state["sidebar_visible"] == entry.options.get("show_in_sidebar", False):
        return
    frontend.async_remove_panel(hass, "panel-frame")
    await _register_panel(hass, entry, state["panel_url"])
