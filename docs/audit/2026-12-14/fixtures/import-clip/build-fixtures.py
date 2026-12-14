"""Builds every fixture of the import and clip audit under <audit>/fixtures, and the target vault.

python3 -I build-fixtures.py <audit>            (add --large for the 160 MB Evernote export)
"""
import base64, hashlib, os, struct, sys, zlib

A = sys.argv[1]
F = os.path.join(A, 'fixtures')
H = {n: str(n) * 32 for n in range(1, 8)}


def png(seed, w=10, h=10):
    raw = b''.join(b'\x00' + bytes(((x * 7 + y * 13 + seed) % 256) for x in range(w * 3)) for y in range(h))
    def chunk(t, d):
        return struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0))
            + chunk(b'IDAT', zlib.compress(raw, 0)) + chunk(b'IEND', b''))


def w(path, data):
    path = os.path.join(F, path)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'wb' if isinstance(data, bytes) else 'w') as f:
        f.write(data)


# The vault imported into: its own Projects/Website.md and Ideas.md.
os.makedirs(os.path.join(A, 'vault', 'Attachments'), exist_ok=True)
os.makedirs(os.path.join(A, 'vault', 'Projects'), exist_ok=True)
with open(os.path.join(A, 'vault', 'Projects', 'Website.md'), 'w') as f:
    f.write('# Website (vault own)\n')
with open(os.path.join(A, 'vault', 'Ideas.md'), 'w') as f:
    f.write('Vault own ideas\n')

# ---------------------------------------------------------------- an Obsidian vault (Markdown import)
w('obsidian/Home.md', '''---
aliases: [Start]
---
# Home

Wikilinks: [[Ideas]], [[Projects/Website]], [[Archive/Website]], [[Q&A: setup]], [[C# notes]].
Markdown links: [ideas](Ideas.md), [website](Projects/Website.md), [setup](Q%26A%3A%20setup.md), [todo list](todo.txt).
Embeds: ![[diagram.png]] and ![photo](attachments/photo%20one.png)
A board: [[Plan.canvas]]
''')
w('obsidian/Ideas.md', '# Ideas\n\n## Section one\n\nA thought ^block1\n')
w('obsidian/Projects/Website.md', '# Website (imported, Projects)\n')
w('obsidian/Archive/Website.md', '# Website (imported, Archive)\n')
w('obsidian/Daily/2024-01-02.md', '''# 2024-01-02

Absolute in vault: [site](Projects/Website.md)
Relative: [site](../Projects/Website.md)
Picture relative: ![p](../attachments/photo%20one.png)
''')
w('obsidian/Q&A: setup.md', '# Q&A: setup\n')
w('obsidian/C# notes.md', '# C# notes\n')
w('obsidian/todo.txt', 'buy milk\n# not a heading, a shell comment\n')
w('obsidian/todo.md', '- [ ] the markdown todo\n')
w('obsidian/Plan.canvas', '{"nodes":[{"id":"a","type":"file","file":"Projects/Website.md","x":0,"y":0,"width":400,"height":300}],"edges":[]}')
w('obsidian/.obsidian/app.json', '{}')
w('obsidian/attachments/diagram.png', png(1))
w('obsidian/attachments/photo one.png', png(2))

# Picture links in the three forms CommonMark allows, from a folder not named like the vault's attachments folder.
w('obsidian-parens/img/Screenshot (2).png', png(3))
w('obsidian-parens/img/Screenshot 3.png', png(3))
w('obsidian-parens/Shots.md', '# Shots\n\n![](img/Screenshot%20(2).png)\n![](img/Screenshot%203.png)\n')
w('obsidian-assets/assets/angle two.png', png(4))
w('obsidian-assets/assets/titled2.png', png(4))
w('obsidian-assets/Pictures2.md', '# Pictures\n\n![](<assets/angle two.png>)\n\n![chart](assets/titled2.png "The chart")\n')

# A table holding a link by path.
w('obsidian-table/Projects/Website.md', '# Website\n')
w('obsidian-table/Index.md', '# Index\n\n| Project | State |\n| --- | --- |\n| [[Projects/Website]] | live |\n')

# A note whose code block shows a data: picture.
w('md-code-data/Embedding.md', '# Embedding a picture in markdown\n\nWrite it like this:\n\n```markdown\n![logo](data:image/png;base64,'
  + base64.b64encode(bytes(range(256)) * 8).decode() + ')\n```\n')

# Five notes and two PDFs that can't be read, beside one that can.
for i in range(1, 6):
    w(f'unreadable/Locked {i}.md', f'note {i}\n')
for i in (1, 2):
    w(f'unreadable/scan {i}.pdf', 'x\n')
w('unreadable/Fine.md', 'fine\n')
for name in os.listdir(os.path.join(F, 'unreadable')):
    if name != 'Fine.md':
        os.chmod(os.path.join(F, 'unreadable', name), 0)

# A vault holding a symbolic link to a folder and one to a note.
w('shared-src/Shared note.md', '# Shared note\n')
w('shared-src/Linked file.md', '# Linked file\n')
w('obsidian2/Own.md', '# Own note\n\n[[Shared note]] [[Linked file]]\n')
for link, to in (('Shared', 'shared-src'), ('Linked file.md', 'shared-src/Linked file.md')):
    at = os.path.join(F, 'obsidian2', link)
    if not os.path.lexists(at):
        os.symlink(os.path.join(F, to), at)

# ---------------------------------------------------------------- saved HTML pages (Markdown import)
w('html-folder/Article.html', '''<!DOCTYPE html><html><head><meta charset="utf-8"><title>Article</title><link rel="stylesheet" href="Article_files/style.css"><script src="Article_files/app.js"></script></head>
<body><article><h1>The article</h1><p>Some text.</p><img src="Article_files/photo.png" alt="photo"></article>
<iframe src="Article_files/ad-frame.html"></iframe></body></html>''')
w('html-folder/Article_files/style.css', 'body{color:red}')
w('html-folder/Article_files/app.js', 'console.log(1)')
w('html-folder/Article_files/photo.png', png(9))
w('html-folder/Article_files/ad-frame.html', '<html><body><p>Buy now! Advert.</p></body></html>')
w('html-folder/Legacy.html', '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Strict//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-strict.dtd">\n<html xmlns="http://www.w3.org/1999/xhtml"><head><title>Legacy</title></head><body><p>Legacy XHTML page.</p></body></html>')
w('html-folder/Latin.html', '<html><head><meta http-equiv="Content-Type" content="text/html; charset=windows-1252"></head><body><p>Café crème – naïve résumé</p></body></html>'.encode('cp1252'))
w('html-folder/Windows note.txt', '﻿Meeting notes — café\r\nSecond line\r\n'.encode('utf-16-le'))
w('html-site/index.html', '<html><body><h1>Index</h1><p>See <a href="guide/install.html">the install guide</a> and <a href="about.html#team">the team</a>.</p></body></html>')
w('html-site/about.html', '<html><body><h1>About</h1><h2 id="team">Team</h2><p>Us.</p></body></html>')
w('html-site/guide/install.html', '<html><body><h1>Install</h1><p>Back to <a href="../index.html">index</a>.</p></body></html>')

# ---------------------------------------------------------------- Notion, markdown export
h1, h2, h3, h4, h5, h6, h7 = (H[n] for n in range(1, 8))
w(f'notion-md/Home {h1}.md', f'''# Home

Goal: plan the year

[Budget (2024)](Budget%20(2024)%20{h2}.md)
[Tasks](Home%20{h1}/Tasks%20{h3}.csv)
[Fix bug](Home%20{h1}/Tasks%20{h3}/Fix%20bug%20{h4}.md)
[.NET migration](.NET%20migration%20{h6}.md)
''')
w(f'notion-md/Home {h1}/Tasks {h3}.csv', 'Name,Status,Due\nFix bug,Done,"December 1, 2026 14:00"\nWrite docs,In progress,"Dec 4, 2026"\n')
w(f'notion-md/Home {h1}/Tasks {h3}/Fix bug {h4}.md', '# Fix bug\n\nStatus: Done\nDue: December 1, 2026 14:00\nDone?: Yes\nAssignee: Ann Lee\nTags: Big idea, Work\n\nThe body of the bug.\n')
w(f'notion-md/Home {h1}/Tasks {h3}/Write docs {h5}.md', '# Write docs\n\nStatus: In progress\nEstimate (h): 3\nDue: Dec 4, 2026\nOwner: Ann\n\nBody of write docs.\n')
w(f'notion-md/Budget (2024) {h2}.md', f'# Budget (2024)\n\n<aside>\n💡 Numbers are draft.\n</aside>\n\n![](Budget%20(2024)%20{h2}/chart.png)\n\n[Back home](Home%20{h1}.md)\n')
w(f'notion-md/Budget (2024) {h2}/chart.png', png(5))
w(f'notion-md/.NET migration {h6}.md', '# .NET migration\n\nMove the services to .NET 8.\n')

# Two pages called "Meeting notes", each with a subpage "Agenda".
a, b, x, y = 'a' * 32, 'b' * 32, 'c' * 32, 'd' * 32
w(f'notion-same/Meeting notes {a}.md', f'# Meeting notes\n\nMonday standup.\n\n[Agenda](Meeting%20notes%20{a}/Agenda%20{x}.md)\n')
w(f'notion-same/Meeting notes {b}.md', f'# Meeting notes\n\nFriday review.\n\n[Agenda](Meeting%20notes%20{b}/Agenda%20{y}.md)\n')
w(f'notion-same/Meeting notes {a}/Agenda {x}.md', '# Agenda\n\nMonday agenda.\n')
w(f'notion-same/Meeting notes {b}/Agenda {y}.md', '# Agenda\n\nFriday agenda.\n')

# ---------------------------------------------------------------- Notion, HTML export
ICON = '<span class="icon property-icon"><svg viewBox="0 0 16 16"><path d="M1 1h14v14H1z"></path></svg></span>'


def page(title, props, body, icon=''):
    rows = ''.join(f'<tr class="property-row property-row-{k}"><th>{ICON}{n}</th><td>{v}</td></tr>' for k, n, v in props)
    table = f'<table class="properties"><tbody>{rows}</tbody></table>' if props else ''
    head = f'<div class="page-header-icon undefined"><span class="icon">{icon}</span></div>' if icon else ''
    return (f'<html><head><meta http-equiv="Content-Type" content="text/html; charset=utf-8"/><title>{title}</title>'
            f'<style>html {{ -webkit-print-color-adjust: exact; }}</style></head><body><article id="a1" class="page sans">'
            f'<header>{head}<h1 class="page-title">{title}</h1><p class="page-description"></p>{table}</header>'
            f'<div class="page-body">{body}</div></article></body></html>')


w(f'notion-html/Home {h1}.html', page('Home', [], f'''<p class="">Start here.</p>
<figure class="link-to-page"><a href="Budget%20(2024)%20{h2}.html"><span class="icon">📄</span>Budget (2024)</a></figure>
<figure class="link-to-page"><a href="Home%20{h1}/Tasks%20{h3}/Fix%20bug%20{h4}.html"><span class="icon">📄</span>Fix bug</a></figure>
<details open=""><summary style="font-weight:600;font-size:1.5em">Toggle heading</summary><div class="indented"><p>Inside the toggle.</p></div></details>''', icon='🏠'))
w(f'notion-html/Home {h1}/Tasks {h3}.csv', 'Name,Status\nFix bug,Done\n')
w(f'notion-html/Home {h1}/Tasks {h3}/Fix bug {h4}.html', page('Fix bug', [
    ('status', 'Status', '<span class="status-value select-value-color-green"><div class="status-dot"></div>Done</span>'),
    ('number', '# Guests', '4'),
    ('relation', 'Project', f'<a href="../../Budget%20(2024)%20{h2}.html"><img class="icon" src="https://www.notion.so/icons/document_gray.svg"/>Budget (2024)</a>'),
    ('date', 'Due', '<time>@December 1, 2026 14:00</time>'),
    ('url', 'Link', '<a href="https://example.com/spec" class="url-value">https://example.com/spec</a>'),
    ('multi_select', 'Tags', '<span class="selected-value select-value-color-blue">Big idea</span><span class="selected-value">Work</span>'),
    ('checkbox', 'Done', '<div class="checkbox checkbox-on"></div>'),
], '<p>The body of the bug.</p>'))
w(f'notion-html/Budget (2024) {h2}.html', page('Budget (2024)', [], f'''<figure class="image"><a href="Budget%20(2024)%20{h2}/chart.png"><img style="width:240px" src="Budget%20(2024)%20{h2}/chart.png"/></a></figure>
<figure class="block-color-gray_background callout" style="white-space:pre-wrap;display:flex" id="c1"><div style="font-size:1.5em"><span class="icon">💡</span></div><div style="width:100%"><p>Numbers are draft.</p><table class="simple-table"><tbody><tr><td>Q1</td><td>10</td></tr><tr><td>Q2</td><td>20</td></tr></tbody></table></div></figure>
<p><a href="Home%20{h1}.html">Back home</a></p>'''))
w(f'notion-html/Budget (2024) {h2}/chart.png', png(6))

# A database page with a "% Complete" rollup.
w(f'notion-html2/Home {h1}.html', page('Home', [], '<p>Home</p>'))
w(f'notion-html2/Other {h3}.html', page('Other', [], '<p>Other</p>'))
w(f'notion-html2/Home {h1}/Tasks {h3}.csv', 'Name,Status\nShip it,In progress\n')
w(f'notion-html2/Home {h1}/Tasks {h3}/Ship it {h7}.html', page('Ship it', [
    ('status', 'Status', '<span class="status-value">In progress</span>'),
    ('rollup', '% Complete', '50%'),
    ('date', 'Due', '<time>@December 3, 2026</time>')], '<p>Ship body.</p>'))

# A page holding a database as an inline table.
rows = ''.join(f'<tr><td class="cell-title"><a href="Projects%20{h1}/Tasks%20{h3}/{n.replace(" ", "%20")}%20{h}.html">{n}</a></td><td><span class="status-value">{s}</span></td></tr>'
               for n, h, s in (('Fix bug', h4, 'Done'), ('Write docs', h5, 'Open')))
w(f'notion-db-html/Projects {h1}.html', page('Projects', [], f'<div class="collection-content"><h4 class="collection-title">Tasks</h4><table class="collection-content"><thead><tr><th>Name</th><th>Status</th></tr></thead><tbody>{rows}</tbody></table></div>'))
w(f'notion-db-html/Other {h5}.html', page('Other', [], '<p>x</p>'))
w(f'notion-db-html/Projects {h1}/Tasks {h3}.csv', 'Name,Status\nFix bug,Done\nWrite docs,Open\n')
for n, h in (('Fix bug', h4), ('Write docs', h5)):
    w(f'notion-db-html/Projects {h1}/Tasks {h3}/{n} {h}.html', page(n, [], f'<p>{n} body</p>'))

# ---------------------------------------------------------------- Evernote
def resource(data, mime, name=None):
    attrs = f'<resource-attributes><file-name>{name}</file-name></resource-attributes>' if name else '<resource-attributes></resource-attributes>'
    return f'<resource><data encoding="base64">{base64.b64encode(data).decode()}</data><mime>{mime}</mime>{attrs}</resource>', hashlib.md5(data).hexdigest()


def note(title, content, resources='', attrs='', tasks=''):
    # As every Evernote export writes a note's content: an XML declaration and a doctype inside the CDATA.
    return (f'<note><title>{title}</title><created>20260110T120000Z</created><updated>20260111T120000Z</updated>'
            f'<note-attributes>{attrs}</note-attributes><content><![CDATA[<?xml version="1.0" encoding="UTF-8" standalone="no"?>\n'
            f'<!DOCTYPE en-note SYSTEM "http://xml.evernote.com/pub/enml2.dtd">\n<en-note>{content}</en-note>]]></content>{resources}{tasks}</note>')


def enex(name, notes):
    w(f'evernote/{name}', '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE en-export SYSTEM "http://xml.evernote.com/pub/evernote-export4.dtd">\n'
      '<en-export export-date="20260112T120000Z" application="Evernote" version="10.0">\n' + '\n'.join(notes) + '\n</en-export>\n')


r1, m1 = resource(b'\x00\x00\x00\x20ftypM4A ' + bytes(range(256)) * 4, 'audio/x-m4a')
r2, m2 = resource(b'PK\x03\x04' + bytes(range(200)), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')
enex('export.enex', [
    note('Voice memo', f'<div>Recorded at the meeting:</div><div><en-media type="audio/x-m4a" hash="{m1}"/></div><div>And the brief:</div>'
         f'<div><en-media type="application/vnd.openxmlformats-officedocument.wordprocessingml.document" hash="{m2}"/></div>', r1 + r2),
    note('.NET notes', '<div>Upgrade to .NET 8 before March.</div>'),
    note('Indented', '<div>First line.</div><div>&nbsp;&nbsp;&nbsp;&nbsp;Indented with Tab, <b>bold</b> here.</div><div>Last line.</div>'),
    note('Code', '<div style="box-sizing: border-box; padding: 8px; font-family: Monaco, Menlo, monospace;-en-codeblock:true;"><div>def f():</div><div>&nbsp;&nbsp;&nbsp;&nbsp;return 1</div></div><div>after</div>'),
    note('Q1/Q2 plan: draft', '<div>See <a href="evernote:///view/1/s1/abc/abc/">Voice memo</a>.</div>'),
])

if '--large' in sys.argv:
    with open(os.path.join(F, 'evernote', 'large.enex'), 'w') as out:
        out.write('<?xml version="1.0" encoding="UTF-8"?>\n<en-export>\n')
        for i in range(300):
            data = os.urandom(400_000)
            out.write(note(f'Scan {i:03d}', f'<div>Scan number {i}</div><en-media type="image/jpeg" hash="{hashlib.md5(data).hexdigest()}"/>',
                           f'<resource><data encoding="base64">{base64.encodebytes(data).decode()}</data><mime>image/jpeg</mime>'
                           f'<resource-attributes><file-name>scan-{i}.jpg</file-name></resource-attributes></resource>') + '\n')
        out.write('</en-export>\n')

# ---------------------------------------------------------------- pages for the clipper
C = 'clips'
w(f'{C}/nbsp-indent2.html', '<p>First paragraph.</p>\n<p>&nbsp;&nbsp;&nbsp;&nbsp;Indented with the Tab key, holding <b>bold</b> and <a href="/x">a link</a>.</p>\n<p>Last paragraph.</p>\n')
w(f'{C}/bold-punct.html', '<p>Read the guide<b>(important)</b>first.</p>\n<p>中文<b>「重要」</b>中文</p>\n<p>Price<b>$5</b>today.</p>\n')
w(f'{C}/table-in-list.html', '<ol><li>Install the tools:<table><tr><th>Tool</th><th>Version</th></tr><tr><td>node</td><td>22</td></tr></table></li><li>Run the build.</li></ol>\n')
w(f'{C}/table-in-quote.html', '<blockquote><p>The figures, as quoted:</p><table><tr><th>Year</th><th>Sales</th></tr><tr><td>2025</td><td>10</td></tr></table><p>End of quote.</p></blockquote>\n'
  '<p>After the quote.</p>\n<div class="markdown-alert markdown-alert-note"><p class="markdown-alert-title">Note</p><p>Supported versions:</p>'
  '<table><tr><th>OS</th><th>Min</th></tr><tr><td>macOS</td><td>13</td></tr></table></div>\n')
pa, pb, pc = (base64.b64encode(png(s, 40, 40)).decode() for s in (1, 2, 3))
wrapped = '\n'.join(pa[i:i + 76] for i in range(0, len(pa), 76))
w(f'{C}/data-pictures.html', f'<p>Wrapped at 76 columns:</p><img alt="wrapped" src="data:image/png;base64,{wrapped}">\n'
  f'<p>With a charset:</p><img alt="charset" src="data:image/png;charset=utf-8;base64,{pb}">\n'
  f'<p>Brackets in its description:</p><img alt="Figure [1] sales" src="data:image/png;base64,{pc}">\n')
w(f'{C}/wikipedia.html', '''<div class="mw-parser-output"><p><b>Stone</b> is a rock.</p>
<div class="mw-heading mw-heading2"><h2 id="History">History</h2><span class="mw-editsection"><span class="mw-editsection-bracket">[</span><a href="/w/index.php?title=Stone&amp;action=edit&amp;section=1" title="Edit section: History"><span>edit</span></a><span class="mw-editsection-bracket">]</span></span></div>
<p>Old.</p></div>
''')
w(f'{C}/acdc.html', '<p>Band page.</p>\n')
print('fixtures in', F)
