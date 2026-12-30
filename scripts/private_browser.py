"""Check the actual Windows desktop before launch and before opening a test page."""

import ctypes as ct
import os
import re
import sys
from ctypes import wintypes as win
from pathlib import Path


def require_private_desktop(pid=None, executable=None):
    if os.name != "nt":
        return

    user = ct.WinDLL("user32", use_last_error=True)
    kernel = ct.WinDLL("kernel32", use_last_error=True)
    user.GetThreadDesktop.restype = win.HANDLE
    desktop = win.HANDLE(user.GetThreadDesktop(kernel.GetCurrentThreadId()))
    name = ct.create_unicode_buffer(260)
    if (
        os.getenv("BROWSER_USE_IN_TURN") != "1"
        or not desktop
        or not user.GetUserObjectInformationW(desktop, 2, name, ct.sizeof(name), None)
        or not re.fullmatch(r"browser-test-[0-9a-f]{32}", name.value)
        or name.value != os.getenv("BROWSER_USE_DESKTOP")
    ):
        raise SystemExit("Private desktop required. Run through browser-use/scripts/private-desktop.py.")

    if executable is None and pid is None:
        return
    if not isinstance(pid, int) or not 0 < pid < 2**32:
        raise SystemExit("Missing browser PID. Stop before navigation.")

    found = False

    @ct.WINFUNCTYPE(win.BOOL, win.HWND, win.LPARAM)
    def visit(hwnd, _):
        nonlocal found
        owner = win.DWORD()
        user.GetWindowThreadProcessId(win.HWND(hwnd), ct.byref(owner))
        found = owner.value == pid
        return not found

    user.EnumDesktopWindows(desktop, visit, 0)
    if not found:
        raise SystemExit(f"Browser PID {pid} has no window on the private desktop.")

    kernel.OpenProcess.restype = win.HANDLE
    process = kernel.OpenProcess(0x1000, False, pid)
    if not process:
        raise ct.WinError(ct.get_last_error())
    try:
        path = ct.create_unicode_buffer(32768)
        size = win.DWORD(len(path))
        if not kernel.QueryFullProcessImageNameW(win.HANDLE(process), 0, path, ct.byref(size)):
            raise ct.WinError(ct.get_last_error())
        image = Path(path.value).resolve(strict=True)
        if (
            image.name.lower() not in ("firefox.exe", "chrome-headless-shell.exe")
            or image != Path(executable).resolve(strict=True)
        ):
            raise SystemExit(f"Unexpected browser executable for PID {pid}.")
        print(f"Verified {image.name} PID {pid} on {name.value}", file=sys.stderr)
    finally:
        kernel.CloseHandle(win.HANDLE(process))


if __name__ == "__main__":
    if len(sys.argv) == 1:
        require_private_desktop()
    else:
        require_private_desktop(int(sys.argv[1]), sys.argv[2])
