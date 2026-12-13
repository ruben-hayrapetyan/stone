/**
 * A picture replaced on disk is shown anew, in a note and on a canvas (PROGRESS.md decision 460). The page keeps a
 * picture it has loaded, by its address, for as long as it runs, so one saved over under the same name showed the old
 * picture until Stone was started again, even in a note opened afresh.
 */
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { afterAll, beforeAll, describe, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const picture = path.join(vault, 'pic.png')

/** A plain picture of one colour, `width` by `height`. */
function png(width: number, height: number): Buffer {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    return c >>> 0
  })
  const crc = (bytes: Buffer): number => {
    let c = 0xffffffff
    for (const byte of bytes) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8)
    return (c ^ 0xffffffff) >>> 0
  }
  const chunk = (type: string, data: Buffer): Buffer => {
    const typed = Buffer.concat([Buffer.from(type), data])
    const length = Buffer.alloc(4)
    length.writeUInt32BE(data.length)
    const sum = Buffer.alloc(4)
    sum.writeUInt32BE(crc(typed))
    return Buffer.concat([length, typed, sum])
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header.set([8, 2, 0, 0, 0], 8)
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(width * 3, 0x80)])
  const pixels = zlib.deflateSync(Buffer.concat(Array.from({ length: height }, () => row)))
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  return Buffer.concat([signature, chunk('IHDR', header), chunk('IDAT', pixels), chunk('IEND', Buffer.alloc(0))])
}

beforeAll(() => {
  const card = { id: 'pic', type: 'file', file: 'pic.png', x: 0, y: 0, width: 300, height: 200 }
  writeVault(vault, {
    'Pictured.md': '# Pictured\n\n![[pic.png]]\n\nAfter the picture.\n',
    'Escaped.md': '# Escaped\n\n![a picture](my%20pic.png)\n\nAfter the picture.\n',
    'Board.canvas': JSON.stringify({ nodes: [card], edges: [] })
  })
  fs.writeFileSync(picture, png(40, 20))
  fs.writeFileSync(path.join(vault, 'my pic.png'), png(40, 20))
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const widthIn = (where: string) => (): number =>
  ok(dir, 'eval', `document.querySelector('${where} img')?.naturalWidth ?? 0`).value as number

describe('a picture replaced on disk (decision 460)', () => {
  it('is shown anew in an open note', async () => {
    ok(dir, 'call', 'openNote', '"Pictured.md"')
    await until(widthIn('.cm-content'), (width) => width === 40)
    fs.writeFileSync(picture, png(120, 60))
    await until(widthIn('.cm-content'), (width) => width === 120, 8000)
  })

  it('is shown anew in a note that names it with an escaped space', async () => {
    ok(dir, 'call', 'openNote', '"Escaped.md"')
    await until(widthIn('.cm-content'), (width) => width === 40)
    fs.writeFileSync(path.join(vault, 'my pic.png'), png(120, 60))
    await until(widthIn('.cm-content'), (width) => width === 120, 8000)
  })

  it('is shown anew on an open canvas', async () => {
    ok(dir, 'run', 'view-canvas')
    await until(widthIn('.canvasview'), (width) => width === 120)
    fs.writeFileSync(picture, png(40, 20))
    await until(widthIn('.canvasview'), (width) => width === 40, 8000)
  })
})
