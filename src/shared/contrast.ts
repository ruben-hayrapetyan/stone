/**
 * WCAG contrast between two CSS colours (PROGRESS.md decision 106), so the
 * high-contrast themes can be held to the bar by a test rather than by eye.
 */

export interface Rgba {
  r: number
  g: number
  b: number
  a: number
}

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i
const RGB = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)\s*(?:[,/]\s*([\d.]+)(%?))?\s*\)$/

export function parseColor(css: string): Rgba | null {
  const text = css.trim()
  if (text === 'transparent') return { r: 0, g: 0, b: 0, a: 0 }
  const hex = HEX.exec(text)?.[1]
  if (hex) {
    const full = hex.length === 3 ? [...hex].map((digit) => digit + digit).join('') : hex
    const byte = (at: number): number => parseInt(full.slice(at, at + 2), 16)
    return { r: byte(0), g: byte(2), b: byte(4), a: full.length === 8 ? byte(6) / 255 : 1 }
  }
  const rgb = RGB.exec(text)
  if (!rgb) return null
  const [, r, g, b, alpha, percent] = rgb
  const a = alpha === undefined ? 1 : Number(alpha) / (percent ? 100 : 1)
  return { r: Number(r), g: Number(g), b: Number(b), a }
}

/** A see-through colour as it lands on an opaque one. */
export function over(top: Rgba, bottom: Rgba): Rgba {
  const mix = (front: number, back: number): number => front * top.a + back * (1 - top.a)
  return { r: mix(top.r, bottom.r), g: mix(top.g, bottom.g), b: mix(top.b, bottom.b), a: 1 }
}

function luminance({ r, g, b }: Rgba): number {
  const linear = (channel: number): number => {
    const c = channel / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
}

/** 1 to 21, with see-through text taken as it lands on the ground; 0 when either colour cannot be read. */
export function contrastRatio(foreground: string, background: string): number {
  const fg = parseColor(foreground)
  const bg = parseColor(background)
  if (!fg || !bg) return 0
  const ground = over(bg, { r: 0, g: 0, b: 0, a: 1 })
  const [light, dark] = [luminance(over(fg, ground)), luminance(ground)].sort((a, b) => b - a)
  return (light + 0.05) / (dark + 0.05)
}
