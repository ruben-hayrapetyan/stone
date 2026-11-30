import { EXIT, Failure } from './failure.mjs'

/**
 * The result of one request, or a Failure saying why there is none. A reply
 * that is empty or cut off means the app stopped mid-command, which a parser
 * error would hide.
 */
export function readReply(text, verb) {
  if (text.trim() === '') {
    throw new Failure(
      `Stone stopped answering while running "${verb}"; it may have crashed. \`stone-ctl status\` says whether it is still running.`,
      EXIT.app
    )
  }
  let reply
  try {
    reply = JSON.parse(text)
  } catch {
    throw new Failure(`Stone sent an unreadable reply to "${verb}": ${text.slice(0, 200)}`, EXIT.app)
  }
  if (reply?.ok === true) return reply.result ?? {}
  throw new Failure(reply?.error || 'Stone failed without saying why', reply?.kind === 'input' ? EXIT.input : EXIT.app)
}
