import test from 'node:test'
import assert from 'node:assert/strict'
import { PassThrough } from 'node:stream'
import { setImmediate as tick } from 'node:timers/promises'
import { serveCommands } from '../server/desktop.mjs'

test('desktop preserves commands written while the mobile service is restoring', async () => {
  const restoring = Promise.withResolvers()
  const calls = []
  const pc = {
    async command({ op }) {
      calls.push(op)
      if (op === 'restore') await restoring.promise
      return { op }
    },
    stop() { calls.push('stop') },
  }
  const input = new PassThrough()
  const output = new PassThrough()
  const running = serveCommands(pc, input, output)
  input.write('{"op":"status"}\n')
  await tick()
  assert.deepEqual(calls, ['restore'])
  restoring.resolve()
  await tick()
  input.end('{"op":"disable"}\n')
  await running
  assert.deepEqual(calls, ['restore', 'status', 'disable', 'stop'])
  assert.equal(output.read().toString(), '{"op":"status"}\n{"op":"disable"}\n')
})

test('Android reload cannot deliver an old 401 to the new pairing', async (t) => {
  const ids = []
  let key = 'first'
  globalThis.window = {
    WorkyAndroid: {
      token: () => key,
      address: () => 'worky:test',
      post: (id) => ids.push(id),
      forget: () => { key = '' },
    },
  }
  t.after(() => { delete globalThis.window })
  const first = await import('../web/api.js?old')
  const previous = window.workyResult
  const stale = first.api('sync')
  key = 'paired-again'
  const second = await import('../web/api.js?new')
  const response = second.api('sync')
  window.workyResult(ids[0], 401, '{}')
  window.workyResult(ids[1], 200, '{"revision":2}')
  assert.deepEqual(await response, { revision: 2 })
  assert.equal(key, 'paired-again')
  assert.notEqual(ids[0], ids[1])
  previous(ids[0], 200, '{}')
  await stale
})

test('Android unregisters a newly paired device when local key storage fails', async (t) => {
  const requests = []
  globalThis.window = {
    WorkyAndroid: {
      token: () => '',
      address: () => 'worky:test',
      model: () => 'Galaxy',
      save() { throw Error('storage unavailable') },
      post(id, url, token, body) {
        requests.push([JSON.parse(body).op, token])
        window.workyResult(id, 200, '{"key":"device-token"}')
      },
    },
  }
  t.after(() => { delete globalThis.window })
  const client = await import('../web/api.js?save-failure')
  await assert.rejects(client.pair('code', 'worky:test'), /storage unavailable/)
  assert.deepEqual(requests, [['pair', 'code'], ['forget', 'device-token']])
  assert.equal(client.connected(), false)
})

test('iOS ignores responses arriving after the connection was replaced', async (t) => {
  const delayed = Promise.withResolvers()
  const postMessage = ({ action }) => action === 'request' ? delayed.promise : { route: 'direct' }
  globalThis.window = { workyPaired: true, webkit: { messageHandlers: { worky: { postMessage } } } }
  t.after(() => { delete globalThis.window })
  const ios = await import('../ios/client.js?reconnect')
  const stale = ios.api('sync')
  await ios.clear()
  await ios.pair('new-code', 'new-host')
  delayed.resolve({ status: 401 })
  await assert.rejects(stale, /이전 연결/)
  assert.equal(ios.connected(), true)
  assert.equal(ios.route(), 'direct')
})
