import type { MovedElsewhere } from '@shared/types'
import { movingOnDisk } from './deleted-notes'

/**
 * Moves Stone makes in another window on this vault (decision 627). Each window has its own copy of the vault and saw
 * only the old path go, so it took a renamed note for deleted. While another window's move is under way this one holds
 * it as its own, so the paths it removes are not taken for deletions and its saves wait; once made, it follows it.
 */
const underWay = new Map<number, (moved: MovedElsewhere | null) => void>()

export function moveElsewhereStarted(id: number, follow: (move: MovedElsewhere) => Promise<void>): void {
  void movingOnDisk(
    () =>
      new Promise<void>((done) => {
        underWay.set(id, (moved) => void (moved ? follow(moved) : Promise.resolve()).finally(done))
      })
  )
}

export function moveElsewhereEnded(id: number, moved: MovedElsewhere | null): void {
  const end = underWay.get(id)
  underWay.delete(id)
  end?.(moved)
}
