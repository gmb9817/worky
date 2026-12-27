const paths = {
  gear: 'M3 6h5m4 0h9M3 12h11m4 0h3M3 18h4m4 0h10M8 4h4v4H8zM14 10h4v4h-4zM7 16h4v4H7z',
  file: 'M5 3h9l5 5v13H5zM14 3v6h5M9 13h6m-6 4h4',
  mic: 'M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0zM5 10v2a7 7 0 0 0 14 0v-2M12 19v3',
  picture: 'M3 4h18v16H3zM4 18l6-6 4 4 3-3 4 4M15 9h.1',
  back: 'M20 12H4m7-7-7 7 7 7',
  next: 'M9 6l6 6-6 6',
  down: 'M6 9l6 6 6-6',
  up: 'M12 20V4m-7 7 7-7 7 7',
  more: 'M5 12h.2m6.8 0h.2m6.8 0h.2',
  plus: 'M12 4v16M4 12h16',
  x: 'M6 6l12 12M6 18 18 6',
  tick: 'M5 12l4 4 10-10',
  branch: 'M6 3v12m0 0c0-7 12-1 12-7M6 15a3 3 0 1 0 .1 0M18 2a3 3 0 1 0 .1 0',
  shell: 'M4 4h16q2 0 2 2v12q0 2-2 2H4q-2 0-2-2V6q0-2 2-2M6 9l3 3-3 3m6 0h5',
  chat: 'M5 4h14q2 0 2 2v10q0 2-2 2h-9l-6 3v-4q-1-1-1-2V6q0-2 2-2zM8 9h8m-8 4h5',
  folder: 'M3 5h6l3 3h9v11H3z',
  pc: 'M3 4h18v13H3zM9 21h6m-3-4v4',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
  new: 'M19 13v6q0 2-2 2H5q-2 0-2-2V7q0-2 2-2h6m-2 7 10-10 3 3-10 10-4 1z',
  diff: 'M5 3h10l4 4v14H5zM9 10h6m-3-3v6m-3 4h6',
  done: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M8 12l3 3 5-6',
  busy: 'M21 12a9 9 0 1 1-9-9M16 4l.5.3M20 8l.2.5',
  wait: 'M12 3a9 9 0 1 0 .1 0M12 8v5m0 3v.1',
  resume: 'M3 11a9 9 0 1 1 3 8M3 4v7h7M12 7v5l4 2',
  attach: 'M20 11L11 20A6 6 0 0 1 3 12L13 2a4 4 0 0 1 6 6L9 18a2 2 0 0 1-3-3l9-9',
  codex: 'M4 6l7 6-7 6m10-1h6',
  claude: 'M12 2v20M2 12h20M5 5l14 14M5 19L19 5M8 3l8 18M3 8l18 8M3 16l18-8M8 21l8-18',
  gemini: 'M12 2Q13 11 22 12Q13 13 12 22Q11 13 2 12Q11 11 12 2Z',
  quote: 'M10 6H4v7h4l-3 5M20 6h-6v7h4l-3 5',
  sendlater: 'M3 8h11M3 12h8M3 16h6M15 15h6m-3-3v6',
  stop: 'M6 6h12v12H6z',
}
const icon = (name, size = 19) =>
  '<svg width="' +
  size +
  '" height="' +
  size +
  '" viewBox="0 0 24 24" class="ic" stroke="currentColor" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
  paths[name] +
  '" stroke-width="' +
  (name === 'more' ? 3.4 : 1.8) +
  '"/></svg>'
const logo =
  '<svg viewBox="0 0 96 61" class="logo" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M0 17C0-2 22-7 30 12Q31 16 33 12C39-4 57-4 63 12Q65 16 66 12C74-7 96-2 96 17C96 34 83 60 68 60C58 60 52 48 48 44C44 48 38 60 28 60C13 60 0 34 0 17ZM32 27a4 4 0 1 0 8 0 4 4 0 1 0-8 0M56 27a4 4 0 1 0 8 0 4 4 0 1 0-8 0"/></svg>'
const esc = (s) =>
  String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
const button = (key, body, cls = '', label = '', disabled = false) =>
  '<button type="button" data-do="' +
  esc(key) +
  '" class="' +
  cls +
  '"' +
  (label ? ' aria-label="' + esc(label) + '"' : '') +
  (disabled ? ' disabled' : '') +
  '>' +
  body +
  '</button>'
const action = (key, symbol, label) => button(key, icon(symbol, 21), 'sq', label)
const names = ['Codex', 'Claude Code', 'Gemini CLI', 'Antigravity CLI']
const agent = (n) =>
  '<span class="mark c' +
  n +
  '" aria-label="' +
  names[n] +
  '">' +
  icon(['codex', 'claude', 'gemini', 'gemini'][n], 20) +
  '</span>'
export { icon, logo, esc, button, action, agent, names }
