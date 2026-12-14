// Posts an HTML file to Stone's clipper as the bookmarklet does, and prints the note it wrote.
// node clip.mjs TITLE FILE.html [URL]
import fs from 'node:fs'
import path from 'node:path'
const [title, file, url = 'https://example.com/articles/page'] = process.argv.slice(2)
const vault = process.env.VAULT ?? path.join(path.dirname(new URL(import.meta.url).pathname), 'vault')
const html = fs.readFileSync(file, 'utf8')
const res = await fetch('http://127.0.0.1:48731/clip', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'X-Stone-Token': 'audit-token' },
  body: JSON.stringify({ title, url, base: url, html })
})
const body = await res.json()
if (!body.ok) { console.log('ERROR', JSON.stringify(body)); process.exit(1) }
console.log('=> ' + body.relPath)
console.log(fs.readFileSync(path.join(vault, body.relPath), 'utf8'))
