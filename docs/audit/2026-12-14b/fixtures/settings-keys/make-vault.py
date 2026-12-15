import os, sys, json, shutil
root = sys.argv[1]
if os.path.exists(root):
    shutil.rmtree(root)
def w(rel, text):
    p = os.path.join(root, rel)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, 'w', encoding='utf-8') as f:
        f.write(text)
w('Welcome.md', """# Welcome

Some text with a [[Ideas]] link and a [[Projects/Plan|plan]].

## Tasks

- [ ] Write the report 📅 2026-12-14
- [x] Done thing

## Code

```python
print("hello")
```

A long paragraph to make the note scroll. """ + ("Lorem ipsum dolor sit amet. " * 40) + "\n")
w('Ideas.md', """---
status: Doing
tags: [idea]
---
# Ideas

First idea.
""")
w('Projects/Plan.md', "# Plan\n\n## Risks\n\nNone yet.\n")
w('Projects/Notes.md', "# Notes\n\nPlain.\n")
w('Links.md', "# Links\n\nSee [[Docs/Sample.pdf]] and [[Boards/Main.canvas]].\n")
w('code/script.py', "def main():\n    print('hi')\n\nmain()\n")
w('Boards/Main.canvas', json.dumps({"nodes": [
    {"id": "a", "type": "text", "text": "Hello board", "x": 0, "y": 0, "width": 200, "height": 80},
    {"id": "b", "type": "file", "file": "Ideas.md", "x": 300, "y": 0, "width": 240, "height": 160}],
    "edges": [{"id": "e1", "fromNode": "a", "toNode": "b"}]}, indent=1))
w('Themes/Rose.css', """/*
 * name: Rose
 * author: Audit
 * description: a pink vault theme
 */
:root { --bg: #fff0f3; --text: #4a1020; }
""")
w('Themes/Faint.css', """/* name: Faint */
:root { --text: #bbbbbb; }
""")
w('Snippets/wide.css', ".cm-content { letter-spacing: 0.02em; }\n")
# minimal PDF
pdf = b"""%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj
4 0 obj<</Length 44>>stream
BT /F1 18 Tf 40 100 Td (Hello PDF) Tj ET
endstream endobj
5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj
xref
0 6
0000000000 65535 f 
trailer<</Size 6/Root 1 0 R>>
startxref
0
%%EOF
"""
p = os.path.join(root, 'Docs/Sample.pdf'); os.makedirs(os.path.dirname(p), exist_ok=True)
open(p, 'wb').write(pdf)
# A second vault with its own, unrelated Themes/Rose.css, and a watched folder holding the PDF.
v2 = root.rstrip('/') + '2'
if os.path.exists(v2):
    shutil.rmtree(v2)
os.makedirs(os.path.join(v2, 'Themes'))
open(os.path.join(v2, 'Other.md'), 'w').write('# Other\n\nIn vault two.\n')
open(os.path.join(v2, 'Themes', 'Rose.css'), 'w').write('/* name: Rose */\n:root { --text: #ff0000; }\n')
pdfs = os.path.join(os.path.dirname(root.rstrip('/')), 'pdfs')
os.makedirs(pdfs, exist_ok=True)
open(os.path.join(pdfs, 'Sample.pdf'), 'wb').write(pdf)
print('ok', root, v2, pdfs)
