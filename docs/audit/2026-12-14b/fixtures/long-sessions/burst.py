"""Outside changes in a burst, as a sync tool or a git checkout makes them, against the big vault.

    python3 -I burst.py VAULT add N        write N new notes in Burst/ (each links to [[Note 0001]], word Burstword)
    python3 -I burst.py VAULT edit N       append "Editword<k>" to the first N notes of Area 01 and Area 02
    python3 -I burst.py VAULT rename N     rename the first N notes of Area 03 to "Moved <name>" in place
    python3 -I burst.py VAULT delete N     delete the first N notes of Area 04
    python3 -I burst.py VAULT rmburst      delete the Burst folder
Prints how long the writes took.
"""
import os
import shutil
import sys
import time


def notes_in(vault, area):
    out = []
    for topic in range(10):
        folder = os.path.join(vault, area, f"Topic {topic}")
        if os.path.isdir(folder):
            out += [os.path.join(folder, f) for f in sorted(os.listdir(folder)) if f.endswith(".md")]
    return out


def main():
    vault, what = sys.argv[1], sys.argv[2]
    n = int(sys.argv[3]) if len(sys.argv) > 3 else 0
    t0 = time.time()
    if what == "add":
        folder = os.path.join(vault, "Burst")
        os.makedirs(folder, exist_ok=True)
        for k in range(n):
            with open(os.path.join(folder, f"Burst {k:04d}.md"), "w") as f:
                f.write(f"---\ntags: [burst]\n---\n# Burst {k:04d}\n\nBurstword {k} points at [[Note 0001]].\n")
    elif what == "edit":
        paths = (notes_in(vault, "Area 01") + notes_in(vault, "Area 02"))[:n]
        for k, p in enumerate(paths):
            with open(p, "a") as f:
                f.write(f"\nEditword{k} added outside.\n")
    elif what == "rename":
        for p in notes_in(vault, "Area 03")[:n]:
            d, b = os.path.split(p)
            os.rename(p, os.path.join(d, "Moved " + b))
    elif what == "delete":
        for p in notes_in(vault, "Area 04")[:n]:
            os.remove(p)
    elif what == "rmburst":
        shutil.rmtree(os.path.join(vault, "Burst"))
    elif what == "checkout":
        # n is ignored; the branch is the fourth argument: burst.py VAULT checkout 0 BRANCH
        import subprocess
        subprocess.run(["git", "-C", vault, "checkout", "-q", sys.argv[4]], check=True)
    print(f"{what} {n}: {time.time() - t0:.2f}s")


if __name__ == "__main__":
    main()
