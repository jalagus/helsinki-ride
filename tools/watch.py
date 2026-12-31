"""Says whether long work is really moving: runs, helpers and the computer. Reads only, stops nothing. See "Keeping long work moving" in docs/modelling-an-area.md.

    python3 tools/watch.py [folder with the transcripts of agents] [folders with logs …]

A run counts as stuck when it used next to no processor time while watched, an agent when its transcript has not grown for QUIET minutes and no run started by it is at work.
"""
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path

WATCH, QUIET, LONG = 20, 15, 90  # seconds between two looks, minutes without a sign, minutes after which a run deserves a question
OURS = re.compile(r"helsinki-ride|build\.py|draft\w*\.py|merge\.py|heights\.py|areas\.py|far\.py|ride\.mjs|turns\.mjs|join\.mjs|sketch\.mjs|facts\.mjs|settle\.mjs|look\.mjs|vitest|spawn_main")
SERVES = re.compile(r"vite\b(?!st)|serve|npm run dev|esbuild|tsserver|watch\.py|shell-snapshots|claude( |$)|Code Helper|grep")


def seconds(t):
    days, _, t = t.rpartition("-")
    out = 0.0
    for p in t.split(":"):
        out = out * 60 + float(p)
    return out + 86400 * int(days or 0)


def runs():
    out = {}
    for l in subprocess.run(["ps", "-Ao", "pid=,ppid=,rss=,time=,etime=,command="], capture_output=True, text=True).stdout.splitlines():
        pid, parent, rss, used, age, command = l.split(None, 5)
        if OURS.search(command) and not SERVES.search(command):
            out[int(pid)] = int(parent), int(rss) / 1e6, seconds(used), seconds(age), command
    return out


def main():
    agents, logs = [Path(p) for p in sys.argv[1:2]], [Path(p) for p in sys.argv[2:]]
    a = runs()
    time.sleep(WATCH)
    b, odd, busy = runs(), [], 0
    print("RUNS (share of one core just now, minutes old, GB)")
    for pid, (parent, gb, used, age, command) in sorted(b.items(), key=lambda q: -q[1][3]):
        if pid not in a:
            continue
        share, kin = (used - a[pid][2]) / WATCH, [q for q, r in b.items() if r[0] == pid and q in a]
        all_ = share + sum((b[q][2] - a[q][2]) / WATCH for q in kin)
        busy += share > 0.05
        what = re.sub(r"\S*/(?=[^/\s]+(\s|$))", "", command)[:70]
        if parent in b and share > 0.05 and "spawn_main" in command:
            continue  # its parent speaks for it
        if share > 0.05 or age > 120:
            print(f"  {pid:6} {all_:5.2f} {age / 60:6.0f} {gb:5.1f}  {what}")
        if all_ < 0.02 and age > 300 and not kin:
            odd.append(f"run {pid} does nothing: {what}" + (" (what started it has died: stop it, and see why it died)" if parent == 1 else ""))
        elif age > LONG * 60:
            odd.append(f"run {pid} is {age / 60:.0f} min old: is its log still growing, and is its result still wanted? {what}")
    now = time.time()
    for folder in agents:
        print("AGENTS (minutes since their last step)")
        for f in sorted(folder.glob("a*.output"), key=lambda f: -f.stat().st_mtime):
            quiet = (now - f.stat().st_mtime) / 60
            if quiet < 24 * 60:
                print(f"  {f.stem} {quiet:5.0f}")
                if quiet > QUIET:
                    odd.append(f"agent {f.stem} quiet for {quiet:.0f} min: finished, waiting for a run, or stuck?")
    if logs:
        print("LOGS (minutes since the last line)")
        new = sorted((f for d in logs if d.exists() for f in d.glob("*.log")), key=lambda f: -f.stat().st_mtime)[:8]
        for f in new:
            last = f.read_bytes()[-400:].decode(errors="replace").strip().splitlines() or [""]
            print(f"  {(now - f.stat().st_mtime) / 60:5.0f}  {f.parent.name}/{f.name}: {last[-1][:110]}")
            if re.search(r"Traceback|Error\b|Killed", " ".join(last)) and now - f.stat().st_mtime < 3600:
                odd.append(f"{f} ends with an error")
    disk = shutil.disk_usage("/System/Volumes/Data" if Path("/System/Volumes/Data").exists() else "/").free / 1e9
    free = subprocess.run(["memory_pressure"], capture_output=True, text=True).stdout.strip().splitlines()[-1:] if shutil.which("memory_pressure") else [""]
    print(f"COMPUTER {free[0].split(':')[-1].strip()} of memory free, {disk:.0f} GB of disk free, load {subprocess.run(['uptime'], capture_output=True, text=True).stdout.split('averages:')[-1].strip()}")
    if disk < 25:
        odd.append("little disk left: look for copies of the repo with tools/map/cache in them, and old browser profiles")
    if not busy:
        odd.append("nothing is running: is there work left that could start now?")
    print("LOOK AT" if odd else "All moving.")
    for o in odd:
        print("  -", o)


if __name__ == "__main__":
    main()
