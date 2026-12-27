import { demo } from '../web/demo.js'

// WKScriptMessageHandlerWithReply returns one promise per call. Only the
// one-time code crosses this boundary. Saved credentials stay in Keychain.
let paired = window.workyPaired === true
let generation = 0
let sample = false
let path = ''
let currentTheme
let lastReport = ''
let reportedAt = 0
const invoke = async (action, fields = {}) => {
  const reply = await window.webkit.messageHandlers.worky.postMessage({ action, ...fields })
  if (reply.error) throw Error(reply.error)
  return reply
}
export const native = {
  platform: 'ios',
  theme(value) {
    if (currentTheme === value) return
    currentTheme = value
    void invoke('theme', { value }).catch(() => {})
  },
  async scan() {
    const { link } = await invoke('scan')
    if (link) await window.workyScan(link)
  },
  async dictate(who) {
    const { text } = await invoke('dictate')
    if (text) window.workyVoice(who, text)
  },
  async photo() {
    const { jpeg } = await invoke('photo')
    return jpeg ? 'data:image/jpeg;base64,' + jpeg : ''
  },
  async enableAlerts() {
    try {
      const { allowed } = await invoke('alerts')
      if (!allowed) throw Error('iPhone 설정에서 Worky 알림을 허용하세요.')
      window.workyPermission(true)
    } catch (error) {
      window.workyPermission(false)
      throw error
    }
  },
  report(running, waiting, enabled) {
    if (!paired || sample) return
    const stamp = [running, waiting, enabled].join(':')
    if (lastReport === stamp && Date.now() - reportedAt < 60000) return
    lastReport = stamp
    reportedAt = Date.now()
    void invoke('report', { running, waiting, enabled }).catch(() => {})
  },
}

export const route = () => path
export const address = () => ''
export const preview = () => sample
export const connected = () => paired || sample
export function enterDemo() { sample = true }
export async function pair(code, server) {
  const result = await invoke('pair', { code: code.trim(), address: server })
  generation++
  paired = true
  lastReport = ''
  path = result.route
}
export async function clear() {
  if (!sample) await invoke('clear')
  generation++
  paired = sample = false
  path = ''
}
export async function api(op, params = {}) {
  if (sample) return demo({ ...params, op })
  if (!paired) throw Error('PC를 먼저 연결하세요.')
  const connection = generation
  const result = await invoke('request', { body: JSON.stringify({ ...params, op }) })
  if (connection !== generation) throw Error('이전 연결의 응답입니다.')
  if (result.status === 401) {
    generation++
    paired = false
    path = ''
    window.workyDisconnected?.()
    throw Error('PC에서 등록이 해제됐어요. 다시 연결하세요.')
  }
  if (result.route) path = result.route
  const data = JSON.parse(result.body)
  if (result.status !== 200) throw Error(data.error || 'PC 요청을 처리할 수 없어요.')
  return data
}
