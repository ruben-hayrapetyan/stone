import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DebugRun, type DebugEvent } from '../../src/main/debug'

const FAKE = path.resolve(__dirname, '../fixtures/fake-dap.mjs')
const CODE = ['a = 1', 'b = a + 1', 'print(a + b)', 'c = "done"'].join('\n')

let dir: string
let log: string
let events: DebugEvent[]
let run: DebugRun | null

const adapter = (): string => `"${process.execPath}" "${FAKE}" "${log}"`
const received = (): { command?: string; arguments?: Record<string, unknown> }[] =>
  fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').map((line) => JSON.parse(line)) : []
const until = async (check: () => boolean): Promise<void> => {
  for (let i = 0; i < 100 && !check(); i++) await new Promise((r) => setTimeout(r, 30))
  expect(check()).toBe(true)
}
const last = <K extends DebugEvent['kind']>(kind: K): Extract<DebugEvent, { kind: K }> | undefined =>
  events.filter((e): e is Extract<DebugEvent, { kind: K }> => e.kind === kind).at(-1)
const stops = (): number => events.filter((e) => e.kind === 'paused').length

function start(breakpoints: number[], code = CODE, command = adapter()): DebugRun {
  run = new DebugRun({ langId: 'python', code, breakpoints, command, cwd: dir, onEvent: (e) => events.push(e) })
  return run
}

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-dap-'))
  log = path.join(dir, 'adapter-log.jsonl')
  events = []
  run = null
})

afterEach(async () => {
  await run?.stop()
  fs.rmSync(dir, { recursive: true, force: true })
})

describe('DebugRun', () => {
  it('runs the block under the adapter and pauses at a breakpoint with the names it holds by then', async () => {
    start([3])
    await until(() => stops() === 1)
    expect(last('paused')).toEqual({ kind: 'paused', fileLine: 3, frame: '<module>', variables: [{ name: 'a', type: 'number', value: '1' }, { name: 'b', type: 'number', value: '2' }] })
    const commands = received().filter((m) => (m as { type?: string }).type === 'request').map((m) => m.command)
    // debugpy's order: breakpoints go in between the launch and its reply.
    expect(commands.slice(0, 4)).toEqual(['initialize', 'launch', 'setBreakpoints', 'configurationDone'])
    const launch = received().find((m) => m.command === 'launch')
    expect(fs.readFileSync(launch?.arguments?.program as string, 'utf8')).toBe(CODE)
    expect(launch?.arguments?.cwd).toBe(dir)
    expect(received().find((m) => m.command === 'setBreakpoints')?.arguments?.breakpoints).toEqual([{ line: 3 }])
  })

  it('steps a line at a time, and goes on to the end, passing on what the program prints', async () => {
    start([2])
    await until(() => stops() === 1)
    expect(last('paused')?.fileLine).toBe(2)
    run?.control('next')
    expect(events.at(-1)).toEqual({ kind: 'running' })
    await until(() => stops() === 2)
    expect(last('paused')?.fileLine).toBe(3)
    run?.control('continue')
    await until(() => last('ended') !== undefined)
    expect(events.filter((e) => e.kind === 'output')).toEqual([{ kind: 'output', text: '3\n' }])
    expect(last('ended')).toEqual({ kind: 'ended', error: null })
  })

  it('runs to the end without pausing when there are no breakpoints, and removes the file it ran', async () => {
    start([])
    await until(() => last('ended') !== undefined)
    expect(stops()).toBe(0)
    const program = received().find((m) => m.command === 'launch')?.arguments?.program as string
    await until(() => !fs.existsSync(program))
  })

  it('ends once however the adapter says so, and says a program that failed failed', async () => {
    start([], 'a = 1\ncrash()\nb = 2')
    await until(() => last('ended') !== undefined)
    await new Promise((r) => setTimeout(r, 200))
    expect(events.filter((e) => e.kind === 'ended')).toEqual([{ kind: 'ended', error: 'The program stopped with exit code 1.' }])
    expect(events).toContainEqual({ kind: 'output', text: 'RuntimeError: crashed\n' })
  })

  it('declines when the adapter asks for a terminal, which Stone does not have', async () => {
    start([1])
    await until(() => stops() === 1)
    const answer = received().find((m) => (m as { type?: string }).type === 'response') as { command?: string; success?: boolean } | undefined
    expect(answer).toMatchObject({ command: 'runInTerminal', success: false })
  })

  it('stops a paused program when told to', async () => {
    start([1])
    await until(() => stops() === 1)
    await run?.stop()
    expect(received().map((m) => m.command)).toContain('disconnect')
    expect(last('ended')).toEqual({ kind: 'ended', error: null })
  })

  it('says how to get an adapter that is not installed', async () => {
    start([1], CODE, 'stone-no-such-adapter')
    await until(() => last('ended') !== undefined)
    expect(last('ended')?.error).toMatch(/stone-no-such-adapter.*did not start.*Settings, under Code/s)
  })

  it('says what an adapter that fails to start printed', async () => {
    start([1], CODE, `"${process.execPath}" -e "console.error('No module named debugpy'); process.exit(1)"`)
    await until(() => last('ended') !== undefined)
    expect(last('ended')?.error).toMatch(/No module named debugpy/)
  })
})
