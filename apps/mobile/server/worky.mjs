import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { decodeFrame, encodeFrame } from '../../../packages/protocol/src/frames.ts'

// A connection belongs to one mobile terminal view. Disconnect detaches, never kills the PTY.
export class Terminals {
  constructor(url, tokenFile) {
    this.url = url
    this.tokenFile = tokenFile
    this.views = new Map()
    this.enabled = !!tokenFile
    setInterval(() => {
      for (const [id, v] of this.views) if (Date.now() - v.used > 45000) this.close(id)
    }, 15000).unref()
  }
  close(id) {
    const v = this.views.get(id)
    if (v) {
      this.views.delete(id)
      v.ws.close()
    }
  }
  async open(cwd, sessionId) {
    if (!this.enabled) throw Error('PC에서 WORKY_TOKEN_FILE 설정이 필요합니다.')
    if (!/^ws:\/\/127\.0\.0\.1:\d+\/v1\/ws$/.test(this.url)) throw Error('workyd는 로컬 주소만 지원합니다.')
    const token = readFileSync(this.tokenFile, 'utf8').trim()
    const ws = new WebSocket(this.url)
    const view = { ws, used: Date.now(), events: [], size: 0 }
    const id = randomUUID()
    ws.binaryType = 'arraybuffer'
    const pending = new Map()
    let serial = 0
    const ask = (method, params = {}) =>
      new Promise((resolve, reject) => {
        const id = ++serial
        const t = setTimeout(() => reject(Error('workyd 응답 없음')), 8000)
        pending.set(id, (r) => {
          clearTimeout(t)
          if (r.error) reject(Error(r.error.message))
          else resolve(r.result)
        })
        ws.send(JSON.stringify({ id, method, params }))
      })
    ws.onmessage = ({ data }) => {
      if (typeof data === 'string') {
        const msg = JSON.parse(data)
        pending.get(msg.id)?.(msg)
        pending.delete(msg.id)
        if (view.session && msg.data?.session?.id === view.session && msg.data.session.status === 'exited')
          view.exited = true
        if (msg.event === 'session.closed' && msg.data.sessionId === view.session) view.exited = true
        return
      }
      const frame = decodeFrame(new Uint8Array(data))
      if (!frame) return
      if (view.size > 2 * 1024 * 1024) {
        ws.close()
        return
      }
      view.size += data.byteLength
      view.events.push({
        ...frame,
        payload: frame.payload ? Buffer.from(frame.payload).toString('base64') : undefined,
      })
    }
    try {
      await new Promise((res, rej) => {
        ws.onopen = res
        ws.onerror = () => rej(Error('workyd 연결 실패'))
      })
      ws.onclose = () => {
        view.closed = true
        for (const cb of pending.values()) cb({ error: { message: '터미널 연결 종료' } })
      }
      await ask('hello', {
        token,
        protocol: { min: 1, max: 1 },
        client: { name: 'worky-mobile', version: '0.1.0' },
      })
      const sessions = (await ask('session.list')).sessions.filter((s) => s.cwd === cwd || s.worktree === cwd)
      if (sessionId === undefined) {
        ws.close()
        return { sessions }
      }
      const selected =
        sessionId === 'new'
          ? (await ask('session.create', { cwd, cols: 80, rows: 28 })).session
          : sessions.find((s) => s.id === sessionId)
      if (!selected) throw Error('해당 작업 폴더에 세션이 없습니다.')
      view.session = selected.id
      view.exited = selected.status === 'exited'
      const result = await ask('terminal.attach', { sessionId: selected.id, backlog: 256 * 1024 })
      view.channel = result.channel
      this.views.set(id, view)
      return { id, session: selected }
    } catch (error) {
      ws.close()
      throw error
    }
  }
  poll({ viewId, input, detach }) {
    if (detach) {
      this.close(viewId)
      return {}
    }
    const v = this.views.get(viewId)
    if (!v || v.closed) throw Error('터미널 연결이 끊겼어요. 다시 열어 주세요.')
    v.used = Date.now()
    if (input) {
      if (v.exited) throw Error('이미 종료된 터미널입니다.')
      const payload = Buffer.from(input)
      if (payload.length > 65536) throw Error('입력이 너무 깁니다.')
      v.ws.send(encodeFrame({ type: 'input', channel: v.channel, payload }))
    }
    v.size = 0
    return { events: v.events.splice(0), exited: v.exited }
  }
}
