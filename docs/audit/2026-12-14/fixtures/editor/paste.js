// usage: set globalThis.__paste = {text, html}
(() => {
  const p = globalThis.__paste
  const dt = new DataTransfer()
  if (p.text != null) dt.setData('text/plain', p.text)
  if (p.html != null) dt.setData('text/html', p.html)
  const target = document.activeElement
  const ev = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })
  target.dispatchEvent(ev)
  return target.className + ' prevented=' + ev.defaultPrevented
})()
