import assert from 'node:assert/strict'
import test from 'node:test'
import { decodeLink } from '../web/pairing.js'

test('iOS pairs via the native bridge and passes only operation data on subsequent calls', async t => {
  const log = []
  let revoked = false
  const link = 'worky://pair#' + Buffer.from(JSON.stringify({
    p: 'a'.repeat(64), c: 'b'.repeat(32), l: ['192.168.0.20'], r: 'relay.example.com',
  })).toString('base64url')
  const postMessage = async msg => {
    log.push(msg)
    switch (msg.action) {
      case 'scan': return { link }
      case 'pair': return { route: '직접 연결' }
      case 'request':
        return revoked ? { status: 401 } : { status: 200, route: 'Relay', body: '{"revision":1}' }
      case 'photo': return { jpeg: 'YWJj' }
      case 'dictate': return { text: '테스트 실행' }
      case 'alerts': return { allowed: false }
      default: return {}
    }
  }
  globalThis.window = { webkit: { messageHandlers: { worky: { postMessage } } } }
  t.after(() => { delete globalThis.window })
  const ios = await import('../ios/client.js')
  assert.equal(ios.connected(), false)
  window.workyScan = input => {
    const { address, code } = decodeLink(input)
    return ios.pair(code, address)
  }
  await ios.native.scan()
  assert.equal(log[1].address, 'worky:' + 'a'.repeat(64) + '|192.168.0.20|relay.example.com')
  assert.equal(ios.connected(), true)
  assert.equal(ios.route(), '직접 연결')
  assert.deepEqual(await ios.api('sync', { revision: 0 }), { revision: 1 })
  assert.deepEqual(log[2], { action: 'request', body: '{"revision":0,"op":"sync"}' })
  assert.equal(ios.route(), 'Relay')
  let transcript
  window.workyVoice = (id, text) => { transcript = [id, text] }
  await ios.native.dictate('draft-1')
  assert.deepEqual(transcript, ['draft-1', '테스트 실행'])
  assert.equal(await ios.native.photo(), 'data:image/jpeg;base64,YWJj')
  let permission
  window.workyPermission = granted => { permission = granted }
  await assert.rejects(ios.native.enableAlerts(), /알림/)
  assert.equal(permission, false)
  revoked = true
  await assert.rejects(ios.api('sync'), /해제/)
  assert.equal(ios.connected(), false)
  await assert.rejects(ios.api('sync'), /먼저 연결/)
  const count = log.length
  ios.enterDemo()
  assert.ok((await ios.api('sync')).list.length)
  await ios.clear()
  assert.equal(log.length, count)
})
