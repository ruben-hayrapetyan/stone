/**
 * Console output and uncaught errors from the page, as one readable line each.
 *
 * Chromium sends values as remote-object descriptions, not values, so an
 * object arrives as the word "Object" and an error with an empty message as
 * the word "Error". This reads the preview it sends alongside, and says where
 * an uncaught error came from when its text carries no stack.
 */

export interface LogEntry {
  level: 'log' | 'info' | 'warning' | 'error'
  text: string
}

type Loose = Record<string, unknown>

function isRecord(value: unknown): value is Loose {
  return typeof value === 'object' && value !== null
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined
}

function previewValue(property: Loose): string {
  if (property.type === 'string') return JSON.stringify(String(property.value ?? ''))
  return text(property.value) ?? text(property.type) ?? ''
}

function previewText(preview: Loose, isArray: boolean): string {
  const properties = Array.isArray(preview.properties) ? preview.properties.filter(isRecord) : []
  const parts = properties.map((p) => (isArray ? previewValue(p) : `${text(p.name) ?? ''}: ${previewValue(p)}`))
  if (preview.overflow === true) parts.push('…')
  return isArray ? `[${parts.join(', ')}]` : `{${parts.join(', ')}}`
}

/** An error that prints only its class name had an empty message, which is worth saying. */
function errorText(object: Loose): string {
  const description = text(object.description) ?? text(object.className) ?? 'Error'
  return /^\w+$/.test(description) ? `${description} (no message)` : description
}

/** One value passed to the console or thrown, as the console would print it. */
export function remoteObjectText(object: unknown): string {
  if (!isRecord(object)) return ''
  const unserializable = text(object.unserializableValue)
  if (unserializable !== undefined) return unserializable
  if (object.type === 'string') return String(object.value ?? '')
  if (object.type === 'undefined') return 'undefined'
  if (object.subtype === 'null') return 'null'
  if (object.type === 'number' || object.type === 'boolean') return String(object.value)
  if (object.subtype === 'error') return errorText(object)
  const plainShape = object.subtype === undefined || object.subtype === 'array'
  if (plainShape && isRecord(object.preview)) return previewText(object.preview, object.subtype === 'array')
  return text(object.description) ?? text(object.type) ?? ''
}

function consoleLevel(type: unknown): LogEntry['level'] {
  switch (type) {
    case 'error':
    case 'assert':
      return 'error'
    case 'warning':
      return 'warning'
    case 'info':
      return 'info'
    default:
      return 'log'
  }
}

function location(details: Loose): string {
  const frames = isRecord(details.stackTrace) && Array.isArray(details.stackTrace.callFrames) ? details.stackTrace.callFrames : []
  const frame = isRecord(frames[0]) ? frames[0] : details
  const line = typeof frame.lineNumber === 'number' ? frame.lineNumber + 1 : 1
  const column = typeof frame.columnNumber === 'number' ? frame.columnNumber + 1 : 1
  return `${text(frame.url) || '<anonymous>'}:${line}:${column}`
}

function exceptionText(details: Loose): string {
  const body = details.exception === undefined ? '' : remoteObjectText(details.exception)
  const said = [text(details.text), body].filter(Boolean).join(' ')
  const hasStack = /\n\s+at /.test(said)
  return hasStack ? said : `${said} at ${location(details)}`
}

/** A log line for a debugger message, or null for messages that are not console output. */
export function logEntry(method: string, params: unknown): LogEntry | null {
  if (!isRecord(params)) return null
  if (method === 'Runtime.consoleAPICalled') {
    const args = Array.isArray(params.args) ? params.args : []
    return { level: consoleLevel(params.type), text: args.map(remoteObjectText).join(' ') }
  }
  if (method === 'Runtime.exceptionThrown' && isRecord(params.exceptionDetails)) {
    return { level: 'error', text: exceptionText(params.exceptionDetails) }
  }
  return null
}
