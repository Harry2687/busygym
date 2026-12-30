"""Capture high-resolution mobile and desktop screenshots of BusyGym Demo Mode.

Run via:
    uv run --project backend scripts/capture_screenshots.py
"""

import argparse
import base64
import os
import re
import subprocess
import sys
import tempfile
import time
import urllib.request
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

from playwright.sync_api import Browser, Playwright, sync_playwright

Theme = Literal["dark", "light"]

REPO_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_OUT_DIR = REPO_ROOT / "docs" / "screenshots"


@dataclass(frozen=True)
class CliArgs:
    out_dir: Path
    theme: Theme
    port: int


def start_server(temp_db: Path, port: int) -> subprocess.Popen[bytes]:
    base_url = f"http://127.0.0.1:{port}"
    env = os.environ.copy()
    env["DATABASE_URL"] = f"sqlite:///{temp_db}"
    env["DATABASE_URL_UNPOOLED"] = ""
    env["APP_ENV"] = "development"
    env["FRONTEND_URL"] = base_url
    env["BACKEND_URL"] = base_url

    proc = subprocess.Popen(
        [
            "uv",
            "run",
            "--directory",
            str(REPO_ROOT / "backend"),
            "uvicorn",
            "app.main:app",
            "--host",
            "127.0.0.1",
            "--port",
            str(port),
            "--log-level",
            "warning",
        ],
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )

    deadline = time.time() + 20
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(f"{base_url}/api/health", timeout=1) as resp:
                if resp.status == 200:
                    return proc
        except Exception:
            time.sleep(0.25)

    proc.terminate()
    err = proc.stderr.read().decode("utf-8", errors="replace") if proc.stderr else ""
    raise RuntimeError(f"Server failed to start on {base_url}:\n{err}")


def launch_browser(p: Playwright) -> Browser:
    chrome_app = Path("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")
    if chrome_app.exists():
        return p.chromium.launch(headless=True, executable_path=str(chrome_app))
    return p.chromium.launch(headless=True)


def capture_variant(
    browser: Browser,
    base_url: str,
    out_dir: Path,
    label: str,
    width: int,
    height: int,
    scale: int,
    theme: Theme,
    is_mobile: bool,
) -> None:
    context = browser.new_context(
        viewport={"width": width, "height": height},
        device_scale_factor=scale,
        color_scheme=theme,
        is_mobile=is_mobile,
        has_touch=is_mobile,
    )
    context.add_init_script(f"localStorage.setItem('busygym-theme', '{theme}');")
    page = context.new_page()

    page.goto(base_url, wait_until="networkidle")
    page.wait_for_timeout(400)
    page.screenshot(path=str(out_dir / f"05_landing_{label}.png"))

    page.get_by_role("button", name="Try Demo").first.click()
    page.wait_for_selector("text=Demo Walkthrough", timeout=15000)
    page.get_by_role("button", name="Dismiss walkthrough").click()
    page.wait_for_timeout(400)
    page.screenshot(path=str(out_dir / f"01_swap_notes_{label}.png"))

    if is_mobile:
        page.get_by_role("button", name="Share / Export Cheat Sheet").click()
    else:
        page.get_by_role("button", name="Cheat Sheet", exact=True).click()
    page.locator('[role="dialog"] canvas').wait_for(state="visible", timeout=10000)
    page.wait_for_timeout(500)
    page.screenshot(path=str(out_dir / f"06_cheat_sheet_{label}.png"))
    if not is_mobile:
        data_url: str = page.locator('[role="dialog"] canvas').first.evaluate(
            "c => c.toDataURL('image/png')"
        )
        raw_png = base64.b64decode(data_url.split(",", 1)[1])
        (out_dir / "07_cheat_sheet_card.png").write_bytes(raw_png)
    page.get_by_role("button", name="Close", exact=True).click()
    page.wait_for_timeout(300)

    if is_mobile:
        page.get_by_role("button", name=re.compile(r"^Review & Sync")).click()
    else:
        page.get_by_role("button", name=re.compile(r"^Sync \d+ Notes?$")).first.click()
    page.wait_for_selector("text=BusyGym Swaps", timeout=10000)
    page.wait_for_timeout(400)
    page.screenshot(path=str(out_dir / f"02_sync_diff_modal_{label}.png"))

    close_btn = page.get_by_role("button", name="Cancel")
    if close_btn.is_visible():
        close_btn.click()
    else:
        page.get_by_role("button", name="Close modal").click()
    page.wait_for_timeout(300)

    if is_mobile:
        page.get_by_role("button", name="Adapt", exact=True).click()
    else:
        page.locator("aside").get_by_role("button", name=re.compile(r"^Adapt Routine")).click()
    page.wait_for_selector("text=Temporary In-Place", timeout=10000)
    page.wait_for_selector("text=swapped", timeout=10000)
    page.wait_for_timeout(500)

    page.evaluate(f"window.scrollTo(0, {245 if is_mobile else 305})")
    page.wait_for_timeout(300)
    page.screenshot(path=str(out_dir / f"03_adapt_routine_{label}.png"))

    page.evaluate("window.scrollTo(0, 0)")
    page.wait_for_timeout(200)
    page.get_by_role("button", name="Temporary In-Place", exact=True).click()
    page.wait_for_timeout(200)
    page.locator("button:visible:has-text('Apply Temporarily to Routine')").first.click()
    page.wait_for_selector("text=Temporary swap active", timeout=10000)
    page.evaluate("window.scrollTo(0, 0)")
    # Wait for transient toast to auto-dismiss so header and restore banner stay unobstructed.
    page.wait_for_timeout(4200)
    page.screenshot(path=str(out_dir / f"04_adapt_restore_{label}.png"))

    if is_mobile:
        page.get_by_role("button", name="Settings", exact=True).click()
    else:
        page.locator("aside").get_by_role("button", name=re.compile(r"^Settings")).click()
    page.wait_for_selector("text=Gym Weight Limits", timeout=10000)
    page.evaluate(f"window.scrollTo(0, {380 if is_mobile else 300})")
    page.wait_for_timeout(400)
    page.screenshot(path=str(out_dir / f"08_gym_profile_{label}.png"))

    context.close()


def parse_args() -> CliArgs:
    parser = argparse.ArgumentParser(description="Capture BusyGym Demo Mode screenshots.")
    parser.add_argument("--out-dir", type=Path, default=DEFAULT_OUT_DIR)
    parser.add_argument("--theme", choices=("dark", "light"), default="dark")
    parser.add_argument("--port", type=int, default=8765)
    ns = parser.parse_args()
    theme: Theme = "light" if ns.theme == "light" else "dark"
    return CliArgs(out_dir=ns.out_dir, theme=theme, port=ns.port)


def main() -> int:
    args = parse_args()
    if not (REPO_ROOT / "frontend" / "dist" / "index.html").exists():
        raise SystemExit(
            "frontend/dist is missing; build it first with: bun run --cwd frontend build"
        )

    args.out_dir.mkdir(parents=True, exist_ok=True)
    base_url = f"http://127.0.0.1:{args.port}"

    with tempfile.TemporaryDirectory(prefix="busygym-shots-") as tmpdir:
        proc = start_server(Path(tmpdir) / "screenshots.db", args.port)
        try:
            with sync_playwright() as p:
                browser = launch_browser(p)
                try:
                    capture_variant(
                        browser,
                        base_url,
                        args.out_dir,
                        "mobile",
                        430,
                        932,
                        4,
                        args.theme,
                        True,
                    )
                    capture_variant(
                        browser,
                        base_url,
                        args.out_dir,
                        "desktop",
                        1440,
                        960,
                        3,
                        args.theme,
                        False,
                    )
                finally:
                    browser.close()
        finally:
            proc.terminate()
            try:
                proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                proc.kill()

    for path in sorted(args.out_dir.glob("*.png")):
        print(f"{path.name}\t{path.stat().st_size:,} bytes")
    return 0


if __name__ == "__main__":
    sys.exit(main())
