"""Run with Python in the WSL job folder with the verified CLI on LD_LIBRARY_PATH."""

import json
import pathlib
import subprocess
import time

P = pathlib.Path
d = P("view-ctl")
d.mkdir(exist_ok=True)
proc = subprocess.Popen(
    [
        "cli/bloodshot",
        "view",
        "--open",
        "basic.glb",
        "--size",
        "160x160",
        "--headless",
        "--control-dir",
        str(d),
    ]
)
seq = time.time_ns()


def wait(f):
    start = time.monotonic()
    while time.monotonic() - start < 25:
        if proc.poll() is not None:
            raise RuntimeError(proc.returncode)
        if f.exists() and f.stat().st_size:
            time.sleep(0.02)
            return
        time.sleep(0.02)
    raise TimeoutError(str(f))


def send(**cmd):
    global seq
    seq += 1
    file = str(seq) + ".json"
    (d / "tmp").write_text(json.dumps(cmd))
    (d / "tmp").rename(d / "cmd" / file)
    wait(d / "reply" / file)
    return json.loads((d / "reply" / file).read_text())


try:
    wait(d / "state.json")
    for model in ["basic", "goblin"]:
        t = time.monotonic()
        for act in ["Walking", "Attack"]:
            for i in range(4):
                obj = f"{model}-{act}-{i}"
                r = send(op="open", target=str(P(obj + ".glb").resolve()), kind="glb")
                if i == 0:
                    print(str(r)[:140], flush=True)
                for j in range(9 if i == 0 and act == "Walking" else 8):
                    send(op="camera", yaw=45 * (j % 8), elevation=5, distance=1)
                    out = P(f"bs-{obj}-{j}.png").resolve()
                    response = send(op="screenshot", path=str(out))
                    if not out.exists():
                        raise RuntimeError(response)
                    state = json.loads((d / "state.json").read_text())
                    if j == 0:
                        print(obj, state["build_detail"], state["render"], flush=True)
                    if state["build_status"] == "error":
                        break
        P(model + "-bloodshot.json").write_text(
            json.dumps(
                {
                    "seconds": time.monotonic() - t,
                    "frames": len(list(P(".").glob(f"bs-{model}-*.png"))),
                }
            )
        )
finally:
    proc.terminate()
    try:
        proc.wait(3)
    except subprocess.TimeoutExpired:
        proc.kill()
        proc.wait()
