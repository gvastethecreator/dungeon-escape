"""Fast Firefox play verification using skipRunIntro."""

from __future__ import annotations

import json
import os
import time
from pathlib import Path

from firefox_session import open_firefox, open_picker, require_play, start_ancient
from selenium.webdriver.support.ui import WebDriverWait

BASE = os.getenv("FIREFOX_BASE_URL", "http://127.0.0.1:24211/")
URL = BASE + ("&" if "?" in BASE else "?") + "skipRunIntro=1"
OUT = Path(".scratch/firefox-smoke")
OUT.mkdir(parents=True, exist_ok=True)


def main() -> int:
    driver = open_firefox(URL)
    try:
        driver.execute_script(
            """
            window.__FF_ERRORS__ = [];
            window.addEventListener('error', e => window.__FF_ERRORS__.push(e.message));
            """
        )
        WebDriverWait(driver, 30).until(
            lambda d: d.execute_script(
                "return document.getElementById('boot-screen')?.hidden === true"
            )
        )
        time.sleep(0.5)
        open_picker(driver)
        start_ancient(driver)

        last = None
        for i in range(80):
            last = driver.execute_script(
                """
                const shell = document.querySelector('.app-shell');
                const diag = window.__THREE_GAME_DIAGNOSTICS__;
                return {
                  data: {...(shell?.dataset || {})},
                  welcomeHidden: document.getElementById('welcome-screen')?.hidden,
                  status: document.getElementById('status')?.textContent?.trim(),
                  renderer: diag?.getRenderer?.() || null,
                  errors: window.__FF_ERRORS__ || [],
                };
                """
            )
            if i % 5 == 0:
                print(
                    i,
                    last["data"].get("rendererReady"),
                    last["data"].get("engineMode"),
                    last["data"].get("runIntroInputGate"),
                    (last.get("renderer") or {}).get("triangles"),
                    (last.get("errors") or [])[:1],
                    last.get("status"),
                )
            if (
                last["data"].get("engineMode") == "play"
                and last["data"].get("rendererReady") == "true"
                and ((last.get("renderer") or {}).get("triangles") or 0) > 1000
                and last["data"].get("runIntroInputGate") != "true"
            ):
                time.sleep(0.5)
                last = driver.execute_script(
                    """
                    const shell = document.querySelector('.app-shell');
                    const diag = window.__THREE_GAME_DIAGNOSTICS__;
                    return {
                      data: {...(shell?.dataset || {})},
                      welcomeHidden: document.getElementById('welcome-screen')?.hidden,
                      status: document.getElementById('status')?.textContent?.trim(),
                      renderer: diag?.getRenderer?.() || null,
                      errors: window.__FF_ERRORS__ || [],
                    };
                    """
                )
                break
            time.sleep(0.4)

        driver.save_screenshot(str(OUT / "fix-05-skip-intro.png"))
        errors = last.get("errors") or []
        summary = {
            "engineMode": last["data"].get("engineMode"),
            "rendererReady": last["data"].get("rendererReady"),
            "runIntroInputGate": last["data"].get("runIntroInputGate"),
            "tri": (last.get("renderer") or {}).get("triangles"),
            "calls": (last.get("renderer") or {}).get("calls"),
            "status": last.get("status"),
            "errors": errors[:5],
            "errorCount": len(errors),
        }
        print("FINAL", json.dumps(summary, indent=2))
        (OUT / "skip-report.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
        require_play(driver)
        ok = (
            last["data"].get("engineMode") == "play"
            and ((last.get("renderer") or {}).get("triangles") or 0) > 1000
            and not any("positionX" in (e or "") for e in errors)
            and last["data"].get("runIntroInputGate") != "true"
        )
        print("OK" if ok else "FAIL")
        return 0 if ok else 1
    finally:
        driver.quit()


if __name__ == "__main__":
    raise SystemExit(main())
