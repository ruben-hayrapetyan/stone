#!/bin/sh
# usage: sh fixture.sh DIR -> writes the audit's fixture notes into DIR
V=$1; mkdir -p "$V"
cat > "$V/Python.md" <<'EOF'
# Python

Hello block:

```python
print("hello from python")
x = 41
```

Uses x from above:

```python
print(x + 1)
```

Error block:

```python
print("before error")
def f():
    return undefined_name
f()
```

Long output:

```python
for i in range(3000):
    print(f"line {i}")
```

Slow block:

```python
import time
for i in range(30):
    print("tick", i, flush=True)
    time.sleep(0.5)
```

Input block:

```python
name = input("Your name? ")
age = input("Age? ")
print(f"Hi {name}, {age}")
```

Display block:

```python
import sys
print("exiting with 3")
sys.exit(3)
```

End.
EOF
cat > "$V/Snippets.md" <<'EOF'
---
notebook: false
---
# Snippets

```python
name = input("Your name? ")
print("Hi", name)
```

```python
import sys
data = sys.stdin.read()
print("read", len(data), "chars")
```

```python
import sys
print("to stderr", file=sys.stderr)
print("to stdout")
sys.exit(3)
```

```bash
read -p "Shell name? " n
echo "shell hi $n"
```

```javascript
const rl = require('readline').createInterface({ input: process.stdin })
rl.question('JS name? ', (a) => { console.log('js hi ' + a); rl.close() })
```

```python
import sys, base64
svg = '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"><rect width="80" height="40" fill="teal"/></svg>'
sys.stdout.write("\x1b]5379;stone;image/svg+xml;" + base64.b64encode(svg.encode()).decode() + "\x07")
print("after svg")
```

End of snippets.
EOF
cat > "$V/Shell.md" <<'EOF'
# Shell

```bash
echo "out line"
echo "err line" >&2
exit 2
```

```bash
read -p "Name? " n
echo "hello $n"
```

```bash
cd /tmp && pwd
```

```bash
pwd
```

```sh
echo "plain sh"
```

```zsh
print -P "zsh says hi"
```

```bash
printf '\033[31mred\033[0m normal\n'
printf 'progress 1\rprogress 2\rprogress done\n'
```

```bash
exit 0
```

```bash
echo "after exit"
```
EOF
cat > "$V/Node.md" <<'EOF'
# Node

```javascript
console.log("hello from node")
const y = 5
```

```javascript
console.log(y * 2)
```

```js
throw new Error("boom")
```

```javascript
setTimeout(() => console.log("late"), 500)
console.log("early")
```

```javascript
await new Promise((r) => setTimeout(r, 100))
console.log("after await")
```

```typescript
const n: number = 3
console.log(n * 3)
```

```javascript
while (true) {}
```
EOF
cat > "$V/Compiled.md" <<'EOF'
# Compiled

```c
#include <stdio.h>
int main(void) { printf("hello c\n"); return 0; }
```

```cpp
#include <iostream>
int main() { std::cout << "hello cpp" << std::endl; }
```

```c
#include <stdio.h>
int main(void) { printf("bad c\n") return 0; }
```

```rust
fn main() { println!("hello rust"); }
```

```swift
print("hello swift")
```

```java
public class Hello {
  public static void main(String[] args) { System.out.println("hello java"); }
}
```

```java
int a = 3;
System.out.println(a * 7);
```

```ruby
puts "hello ruby"
```

```perl
print "hello perl\n";
```

```go
package main
func main() {}
```
EOF
cat > "$V/Runaway.md" <<'EOF'
---
notebook: false
---
# Runaway

```python
i = 0
while True:
    print("spam spam spam spam spam spam spam spam", i)
    i += 1
```

```bash
yes | head -c 2000000
```
EOF
cat > "$V/Problems.md" <<'EOF'
---
title: [unclosed
---
# Problems

See [[Python#No such heading]] and [[Missing note]].

- [ ] task @2026-13-45

```c
int main(void) { undeclared_fn(); return "x"; }
```
EOF
cat > "$V/Lsp.md" <<'EOF'
# Lsp

```c
#include <stdio.h>
int add(int a, int b) { return a + b; }
int main(void) {
    int total = add(1, 2);
    printf("%d\n", total);
    return total;
}
```

```c
int main(void){int q=1;   return q+  missing;}
```

```cpp
#include <vector>
int main() { std::vector<int> v; v.push_back(1); return v.size(); }
```

```rust
fn main() { let z = 1; println!("{}", z); }
```
EOF
