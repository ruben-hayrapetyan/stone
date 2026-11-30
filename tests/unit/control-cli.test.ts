import { spawn } from 'node:child_process'
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { EXIT, Failure } from '../../scripts/lib/failure.mjs'
import { lockOwnerPid, realSystem, stopProcess } from '../../scripts/lib/processes.mjs'
import { readReply } from '../../scripts/lib/reply.mjs'

describe('readReply', () => {
  it('hands back the result of a successful command', () => {
    expect(readReply('{"ok":true,"result":{"x":1}}\n', 'status')).toEqual({ x: 1 })
  })

  it('turns a refusal about the input into exit code 1', () => {
    expect(() => readReply('{"ok":false,"kind":"input","error":"No element e9"}', 'click')).toThrow(
      expect.objectContaining({ message: 'No element e9', code: EXIT.input })
    )
  })

  it('turns an app failure into exit code 3', () => {
    expect(() => readReply('{"ok":false,"kind":"app","error":"boom"}', 'click')).toThrow(
      expect.objectContaining({ message: 'boom', code: EXIT.app })
    )
  })

  it('says the app may have crashed when the connection closes without an answer', () => {
    expect(() => readReply('', 'type')).toThrow(
      expect.objectContaining({ message: expect.stringMatching(/^Stone stopped answering while running "type"; it may have crashed/), code: EXIT.app })
    )
  })

  it('says so when the reply is cut off, rather than printing a parser stack', () => {
    expect(() => readReply('{"ok":tr', 'press')).toThrow(
      expect.objectContaining({ message: expect.stringContaining('an unreadable reply to "press"'), code: EXIT.app })
    )
  })

  it('reports a failure that gives no reason', () => {
    expect(() => readReply('{"ok":false}', 'run')).toThrow(expect.objectContaining({ message: 'Stone failed without saying why', code: EXIT.app }))
  })

  it('reads a successful command with no result as an empty one', () => {
    expect(readReply('{"ok":true}', 'quit')).toEqual({})
  })

  it('throws Failures, which carry their exit code', () => {
    try {
      readReply('', 'x')
    } catch (error) {
      expect(error).toBeInstanceOf(Failure)
    }
  })
})

describe('lockOwnerPid', () => {
  it("reads the pid from Chromium's lock, which names the host and the pid", () => {
    expect(lockOwnerPid('Rubens-MacBook-Pro.local-47897')).toBe(47897)
    expect(lockOwnerPid('host-1')).toBe(1)
  })

  it('gives nothing for a lock it cannot read', () => {
    for (const target of ['', 'host', 'host-', 'host-abc', 'host-0', '-12x', 'host--3']) expect(lockOwnerPid(target)).toBeNull()
  })
})

/** A process that exits on its own after `exitsAfter` ms, on SIGTERM after `termDelay`, at once on SIGKILL, or never. */
function fakeSystem(model: { exitsAfter: number | null; termDelay: number | null; killWorks: boolean }) {
  let clock = 0
  let diesAt = model.exitsAfter ?? Infinity
  const signals: { signal: string; at: number }[] = []
  return {
    signals,
    system: {
      now: () => clock,
      sleep: async (ms: number) => {
        clock += ms
      },
      isAlive: () => clock < diesAt,
      kill: (_pid: number, signal: string) => {
        if (clock >= diesAt) throw new Error('ESRCH')
        signals.push({ signal, at: clock })
        if (signal === 'SIGTERM' && model.termDelay !== null) diesAt = Math.min(diesAt, clock + model.termDelay)
        if (signal === 'SIGKILL' && model.killWorks) diesAt = clock
      }
    }
  }
}

const TIMINGS = { graceMs: 1000, termMs: 500, killMs: 300, pollMs: 50 }

describe('stopProcess', () => {
  it('reports a process that exits within the grace period, and signals nothing', async () => {
    const { system, signals } = fakeSystem({ exitsAfter: 200, termDelay: null, killWorks: true })
    expect(await stopProcess(42, system, TIMINGS)).toBe('exited')
    expect(signals).toEqual([])
  })

  it('terminates a process that outstays the grace period', async () => {
    const { system, signals } = fakeSystem({ exitsAfter: null, termDelay: 100, killWorks: true })
    expect(await stopProcess(42, system, TIMINGS)).toBe('terminated')
    expect(signals.map((s) => s.signal)).toEqual(['SIGTERM'])
  })

  it('kills a process that ignores SIGTERM', async () => {
    const { system, signals } = fakeSystem({ exitsAfter: null, termDelay: null, killWorks: true })
    expect(await stopProcess(42, system, TIMINGS)).toBe('killed')
    expect(signals.map((s) => s.signal)).toEqual(['SIGTERM', 'SIGKILL'])
  })

  it('says when even SIGKILL did not stop it', async () => {
    const { system } = fakeSystem({ exitsAfter: null, termDelay: null, killWorks: false })
    expect(await stopProcess(42, system, TIMINGS)).toBe('stuck')
  })

  it('signals at once when there is no grace period', async () => {
    const { system, signals } = fakeSystem({ exitsAfter: null, termDelay: 0, killWorks: true })
    expect(await stopProcess(42, system, { ...TIMINGS, graceMs: 0 })).toBe('terminated')
    expect(signals).toEqual([{ signal: 'SIGTERM', at: 0 }])
  })

  it('reports a process that was already gone', async () => {
    const { system, signals } = fakeSystem({ exitsAfter: 0, termDelay: null, killWorks: true })
    expect(await stopProcess(42, system, TIMINGS)).toBe('exited')
    expect(signals).toEqual([])
  })

  it('copes with the process exiting between the check and the signal', async () => {
    const { system } = fakeSystem({ exitsAfter: null, termDelay: null, killWorks: true })
    const racing = { ...system, kill: () => { throw new Error('ESRCH') }, isAlive: (() => { let calls = 0; return () => ++calls < 30 })() }
    expect(await stopProcess(42, racing, TIMINGS)).toBe('terminated')
  })
})

describe('stopProcess, for any process behaviour', () => {
  it('always ends with the process gone or says it is stuck, within the time allowed', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.option(fc.integer({ min: 0, max: 3000 }), { nil: null }),
        fc.option(fc.integer({ min: 0, max: 1000 }), { nil: null }),
        fc.boolean(),
        async (exitsAfter, termDelay, killWorks) => {
          const { system, signals } = fakeSystem({ exitsAfter, termDelay, killWorks })
          const how = await stopProcess(42, system, TIMINGS)
          const limit = TIMINGS.graceMs + TIMINGS.termMs + TIMINGS.killMs + 3 * TIMINGS.pollMs
          expect(system.now()).toBeLessThanOrEqual(limit)
          expect(how === 'stuck').toBe(system.isAlive())
          // The gentler signal always comes first, and each is sent at most once.
          const order = signals.map((s) => s.signal)
          expect(['', 'SIGTERM', 'SIGTERM,SIGKILL']).toContain(order.join(','))
          if (how !== 'stuck') expect(how).toBe(['exited', 'terminated', 'killed'][order.length])
          if (how === 'stuck') expect(order).toEqual(['SIGTERM', 'SIGKILL'])
        }
      )
    )
  })
})

describe('readReply, for any reply', () => {
  it('passes any result through unchanged', () => {
    fc.assert(
      fc.property(fc.jsonValue(), (result) => {
        const sent = JSON.stringify({ ok: true, result })
        // JSON itself turns -0 into 0, so the expectation is what JSON can carry.
        expect(readReply(sent, 'x')).toEqual(JSON.parse(sent).result ?? {})
      })
    )
  })

  it('keeps any error message and picks the exit code from its kind', () => {
    fc.assert(
      fc.property(fc.string({ minLength: 1 }), fc.constantFrom('input', 'app'), (error, kind) => {
        expect(() => readReply(JSON.stringify({ ok: false, kind, error }), 'x')).toThrow(
          expect.objectContaining({ message: error, code: kind === 'input' ? EXIT.input : EXIT.app })
        )
      })
    )
  })

  it('never lets a parser error through, whatever arrives', () => {
    fc.assert(
      fc.property(fc.string(), (text) => {
        try {
          readReply(text, 'x')
        } catch (error) {
          expect(error).toBeInstanceOf(Failure)
        }
      })
    )
  })
})

describe('stopProcess, on real processes', () => {
  it('stops a running child and tells that it is gone', async () => {
    const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' })
    await new Promise((resolve) => child.once('spawn', resolve))
    expect(realSystem.isAlive(child.pid!)).toBe(true)
    const exited = new Promise((resolve) => child.once('exit', resolve))
    expect(await stopProcess(child.pid!, realSystem, { graceMs: 0, termMs: 5000, killMs: 1000, pollMs: 20 })).toBe('terminated')
    await exited
    expect(realSystem.isAlive(child.pid!)).toBe(false)
  })

  it("counts another user's process as alive, since it exists", () => {
    // pid 1 belongs to the system; signalling it is refused, which still proves it runs.
    expect(realSystem.isAlive(1)).toBe(true)
  })

  it('waits by the clock', async () => {
    const start = realSystem.now()
    await realSystem.sleep(30)
    expect(realSystem.now() - start).toBeGreaterThanOrEqual(25)
  })
})
