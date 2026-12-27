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
  return native?.address() || 'http://127.0.0.1:7463'
}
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
  let data
  try {
    data = JSON.parse(result.body)
  } catch {
    throw Error('PC에 연결할 수 없어요. 주소와 네트워크를 확인하세요.')
  }
  if (result.status === 401 && op !== 'pair') clear()
  if (result.status !== 200) throw Error(data.error || '연결 코드나 기기 설정을 확인하세요.')
  return data
}
export async function pair(code, server) {
  url = native ? server : location.origin
  const result = await api('pair', {}, code.trim())
  key = result.key
  if (native) native.save(url, key)
  else sessionStorage.setItem('workyKey', key)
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
