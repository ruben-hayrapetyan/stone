import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { isLostPage, withEvents, type ActionPage, type EventSources } from '../../src/main/control/events'

interface Toast {
  id: number
  message: string
  tone: string
}

/** A window whose page can reload or close while an action runs, as Stone's can. */
function fakePage(toasts: Toast[] = []) {
  let loads = 1
  let closed = false
  let shown = toasts
  const page: ActionPage & { reload(next?: Toast[]): void; close(): void; toast(toast: Toast): void } = {
    isClosed: () => closed,
    loads: () => loads,
    async call<T>(name: string, ...args: unknown[]): Promise<T> {
      if (closed) throw new Error('No window is open')
      if (name === 'lastToastId') return shown.reduce((max, t) => Math.max(max, t.id), 0) as T
      if (name === 'toastsSince') return shown.filter((t) => t.id > (args[0] as number)) as T
      if (name === 'vaultSwitchOver') return undefined as T
      throw new Error(`unexpected call ${name}`)
    },
    settle: async () => undefined,
    waitUntilLoaded: async () => undefined,
    reload(next = []) {
      loads++
      shown = next
    },
    toast(toast) {
      shown = [...shown, toast]
    },
    close() {
      closed = true
    }
  }
  return page
}

/** Make the first call of `verb` meet what `happen` does, as a reload that outlasted the settle would. */
function onFirstCall(page: ReturnType<typeof fakePage>, verb: string, happen: () => void): void {
  const call = page.call
  let first = true
  page.call = (async (name: string, ...args: unknown[]) => {
    if (name === verb && first) {
      first = false
      happen()
    }
    return call(name, ...args)
  }) as ActionPage['call']
}

const onToastRead = (page: ReturnType<typeof fakePage>, happen: () => void): void => onFirstCall(page, 'toastsSince', happen)
const onSwitchWait = (page: ReturnType<typeof fakePage>, happen: () => void): void => onFirstCall(page, 'vaultSwitchOver', happen)

const emptySources = (): EventSources => ({ console: [], dialogs: [], external: [], popups: [] })

describe('withEvents', () => {
  it('reports only the toasts, errors and effects that came after the action started', async () => {
    const page = fakePage([{ id: 1, message: 'old', tone: 'info' }])
    const sources = emptySources()
    sources.console.push({ level: 'error', text: 'before' })
    const result = await withEvents(page, sources, 0, async () => {
      sources.console.push({ level: 'log', text: 'chatter' }, { level: 'error', text: 'after' })
      sources.dialogs.push({ kind: 'showOpenDialog' })
      return { id: 'x' }
    })
    expect(result.id).toBe('x')
    expect(result.events).toMatchObject({ errors: ['after'], dialogs: [{ kind: 'showOpenDialog' }], external: [], popups: [] })
  })

  it('reports new toasts by id', async () => {
    const page = fakePage([{ id: 4, message: 'old', tone: 'info' }])
    const result = await withEvents(page, emptySources(), 0, async () => {
      page.call = (async (name: string, ...args: unknown[]) => {
        const all = [{ id: 4, message: 'old', tone: 'info' }, { id: 5, message: 'Saved', tone: 'success' }]
        return name === 'lastToastId' ? 5 : all.filter((t) => t.id > (args[0] as number))
      }) as ActionPage['call']
    })
    expect(result.events.toasts).toEqual([{ id: 5, message: 'Saved', tone: 'success' }])
    expect(result.events.window).toBeUndefined()
  })

  it('wraps a plain value as { value }', async () => {
    const result = await withEvents(fakePage(), emptySources(), 0, async () => 7)
    expect(result.value).toBe(7)
  })

  it('reports a reload the action caused instead of failing, with every toast of the new page', async () => {
    const page = fakePage([{ id: 9, message: 'old', tone: 'info' }])
    const result = await withEvents(page, emptySources(), 0, async () => {
      page.reload([{ id: 1, message: 'Opened vault', tone: 'success' }])
      throw new Error('Execution context was destroyed.')
    })
    expect(result.events.window).toBe('reloaded')
    expect(result.events.toasts).toEqual([{ id: 1, message: 'Opened vault', tone: 'success' }])
  })

  it('reports a reload that happens while the page settles', async () => {
    const page = fakePage()
    page.settle = async () => {
      page.reload()
      throw new Error('Cannot find context with specified id')
    }
    const result = await withEvents(page, emptySources(), 0, async () => undefined)
    expect(result.events.window).toBe('reloaded')
  })

  it('reports a reload even when nothing failed', async () => {
    const page = fakePage()
    const result = await withEvents(page, emptySources(), 0, async () => page.reload())
    expect(result.events.window).toBe('reloaded')
  })

  it('reports a window the action closed instead of failing, keeping what main saw', async () => {
    const page = fakePage()
    const sources = emptySources()
    const result = await withEvents(page, sources, 0, async () => {
      sources.external.push({ kind: 'openExternal' })
      page.close()
      throw new Error('target closed while handling command')
    })
    expect(result.events).toEqual({ window: 'closed', toasts: [], errors: [], dialogs: [], external: [{ kind: 'openExternal' }], popups: [] })
  })

  it('reports a window that finishes closing while waiting for its page to come back', async () => {
    const page = fakePage()
    page.waitUntilLoaded = async () => page.close()
    const result = await withEvents(page, emptySources(), 0, async () => {
      throw new Error('target closed while handling command')
    })
    expect(result.events.window).toBe('closed')
  })

  it('passes on a real failure when the page is still there', async () => {
    await expect(withEvents(fakePage(), emptySources(), 0, async () => { throw new Error('No element e9') })).rejects.toThrow('No element e9')
  })

  it('passes on a lost-page error when the page did not in fact reload or close', async () => {
    const page = fakePage()
    page.waitUntilLoaded = async () => { throw new Error('The page did not come back') }
    await expect(withEvents(page, emptySources(), 0, async () => { throw new Error('Execution context was destroyed.') })).rejects.toThrow(
      'The page did not come back'
    )
  })

  it('reports a reload caught after the old page went and before the new one counts as loaded', async () => {
    const page = fakePage()
    page.settle = async () => { throw new Error('The page has not loaded its control bridge yet') }
    page.waitUntilLoaded = async () => page.reload([{ id: 1, message: 'Opened', tone: 'success' }])
    const result = await withEvents(page, emptySources(), 0, async () => ({ id: 'open-folder' }))
    expect(result).toMatchObject({ id: 'open-folder', events: { window: 'reloaded', toasts: [{ id: 1 }] } })
  })

  describe('when the page goes while its toasts are read, after it settled (decision 133)', () => {
    it('reports the reload, with the toasts of the new page', async () => {
      const page = fakePage([{ id: 3, message: 'old', tone: 'info' }])
      onToastRead(page, () => {
        page.reload([{ id: 1, message: 'Opened vault', tone: 'success' }])
        throw new Error('The page has not loaded its control bridge yet')
      })
      const result = await withEvents(page, emptySources(), 0, async () => ({ id: 'open-folder' }))
      expect(result).toMatchObject({ id: 'open-folder', events: { window: 'reloaded', toasts: [{ id: 1, message: 'Opened vault' }] } })
    })

    it('reports the reload when the old page still answered the read', async () => {
      const page = fakePage()
      onToastRead(page, () => page.reload([{ id: 1, message: 'Opened vault', tone: 'success' }]))
      const result = await withEvents(page, emptySources(), 0, async () => undefined)
      expect(result.events).toMatchObject({ window: 'reloaded', toasts: [{ id: 1 }] })
    })

    it('reports a window that closed', async () => {
      const page = fakePage()
      onToastRead(page, () => page.close())
      const result = await withEvents(page, emptySources(), 0, async () => undefined)
      expect(result.events.window).toBe('closed')
    })

    it('reads the toasts again when the same page answers once more', async () => {
      const page = fakePage([{ id: 2, message: 'old', tone: 'info' }])
      onToastRead(page, () => {
        throw new Error('Execution context was destroyed.')
      })
      const result = await withEvents(page, emptySources(), 0, async () => undefined)
      expect(result.events.window).toBeUndefined()
      expect(result.events.toasts).toEqual([])
    })

    it('passes on a real failure of the read', async () => {
      const page = fakePage()
      onToastRead(page, () => {
        throw new Error('No element e9')
      })
      await expect(withEvents(page, emptySources(), 0, async () => undefined)).rejects.toThrow('No element e9')
    })
  })

  describe('when the action began a vault switch, whose reload can come long after the page settled (decision 135)', () => {
    it('waits for the switch, and reports its reload with the toasts of the new page', async () => {
      const page = fakePage([{ id: 3, message: 'old', tone: 'info' }])
      onSwitchWait(page, () => {
        page.reload([{ id: 1, message: 'Opened vault', tone: 'success' }])
        throw new Error('Execution context was destroyed.')
      })
      const result = await withEvents(page, emptySources(), 0, async () => undefined)
      expect(result.events).toMatchObject({ window: 'reloaded', toasts: [{ id: 1, message: 'Opened vault' }] })
    })

    it('reports a switch that failed as the toasts it left, with no reload', async () => {
      const page = fakePage([{ id: 3, message: 'old', tone: 'info' }])
      onSwitchWait(page, () => page.toast({ id: 4, message: 'No folder at /gone', tone: 'error' }))
      const result = await withEvents(page, emptySources(), 0, async () => undefined)
      expect(result.events).toEqual({ toasts: [{ id: 4, message: 'No folder at /gone', tone: 'error' }], errors: [], dialogs: [], external: [], popups: [] })
    })

    it('reports a window that closed during the switch', async () => {
      const page = fakePage()
      onSwitchWait(page, () => {
        page.close()
        throw new Error('target closed while handling command')
      })
      const result = await withEvents(page, emptySources(), 0, async () => undefined)
      expect(result.events.window).toBe('closed')
    })
  })

  it('passes on a missing bridge when the page had none to begin with, since the action never ran', async () => {
    const page = fakePage()
    const noBridge = new Error('The page has not loaded its control bridge yet')
    page.call = (async () => { throw noBridge }) as ActionPage['call']
    await expect(withEvents(page, emptySources(), 0, async () => { throw noBridge })).rejects.toThrow('control bridge')
  })

  it('starts counting toasts from zero when the page had no bridge yet', async () => {
    const page = fakePage()
    page.call = (async (name: string) => {
      if (name === 'lastToastId') throw new Error('The page has not loaded its control bridge yet')
      return [{ id: 1, message: 'Hi', tone: 'info' }]
    }) as ActionPage['call']
    const result = await withEvents(page, emptySources(), 0, async () => undefined)
    expect(result.events.toasts).toEqual([{ id: 1, message: 'Hi', tone: 'info' }])
  })
})

describe('isLostPage', () => {
  it('recognises the ways Chromium says the page went away', () => {
    for (const message of [
      'Execution context was destroyed.',
      'Cannot find context with specified id',
      'Inspected target navigated or closed',
      'target closed while handling command',
      'Target closed',
      'Object has been destroyed',
      'No window is open'
    ]) {
      expect(isLostPage(new Error(message))).toBe(true)
    }
  })

  it('does not mistake other failures for it', () => {
    expect(isLostPage(new Error('No element e9'))).toBe(false)
    expect(isLostPage('Execution context was destroyed.')).toBe(false)
    expect(isLostPage(null)).toBe(false)
  })
})

describe('withEvents, for any way an action can end', () => {
  it('fails only on real failures, and otherwise says what happened to the window', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom('none', 'reload', 'close'),
        fc.constantFrom('nothing', 'lost-page error', 'real error'),
        fc.constantFrom('during the action', 'while settling', 'while waiting for a vault switch', 'while reading toasts'),
        async (effect, failure, when) => {
          const page = fakePage()
          const happen = () => {
            if (effect === 'reload') page.reload()
            if (effect === 'close') page.close()
            if (failure === 'lost-page error') throw new Error('Execution context was destroyed.')
            if (failure === 'real error') throw new Error('No element e9')
          }
          if (when === 'while settling') page.settle = async () => happen()
          if (when === 'while waiting for a vault switch') onSwitchWait(page, happen)
          if (when === 'while reading toasts') onToastRead(page, happen)
          const outcome = await withEvents(page, emptySources(), 0, async () => {
            if (when === 'during the action') happen()
          }).then(
            (result) => result.events.window ?? 'same',
            (error: Error) => `failed: ${error.message}`
          )
          if (effect === 'close') expect(outcome).toBe('closed')
          else if (effect === 'reload') expect(outcome).toBe('reloaded')
          else if (failure === 'real error') expect(outcome).toBe('failed: No element e9')
          else expect(outcome).toBe('same')
        }
      )
    )
  })
})
