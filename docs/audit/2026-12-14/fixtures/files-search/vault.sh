#!/bin/bash
# Builds the files-and-search fixture vault: vault.sh <dir>
set -e
V=$1; python3 -c "import shutil,sys; shutil.rmtree(sys.argv[1], ignore_errors=True)" "$V"; mkdir -p "$V"; cd "$V"
mkdir -p Projects Notes Attachments Archive
cat > Welcome.md <<'EOF'
# Welcome

Links by name: [[Plan]], to a heading [[Plan#Steps]], with words [[Plan|the plan]].
By path: [[Projects/Plan]] and markdown [the plan](Projects/Plan.md) and [steps](Projects/Plan.md#steps).
Embed a part: ![[Plan#Steps]]
Picture: ![[pic.png]] and ![alt](Attachments/pic.png)
Café link [[Café]] and Cyrillic [[Привет]] and [[日本語]].
Tags: #Home #proj/alpha
Mention of Ideas in prose.
EOF
cat > Projects/Plan.md <<'EOF'
---
tags: [proj, work]
related: "[[Ideas]]"
---
# Plan

Intro of the plan.

## Steps

1. First step.
2. Second step.

## Later

Back to [[Welcome]].
EOF
cat > Projects/Ideas.md <<'EOF'
# Ideas

An idea about the catalog. #proj/beta #home
Link up: [[Plan]]
EOF
cat > Notes/home.md <<'EOF'
# home

Lowercase tag #home and nested #Home/garden.
Tea and toast for breakfast.
Tea only for lunch.
EOF
cat > Notes/Search.md <<'EOF'
# Search

The word talo sits inside catalog.
C++ is a language. c++ too.
Two  spaces here  and   three.
Foo foo FOO fooBar barfoo.
café résumé naïve
Line with tea and toast.
EOF
cat > "Café.md" <<'EOF'
# Café

Accented name. Back to [[Welcome]].
EOF
cat > "Привет.md" <<'EOF'
# Привет

Мир. Ссылка на [[Welcome]].
EOF
cat > "日本語.md" <<'EOF'
# 日本語

こんにちは
EOF
cat > Python.md <<'EOF'
---
notebook: true
---
# Python

```python
x = 41
print("hello")
```

```python
print(x + 1)
```

```python
name = input("Name? ")
print("hi", name)
```

```python
import time
for i in range(20):
    print("tick", i, flush=True)
    time.sleep(0.5)
```

```python
raise ValueError("boom")
```

```python
print("after error")
```

```python
print("Values:")
a = input()
print("got", a)
```
EOF
cat > JS.md <<'EOF'
---
notebook: true
---
# JS

```javascript
const y = 2
console.log("y is", y)
```

```javascript
console.log(y * 10)
```

```javascript
const fs = require('fs')
console.log(typeof fs.readFileSync)
```
EOF
cat > Shell.md <<'EOF'
---
notebook: true
---
# Shell

```bash
A=5
echo "A=$A"
```

```bash
read -r line
echo "got: $line"
```

```bash
echo "A still $A"
```

```bash
printf 'one\ntwo\n' | while read -r w; do echo "w=$w"; done
```

```zsh
Z=7
echo "Z=$Z"
```

```zsh
read line
echo "zsh got: $line"
```

```bash
sleep 20; echo slept
```

```bash
for i in 1 2 3; do echo "line $i"; done
cat
```
EOF
cat > Snippets.md <<'EOF'
---
notebook: false
---
# Snippets

```javascript
const os = require('os')
console.log(typeof os.platform())
```

```javascript
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
console.log(typeof require('path').join)
```

```javascript
console.log("no require here", 1 + 1)
```

```bash
read -r a
echo "single got: $a"
```

```javascript
const p = require('path'); undefinedFn(p)
```

```javascript
#!/usr/bin/env node
console.log(require('path').sep)
```

```javascript
import * as require from 'node:path'
console.log(typeof require.join)
```
EOF
python3 - <<'EOF'
import base64
png = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==")
open("Attachments/pic.png","wb").write(png)
open("Notes/Runaway.md","w").write("# Runaway\n\n" + "a"*29 + "\n")
EOF
cat > Archive/Old.md <<'EOF'
# Old

Archived note. See [[Plan#Later]].
EOF
cat > Mixed.md <<'EOF'
---
notebook: true
---
# Mixed

```python
import time
time.sleep(3)
open("order.txt", "a").write("py1\n")
```

```bash
echo sh1 >> order.txt
```

```python
raise RuntimeError("stop here")
```

```bash
echo sh2-after-failure >> order.txt
echo ran
```
EOF
printf '# Pic\n\nRelative: ![p](../Attachments/pic.png)\nFrom root: ![q](Attachments/pic.png)\n' > Notes/Pic.md
mkdir -p Projects/Deep
printf '# Rel\n\nUp: [w](../../Welcome.md) and [i](../Ideas.md) and ![p](../../Attachments/pic.png).\n' > Projects/Deep/Rel.md
python3 -c "
import unicodedata as u
n=u.normalize('NFD','Señor')
open('Notes/'+n+'.md','w').write('# '+n+'\n\nDecomposed '+u.normalize('NFD','niño')+' text.\n')"
G="git -c user.name=audit -c user.email=audit@example.invalid"
git init -q -b main .
git add -A; $G commit -q -m "First commit"
