import test from 'node:test'
import assert from 'node:assert/strict'
import { setImmediate as tick } from 'node:timers/promises'
import { demo } from '../web/demo.js'
import { Session } from '../server/session.mjs'
import { acpSession } from './acp-fixture.mjs'

test('demo drains queued work after approval and during a seeded task', async (t) => {
  const { demo: run } = await import('../web/demo.js?queue')
  t.mock.timers.enable({ apis: ['setTimeout'] })
  for (const id of ['preview1', 'preview2']) {
    const { model, effort } = (await run({ op: 'sync', id })).active
    for (const text of ['first', 'second'])
      await run({ op: 'send', id, text, model, effort, mode: 'queue' })
    if (id === 'preview1') await run({ op: 'answer', id, value: 'accept' })
    for (let i = 0; i < 3; i++) t.mock.timers.tick(6000)
    const { active } = await run({ op: 'sync', id })
    assert.equal(active.busy, false)
    assert.deepEqual(active.queue, [])
    assert.deepEqual(active.messages.filter((m) => m.mine).slice(-2).map((m) => m.text), ['first', 'second'])
  }
})
test('mobile navigation and terminal bridge', async (t) => {
  const requests = []
  const writes = []
  const parsed = []
  const events = []
  const deferred = new Set(['terminal'])
  const handlers = {}
  const tty = { value: '' }
  const toast = { hidden: true }
  const termStatus = {}, restart = {}
  const pane = { scrollTop: 0, scrollHeight: 900, clientHeight: 400, classList: { contains: () => false } }
  const fields = { '#tty': tty, '.filters': {}, '#rows': {} }
  const root = {
    addEventListener(type, fn) {
      handlers[type] = fn
    },
    querySelector(selector) {
      const html = this.innerHTML || ''
      if (selector === '.source') return html.includes('class="pane source"') ? pane : null
      if (selector === '.thread,.main .pane' || selector === '.main .pane')
        return html.includes('class="pane') && !html.includes('id="rows"') ? pane : null
      return fields[selector] || null
    },
    querySelectorAll: () => [],
  }
  const tap = async (action) => {
    assert.ok(root.innerHTML.includes('data-do="' + action + '"'), action)
    handlers.click({ target: { closest: () => ({ dataset: { do: action } }) } })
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
    document: {
      documentElement: { dataset: {} },
      querySelector: (selector) => ({ '#toast': toast, '#termStatus': termStatus, '#termRestart': restart })[selector] || root,
      querySelectorAll: (selector) => selector === '.keyInput' ? [tty] : [],
      addEventListener() {},
    },
    matchMedia: () => ({ addEventListener() {} }),
    localStorage: { getItem: () => '{bad', setItem() { throw Error('quota') } },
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

  await t.test('worktree Git checks the viewed patch and requires confirmation to discard', async (t) => {
    const { GitPanel } = await import('../web/git.js')
    const panel = new GitPanel('worky')
    const before = globalThis.confirm
    t.after(() => {
      if (before) globalThis.confirm = before
      else delete globalThis.confirm
      deferred.delete('gitStatus')
      deferred.delete('gitPatch')
    })
    deferred.add('gitStatus')
    deferred.add('gitPatch')
    const status = { files: [{ path: '한글.txt', index: '.', worktree: 'M' }], branches: [], stamp: 'snapshot' }
    const refresh = panel.refresh()
    requests.at(-1).reply(status)
    await refresh
    const open = panel.select(0, 'work')
    const req = requests.at(-1)
    assert.equal(req.file, '한글.txt')
    assert.equal(req.stamp, 'snapshot')
    req.reply({ version: 'before', text: '+<script>' })
    await open
    assert.match(panel.view(), /&lt;script&gt;/)
    globalThis.confirm = () => false
    assert.equal(panel.prepare('discard'), undefined)
    globalThis.confirm = () => true
    assert.equal(panel.prepare('discard').version, 'before')
    const update = panel.refresh()
    requests.at(-1).reply(status)
    await tick()
    const pending = requests.at(-1)
    assert.equal(pending.op, 'gitPatch')
    panel.back()
    pending.reply({ version: 'after', text: 'not visible' })
    await update
    assert.equal(panel.patch, null)
  })
  await t.test('filter totals match the live query even with unavailable preferences', async () => {
    await tap('search')
    handlers.input({ target: { id: 'search', value: '한글 입력 오류 수정' } })
    assert.match(fields['.filters'].innerHTML, /전체 1.*답변 필요 0.*진행 중 0/)
    await tap('search')
  })
  await t.test('empty review can refresh and open patches with or without source rows', async () => {
    await tap('open:preview2')
    await tap('menu')
    await tap('review')
    assert.match(root.innerHTML, /변경 파일이 없어요/)
    deferred.add('changes')
    await tap('refresh')
    requests.at(-1).reply({ files: [
      { name: 'mode', add: 0, del: 0 }, { name: 'image', binary: true, add: 0, del: 0 },
      { name: 'empty', new: true, add: 0, del: 0 }, { name: 'normal', add: 1, del: 0 },
    ] })
    await tick()
    deferred.delete('changes')
    assert.match(root.innerHTML, /data-do="diff:1"[^>]*disabled/)
    deferred.add('diff')
    for (const [index, text, expected, quotable] of [
      [0, 'old mode 100644\nnew mode 100755', 'new mode 100755', false],
      [2, '', '빈 파일', false],
      [3, '@@ -0,0 +1 @@\n+content', 'content', true],
    ]) {
      pane.scrollTop = 230
      await tap('diff:' + index)
      requests.at(-1).reply({ text })
      await tick()
      assert.equal(toast.hidden, true, toast.textContent)
      assert.ok(root.innerHTML.includes(expected))
      assert.equal(root.innerHTML.includes('data-do="quote"'), quotable)
      assert.equal(pane.scrollTop, 0)
      window.workyBack()
    }
    deferred.delete('diff')
    window.workyBack()
    window.workyBack()
  })
  await t.test('file navigation starts at the top even for an empty file', async () => {
    await tap('open:preview0')
    await tap('menu')
    pane.scrollTop = 250
    await tap('files')
    assert.equal(pane.scrollTop, 0)
    await tap('browse:0')
    deferred.add('files')
    pane.scrollTop = 180
    await tap('browse:0')
    requests.at(-1).reply({ text: '' })
    await tick()
    deferred.delete('files')
    assert.match(root.innerHTML, /class="filesCode"><\/pre>/)
    assert.equal(pane.scrollTop, 0)
    assert.equal(toast.hidden, true, toast.textContent)
    await tap('back')
    await tap('back')
    await tap('back')
    await tap('back')
  })
  await t.test('a question resolved on another phone during composition cannot send a stale answer', async (t) => {
    deferred.add('sync')
    deferred.add('answer')
    t.after(() => {
      deferred.delete('sync')
      deferred.delete('answer')
      window.workyBack()
    })
    await tap('open:preview0')
    const data = await demo({ op: 'sync', id: 'preview0' })
    data.active.pending = [{ key: 'old', label: 'Question', questions: [{ id: 'q', question: '?' }] }]
    requests.at(-1).reply(data)
    await tick()
    window.workyResume()
    handlers.compositionstart()
    data.active.pending = []
    requests.at(-1).reply(data)
    await tick()
    handlers.compositionend()
    await tap('answer:old')
    assert.equal(requests.at(-1).op, 'sync')
    assert.equal(toast.hidden, true, toast.textContent)
    assert.doesNotMatch(root.innerHTML, /data-do="answer:old"/)
  })
  await t.test('an update arriving during IME composition is visible even without another poll', async (t) => {
    await tap('open:preview0')
    deferred.add('sync')
    t.after(() => {
      deferred.delete('sync')
      window.workyBack()
    })
    window.workyResume()
    handlers.compositionstart()
    const data = await demo({ op: 'sync', id: 'preview0' })
    data.active.messages.push({ text: '조합 중에 도착한 답변' })
    requests.at(-1).reply(data)
    await tick()
    assert.doesNotMatch(root.innerHTML, /조합 중에 도착한 답변/)
    handlers.compositionend()
    await new Promise((resolve) => setTimeout(resolve, 0))
    assert.match(root.innerHTML, /조합 중에 도착한 답변/)
  })

  await t.test('steering follows queued turns without overwriting the next draft selection', async (t) => {
    const steered = []
    const session = new Session({
      id: 'preview0', cwd: 'worky', agent: 'codex',
      models: ['first', 'second'].map((id) => ({ id, label: id, efforts: ['low', 'medium', 'high'] })),
      driver: { start() {}, steer(m) { steered.push(m) } },
    })
    await session.send({ mode: 'start', text: 'initial', model: 'first', effort: 'medium' })
    await session.send({ mode: 'queue', text: 'next', model: 'first', effort: 'high' })
    await session.send({ mode: 'queue', text: 'last', model: 'second', effort: 'high' })
    deferred.add('sync')
    deferred.add('send')
    t.after(() => {
      deferred.delete('sync')
      deferred.delete('send')
      window.workyBack()
    })
    const sync = async () => {
      const data = await demo({ op: 'sync' })
      assert.equal(requests.at(-1).op, 'sync')
      requests.at(-1).reply({ ...data, active: session.view(), revision: session.version })
      await tick()
    }
    await tap('open:preview0')
    await sync()
    await tap('effort')
    await tap('level:low')
    await tap('mode')
    await tap('now')
    window.workyVoice(session.id, 'additional instructions')
    assert.ok(root.innerHTML.includes('생각 · 보통'))
    for (const model of ['first', 'second']) {
      session.finish()
      await tick()
      window.workyResume()
      await sync()
      assert.ok(root.innerHTML.includes('생각 · 높음'), 'display the active effort')
      assert.ok(root.innerHTML.includes('<span>' + model + '</span>'), 'display the active model')
      assert.ok(root.innerHTML.includes('additional instructions'))
    }
    await tap('send')
    const request = requests.at(-1)
    assert.equal(request.mode, 'steer')
    assert.equal(request.runId, session.view().runId)
    await session.send(request)
    assert.equal(steered[0].text, 'additional instructions')
    assert.equal(steered[0].model, 'second')
    assert.equal(steered[0].effort, 'high')
    request.reply(session.view())
    await tick()
    await sync()
    assert.ok(root.innerHTML.includes('작업 후 전송'))
    assert.ok(root.innerHTML.includes('<span>first</span>'))
    assert.ok(root.innerHTML.includes('생각 · 낮음'))
  })

  for (const agent of ['gemini', 'agy']) {
    await t.test(agent + ' preserves A/high while a queued B/low starts', async (t) => {
      const { session, prompts, finish } = acpSession(agent)
      session.id = agent === 'gemini' ? 'preview2' : 'preview3'
      await session.send({ mode: 'start', model: 'A', effort: 'low', text: 'initial' })
      await session.send({ mode: 'queue', model: 'B', text: 'next' })
      deferred.add('sync')
      deferred.add('send')
      t.after(() => {
        deferred.delete('sync')
        deferred.delete('send')
        window.workyBack()
      })
      const sync = async () => {
        const data = await demo({ op: 'sync' })
        assert.equal(requests.at(-1).op, 'sync')
        requests.at(-1).reply({ ...data, active: session.view(), revision: session.version })
        await tick()
      }
      await tap('open:' + session.id)
      await sync()
      await tap('effort')
      await tap('level:high')
      window.workyVoice(session.id, 'draft for A')
      await finish()
      window.workyResume()
      await sync()
      const html = root.innerHTML
      await tap('send')
      const req = requests.at(-1)
      try {
        await session.send(req)
      } finally {
        req.reply(session.view())
        await tick()
        await sync()
      }
      assert.deepEqual([req.mode, req.model, req.effort, req.text], ['queue', 'A', 'high', 'draft for A'])
      assert.ok(html.includes('<span>A</span>') && html.includes('생각 · 높음'))
      await finish()
      assert.deepEqual(prompts.at(-1), ['A', 'high', 'draft for A'])
    })
  }

  await t.test('a delayed send in another conversation cannot block or clear the current draft', async (t) => {
    deferred.add('send')
    t.after(() => {
      deferred.delete('send')
      window.workyBack()
    })
    await tap('open:preview0')
    window.workyVoice('preview0', 'first request')
    await tap('send')
    const first = requests.at(-1)
    window.workyBack()
    await tap('open:preview2')
    window.workyVoice('preview2', 'second request')
    await tap('send')
    const second = requests.at(-1)
    first.reply((await demo({ op: 'sync', id: first.id })).active)
    await tick()
    assert.equal(second.id, 'preview2')
    assert.equal(second.text, 'second request')
    window.workyVoice('preview2', 'more text')
    second.reply((await demo({ op: 'sync', id: second.id })).active)
    await tick()
    assert.ok(root.innerHTML.includes('second request more text'))
  })

  await t.test('a slow Git scan cannot hold the send button after PC acknowledgement', async (t) => {
    await tap('open:preview0')
    deferred.add('send')
    deferred.add('changes')
    const from = requests.length
    t.after(() => {
      deferred.delete('send')
      deferred.delete('changes')
      window.workyBack()
    })
    window.workyVoice('preview0', 'first')
    await tap('send')
    requests.at(-1).reply((await demo({ op: 'sync', id: 'preview0' })).active)
    await tick()
    const scan = requests.at(-1)
    assert.equal(scan.op, 'changes')
    window.workyVoice('preview0', 'follow up')
    await tap('send')
    const sends = requests.slice(from).filter((r) => r.op === 'send')
    deferred.delete('changes')
    scan.reply({ files: [] })
    if (sends[1]) sends[1].reply((await demo({ op: 'sync', id: 'preview0' })).active)
    await tick()
    assert.deepEqual(sends.map((s) => s.text), ['first', 'follow up'])
  })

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
  await t.test('double tapping terminal text sends the buffer only once', async () => {
    deferred.add('termPoll')
    tty.value = 'hello'
    await tap('write')
    await tap('write')
    const pending = requests.at(-1)
    deferred.delete('termPoll')
    pending.reply({ events: [] })
    await tick()
    assert.equal(tty.value, '')
    assert.equal(requests.filter((req) => req.input === 'hello').length, 1)
  })
  await t.test('a restarted terminal enables input and updates the reported state and model', async () => {
    deferred.add('termPoll')
    await tap('key:8')
    requests.at(-1).reply({ events: [], exited: true, info: { exitCode: 0 } })
    await tick()
    assert.equal(tty.disabled, true)
    assert.equal(restart.hidden, false)
    await tap('key:8')
    deferred.delete('termPoll')
    requests.at(-1).reply({ events: [], exited: false, info: { state: 'waiting', model: 'test-model' } })
    await tick()
    assert.equal(tty.disabled, false)
    assert.equal(restart.hidden, true)
    assert.match(termStatus.textContent, /답변 필요.*test-model/)
  })

  events.push({ type: 'reset', cols: 50, rows: 10 })
  await tap('key:8')
  window.workyBack()
  flush()
  assert.equal(parsed.at(-1), 'restored')
})
