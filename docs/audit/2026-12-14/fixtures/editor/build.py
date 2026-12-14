import os, sys
v = sys.argv[1]
files = {
"Tables.md": """Above the table.

| Name | Qty | Notes |
| --- | ---: | :---: |
| Apples | 3 | red and green |
| Pears | 12 | `a | b` code |
| Plums | 7 | [[Links\\|alias]] |

Below the table.
""",
"Callouts.md": """Callouts of every kind.

> [!note]
> A plain note.

> [!tip]- Folded tip
> Hidden until opened.

> [!warning]+ Open warning
> Shown, can fold.

> [!my-custom-type] Custom with hyphen
> Body of the custom one.

> [!faq]
> Question body.

> [!bug] **Bold** title
> Bug body.

> [!example]
> Nested:
> > [!quote]
> > Inner quote callout.
""",
"Tasks.md": """Tasks in Obsidian Tasks syntax.

- [ ] Overdue task 📅 2026-12-01
- [ ] Due today 📅 2026-12-14
- [ ] Due later 📅 2026-12-30
- [ ] Scheduled ⏳ 2026-12-20
- [ ] Start day 🛫 2026-12-15
- [ ] Weekly on Monday 🔁 every week on Monday 📅 2026-12-16
- [ ] Daily when done 🔁 every day when done 📅 2026-12-10
- [ ] Monthly last 🔁 every month on the last 📅 2026-12-31
- [ ] Highest ⏫ priority
- [ ] High 🔼 priority
- [ ] Low 🔽 priority
- [ ] Lowest ⏬ priority
- [ ] Urgent 🔺 priority
- [-] Cancelled overdue 📅 2026-11-01 ❌ 2026-11-02
- [x] Done task ✅ 2026-12-13
- [/] In progress
- [ ] Created ➕ 2026-12-01 and done later
""",
"Links.md": """# Links

A wikilink [[Target]] and an alias [[Target|the target]].
A heading link [[Target#Second section]] and a block [[Target#^blk1]].
A markdown link [the target](Target.md) and with spaces [spaced](<Note with spaces.md>).
A heading markdown link [sec](Target.md#second-section).
An address <https://example.com/path> and a bare one https://example.org.
A missing note [[Nowhere]].
An embed:

![[Target#Second section]]

Same note link [[#Links]].
""",
"Target.md": """# Target

Intro paragraph of target.

## First section

First words.

## Second section

Second words here. ^blk1

### Deeper

Deep words.
""",
"Note with spaces.md": """Spaced note body.
""",
"Comments.md": """Visible start %%hidden aside%% visible end.

%%
A block comment
spanning lines
%%

Before <!-- an html comment --> after.

<!--
multi line
html comment
-->

Last line.
""",
"Headings.md": """# Headings

Intro.

Setext one
==========

Setext two
----------

## ATX two ##

### ATX three

#### Four
##### Five
###### Six

Body.
""",
"Math.md": """Inline $x^2 + y^2 = z^2$ math and $$display$$ inline.

$$
\\int_0^1 x\\,dx = \\frac{1}{2}
$$

Price $5 and $10 should not be math.

Inline code `let x = 1` and ``code with ` tick``.
""",
"Footnotes.md": """A claim with a footnote[^1] and another[^note].
An inline one^[inline footnote text] here.

[^1]: The first footnote.
[^note]: The named footnote.
""",
"Words.md": """One two three.

%% four five %%

```python
print("six seven")
```

`eight` nine.

中文字符 日本語

1,000 and 3.14 and 2026-12-14.
""",
"Plain.md": """First line.
Second line.
""",
}
for name, text in files.items():
    p = os.path.join(v, name)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, "w") as f:
        f.write(text)

more = {
"Table3.md": "Start.\n\nName | Qty\n--- | ---\nApples | 3\nPears | 12\n\nMiddle.\n\n> [!note] Table in a callout\n> | Col | Val |\n> | --- | --- |\n> | x | 1 |\n\nEnd.\n",
"T4.md": "Start.\n\n| Name | Qty |\n| --- | --- |\n| Apples | 3 |\n| Pears | 12 |\n\nEnd.\n",
"Close.md": "Start.\n\n| Name | Qty |\n| --- | --- |\n| Apples | 3 |\n\nEnd.\n",
"Nested.md": "- Shopping list\n\n  | Item | Qty |\n  | --- | --- |\n  | Milk | 1 |\n\n- Next item\n",
"Overdue.md": "Overdue compare.\n\n- [ ] Stone overdue @2026-12-01\n- [ ] Tasks overdue 📅 2026-12-01\n- [ ] Stone priority !high\n- [ ] Tasks priority ⏫\n- [ ] Stone scheduled ~2026-12-20\n- [ ] Stone repeat &weekly @2026-12-16\n",
"Words3.md": "Alpha beta. ^block-one\n\n> [!warning]\n> Gamma.\n\n#tag/sub\n",
"Readme.md": "Readme\n======\n\nIntro.\n\nUsage\n-----\n\nRun it.\n",
"Toc2.md": "```toc\n```\n\n## One %%aside%%\n\n## Two <!-- c -->\n\n## Three [link](https://x.org)\n\n## Four ==hl== ~~st~~\n\n## Five [^1]\n\nSetext six\n----------\n\n[^1]: n\n",
"Html.md": "A <u>under</u> <sup>up</sup> <kbd>Ctrl</kbd> <mark>marked</mark> line<br>break ==hl== ~~st~~.\n\n| a | b |\n| --- | --- |\n| one<br>two | x |\n\nEnd.\n",
"Table2.md": "Start.\n\n| Key | Value |\n| --- | --- |\n| a | `code` and **bold** |\n| b | $x^2$ math |\n| c | <br> html |\n\nEnd.\n",
}
types = "note abstract summary tldr info todo tip hint important success check done question help faq warning caution attention failure fail missing danger error bug example quote cite my-tip".split()
more["Callouts2.md"] = "Kinds.\n\n" + "\n".join(f"> [!{t}]\n> body {t}\n" for t in types)
for name, text in more.items():
    with open(os.path.join(v, name), "w") as f:
        f.write(text)

last = {
"Setext Title.md": "Setext Title\n============\n\nBody of setext titled note.\n",
"Front Title.md": "---\ntags: [a]\n---\n# Front Title ##\n\nBody.\n",
"Toc.md": "# Toc\n\n```toc\n```\n\n## Alpha `code` **bold**\n\nText.\n\n## Beta [[Target|linked]]\n\n### Gamma $x^2$\n\n```python\n# not a heading\n```\n\n<!-- ## Hidden heading -->\n\n%% ## Aside heading %%\n\n## Delta ^blk\n",
"Words2.md": "don't well-known\n[the target](Target.md)\n[[Target|the alias]]\n<https://example.com/a/b>\n**bold** _it_\n- [ ] task word 📅 2026-12-30\n| a | b |\n| --- | --- |\n| c | d |\n\n$x + y$\n\n> [!note] Title words\n> body\n\nFootnote[^1].\n\n[^1]: Note text.\n",
}
for name, text in last.items():
    with open(os.path.join(v, name), "w") as f:
        f.write(text)

with open(os.path.join(v, "Toc3.md"), "w") as f:
    f.write("```toc\n```\n\n## snake_case_name\n\n%%\n## Parked in an aside\n%%\n\n<!--\n## Parked in a comment\n-->\n\n## Use `a*b`\n")
