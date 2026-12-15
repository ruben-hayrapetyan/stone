"""Builds the tabs-and-windows fixture vault. Usage: python3 -I make-vault.py VAULT_DIR"""
import json
import os
import shutil
import struct
import sys
import zlib

vault = sys.argv[1]
if os.path.exists(vault):
    shutil.rmtree(vault)


def write(rel, text, mode="w"):
    path = os.path.join(vault, rel)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, mode) as f:
        f.write(text)


def long_note(title, n_sections=20):
    lines = [f"# {title}", "", f"The opening line of {title}.", ""]
    for s in range(1, n_sections + 1):
        lines.append(f"## Section {s}")
        lines.append("")
        for p in range(1, 8):
            lines.append(f"{title} section {s} paragraph {p}. Lorem ipsum dolor sit amet, consectetur adipiscing elit.")
            lines.append("")
    return "\n".join(lines) + "\n"


write("Home.md", "# Home\n\nStart here.\n\n- [[Long A]]\n- [[Long B#Section 10]]\n- [[Projects/Alpha/Plan]]\n"
      "- [[Projects/Beta/Plan]]\n- [[Short]]\n- [[spec.pdf]]\n- [[pic.png]]\n- [[Main.canvas]]\n")
write("Short.md", "# Short\n\nA short note.\n\nSee [[Home]].\n")
write("Notes/Long A.md", long_note("Long A"))
write("Notes/Long B.md", long_note("Long B"))
write("Projects/Alpha/Plan.md", "# Plan\n\nAlpha's plan.\n\n## Risks\n\nNone.\n")
write("Projects/Beta/Plan.md", "# Plan\n\nBeta's plan.\n\n## Risks\n\nMany.\n")
write("Projects/Alpha/Meeting.md", "# Meeting\n\nAlpha meeting notes. Back to [[Projects/Alpha/Plan]].\n")
write("Journal/2026-12-14.md", "# Sunday\n\nToday's note.\n")
for i in range(1, 21):
    write(f"Many/Note {i:02d}.md", f"# Note {i:02d}\n\nBody of note {i:02d}.\n")
write("Code/tool.py", "def main():\n    print('hi')\n\n" + "\n".join(f"x{i} = {i}" for i in range(200)) + "\n")


def png(width, height, rgb):
    raw = b"".join(b"\x00" + bytes(rgb) * width for _ in range(height))

    def chunk(kind, data):
        c = struct.pack(">I", len(data)) + kind + data
        return c + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF)

    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b""))


def pdf(pages):
    objs = ["<< /Type /Catalog /Pages 2 0 R >>"]
    kids = " ".join(f"{3 + 2 * i} 0 R" for i in range(pages))
    objs.append(f"<< /Type /Pages /Kids [{kids}] /Count {pages} >>")
    font_id = 3 + 2 * pages
    for i in range(pages):
        content = f"BT /F1 24 Tf 72 700 Td (Page {i + 1} of the spec) Tj ET"
        objs.append(f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents {4 + 2 * i} 0 R "
                    f"/Resources << /Font << /F1 {font_id} 0 R >> >> >>")
        objs.append(f"<< /Length {len(content)} >>\nstream\n{content}\nendstream")
    objs.append("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>")
    out = b"%PDF-1.4\n"
    offsets = []
    for n, body in enumerate(objs, start=1):
        offsets.append(len(out))
        out += f"{n} 0 obj\n{body}\nendobj\n".encode()
    xref = len(out)
    out += f"xref\n0 {len(objs) + 1}\n0000000000 65535 f \n".encode()
    for off in offsets:
        out += f"{off:010d} 00000 n \n".encode()
    out += f"trailer\n<< /Size {len(objs) + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode()
    return out


write("Docs/pic.png", png(320, 200, (200, 60, 60)), "wb")
write("Docs/spec.pdf", pdf(5), "wb")
canvas = {
    "nodes": [
        {"id": "t1", "type": "text", "text": "Board text", "x": 0, "y": 0, "width": 240, "height": 100},
        {"id": "f1", "type": "file", "file": "Short.md", "x": 300, "y": 0, "width": 240, "height": 160},
    ],
    "edges": [],
}
write("Boards/Main.canvas", json.dumps(canvas, indent=2))
print("vault at", vault)
