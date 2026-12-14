"""Builds the canvas-and-views fixture vault. Run: python3 -I make-vault.py <dir>"""
import json
import os
import shutil
import sys

root = sys.argv[1]
if os.path.exists(root):
    shutil.rmtree(root)


def write(rel, text):
    path = os.path.join(root, rel)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', encoding='utf-8') as f:
        f.write(text)


write('Welcome.md', '# Welcome\n\nThe fixture vault for canvases and views.\n')

write('Projects/Alpha.md', '''---
status: Doing
priority: 2
due: 2026-12-20
tags: [project, work]
owner: "[[Anna]]"
topics: [design, research]
done: false
hours: 4
---
# Alpha

Alpha is the first project.

## Part two

The second part of Alpha.

- [ ] Draft the brief @2026-12-01
- [x] Kick off
''')

write('Projects/Beta.md', '''---
status: Todo
priority: 10
due: 2026-11-05
tags: [project]
owner: "[[Bob]]"
topics: [research]
done: true
hours: 6
---
# Beta

Beta comes second.
''')

write('Projects/Gamma.md', '''---
status: Done
priority: 1
due: 2027-01-02
tags: [project, home]
topics: [ops]
done: false
hours: 2
---
# Gamma

Gamma is finished.
''')

write('Projects/Delta.md', '''---
priority: 3
due: 2026-12-20T14:00
tags: [project]
---
# Delta

Delta has no status yet.
''')

write('People/Anna.md', '''---
role: Designer
tags: [person]
---
# Anna

Anna designs things.
''')

write('People/Bob.md', '''---
role: Engineer
tags: [person]
---
# Bob

Bob builds things.
''')

write('Meetings/Kickoff.md', '''---
date: 2026-12-10
attendees: ["[[Anna]]", "[[Bob]]"]
project: "[[Alpha]]"
start: "10:30"
tags: [meeting]
---
# Kickoff

We met about Alpha.
''')

write('Meetings/Review.md', '''---
date: 2026-12-12
attendees: ["[[Anna]]"]
project: "[[Alpha]]"
tags: [meeting]
---
# Review

Alpha review.
''')

write('Work/Plan.md', '# Plan\n\nThe work plan.\n')
write('Home/Plan.md', '# Plan\n\nThe home plan.\n')

write('Journal/2026-12-14.md', '# Monday\n\n- [ ] Call Anna\n')

# A Stone-style board.
main = {
    'nodes': [
        {'id': 't1', 'type': 'text', 'text': '# Goals\n\n**Ship** Alpha\n- one\n- two', 'x': 0, 'y': 0, 'width': 250, 'height': 160},
        {'id': 'f1', 'type': 'file', 'file': 'Projects/Alpha.md', 'x': 340, 'y': 0, 'width': 280, 'height': 160},
        {'id': 'f2', 'type': 'file', 'file': 'Projects/Alpha.md', 'subpath': '#Part two', 'x': 340, 'y': 240, 'width': 280, 'height': 160},
        {'id': 'l1', 'type': 'link', 'url': 'https://example.com/spec', 'x': 0, 'y': 240, 'width': 250, 'height': 80},
    ],
    'edges': [
        {'id': 'e1', 'fromNode': 't1', 'fromSide': 'right', 'toNode': 'f1', 'toSide': 'left', 'label': 'drives'},
    ],
}
write('Boards/Main.canvas', json.dumps(main, indent=2))

# A board as Obsidian writes it: tabs, each node on one line, a group around two cards.
obsidian = '''{
\t"nodes":[
\t\t{"id":"g1","type":"group","x":-400,"y":-300,"width":700,"height":400,"label":"Research"},
\t\t{"id":"a1","type":"text","text":"Inside the group","x":-360,"y":-240,"width":250,"height":60},
\t\t{"id":"a2","type":"file","file":"Projects/Beta.md","x":-60,"y":-240,"width":300,"height":200,"color":"4"},
\t\t{"id":"a3","type":"text","text":"Outside","x":400,"y":200,"width":200,"height":60}
\t],
\t"edges":[
\t\t{"id":"x1","fromNode":"a1","fromSide":"right","toNode":"a2","toSide":"left","label":"feeds"},
\t\t{"id":"x2","fromNode":"a2","fromSide":"bottom","toNode":"a3","toSide":"top","fromEnd":"arrow","toEnd":"arrow"}
\t]
}'''
write('Obsidian.canvas', obsidian)

write('Work/Plan.canvas', json.dumps({'nodes': [{'id': 'w', 'type': 'text', 'text': 'Work board', 'x': 0, 'y': 0, 'width': 250, 'height': 60}], 'edges': []}, indent=2))
write('Home/Plan.canvas', json.dumps({'nodes': [{'id': 'h', 'type': 'text', 'text': 'Home board', 'x': 0, 'y': 0, 'width': 250, 'height': 60}], 'edges': []}, indent=2))

print('ok', root)
