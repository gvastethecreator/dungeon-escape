"""Full Firefox play-path smoke (profile -> biome -> play)."""

from __future__ import annotations

import json
import os
import time
import traceback
from pathlib import Path

from firefox_session import (
    input_target,
    open_firefox,
    open_picker,
    require_play,
    start_ancient,
    verify_simulation,
)
from selenium.webdriver.common.action_chains import ActionChains
from selenium.webdriver.common.keys import Keys
from selenium.webdriver.support.ui import WebDriverWait

URL = os.getenv("FIREFOX_BASE_URL", "https://dungeon.gvaste.ar/")
OUT = Path(".scratch/firefox-smoke")
OUT.mkdir(parents=True, exist_ok=True)


def snap(driver):
    return driver.execute_script(
        """
        const shell = document.querySelector('.app-shell');
        const welcome = document.getElementById('welcome-screen');
        const home = document.getElementById('welcome-home');
        const profile = document.getElementById('welcome-profile');
        const picker = document.getElementById('welcome-biome-picker');
        const status = document.getElementById('status');
        const fade = document.getElementById('scene-fade');
        const loader = document.getElementById('scene-loader');
        const canvas = document.getElementById('scene');
        const engine = window.__BLACK_FLAG_DUNGEON_ENGINE__;
        const diag = window.__THREE_GAME_DIAGNOSTICS__;
        let center = null;
        try {
          // Sample via 2d draw of webgl is hard; use renderer info + non-zero geometry
          const info = diag?.getRenderer?.() ?? null;
          center = info;
        } catch (e) { center = {error:String(e)}; }
        return {
          body: document.body.className,
          shellClass: shell?.className ?? null,
          shellData: shell ? {...shell.dataset} : null,
          welcomeHidden: welcome?.hidden ?? null,
          homeHidden: home?.hidden ?? null,
          profileHidden: profile?.hidden ?? null,
          pickerHidden: picker?.hidden ?? null,
          status: status?.textContent?.trim() ?? null,
          fadeHidden: fade?.hidden ?? null,
          loaderHidden: loader?.hidden ?? null,
          engineReady: engine?.ready ?? null,
          canvas: canvas ? {w:canvas.width,h:canvas.height,cw:canvas.clientWidth,ch:canvas.clientHeight} : null,
          renderer: center,
          errors: window.__FF_ERRORS__ || [],
          visibleButtons: [...document.querySelectorAll('button')].filter(b => b.offsetWidth||b.offsetHeight).map(b => ({
            id: b.id, text: (b.textContent||'').replace(/\\s+/g,' ').trim().slice(0,48)
          })).slice(0,20),
        };
        """
    )


def main() -> int:
    driver = open_firefox(URL)
    report: dict = {"url": URL, "steps": []}

    try:
        driver.execute_script(
            """
            window.__FF_ERRORS__ = [];
            window.addEventListener('error', e => window.__FF_ERRORS__.push({
              type:'error', msg:e.message, src:e.filename, line:e.lineno
            }));
            window.addEventListener('unhandledrejection', e => window.__FF_ERRORS__.push({
              type:'rejection', msg:String(e.reason && e.reason.stack || e.reason)
            }));
            """
        )
        WebDriverWait(driver, 30).until(
            lambda d: d.execute_script(
                "return document.getElementById('boot-screen')?.hidden === true"
            )
        )
        time.sleep(0.5)
        s0 = snap(driver)
        report["steps"].append({"name": "boot-done", "snap": s0})
        print("boot", s0.get("profileHidden"), s0.get("homeHidden"), s0.get("status"))
        driver.save_screenshot(str(OUT / "01-boot.png"))

        open_picker(driver)
        s1 = snap(driver)
        report["steps"].append({"name": "after-primary", "snap": s1})
        print("after primary", s1.get("pickerHidden"), s1.get("homeHidden"), s1.get("visibleButtons")[:8])
        driver.save_screenshot(str(OUT / "02-after-primary.png"))

        s2 = snap(driver)
        report["steps"].append({"name": "biome-or-load", "snap": s2})
        driver.save_screenshot(str(OUT / "03-biome.png"))

        report["biomeClick"] = start_ancient(driver)

        # Wait for play / renderer ready
        play = None
        for i in range(100):
            play = snap(driver)
            if i % 5 == 0:
                print(
                    f"play t={i*0.4:.1f}s ready={play.get('shellData',{}).get('rendererReady')} "
                    f"welcome={play.get('welcomeHidden')} status={play.get('status')} "
                    f"tri={((play.get('renderer') or {}).get('triangles'))} "
                    f"err={len(play.get('errors') or [])}"
                )
            ready = (play.get("shellData") or {}).get("rendererReady")
            if ready in ("true", "error", "timeout") and play.get("welcomeHidden") is True:
                break
            if play.get("errors") and i > 30:
                # keep going a bit
                pass
            time.sleep(0.4)

        report["steps"].append({"name": "play", "snap": play})
        driver.save_screenshot(str(OUT / "04-play.png"))

        # Sample a few frames of renderer stats
        samples = []
        for _ in range(10):
            samples.append(
                driver.execute_script(
                    """
                    const diag = window.__THREE_GAME_DIAGNOSTICS__;
                    const shell = document.querySelector('.app-shell');
                    return {
                      t: performance.now(),
                      renderer: diag?.getRenderer?.() ?? null,
                      rendererReady: shell?.dataset?.rendererReady ?? null,
                      ready: shell?.dataset?.ready ?? null,
                      mode: shell?.dataset?.mode ?? null,
                      errors: (window.__FF_ERRORS__||[]).length,
                    };
                    """
                )
            )
            time.sleep(0.2)
        report["frameSamples"] = samples
        report["pageErrors"] = driver.execute_script("return window.__FF_ERRORS__ || []")

        require_play(driver)
        wait = WebDriverWait(driver, 8)
        wait.until(lambda d: d.execute_script(
            "return document.querySelector('.app-shell').dataset.runIntroInputGate !== 'true'"
        ))
        # Verify that the game sees the simulated lock at both points where
        # it would otherwise confine the desktop cursor.
        locked = "() => document.pointerLockElement === document.getElementById('scene')"
        verify_simulation(driver)
        driver.script.execute("() => document.getElementById('scene').click()")
        verify_simulation(driver)
        if driver.script.execute(locked) is not True:
            raise RuntimeError("The scene did not acquire the simulated lock.")
        ActionChains(driver).send_keys(Keys.ESCAPE).perform()
        resume = input_target(driver, "#options-resume")
        if driver.script.execute(locked) is not False:
            raise RuntimeError("Pause did not release the simulated lock.")
        resume.click()
        verify_simulation(driver)
        if driver.script.execute(locked) is not True:
            raise RuntimeError("Resume did not restore the simulated lock.")
        print("Verified simulated lock on start, pause and resume.")

        position = "return window.__THREE_GAME_DIAGNOSTICS__.getController().position.toArray()"
        before = driver.execute_script(position)
        verify_simulation(driver)
        try:
            ActionChains(driver).key_down("w").pause(0.5).perform()
        finally:
            verify_simulation(driver)
            ActionChains(driver).key_up("w").perform()
        verify_simulation(driver)
        after = driver.execute_script(position)
        report["movement"] = {"before": before, "after": after}
        if before[0] == after[0] and before[2] == after[2]:
            raise RuntimeError("W did not move the player.")
        report["afterMove"] = snap(driver)
        driver.save_screenshot(str(OUT / "05-after-move.png"))

    except Exception as exc:
        report["fatal"] = str(exc)
        traceback.print_exc()
        try:
            driver.save_screenshot(str(OUT / "fatal.png"))
        except Exception:
            pass
    finally:
        try:
            driver.quit()
        except Exception:
            pass
        path = OUT / "play-report.json"
        path.write_text(json.dumps(report, indent=2), encoding="utf-8")
        print("WROTE", path)
        # compact summary
        play = None
        for step in report.get("steps", []):
            if step.get("name") == "play":
                play = step.get("snap")
        summary = {
            "fatal": report.get("fatal"),
            "errors": report.get("pageErrors"),
            "rendererReady": (play or {}).get("shellData", {}).get("rendererReady") if play else None,
            "status": (play or {}).get("status") if play else None,
            "welcomeHidden": (play or {}).get("welcomeHidden") if play else None,
            "triangles": ((play or {}).get("renderer") or {}).get("triangles") if play else None,
            "programs": ((play or {}).get("renderer") or {}).get("programs") if play else None,
            "fps": ((play or {}).get("renderer") or {}).get("fps") if play else None,
        }
        print("SUMMARY", json.dumps(summary, indent=2))
    return 1 if "fatal" in report else 0


if __name__ == "__main__":
    raise SystemExit(main())
