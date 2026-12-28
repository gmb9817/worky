import { demo } from './demo.js'
export const native = window.WorkyAndroid
function browserKey() {
  try {
    return sessionStorage.getItem('workyKey') || ''
  } catch {
    return ''
  }
}
let key = native ? native.token() : browserKey()
let url = native?.address() || location.origin
let sample = false
// An Activity can outlive its document and still deliver that document's callbacks.
const documentId = native && crypto.getRandomValues(new Uint32Array(4)).join('-')
let serial = 0
const pending = new Map()
window.workyResult = (id, status, body) => {
  const cb = pending.get(id)
  if (!cb) return
  pending.delete(id)
  cb({ status, body })
}
export function preview() {
  return sample
}
export function connected() {
  return !!key || sample
}
export function address() {
  const current = native?.address()
  return current && !current.startsWith('worky:') ? current : 'http://127.0.0.1:7463'
}
export const route = () => (url.startsWith('worky:') ? native?.route() : '직접 연결')
async function post(token, body) {
  if (native) {
    return new Promise((resolve, reject) => {
      const id = documentId + ':' + ++serial
      pending.set(id, resolve)
      try {
        native.post(id, url, token, JSON.stringify(body))
      } catch (error) {
        pending.delete(id)
        reject(error)
      }
    })
  }
  const r = await fetch('/api', {
    method: 'POST',
    redirect: 'error',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(65000),
  })
  return { status: r.status, body: await r.text() }
}
export async function api(op, params = {}, auth = key) {
  if (sample) return demo({ ...params, op })
  if (!auth) throw Error('PC를 먼저 연결하세요.')
  const endpoint = url
  const result = await post(auth, { ...params, op })
  if (op !== 'pair' && auth !== key) throw Error('이전 연결의 응답입니다.')
  if (!result.status) throw Error('PC의 모바일 연결과 Wi-Fi 또는 Relay 상태를 확인하세요.')
  if (result.status === 401 && op !== 'pair') {
    clear()
    window.workyDisconnected?.()
    throw Error('PC에서 등록이 해제됐어요. 다시 연결하세요.')
  }
  let data
  try {
    data = JSON.parse(result.body)
  } catch {
    throw Error('PC에 연결할 수 없어요. 주소와 네트워크를 확인하세요.')
  }
  if (result.status !== 200) throw Error(data.error || '연결 코드나 기기 설정을 확인하세요.')
  // Only a previously authenticated PC may update its network routes. Its
  // certificate identity is immutable until the user pairs a different PC.
  if (op === 'sync' && endpoint === url && native && url.startsWith('worky:') && data.routes) {
    const { l, r } = data.routes
    const next = [url.split('|')[0], l.join(','), r].join('|')
    if (next !== url && (l.length || r)) {
      native.save(next, key)
      url = next
    }
  }
  return data
}
export async function pair(code, server) {
  url = native ? server : location.origin
  const result = await api('pair', { model: native?.model() || '웹 브라우저' }, code.trim())
  try {
    if (native) native.save(url, result.key)
    else sessionStorage.setItem('workyKey', result.key)
  } catch (error) {
    // Registration already succeeded on the PC, but this device cannot use it.
    await post(result.key, { op: 'forget' }).catch(() => {})
    throw error
  }
  key = result.key
}
export function clear() {
  key = ''
  sample = false
  if (native) native.forget()
  else sessionStorage.removeItem('workyKey')
}
export function enterDemo() {
  sample = true
}
