"""Builds the figures-and-outputs fixture vault. usage: python3 -I make-vault.py VAULT"""
import os
import shutil
import sys

vault = sys.argv[1]
if os.path.exists(vault):
    shutil.rmtree(vault)
os.makedirs(vault)

F = "```"


def block(lang, code):
    return f"{F}{lang}\n{code}\n{F}\n"


def note(name, text):
    path = os.path.join(vault, name)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as fh:
        fh.write(text)


note("Python.md", "\n".join([
    "# Python outputs",
    "",
    "Hello block:",
    "",
    block("python", 'x = 41\nprint("hello", x)'),
    "Error two frames deep:",
    "",
    block("python", 'def f(a):\n    return a / 0\n\nprint("before")\nf(1)'),
    "Syntax error:",
    "",
    block("python", 'y = (1,\n  2\nprint(y)'),
    "Both streams:",
    "",
    block("python", 'import sys\nfor i in range(3):\n    print("out", i)\n    print("err", i, file=sys.stderr)'),
    "Long:",
    "",
    block("python", 'for i in range(5000):\n    print("line", i)'),
    "Progress:",
    "",
    block("python", 'import time\nfor i in range(5):\n    print(f"\\rprogress {i*25}%", end="", flush=True)\n    time.sleep(0.2)\nprint()'),
    "One long line:",
    "",
    block("python", 'print("a" * 200000)'),
    "Last value:",
    "",
    block("python", '{"k": [1, 2, 3], "n": None}'),
    "Name error:",
    "",
    block("python", 'print(undefined_name)'),
    "End.",
    "",
]))

# A PNG made with the standard library alone: 40 by 20, red on the left, blue on the right.
png_code = '''import base64, struct, zlib, sys
w, h = 40, 20
rows = b"".join(b"\\x00" + b"".join((b"\\xff\\x00\\x00" if x < 20 else b"\\x00\\x00\\xff") for x in range(w)) for y in range(h))
def chunk(kind, data):
    return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data) & 0xffffffff)
png = b"\\x89PNG\\r\\n\\x1a\\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(rows)) + chunk(b"IEND", b"")
class P:
    def _repr_png_(self):
        return png
P()'''

note("Rich.md", "\n".join([
    "# Rich outputs",
    "",
    "HTML table:",
    "",
    block("python", 'class T:\n    def _repr_html_(self):\n        return "<table><tr><th>n</th><th>sq</th></tr>" + "".join(f"<tr><td>{i}</td><td>{i*i}</td></tr>" for i in range(5)) + "</table>"\ndisplay(T())'),
    "SVG as last value:",
    "",
    block("python", 'class S:\n    def _repr_svg_(self):\n        return \'<svg xmlns="http://www.w3.org/2000/svg" width="160" height="60"><rect x="1" y="1" width="158" height="58" fill="none" stroke="black"/><text x="10" y="35">an svg</text></svg>\'\nS()'),
    "PNG:",
    "",
    block("python", png_code),
    "Matplotlib, left open:",
    "",
    block("python", 'import matplotlib.pyplot as plt\nplt.plot([1, 2, 3], [1, 4, 9])\nplt.title("squares")'),
    "DataFrame as last value:",
    "",
    block("python", 'import pandas as pd\ndf = pd.DataFrame({"a": [1, 2, 3], "b": ["x", "y", "z"]})\ndf'),
    "A figure, then an error:",
    "",
    block("python", 'import matplotlib.pyplot as plt\nplt.figure()\nplt.plot([3, 2, 1])\nplt.title("from the failing block")\nraise ValueError("after the figure")'),
    "The next block:",
    "",
    block("python", 'print("next block")'),
    "Long HTML table:",
    "",
    block("python", 'class L:\n    def _repr_html_(self):\n        return "<table>" + "".join(f"<tr><td>{i}</td></tr>" for i in range(80)) + "</table>"\ndisplay(L())'),
    "HTML with a script and a link:",
    "",
    block("python", 'class H:\n    def _repr_html_(self):\n        return \'<p id="p">static</p><script>document.getElementById("p").textContent = "scripted"</script><a href="https://example.com">a link</a>\'\ndisplay(H())'),
    "plt.show() twice:",
    "",
    block("python", 'import matplotlib.pyplot as plt\nfig, ax = plt.subplots()\nax.plot([1, 2])\nplt.show()\nprint("between")\nfig2, ax2 = plt.subplots()\nax2.bar([1, 2], [3, 1])\nplt.show()'),
    "End.",
    "",
]))

note("Snippets.md", "\n".join([
    "---",
    "notebook: false",
    "---",
    "# Snippets, each on its own",
    "",
    "display() without an import:",
    "",
    block("python", 'class T:\n    def _repr_html_(self):\n        return "<b>bold</b>"\ndisplay(T())'),
    "A figure left open:",
    "",
    block("python", 'import matplotlib.pyplot as plt\nplt.plot([1, 2, 3])'),
    "Python error, two frames:",
    "",
    block("python", 'def f(a):\n    return a / 0\n\nprint("before")\nf(1)'),
    "JavaScript error:",
    "",
    block("javascript", 'const a = 1\nfunction g() {\n  throw new Error("boom")\n}\ng()'),
    "Ruby error:",
    "",
    block("ruby", 'puts "start"\nx = nil\nx.length'),
    "Bash error:",
    "",
    block("bash", 'echo start\nnot_a_command_here\necho end'),
    "C compile error:",
    "",
    block("c", '#include <stdio.h>\nint main(void) {\n  int x = 1\n  printf("%d\\n", x);\n}'),
    "Fast output:",
    "",
    block("python", 'import sys\nfor i in range(200000):\n    sys.stdout.write(f"{i}\\n")'),
    "TypeScript error:",
    "",
    block("typescript", 'const n: number = 1\nfunction h(): void {\n  throw new Error("ts boom")\n}\nh()'),
    "End.",
    "",
]))

note("Node.md", "\n".join([
    "# Node notebook",
    "",
    block("javascript", 'const obj = { a: 1, nested: { b: [1, 2, 3] } }\nconsole.log("start")\nobj'),
    "",
    block("javascript", 'function boom() {\n  throw new Error("deep")\n}\nconsole.log("before")\nboom()'),
    "",
    block("javascript", 'console.error("to stderr")\nconsole.log("to stdout")'),
    "End.",
    "",
]))

figures = [
    ("chart", "x: 1..64\nn\nn log n\nn^2"),
    ("tree", "bst: 50 30 70 20 40 60 80\ntraverse: inorder"),
    ("graph", "a -> b: 4\na -> c: 2\nc -> b: 1\nb -> d: 5\nc -> d: 8"),
    ("memory", "globals:\n  x -> p1\npairs: 1 2 3"),
    ("hash", "buckets: 7\nkeys: 12 44 13 88 23 94 11"),
    ("bitfield", "s:1 sign\nbexp:8 biased exponent\nm:23 significand"),
    ("grammar", 'stmt ::= "if" expr "then" stmt [ "else" stmt ]'),
    ("algo", "title: Bubble sort\narray: 5 3 8 1 9\nspeed: 500\n---\nnote Walk the pairs\ncompare 0 1\nswap 0 1\ncompare 1 2\nmark 4 sorted"),
    ("list", "head: 1 2 3"),
    ("mermaid", "flowchart TD\n  A[Start] --> B[Parse]\n  B --> C[Run]"),
    ("svg", '<svg viewBox="0 0 200 100">\n  <circle cx="100" cy="50" r="40" fill="none"\n    stroke="currentColor" stroke-width="2" />\n</svg>'),
]
parts = ["# Figures", ""]
for lang, src in figures:
    parts += [f"The {lang} figure:", "", block(lang, src)]
parts += ["A broken chart:", "", block("chart", "x: 1..64\nn^^2 +"), "A broken tree:", "", block("tree", "bst: 50 thirty"), "End.", ""]
note("Figures.md", "\n".join(parts))

note("Java.md", "\n".join([
    "# Java objects",
    "",
    block("java", 'class Node {\n  int v;\n  Node next;\n  Node(int v) { this.v = v; }\n}'),
    "",
    block("java", 'Node a = new Node(1);\nNode b = new Node(2);\na.next = b;\nNode c = a;\nSystem.out.println("made");'),
    "End.",
    "",
]))

many = ["# Many blocks", ""]
for i in range(70):
    many += [block("python", f'print("block {i}")'), ""]
note("Many.md", "\n".join(many))

note("Split.md", "\n".join([
    "# Split",
    "",
    "First:",
    "",
    block("python", 'print("first output")'),
    "Second:",
    "",
    block("python", 'print("second output")'),
    "End.",
    "",
]))

note("Edit.md", "\n".join([
    "# Edit",
    "",
    "One:",
    "",
    block("python", 'print("one")'),
    "Two:",
    "",
    block("python", 'print("two")'),
    "Three:",
    "",
    block("python", 'print("three")'),
    "End.",
    "",
]))

note("Export.md", "\n".join([
    "# Export me",
    "",
    "Code that ran:",
    "",
    block("python", 'print("exported output")'),
    "A chart:",
    "",
    block("chart", "x: 1..16\nn\nn^2"),
    "A mermaid:",
    "",
    block("mermaid", "flowchart LR\n  A --> B"),
    "A tree:",
    "",
    block("tree", "bst: 5 3 8"),
    "End.",
    "",
]))

note("Input.md", "\n".join([
    "# Input",
    "",
    block("python", 'name = input("Name? ")\nprint("hi", name)'),
    "",
]))


# Appended to Snippets: a burst of short lines, C that crashes after printing, Ruby that prints slowly, plt.show().
with open(os.path.join(vault, "Snippets.md"), "a", encoding="utf-8") as fh:
    fh.write("\n".join([
        "",
        "Fifty thousand prints:",
        "",
        block("python", 'for i in range(50000):\n    print(i)'),
        "C that crashes after printing:",
        "",
        block("c", '#include <stdio.h>\nint main(void) {\n  printf("got this far\\n");\n  int *p = 0;\n  *p = 1;\n  return 0;\n}'),
        "Ruby, slowly:",
        "",
        block("ruby", '4.times { |i| puts "tick #{i}"; sleep 1 }'),
        "With show():",
        "",
        block("python", 'import matplotlib.pyplot as plt\nplt.plot([4, 5, 6])\nplt.show()'),
        "",
    ]))

note("Fast.md", "# Fast\n\n" + block("python", 'for i in range(50000):\n    print(i)') + "\nEnd.\n")

note("Streams.md", "# Streams\n\n" + block("python", 'import sys\nprint("to stderr", file=sys.stderr)\nprint("to stdout")') + "\n"
     + block("bash", 'echo "bash err" >&2\necho "bash out"') + "\nEnd.\n")

note("NodeRun.md", "# NodeRun\n\n" + block("javascript", 'var ran = ["one"]') + "\n" + block("javascript", 'throw new Error("stop here")')
     + "\n" + block("javascript", 'ran.push("three")') + "\nCheck:\n\n" + block("javascript", "ran") + "\nEnd.\n")

note("JavaBad.md", "# JavaBad\n\n" + block("java", 'int[] xs = {1, 2, 3};\nString s = null;\nint n = s.length();') + "\nNext:\n\n"
     + block("java", 'int y = undefinedThing + 1;') + "\nEnd.\n")

note("Nested.md", "\n".join([
    "# Nested",
    "",
    "- A step in a list:",
    "",
    "  " + F + "python",
    '  print("in a list")',
    "  " + F,
    "",
    "> [!note] A callout",
    "> " + F + "python",
    '> print("in a callout")',
    "> " + F,
    "",
    "> [!example] A chart in a callout",
    "> " + F + "chart",
    "> x: 1..8",
    "> n^2",
    "> " + F,
    "",
    "A broken mermaid:",
    "",
    block("mermaid", "flowchart TD\n  A -->"),
    "End.",
    "",
]))

note("Links.md", "# Links\n\n" + block("python", "class H:\n    def _repr_html_(self):\n        return '<table><tr><td>row</td></tr></table><a id=\"same\" href=\"data:text/html,replaced\">same frame</a>'\nH()") + "\nEnd.\n")

note("Boxes.md", "# Boxes\n\n" + block("boxes", "a -> o1\nb -> o2\nc -> o1\n\no1 Node:\n  v: 1\n  next -> o2\no2 Node:\n  v: 2\n  next: null") + "\nEnd.\n")

print("vault at", vault)
