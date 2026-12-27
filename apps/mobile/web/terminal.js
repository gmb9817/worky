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
// xterm uses onData for both typing and replies. Only forward answers emitted
// during query parsing. Explicit user input goes through key() separately.
function queryReplies(screen, offsets, head, send) {
  const parser = screen.parser
  let answering = false
  const replies = []
  const query = () => {
    if (!answering) {
      answering = true
      queueMicrotask(() => {
        answering = false
        if (replies.length) send(replies.splice(0))
      })
    }
    return false
  }
  for (const spec of [
    { final: 'c' }, { prefix: '>', final: 'c' }, { prefix: '=', final: 'c' },
    { final: 'n' }, { prefix: '?', final: 'n' }, { final: 't' },
    { intermediates: '$', final: 'p' }, { prefix: '?', intermediates: '$', final: 'p' },
    { prefix: '?', final: 'u' }, { prefix: '>', final: 'q' },
  ]) parser.registerCsiHandler(spec, query)
  for (const intermediates of ['$', '+']) parser.registerDcsHandler({ intermediates, final: 'q' }, query)
  for (const code of [4, 10, 11, 12]) parser.registerOscHandler(code, query)
  screen.onData((data) => {
    const offset = offsets[0]
    if (answering && offset > head) replies.push({ offset, data })
  })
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
    scrollback: 4000,
    theme: { background: '#101215' },
  })
  term.open(document.querySelector('#vt'))
  // disableStdin would suppress query replies too.
  term.textarea.readOnly = true
  term.attachCustomKeyEventHandler(() => false)
  const offsets = []
  const pull = (input, replies) => {
    inflight = inflight
      .then(async () => {
        if (epoch !== generation) return
        const r = await api('termPoll', { viewId: result.id, input, replies })
        if (epoch !== generation) return
        for (const frame of r.events) {
          if (frame.type === 'reset' || frame.type === 'resize') {
            // xterm parses writes asynchronously. Run controls in the same queue as output.
            term.write(empty, () => {
              if (epoch !== generation) return
              if (frame.type === 'reset') term.reset()
              term.resize(frame.cols, frame.rows)
            })
          } else if (frame.payload) {
            const bytes = Uint8Array.from(atob(frame.payload), (c) => c.charCodeAt(0))
            offsets.push(frame.type === 'output' ? frame.offset + bytes.length : null)
            term.write(bytes, () => offsets.shift())
          }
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
  queryReplies(term, offsets, result.head, (replies) => {
    if (epoch === generation) pull(undefined, replies)
  })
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
