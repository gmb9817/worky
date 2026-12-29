// Exercise real RN components and hooks with host views and OS APIs replaced in Node.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import React from 'react'
import { create, act } from 'react-test-renderer'
import { randomUUID } from 'node:crypto'
const require = createRequire(import.meta.url)
globalThis.IS_REACT_ACT_ENVIRONMENT = true
const mocks = {
  '../assets/icon.png': 1,
  'react-native': {
    View: 'View',
    Text: 'Text',
    Pressable: 'Pressable',
    ScrollView: 'ScrollView',
    TextInput: 'TextInput',
    Modal: ({ visible, children }) => (visible ? children : null),
    Platform: { OS: 'android' },
    StyleSheet: { create: (x) => x, hairlineWidth: 1 },
    Alert: {
      alert: (message) => {
        throw Error(message)
      },
    },
  },
  expo: { requireOptionalNativeModule: () => null },
  'expo-crypto': { randomUUID },
  'expo-image-picker': {},
  'expo-image-manipulator': {},
  '@expo/vector-icons/Feather': 'Icon',
}
for (const ext of ['.tsx', '.ts'])
  require.extensions[ext] = (mod, file) => {
    const original = mod.require.bind(mod)
    mod.require = (name) => mocks[name] ?? original(name)
    const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
      fileName: file,
      compilerOptions: {
        esModuleInterop: true,
        jsx: ts.JsxEmit.React,
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    })
    mod._compile(outputText, file)
  }
const { Chat } = require('../src/Chat.tsx')
const { Client, draft } = require('../src/protocol.ts')
test('RN approval keeps the queue separate and allows cancel before answering', async () => {
  const client = new Client(null, true),
    id = 'preview1',
    d = draft()
  let screen
  async function refresh() {
    const { active: session, trees } = await client.api('sync', { id })
    const element = React.createElement(Chat, {
      session,
      draft: d,
      tree: trees[1],
      client,
      nav: { back() {} },
      refresh,
    })
    if (screen) screen.update(element)
    else screen = create(element)
  }
  async function press(label) {
    const button = screen.root.findAllByType('Pressable').find((n) => n.props.accessibilityLabel === label)
    assert.ok(button && !button.props.disabled, label)
    await act(async () => button.props.onPress())
  }
  await act(refresh)
  try {
    await act(async () => screen.root.findByType('TextInput').props.onChangeText('나중에 실행'))
    await press('전송')
    const current = async () => (await client.api('sync', { id })).active
    assert.equal((await current()).queue.length, 1)
    await press('예약 취소')
    assert.equal((await current()).queue.length, 0)
    assert.equal((await current()).pending.length, 1)
    await press('거절')
    assert.equal((await current()).pending.length, 0)
    assert.equal((await current()).busy, false)
  } finally {
    await act(async () => screen.unmount())
  }
})
test('RN chat resumes an ended session, selects effort, then sends and clears only accepted text', async () => {
  const client = new Client(null, true),
    id = 'preview3',
    d = draft()
  let screen
  async function refresh() {
    const { active: session, trees } = await client.api('sync', { id })
    const element = React.createElement(Chat, {
      session,
      draft: d,
      tree: trees[0],
      client,
      nav: { back() {} },
      refresh,
    })
    if (screen) screen.update(element)
    else screen = create(element)
  }
  const button = (label) =>
    screen.root.findAllByType('Pressable').find((n) => n.props.accessibilityLabel === label)
  async function press(label) {
    const target = button(label)
    assert.ok(target, label)
    assert.ok(!target.props.disabled, label)
    await act(async () => target.props.onPress())
  }
  await act(refresh)
  try {
    await act(async () => screen.root.findByType('TextInput').props.onChangeText('다음 요청'))
    await press('다시 연결')
    assert.equal(d.text, '다음 요청')
    await press('생각 · 보통')
    await press('높음')
    assert.equal(d.effort, 'high')
    await press('전송')
    assert.equal(d.text, '')
    const { active } = await client.api('sync', { id })
    assert.equal(active.messages.at(-1).text, '다음 요청')
    assert.equal(active.effort, 'high')
    await press('중지')
  } finally {
    await act(async () => screen.unmount())
  }
})

const backHandlers = new Set()
const rn = mocks['react-native']
Object.assign(rn, {
  FlatList: ({ data, renderItem }) =>
    React.createElement(
      'FlatList',
      null,
      data.map((item, index) =>
        React.createElement(React.Fragment, { key: index }, renderItem({ item, index })),
      ),
    ),
  BackHandler: {
    addEventListener: (name, fn) => {
      backHandlers.add(fn)
      return { remove: () => backHandlers.delete(fn) }
    },
  },
  useWindowDimensions: () => ({ width: 375, height: 740 }),
  AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) },
  StatusBar: 'StatusBar',
  KeyboardAvoidingView: 'KeyboardAvoidingView',
  Image: 'Image',
  ActivityIndicator: 'Spinner',
})
mocks['react-native-safe-area-context'] = { SafeAreaProvider: 'Provider', SafeAreaView: 'Safe' }
mocks['@react-native-async-storage/async-storage'] = { getItem: async () => null, setItem: async () => {} }
mocks['expo-camera'] = { useCameraPermissions: () => [{ granted: true }, null], CameraView: 'Camera' }
mocks['expo-clipboard'] = {}
const { default: App } = require('../src/App.tsx')
const { TerminalPage } = require('../src/Terminal.tsx')
const { Files, Git } = require('../src/Workspace.tsx')
const { ApiError } = require('../src/protocol.ts')
async function mount(t, element) {
  let screen
  await act(async () => {
    screen = create(element)
  })
  t.after(async () => {
    await act(async () => screen.unmount())
  })
  const find = (label) =>
    screen.root
      .findAllByType('Pressable')
      .find(
        (n) =>
          n.props.accessibilityLabel === label ||
          n.findAllByType('Text').some((x) => x.props.children === label),
      )
  const tap = async (label) => {
    const node = find(label)
    assert.ok(node, label)
    assert.ok(!node.props.disabled, label)
    await act(async () => {
      node.props.onPress()
    })
  }
  const back = async () => {
    await act(async () => {
      assert.ok([...backHandlers].reverse().some((fn) => fn()))
    })
  }
  const update = async (next) => act(async () => screen.update(next))
  return { screen, find, tap, back, update }
}
test('project navigation cannot attach a different project to a prior chat', async (t) => {
  const { tap, find, back } = await mount(t, React.createElement(App))
  await tap('예시 대화 둘러보기')
  await tap('한글 입력 오류 수정')
  await tap('작업 메뉴')
  await tap('새 대화')
  await tap('Atlas')
  await tap('파일')
  await tap('src')
  await tap('TerminalView.tsx')
  assert.equal(find('경로 인용'), undefined)
  await back()
  assert.ok(find('TerminalView.tsx'))
  await back()
  assert.ok(find('src'))
  await back()
  await back()
  await back()
  await tap('작업 메뉴')
  await tap('파일 · 코드 인용')
  await tap('src')
  await tap('TerminalView.tsx')
  await tap('경로 인용')
  assert.ok(find('인용 제거'))
})
test('approval fields persist per request until resolution and the compact composer scrolls', async (t) => {
  const client = new Client(null, true),
    d = draft()
  const { active, trees } = await client.api('sync', { id: 'preview0' })
  const pending = [{ key: 'q1', label: 'Question', questions: [{ id: 'constructor', question: 'Name?' }] }]
  function chat(requests) {
    return React.createElement(Chat, {
      session: { ...active, pending: requests },
      draft: d,
      client,
      nav: { back() {} },
      tree: trees[0],
    })
  }
  const { screen, update } = await mount(t, chat(pending))
  const field = () => screen.root.findAllByType('TextInput')[0]
  await act(async () => field().props.onChangeText('draft value'))
  await update(null)
  await update(chat(pending))
  assert.equal(field().props.value, 'draft value')
  await act(async () =>
    screen.root
      .findAllByType('View')
      .find((n) => n.props.onLayout)
      .props.onLayout({ nativeEvent: { layout: { height: 190 } } }),
  )
  const tray = screen.root.findAllByType('ScrollView').find((x) => x.props.style?.maxHeight)
  assert.ok(tray.props.style.maxHeight <= 50)
  assert.equal(tray.findAllByType('TextInput').length, 0)
  await update(chat([]))
  assert.equal(d.answers.size, 0)
})
test('Android back closes a patch without clearing the commit message', async (t) => {
  const status = {
    branch: 'main',
    files: [{ index: 'M', worktree: '.', path: 'one' }],
    branches: [],
    stamp: 'v',
  }
  const client = { api: async (op) => (op === 'gitStatus' ? status : { text: '@@ -1 +1 @@\n+line' }) }
  const { screen, tap, back } = await mount(
    t,
    React.createElement(Git, {
      client,
      nav: { back: assert.fail },
      tree: { cwd: 'a', branch: 'main' },
      gitRevision: 0,
      refreshGit: assert.fail,
    }),
  )
  await act(async () => screen.root.findByType('TextInput').props.onChangeText('draft message'))
  await tap('M   one')
  await back()
  assert.equal(screen.root.findByType('TextInput').props.value, 'draft message')
})
test('terminal reattaches without replay, keeps rejected input and closes console on Back', async (t) => {
  const alerts = []
  t.mock.method(rn.Alert, 'alert', (_, message) => alerts.push(message))
  const ids = [],
    sent = []
  let reject = true
  const session = { id: 'original', name: 'shell', cols: 80, rows: 24 }
  const client = {
    api: async (op, b) => {
      if (op === 'terminal') {
        if (!b.sessionId) return { sessions: [session] }
        ids.push(b.sessionId)
        return { id: 'view' + ids.length, session, head: 0 }
      }
      if (b.input) {
        sent.push(b.input)
        if (reject) throw new ApiError('input rejected', 400)
      }
      return { events: [], exited: false, removed: false, info: {} }
    },
  }
  const page = (foreground) =>
    React.createElement(TerminalPage, { client, nav: { back: assert.fail }, tree: { cwd: 'a' }, foreground })
  const { screen, tap, update, back, find } = await mount(t, page(true))
  await tap('새 셸 열기')
  const field = () => screen.root.findByType('TextInput')
  await act(async () => field().props.onChangeText('한'.repeat(21846)))
  await tap('전송')
  assert.equal(sent.length, 0)
  await act(async () => field().props.onChangeText('test'))
  await tap('전송')
  assert.equal(field().props.value, 'test')
  assert.equal(alerts.length, 2)
  await update(page(false))
  await update(page(true))
  assert.deepEqual(ids, ['new', 'original'])
  assert.equal(field().props.value, 'test')
  assert.deepEqual(sent, ['test'])
  reject = false
  await tap('전송')
  assert.equal(field().props.value, '')
  await back()
  assert.ok(find('새 셸 열기'))
})

test('branch switch refreshes the PC tree cache and underlying project screen', async (t) => {
  const original = Client.prototype.api
  let disk = 'before',
    cached = 'before'
  const requests = []
  t.mock.method(Client.prototype, 'api', async function (op, args) {
    if (op === 'sync') {
      const data = await original.call(this, op, args)
      if (args.refresh) cached = disk
      data.trees[2].branch = cached
      data.pty = true
      return data
    }
    if (op === 'gitStatus') return { branch: disk, branches: [{ name: 'after' }], files: [], stamp: 'ok' }
    if (op === 'gitAction') {
      requests.push(args.action)
      return { id: 'job' }
    }
    if (op === 'gitResult') {
      disk = 'after'
      return { done: true }
    }
    throw Error(op)
  })
  t.mock.method(rn.Alert, 'alert', (_title, _body, buttons) => buttons?.at(-1).onPress())
  const { tap, screen, back } = await mount(t, React.createElement(App))
  await tap('예시 대화 둘러보기')
  await tap('프로젝트')
  await tap('Atlas')
  await tap('Git · 변경 및 브랜치')
  await tap('브랜치')
  await tap('after · 전환')
  assert.deepEqual(requests, ['switch'])
  await back()
  assert.ok(screen.root.findAllByType('Text').some((n) => n.props.children === 'after'))
})

test('external Git watch change reloads the branch once and refreshes the parent tree', async (t) => {
  let loads = 0
  const refreshed = []
  const client = {
    api: async (op) => {
      assert.equal(op, 'gitStatus')
      const branch = ++loads === 1 ? 'main' : 'other'
      return { branch, stamp: branch, files: [], branches: [] }
    },
  }
  const element = (watch) =>
    React.createElement(Git, {
      client,
      nav: { back: assert.fail },
      tree: { cwd: 'a', branch: 'main' },
      gitRevision: 0,
      watch,
      refreshGit: (reload) => refreshed.push(reload),
    })
  const { update, screen } = await mount(t, element('one'))
  await update(element('two'))
  await update(element('two'))
  assert.equal(loads, 2)
  assert.deepEqual(refreshed, [false])
  assert.ok(screen.root.findAllByType('Text').some((n) => String(n.props.children).includes('other')))
})

test('discard requires explicit confirmation and sends the inspected Git patch version', async (t) => {
  let confirmation
  t.mock.method(rn.Alert, 'alert', (_, body, buttons) => {
    if (buttons) confirmation = buttons
  })
  const actions = []
  const client = {
    async api(op, args) {
      if (op === 'gitStatus')
        return {
          branch: 'main',
          stamp: 'tree',
          files: [{ path: 'a', index: '.', worktree: 'M' }],
          branches: [],
        }
      if (op === 'gitPatch') {
        assert.equal(args.stamp, 'tree')
        return { version: 'inspected', text: '+changed' }
      }
      if (op === 'gitAction') {
        actions.push(args)
        return { id: 'job' }
      }
      assert.equal(op, 'gitResult')
      return { done: true }
    },
  }
  const { tap } = await mount(
    t,
    React.createElement(Git, {
      client,
      tree: { cwd: 'repo', branch: 'main' },
      nav: { back: assert.fail },
      refreshGit() {},
      gitRevision: 0,
    }),
  )
  await tap('M   a')
  await tap('변경 버리기')
  assert.equal(actions.length, 0)
  assert.equal(confirmation[0].style, 'cancel')
  assert.equal(confirmation[1].style, 'destructive')
  await act(async () => confirmation[1].onPress())
  assert.equal(actions.length, 1)
  assert.deepEqual([actions[0].action, actions[0].file, actions[0].version], ['discard', 'a', 'inspected'])
})

test('late diff data cannot overwrite a newly selected file', async (t) => {
  const stale = Promise.withResolvers()
  const client = {
    async api(op, { path }) {
      if (op === 'changes')
        return {
          files: [
            { name: 'one', new: true },
            { name: 'two', new: true },
            { name: 'image', binary: true },
          ],
        }
      return path === 'one' ? stale.promise : { text: '+fresh' }
    },
  }
  const { screen, tap, back, find } = await mount(
    t,
    React.createElement(Files, {
      client,
      tree: { cwd: 'a' },
      nav: { back: assert.fail },
      changes: true,
    }),
  )
  assert.ok(find('image   바이너리').props.disabled)
  await tap('one   신규')
  await back()
  await tap('two   신규')
  await act(async () => stale.resolve({ text: '+stale' }))
  const content = screen.root.findAllByType('Text').map((n) => n.props.children)
  assert.ok(content.includes('+fresh'))
  assert.ok(!content.includes('+stale'))
})

test('a terminal attachment that finishes after leaving the page is detached', async (t) => {
  const pending = Promise.withResolvers()
  const detach = []
  const client = {
    async api(op, args) {
      if (op === 'terminal') return args.sessionId ? pending.promise : { sessions: [] }
      detach.push([op, args])
    },
  }
  const { tap, update } = await mount(
    t,
    React.createElement(TerminalPage, {
      client,
      tree: { cwd: 'a' },
      nav: { back: assert.fail },
      foreground: true,
    }),
  )
  await tap('새 셸 열기')
  await update(null)
  await act(async () => pending.resolve({ id: 'old' }))
  assert.deepEqual(detach, [['termPoll', { viewId: 'old', detach: true }]])
})

test('a rejected native pairing never opens a workspace', async (t) => {
  const { Pair } = require('../src/Home.tsx')
  const errors = []
  t.mock.method(rn.Alert, 'alert', (_, message) => errors.push(message))
  const { tap, screen } = await mount(
    t,
    React.createElement(Pair, {
      bridge: {
        pair: async () => {
          throw Error('storage unavailable')
        },
      },
      join: assert.fail,
    }),
  )
  await tap('직접 연결 · 고급 설정')
  await act(async () => screen.root.findAllByType('TextInput').at(-1).props.onChangeText('test'))
  await tap('연결')
  assert.deepEqual(errors, ['storage unavailable'])
})

test('Android system Back leaves the pairing camera', async (t) => {
  const { Pair } = require('../src/Home.tsx')
  const { screen, tap, back, find } = await mount(
    t,
    React.createElement(Pair, { bridge: {}, join: assert.fail }),
  )
  await tap('QR 코드 스캔')
  assert.equal(screen.root.findAllByType('Camera').length, 1)
  await back()
  assert.ok(find('연결 링크 붙여넣기'))
})
for (const ack of [true, false])
  test('terminal write completed during suspension, acknowledged=' + ack, async (t) => {
    const session = { id: 'p', cols: 80, rows: 28, name: 'shell' }
    const result = { events: [], info: {}, exited: false, removed: false }
    let resolve,
      reject,
      attachments = 0,
      sends = 0
    const client = {
      api: async (op, b) => {
        if (op === 'terminal')
          return b.sessionId ? { session, id: String(++attachments), head: 0 } : { sessions: [session] }
        if (!b.input) return result
        sends++
        return new Promise((ok, err) => {
          resolve = ok
          reject = err
        })
      },
    }
    const page = (foreground) =>
      React.createElement(TerminalPage, {
        client,
        tree: { cwd: 'a' },
        nav: { back: assert.fail },
        foreground,
      })
    const { screen, tap, find, update } = await mount(t, page(true))
    const field = () => screen.root.findByType('TextInput')
    await tap('새 셸 열기')
    await act(async () => field().props.onChangeText('once'))
    await tap('전송')
    await update(page(false))
    await act(async () => {
      if (ack) resolve(result)
      else reject(Error('offline'))
    })
    await update(page(true))
    assert.equal(sends, 1)
    assert.equal(field().props.value, ack ? '' : 'once')
    assert.equal(!!find('확인했어요'), !ack)
    if (!ack) {
      assert.equal(find('전송').props.disabled, true)
      await tap('확인했어요')
      assert.equal(!!find('전송').props.disabled, false)
    }
  })
