import test from 'node:test'
import assert from 'node:assert/strict'
import { setImmediate as tick } from 'node:timers/promises'
import { demo } from '../web/demo.js'

test('mobile terminal ignores stale views and applies controls in xterm write order', async (t) => {
  const requests = []
  const writes = []
  const parsed = []
  const events = []
  let click
  const root = {
    addEventListener(type, fn) {
      if (type === 'click') click = fn
    },
    querySelector: () => null,
    querySelectorAll: () => [],
  }
  const tap = async (action) => {
    assert.ok(root.innerHTML.includes('data-do="' + action + '"'), action)
    click({ target: { closest: () => ({ dataset: { do: action } }) } })
    await tick()
  }
  const phone = {
    token: () => 'test',
    address: () => 'test',
    report() {},
    async post(serial, url, token, body) {
      const req = JSON.parse(body)
      const reply = (data) => window.workyResult(serial, 200, JSON.stringify(data))
      if (req.op === 'terminal') requests.push({ ...req, reply })
      else if (req.op === 'termPoll') {
        requests.push(req)
        reply({ events: events.splice(0) })
      } else reply({ ...(await demo(req)), pty: true })
    },
  }
  class Terminal {
    open() {}
    dispose() {}
    write(bytes, callback) {
      writes.push(() => {
        if (bytes.length) parsed.push(new TextDecoder().decode(bytes))
        callback?.()
      })
    }
    resize(cols, rows) {
      parsed.push([cols, rows])
    }
    reset() {
      parsed.push('reset')
    }
  }
  const flush = () => writes.splice(0).forEach((parse) => parse())
  const output = (text) => ({ type: 'output', payload: btoa(text) })
  const view = (id) => ({ id, session: { cols: 80, rows: 24 } })
  t.mock.method(globalThis, 'setInterval', () => {})
  const browser = {
    window: { WorkyAndroid: phone, Terminal, addEventListener() {} },
    document: { documentElement: { dataset: {} }, querySelector: () => root, addEventListener() {} },
    matchMedia: () => ({ addEventListener() {} }),
    localStorage: { getItem: () => null, setItem() {} },
  }
  for (const [name, value] of Object.entries(browser)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name)
    Object.defineProperty(globalThis, name, { configurable: true, value })
    t.after(() => {
      if (original) Object.defineProperty(globalThis, name, original)
      else delete globalThis[name]
    })
  }
  const terminal = await import('../web/terminal.js')
  t.after(() => terminal.dispose())
  await import('../web/app.js')
  await tick()

  // Returning to the same conversation must not reopen a dismissed terminal list.
  await tap('open:preview0')
  await tap('terminal')
  const list = requests.at(-1)
  window.workyBack()
  await tap('open:preview0')
  list.reply({ sessions: [] })
  await tick()
  assert.doesNotMatch(root.innerHTML, /data-do="pty:new"/)

  const openView = async () => {
    await tap('terminal')
    requests.at(-1).reply({ sessions: [] })
    await tick()
    await tap('pty:new')
    return requests.at(-1)
  }
  // The earlier connection resolves last, after another workspace has taken over.
  const a = await openView()
  window.workyBack()
  await tap('open:preview2')
  const b = await openView()
  assert.notEqual(a.cwd, b.cwd)
  events.push(
    output('before'),
    { type: 'resize', cols: 100, rows: 30 },
    output('after'),
    { type: 'reset', cols: 80, rows: 24 },
    { type: 'state', payload: btoa('restored') },
  )
  b.reply(view('B'))
  await tick()
  a.reply(view('A'))
  await tick()
  assert.deepEqual(requests.filter((r) => r.viewId === 'A'), [{ op: 'termPoll', viewId: 'A', detach: true }])
  await tap('key:8')
  assert.equal(requests.find((r) => r.input === '\r')?.viewId, 'B')
  assert.deepEqual(parsed, [])
  flush()
  assert.deepEqual(parsed, ['before', [100, 30], 'after', 'reset', [80, 24], 'restored'])

  events.push({ type: 'reset', cols: 50, rows: 10 })
  await tap('key:8')
  window.workyBack()
  flush()
  assert.equal(parsed.at(-1), 'restored')
})
