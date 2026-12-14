"""Static files must be reachable only through URLs that change with the content.

A browser or CDN edge that kept an old module must never be mixed with a new index.html.
"""

from __future__ import annotations

import json
import os
import re
import shutil
import socket
import threading
import time
from pathlib import Path
from urllib.parse import urlsplit

import pytest
from fastapi.testclient import TestClient

from sim.config.schema import SimConfig
from sim.dashboard.app import STATIC, asset_version, create_app, versioned_index
from sim.home import HouseStore, default_home, to_sim_config
from tests.test_dashboard import FakeRunner
from tests.test_home_api import FakeHomeRunner

IMPORT = re.compile(r'''(?:import|export)\s[^"']*?from\s*["'](\.[^"']+)["']''')
IMPORTMAP = re.compile(r'<script type="importmap">(.*?)</script>', re.S)


@pytest.fixture
def client():
    with TestClient(create_app(FakeRunner())) as client:
        yield client


def import_map(html: str) -> dict[str, str]:
    return json.loads(IMPORTMAP.search(html).group(1))["imports"]


def test_index_is_never_cached_and_assets_carry_the_version(client):
    response = client.get("/")
    version = asset_version()
    assert response.headers["cache-control"] == "no-store"
    assert f'href="/static/app.css?v={version}"' in response.text
    assert f'src="/static/app.js?v={version}"' in response.text


def test_every_module_import_resolves_to_a_versioned_url():
    mapping = import_map(versioned_index())
    version = asset_version()
    modules = [*STATIC.glob("*.js"), *STATIC.glob("vendor/*.js")]
    assert modules
    for module in modules:
        base = module.relative_to(STATIC).parent
        for target in IMPORT.findall(module.read_text(encoding="utf-8")):
            resolved = "/static/" + (base / target).as_posix().replace("./", "")
            resolved = os.path.normpath(resolved)
            assert mapping[resolved].endswith(f"?v={version}"), f"{module.name} imports {target}"
    assert mapping["three"].endswith(f"vendor/three.module.js?v={version}")


def test_version_changes_with_any_asset(tmp_path):
    root = tmp_path / "static"
    shutil.copytree(STATIC, root)
    before = asset_version(root)
    assert versioned_index(root) != ""
    (root / "labels.js").write_text((root / "labels.js").read_text() + "\n// edit\n")
    assert asset_version(root) != before
    assert f"?v={asset_version(root)}" in versioned_index(root)
    (root / "vendor" / "OrbitControls.js").write_text("export const x = 1;\n")
    assert asset_version(root) not in (before,)


def test_static_files_are_revalidated(client):
    for path in ("/static/app.js", "/static/ui.js", "/static/app.css", "/static/vendor/three.module.js"):
        assert client.get(path).headers["cache-control"] == "no-cache"


@pytest.fixture
def live_url(tmp_path):
    uvicorn = pytest.importorskip("uvicorn")
    home = default_home()
    store = HouseStore(tmp_path / "home.json")
    store.save(home)
    runner = FakeHomeRunner(to_sim_config(home, SimConfig(tick_interval_ms=20)))
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        port = probe.getsockname()[1]
    server = uvicorn.Server(uvicorn.Config(
        create_app(runner, home=home, store=store, runner_factory=FakeHomeRunner),
        host="127.0.0.1", port=port, log_level="warning"))
    thread = threading.Thread(target=server.run, daemon=True)
    thread.start()
    deadline = time.monotonic() + 10
    while not server.started and time.monotonic() < deadline:
        time.sleep(0.05)
    yield f"http://127.0.0.1:{port}"
    server.should_exit = True
    thread.join(5)


def test_page_ignores_stale_unversioned_modules_in_a_browser(live_url):
    sync_api = pytest.importorskip("playwright.sync_api")
    executable = os.getenv("JABFY_CHROMIUM") or None
    stale_body = 'import { nothing } from "./ui.js"; throw new Error("stale module executed");'
    stale_hits = []
    with sync_api.sync_playwright() as playwright:
        try:
            browser = playwright.chromium.launch(executable_path=executable)
        except sync_api.Error as error:
            pytest.skip(f"no usable chromium (set JABFY_CHROMIUM): {str(error)[:80]}")
        page = browser.new_page()
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))

        def stale(route):
            if urlsplit(route.request.url).query:
                route.continue_()
            else:
                stale_hits.append(route.request.url)
                route.fulfill(status=200, content_type="text/javascript", body=stale_body)

        page.route(re.compile(r"/static/[^/]+\.js$"), stale)
        page.goto(live_url + "/", wait_until="networkidle")
        page.wait_for_timeout(1500)
        banner = page.locator("text=Chargement impossible").count()
        print("BANNER", page.locator("text=Chargement impossible").all_inner_texts())
        shown = page.locator("text=Chargement impossible").all_inner_texts()
        browser.close()
    assert stale_hits == [], "a module was requested without its version"
    assert errors == []
    assert banner == 0, shown


def test_import_map_keeps_the_plain_module_keys():
    mapping = import_map(versioned_index())
    assert mapping["/static/app.js"].startswith("/static/app.js?v=")
    assert all("?" not in key for key in mapping)
