/**
 * A clip over the clipper's size cap is told why it was turned away (PROGRESS.md decision 409). The clipper closed
 * the connection as soon as a body passed the cap, before it answered, so the browser saw only a failed request and
 * the bookmarklet said "Stone could not clip this page: Failed to fetch". The clipper now reads the rest without
 * keeping it, and answers with its reason.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startClipper, stopClipper, type ClipperHooks } from '../../src/main/clipper'

const port = 40_000 + Math.floor(Math.random() * 10_000)
const saved: string[] = []
const hooks: ClipperHooks = {
  saveClip: async (clip) => {
    saved.push(clip.title)
    return 'Clippings/Saved.md'
  },
  saveTask: async () => 'Tasks.md'
}

beforeAll(() => startClipper(port, 'scenario-token', hooks))
afterAll(() => stopClipper())

async function clip(html: string): Promise<{ status: number; body: unknown }> {
  const response = await fetch(`http://127.0.0.1:${port}/clip`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Stone-Token': 'scenario-token' },
    body: JSON.stringify({ title: 'Long read', url: 'https://example.com/long', html })
  })
  return { status: response.status, body: await response.json() }
}

describe('a clip over the size cap (decision 409)', () => {
  it('is answered with the reason, and nothing is saved', async () => {
    const answer = await clip('a'.repeat(9 * 1024 * 1024))
    expect(answer).toEqual({ status: 400, body: { ok: false, error: 'That page is too large to clip.' } })
    expect(saved).toEqual([])
  })

  it('leaves the clipper taking the next clip, as before', async () => {
    expect((await clip('<p>Short.</p>')).body).toEqual({ ok: true, relPath: 'Clippings/Saved.md' })
    expect(saved).toEqual(['Long read'])
  })
})
