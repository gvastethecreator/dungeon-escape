"""Owned Firefox sessions for the play-path checks."""

import os
from pathlib import Path

from selenium import webdriver
from selenium.webdriver.firefox.options import Options
from selenium.webdriver.firefox.service import Service
from selenium.webdriver.support.ui import WebDriverWait
from webdriver_manager.firefox import GeckoDriverManager

from private_browser import require_private_desktop

require_private_desktop()

PRELOAD = Path(__file__).with_name("no-cursor-lock.mjs").read_text(encoding="utf-8")
ANCIENT = '#welcome-biome-picker .biome-picker-option[data-biome-id="ancient"][aria-disabled="false"]'


def open_firefox(url, *, force_acceleration=False):
    options = Options()
    options.binary_location = r"C:\Program Files\Mozilla Firefox\firefox.exe"
    if os.name == "nt":
        # Headed Firefox cannot create a WebGL context on the private desktop.
        options.add_argument("-headless")
    options.enable_bidi = True
    options.set_preference("webgl.force-enabled", True)
    options.set_preference("webgl.disabled", False)
    options.set_preference("media.volume_scale", "0.0")
    options.set_preference("full-screen-api.pointer-lock.enabled", False)
    options.set_preference("full-screen-api.enabled", False)
    if force_acceleration:
        options.set_preference("layers.acceleration.force-enabled", True)
        options.set_preference("gfx.webrender.all", True)
        options.set_preference("media.webspeech.synth.enabled", False)
        options.set_preference("dom.webnotifications.enabled", False)

    service = Service(os.getenv("SE_GECKODRIVER") or GeckoDriverManager().install())
    driver = webdriver.Firefox(service=service, options=options)
    try:
        require_private_desktop(driver.capabilities.get("moz:processID"), options.binary_location)
        driver.script.pin("() => {" + PRELOAD + "}")
        driver.set_window_size(1650, 962)
        driver.get(url)
        verify_simulation(driver)
        print("Verified Firefox pointer lock simulation")
        return driver
    except BaseException:
        driver.quit()
        raise


def verify_simulation(driver):
    if driver.script.execute("() => window.__cursorLockIsFake === true") is not True:
        raise RuntimeError("Missing pointer lock simulation. Stop before input.")


def input_target(driver, selector):
    # Selenium can report a visible button while the loading panel still covers it.
    target = WebDriverWait(driver, 8).until(lambda d: d.execute_script("""
        const node = document.querySelector(arguments[0]);
        if (!document.getElementById("boot-screen").hidden ||
            !node || node.disabled || node.closest("[inert], [hidden]")) return null;
        const rect = node.getBoundingClientRect();
        const hit = document.elementFromPoint(rect.x + rect.width/2, rect.y + rect.height/2);
        return node.contains(hit) ? node : null;
    """, selector), message=f"Not ready for input: {selector}")
    verify_simulation(driver)
    return target


def open_picker(driver):
    # All five checks start with a fresh profile. Require the name dialog.
    input_target(driver, "#welcome-new").click()
    input_target(driver, "#player-name-dialog[open] #welcome-profile-name").send_keys("FirefoxQA")
    input_target(driver, "#player-name-dialog[open] #welcome-profile-submit").click()
    WebDriverWait(driver, 8).until(
        lambda d: d.execute_script("return !document.getElementById('player-name-dialog').open")
    )
    input_target(driver, ANCIENT)


def start_ancient(driver):
    button = input_target(driver, ANCIENT)
    text = button.text
    verify_simulation(driver)
    button.click()
    verify_simulation(driver)
    return {"ok": True, "id": "ancient", "text": text}


def require_play(driver):
    verify_simulation(driver)
    if not driver.execute_script("""
        const shell = document.querySelector('.app-shell');
        return !document.getElementById('player-name-dialog').open &&
          document.getElementById('welcome-screen').hidden &&
          document.body.dataset.biomeId === 'ancient' &&
          shell.dataset.engineMode === 'play' && shell.dataset.rendererReady === 'true' &&
          window.__BLACK_FLAG_DUNGEON_ENGINE__?.ready === true;
    """):
        raise RuntimeError("Ancient never reached a playable scene.")
