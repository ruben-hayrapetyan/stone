import fc from 'fast-check'
import { afterEach, describe, expect, it, vi } from 'vitest'

type VaultSwitch = typeof import('../../src/renderer/src/lib/vault-switch')

/** A page loaded afresh: what the module knows is the page's, and a reload starts it again. */
async function freshPage(): Promise<VaultSwitch & { reloads(): number }> {
  vi.resetModules()
  const reload = vi.fn()
  vi.stubGlobal('window', { location: { reload } })
  const module = await import('../../src/renderer/src/lib/vault-switch')
  return { ...module, reloads: () => reload.mock.calls.length }
}

/** Whether `promise` has settled once everything already queued has run. */
async function settled(promise: Promise<unknown>): Promise<boolean> {
  let done = false
  void promise.then(
    () => (done = true),
    () => (done = true)
  )
  await new Promise((resolve) => setTimeout(resolve, 0))
  return done
}

/** Work that ends when the test says so. */
function heldWork(): { work: () => Promise<void>; finish(): void } {
  let finish = (): void => undefined
  return { work: () => new Promise<void>((resolve) => (finish = resolve)), finish: () => finish() }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('vault switches, as stone-ctl waits for them', () => {
  it('are over at once in a page that began none', async () => {
    const page = await freshPage()
    expect(await settled(page.vaultSwitchOver())).toBe(true)
  })

  it('count from the moment a switch begins, and are over when it ends having opened nothing', async () => {
    const page = await freshPage()
    const held = heldWork()
    const switching = page.switchingVaults(held.work)
    const over = page.vaultSwitchOver()
    expect(await settled(over)).toBe(false)
    held.finish()
    await switching
    expect(await settled(over)).toBe(true)
  })

  it('are over when a switch fails, which passes its failure on', async () => {
    const page = await freshPage()
    await expect(page.switchingVaults(async () => { throw new Error('No folder at /gone') })).rejects.toThrow('No folder at /gone')
    expect(await settled(page.vaultSwitchOver())).toBe(true)
  })

  it('are never over once the page reloads into the vault it opened, since the page goes first', async () => {
    const page = await freshPage()
    await page.switchingVaults(async () => page.reloadIntoVault())
    expect(page.reloads()).toBe(1)
    expect(await settled(page.vaultSwitchOver())).toBe(false)
  })

  it('wait for every switch under way, not only the first to end', async () => {
    const page = await freshPage()
    const first = heldWork()
    const second = heldWork()
    const switches = [page.switchingVaults(first.work), page.switchingVaults(second.work)]
    const over = page.vaultSwitchOver()
    first.finish()
    await switches[0]
    expect(await settled(over)).toBe(false)
    second.finish()
    await switches[1]
    expect(await settled(over)).toBe(true)
  })
})

describe('vault switches, for any number of them ending in any order', () => {
  it('are over exactly when every one has ended and none reloaded the page', async () => {
    const outcomes = fc.array(fc.constantFrom('opens nothing', 'fails', 'reloads'), { minLength: 1, maxLength: 5 })
    const endings = outcomes.chain((each) => {
      const order = each.map((_, index) => index)
      return fc.tuple(fc.constant(each), fc.shuffledSubarray(order, { minLength: order.length, maxLength: order.length }))
    })
    await fc.assert(
      fc.asyncProperty(endings, async ([each, order]) => {
        const page = await freshPage()
        const finishers: (() => void)[] = []
        const switches = each.map((how, index) =>
          page
            .switchingVaults(
              () =>
                new Promise<void>((resolve, reject) => {
                  finishers[index] = () => {
                    if (how === 'reloads') page.reloadIntoVault()
                    if (how === 'fails') reject(new Error('No folder at /gone'))
                    else resolve()
                  }
                })
            )
            .catch(() => undefined)
        )
        const over = page.vaultSwitchOver()
        let reloaded = false
        for (const [step, index] of order.entries()) {
          finishers[index]()
          await switches[index]
          reloaded ||= each[index] === 'reloads'
          const allEnded = step === order.length - 1
          expect(await settled(over)).toBe(allEnded && !reloaded)
        }
      })
    )
  })
})
