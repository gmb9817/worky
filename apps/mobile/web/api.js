import { demo } from './demo.js'
export const native = window.WorkyAndroid
let key = native?.token() || sessionStorage.getItem('workyKey') || ''
let url = native?.address() || location.origin
let sample = false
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
    return new Promise((resolve) => {
      const id = ++serial
      pending.set(id, resolve)
      native.post(id, url, token, JSON.stringify(body))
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
  const result = await post(auth, { ...params, op })
  if (!result.status) throw Error('PC의 모바일 연결과 Wi-Fi 또는 Relay 상태를 확인하세요.')
  let data
  try {
    data = JSON.parse(result.body)
  } catch {
    throw Error('PC에 연결할 수 없어요. 주소와 네트워크를 확인하세요.')
  }
  if (result.status === 401 && op !== 'pair' && auth === key) clear()
  if (result.status !== 200) throw Error(data.error || '연결 코드나 기기 설정을 확인하세요.')
  // Only a previously authenticated PC may update its network routes. Its
  // certificate identity is immutable until the user pairs a different PC.
  if (op === 'sync' && auth === key && native && url.startsWith('worky:') && data.routes) {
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
  if (native) native.save(url, result.key)
  else sessionStorage.setItem('workyKey', result.key)
  key = result.key
}
export function clear() {
  key = ''
  sample = false
  sessionStorage.removeItem('workyKey')
  native?.forget()
}
export function enterDemo() {
  sample = true
}
