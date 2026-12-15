"""Fixture vaults for the long-sessions audit.

    python3 -I make-vaults.py small DIR   60 notes of 300 lines each (Notes/N00.md .. N59.md), for undo, scroll and tabs
    python3 -I make-vaults.py big DIR     5,000 notes in 20 x 10 nested folders, with frontmatter, links, tags and tasks,
                                          plus three large notes (Large/Huge-20k.md 20,000 lines, Large/Huge-60k.md
                                          60,000 lines, Large/Wide.md one 2 MB paragraph)
    python3 -I make-vaults.py shapes DIR  Shapes/Plain-1k, Plain-5k, Plain-60k (one paragraph each), Para-5k (paragraphs
                                          of five lines) and List-5k (a bulleted list), added to a vault
"""
import os
import random
import sys

random.seed(7)

WORDS = ("stone river lantern orbit cedar quartz meadow harbor signal ember willow copper falcon tundra prism "
         "beacon summit glacier cobalt marble thicket canyon velvet anchor").split()


def para(n):
    return " ".join(random.choice(WORDS) for _ in range(n)).capitalize() + "."


def small(root):
    os.makedirs(os.path.join(root, "Notes"), exist_ok=True)
    for i in range(60):
        lines = [f"# N{i:02d}", ""]
        for j in range(300):
            lines.append(f"Line {j} of N{i:02d}: {para(8)}")
        with open(os.path.join(root, "Notes", f"N{i:02d}.md"), "w") as f:
            f.write("\n".join(lines) + "\n")
    with open(os.path.join(root, "Home.md"), "w") as f:
        f.write("# Home\n\n" + "\n".join(f"- [[N{i:02d}]]" for i in range(60)) + "\n")


def big(root):
    names = []
    for a in range(20):
        for b in range(10):
            for c in range(25):
                n = len(names)
                names.append((f"Area {a:02d}/Topic {b}", f"Note {n:04d}"))
    for n, (folder, name) in enumerate(names):
        os.makedirs(os.path.join(root, folder), exist_ok=True)
        links = random.sample(range(len(names)), 4)
        tags = random.sample(["alpha", "beta", "gamma", "delta", "work/meeting", "work/plan", "home", "idea",
                              "read", "todo"], 2)
        body = [
            "---",
            f"status: {random.choice(['Todo', 'Doing', 'Done'])}",
            f"priority: {random.randint(1, 5)}",
            f"tags: [{', '.join(tags)}]",
            f"aliases: [N{n}]",
            "---",
            f"# {name}",
            "",
            para(30),
            "",
            "## Links",
            "",
            *[f"- See [[{names[k][1]}]] about {random.choice(WORDS)}" for k in links],
            "",
            f"Inline #{random.choice(['project', 'later', 'ref'])} and some text {para(12)}",
            "",
            "## Tasks",
            "",
            f"- [ ] Do {random.choice(WORDS)} {n}",
            f"- [x] Did {random.choice(WORDS)} {n}",
            "",
            para(40),
        ]
        if n % 500 == 0:
            body.append(f"\nUniqueword{n} marks this note.")
        with open(os.path.join(root, folder, f"{name}.md"), "w") as f:
            f.write("\n".join(body) + "\n")
    os.makedirs(os.path.join(root, "Large"), exist_ok=True)
    for count, fname in ((20000, "Huge-20k.md"), (60000, "Huge-60k.md")):
        with open(os.path.join(root, "Large", fname), "w") as f:
            f.write(f"# {fname[:-3]}\n\n")
            for j in range(count):
                if j % 200 == 0:
                    f.write(f"\n## Section {j // 200}\n\n")
                f.write(f"Line {j}: {para(10)} [[Note {j % 5000:04d}]]\n")
    with open(os.path.join(root, "Large", "Wide.md"), "w") as f:
        f.write("# Wide\n\n" + " ".join(random.choice(WORDS) for _ in range(300000)) + "\n")


def shapes(root):
    """Notes of one length in different shapes: one paragraph (no blank line), paragraphs of five lines, a list."""
    os.makedirs(os.path.join(root, "Shapes"), exist_ok=True)
    w = "stone river lantern orbit cedar quartz meadow harbor signal ember".split()

    def line(j):
        return "Line %d: %s.\n" % (j, " ".join(random.choice(w) for _ in range(10)))

    def write(name, text):
        with open(os.path.join(root, "Shapes", name), "w") as f:
            f.write(text)

    for count in (1000, 5000, 60000):
        write(f"Plain-{count // 1000}k.md", f"# Plain {count}\n\n" + "".join(line(j) for j in range(count)))
    write("Para-5k.md", "# Para\n\n" + "".join(line(j) + ("\n" if j % 5 == 4 else "") for j in range(5000)))
    write("List-5k.md", "# List\n\n" + "".join("- " + line(j) for j in range(5000)))


if __name__ == "__main__":
    kind, root = sys.argv[1], sys.argv[2]
    os.makedirs(root, exist_ok=True)
    {"small": small, "big": big, "shapes": shapes}[kind](root)
