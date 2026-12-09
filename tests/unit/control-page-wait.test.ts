import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { waitForPage } from '../../src/main/control/page-wait'

type Answer = 'not booted' | 'no bridge' | 'booted' | 'closes'

/** A window whose page gives these answers in turn, then keeps saying it has not booted; and a clock that only moves when slept on. */
function windowAnswering(answers: Answer[]) {
  let asked = 0
  let time = 0
  let sleeps = 0
  const current = (): Answer => answers[asked] ?? 'not booted'
  return {
    window: {
      isClosed: () => current() === 'closes',
      async booted() {
        const answer = current()
        asked++
        if (answer === 'no bridge') throw new Error('The page has not loaded its control bridge yet')
        return answer === 'booted'
      }
    },
    clock: {
      now: () => time,
      async sleep(ms: number) {
        sleeps++
        time += ms
      }
    },
    asked: () => asked,
    sleeps: () => sleeps
  }
}

describe('waitForPage', () => {
  it('is done at once when the page has booted', async () => {
    const page = windowAnswering(['booted'])
    expect(await waitForPage(page.window, page.clock, 1000)).toBe('booted')
    expect(page.sleeps()).toBe(0)
  })

  // A page that has just reloaded answers before the app in it has its vault, and on debian the next command
  // found none (decision 135).
  it('keeps asking while the page answers but has not booted, as a page that has just reloaded does', async () => {
    const page = windowAnswering(['not booted', 'not booted', 'booted'])
    expect(await waitForPage(page.window, page.clock, 1000)).toBe('booted')
    expect(page.asked()).toBe(3)
  })

  it('keeps asking while the page has no control bridge yet', async () => {
    const page = windowAnswering(['no bridge', 'no bridge', 'booted'])
    expect(await waitForPage(page.window, page.clock, 1000)).toBe('booted')
  })

  it('says the window closed when it closes while waiting, and asks it nothing more', async () => {
    const page = windowAnswering(['not booted', 'closes'])
    expect(await waitForPage(page.window, page.clock, 1000)).toBe('closed')
    expect(page.asked()).toBe(1)
  })

  it('gives up once the time is up', async () => {
    const page = windowAnswering([])
    expect(await waitForPage(page.window, page.clock, 1000)).toBe('timed out')
    expect(page.clock.now()).toBeLessThanOrEqual(1100)
  })
})

describe('waitForPage, for any answers the page gives', () => {
  it('ends with the first boot or close, or gives up once the time is up', async () => {
    const answer = fc.constantFrom<Answer>('not booted', 'no bridge', 'booted', 'closes')
    await fc.assert(
      fc.asyncProperty(fc.array(answer, { maxLength: 20 }), async (answers) => {
        const page = windowAnswering(answers)
        const outcome = await waitForPage(page.window, page.clock, 1000)
        const ending = answers.findIndex((each) => each === 'booted' || each === 'closes')
        // Asked at 0, 100, … 1,100 ms: the last ask comes once the second is up, then it gives up.
        const askedInTime = 12
        if (ending === -1 || ending >= askedInTime) expect(outcome).toBe('timed out')
        else expect(outcome).toBe(answers[ending] === 'booted' ? 'booted' : 'closed')
      })
    )
  })
})
