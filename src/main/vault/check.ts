import fs from 'node:fs/promises'
import { describeVaultProblem } from '@shared/vault-problem'

/** Why this folder can't be opened as a vault, or null when it can; it never makes the folder. */
export async function vaultProblem(vaultPath: string): Promise<string | null> {
  try {
    const stat = await fs.stat(vaultPath)
    if (!stat.isDirectory()) return describeVaultProblem(vaultPath, 'ENOTDIR')
    // The walk over the notes skips a folder it can't read, so without this an unreadable vault opens empty.
    await fs.readdir(vaultPath)
    return null
  } catch (err) {
    const { code, message } = err as NodeJS.ErrnoException
    return describeVaultProblem(vaultPath, code, message)
  }
}

export interface OpenProblem {
  vaultPath: string
  message: string
}

/** Why a window's remembered vault didn't open at launch, kept for its Welcome screen to say; keyed by the window's vault. */
const openProblems = new WeakMap<object, OpenProblem>()

export function rememberOpenProblem(windowVault: object, problem: OpenProblem | null): void {
  if (problem) openProblems.set(windowVault, problem)
  else openProblems.delete(windowVault)
}

export function openProblemOf(windowVault: object): OpenProblem | null {
  return openProblems.get(windowVault) ?? null
}
