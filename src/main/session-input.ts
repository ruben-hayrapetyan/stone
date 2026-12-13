import { openSync, rmSync } from 'node:fs'
import net from 'node:net'

/**
 * What is typed under a running shell block in a notebook, on its way to the block (decision 516). The block reads
 * from a named pipe its driver made; this is the other end.
 *
 * The pipe is opened for reading and writing, so neither this open nor the block's waits for the other, and through
 * a socket, which holds what the block has not read yet rather than stopping the app while the pipe is full.
 */
export function openBlockInput(file: string): net.Socket | null {
  try {
    const socket = new net.Socket({ fd: openSync(file, 'r+'), readable: false })
    // A block that ends while a write is on its way leaves nothing to tell; the block's own end says what happened.
    socket.on('error', () => undefined)
    return socket
  } catch {
    // With no pipe, as when `mkfifo` is missing, the driver reads nothing, as it did before. One that is there but
    // cannot be opened is taken away before the block is sent, or the block would wait for a writer forever.
    try {
      rmSync(file, { force: true })
    } catch {
      // Then the time limit, or stopping the block, ends the wait.
    }
    return null
  }
}
