import test from 'node:test'
import assert from 'node:assert/strict'
import { setImmediate as tick } from 'node:timers/promises'
import { demo } from '../web/demo.js'

test('mobile navigation and terminal bridge', async (t) => {
  const requests = []
  const writes = []
  const parsed = []
  const events = []
  const deferred = new Set(['terminal'])
  let click
  const root = {
    addEventListener(type, fn) {
      if (type === 'click') click = fn
    },
    querySelector: (selector) => selector === '.source' ? {} : null,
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
      if (deferred.has(req.op)) requests.push({ ...req, reply })
      else if (req.op === 'termPoll') {
        requests.push(req)
        reply({ events: events.splice(0) })
      } else reply({ ...(await demo(req)), pty: true })
    },
  }
  class Terminal {
    textarea = {}
    parser = {
      registerCsiHandler: ({ final }, query) => {
        if (final === 'n') this.query = query
      },
      registerDcsHandler() {},
      registerOscHandler() {},
    }
    attachCustomKeyEventHandler() {}
    onData(fn) { this.data = fn }
    open() {}
    dispose() {}
    write(bytes, callback) {
      writes.push(() => {
        const text = new TextDecoder().decode(bytes)
        if (text === '\x1b[6n') {
          this.query()
          this.data('\x1b[1;1R')
        } else if (text) parsed.push(text)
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
  const view = (id) => ({ id, head: 10, session: { cols: 80, rows: 24 } })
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

  for (const [op, action, result] of [
    ['diff', 'diff:0', { text: '@@ -1 +1 @@\n+wrong project' }],
    ['files', 'files', { text: 'wrong project' }],
    ['changes', 'review', { files: [] }],
  ]) {
    await t.test('ignore stale ' + op + ' after switching projects', async () => {
      await tap('open:preview0')
      if (op === 'files') await tap('attach')
      deferred.add(op)
      await tap(action)
      const pending = requests.at(-1)
      assert.equal(pending.op, op)
      deferred.delete(op)
      window.workyBack()
      await tap('open:preview2')
      const before = root.innerHTML
      assert.match(before, /Atlas/)
      pending.reply(result)
      await tick()
      assert.equal(root.innerHTML, before)
      window.workyBack()
    })
  }
  await t.test('out-of-order diff responses keep the latest path and quoted line together', async () => {
    await tap('open:preview0')
    deferred.add('diff')
    await tap('diff:0')
    const first = requests.at(-1)
    await tap('diff:1')
    requests.at(-1).reply({ text: '@@ -0,0 +1 @@\n+latest' })
    await tick()
    first.reply({ text: '@@ -0,0 +1 @@\n+stale' })
    await tick()
    assert.match(root.innerHTML, /latest/)
    await tap('line:0')
    await tap('quote')
    assert.match(root.innerHTML, /src\/input.test.ts:1/)
    deferred.delete('diff')
    window.workyBack()
  })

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

  events.push(
    { ...output('\x1b[6n'), offset: 6 },
    { type: 'state', payload: btoa('\x1b[6n') },
    { ...output('\x1b[6n'), offset: 10 },
    { ...output('\x1b[6n'), offset: 14 },
  )
  await tap('key:8')
  flush()
  await tick()
  assert.deepEqual(requests.at(-1).replies, [
    { offset: 14, data: '\x1b[1;1R' },
    { offset: 18, data: '\x1b[1;1R' },
  ])
  assert.equal(requests.at(-1).input, undefined)

  events.push({ type: 'reset', cols: 50, rows: 10 })
  await tap('key:8')
  window.workyBack()
  flush()
  assert.equal(parsed.at(-1), 'restored')
})
