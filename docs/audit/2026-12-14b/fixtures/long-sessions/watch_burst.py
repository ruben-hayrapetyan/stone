"""Run a burst of outside changes, then ping the page once a second and print how long each answer took.

    python3 -I watch_burst.py VAULT ACTION N SECONDS

Each line: seconds since the burst, how long the page took to answer an eval, the store's note count, the page's
uptime (a drop means the page reloaded). Then the processes' memory.
"""
import json
import os
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
CTL = os.path.join(HERE, "c")
PING = ("(async()=>{const r=await window.__stoneControl.invoke('state',[['notes']]);"
        "return r.value.notes.length+' up='+Math.round(performance.now()/1000)+'s'})()")


def ctl(*args, timeout=120):
    out = subprocess.run([CTL, *args, "--json"], capture_output=True, text=True, timeout=timeout)
    try:
        return json.loads(out.stdout).get("value", out.stdout.strip())
    except Exception:
        return (out.stdout + out.stderr).strip()[:200]


def main():
    vault, action, n, seconds = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4])
    print(subprocess.run([sys.executable, "-I", os.path.join(HERE, "burst.py"), vault, action, n, *sys.argv[5:]],
                         capture_output=True, text=True).stdout.strip())
    start = time.time()
    while time.time() - start < seconds:
        t0 = time.time()
        value = ctl("eval", PING)
        t1 = time.time()
        print(f"+{t1 - start:5.1f}s eval {1000 * (t1 - t0):6.0f}ms {value}", flush=True)
        time.sleep(max(0, 1 - (time.time() - t0)))
    print(subprocess.run([os.path.join(HERE, "mem.sh")], capture_output=True, text=True).stdout.strip())


if __name__ == "__main__":
    main()
