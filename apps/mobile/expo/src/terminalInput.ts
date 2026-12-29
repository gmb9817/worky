import type { IBuffer } from '@xterm/headless'

// Ignore unused screen rows below the cursor, keeping real output in full.
export function visibleLines(buffer: IBuffer) {
  const rows = Array.from(
    { length: buffer.length },
    (_, i) => buffer.getLine(i)?.translateToString(true) || ' ',
  )
  const cursor = buffer.baseY + buffer.cursorY
  while (rows.length > cursor + 1 && !rows[rows.length - 1].trim()) rows.pop()
  return rows
}

// Count UTF-8 bytes, including surrogate pairs and replacement characters.
export function fitsInput(text: string) {
  let size = 0
  for (const char of text) {
    const n = char.codePointAt(0)!
    size += n < 128 ? 1 : n < 2048 ? 2 : n < 65536 ? 3 : 4
    if (size > 65536) return false
  }
  return true
}
