import { describe, expect, it } from 'vitest'
import { viewBackTo } from '../../src/renderer/src/lib/view-back'

describe('viewBackTo', () => {
  it('goes from the trash to the notes it is laid over', () => {
    expect(viewBackTo('trash', 'views')).toBe('notes')
  })

  it('goes from the boards to the view they were opened from', () => {
    expect(viewBackTo('canvas', 'notes')).toBe('notes')
    expect(viewBackTo('canvas', 'views')).toBe('views')
  })

  it('goes from the boards to the notes when Stone started on them', () => {
    expect(viewBackTo('canvas', null)).toBe('notes')
  })

  it('leaves Back to the tab’s history in the notes and the other views', () => {
    expect(viewBackTo('notes', 'canvas')).toBeNull()
    expect(viewBackTo('views', 'notes')).toBeNull()
  })
})
