import { api } from './api.js'
const empty = new Uint8Array(0)
let term,
  handle,
  view,
  timeout,
  size = 13,
  generation = 0
let inflight = Promise.resolve()
export function detach(viewId) {
  api('termPoll', { viewId, detach: true }).catch(() => {})
}
export function dispose() {
  generation++
  clearTimeout(timeout)
  if (view) detach(view.id)
  view = null
  term?.dispose()
  term = null
  handle = null
  inflight = Promise.resolve()
}
export function start(result, onError) {
  dispose()
  view = result
  const epoch = generation
  term = new window.Terminal({
    cols: result.session.cols,
    rows: result.session.rows,
    fontSize: size,
    fontFamily: 'Consolas,monospace',
    disableStdin: true,
    scrollback: 4000,
    theme: { background: '#101215' },
  })
  term.open(document.querySelector('#vt'))
  const pull = (input) => {
    inflight = inflight
      .then(async () => {
        if (epoch !== generation) return
        const r = await api('termPoll', { viewId: result.id, input })
        if (epoch !== generation) return
        for (const frame of r.events) {
          if (frame.type === 'reset' || frame.type === 'resize') {
            // xterm parses writes asynchronously. Run controls in the same queue as output.
            term.write(empty, () => {
              if (epoch !== generation) return
              if (frame.type === 'reset') term.reset()
              term.resize(frame.cols, frame.rows)
            })
          } else if (frame.payload) term.write(Uint8Array.from(atob(frame.payload), (c) => c.charCodeAt(0)))
        }
        if (r.exited) document.querySelectorAll('.keyInput').forEach((el) => (el.disabled = true))
      })
      .catch((e) => {
        if (epoch === generation) {
          dispose()
          onError(e)
        }
      })
    return inflight
  }
  handle = pull
  async function poll() {
    if (epoch !== generation) return
    await pull()
    if (epoch === generation) timeout = setTimeout(poll, 350)
  }
  poll()
}
export function key(value) {
  if (!handle) throw Error('터미널이 연결되지 않았어요.')
  return handle(value)
}
export function zoom(delta) {
  size = Math.min(28, Math.max(7, size + delta))
  if (term) term.options.fontSize = size
  const log = document.querySelector('.term')
  if (log) log.style.fontSize = size + 'px'
}
