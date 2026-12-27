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
    this.timer = setInterval(() => {
      for (const [id, v] of this.views) if (Date.now() - v.used > 45000) this.close(id)
    }, 15000).unref()
  }
  dispose() {
    this.enabled = false
    clearInterval(this.timer)
    this.detachDevice()
  }
  detachDevice(device) {
    for (const [id, view] of this.views) {
      if (device === undefined || view.device === device) this.close(id)
    }
  }
  close(id) {
    const v = this.views.get(id)
    if (v) {
      this.views.delete(id)
      v.ws.close()
    }
  }
  async open(cwd, sessionId, device) {
    if (!this.enabled) throw Error('PC에서 WORKY_TOKEN_FILE 설정이 필요합니다.')
    if (!/^ws:\/\/127\.0\.0\.1:\d+\/v1\/ws$/.test(this.url)) throw Error('workyd는 로컬 주소만 지원합니다.')
    const token = readFileSync(this.tokenFile, 'utf8').trim()
    const ws = new WebSocket(this.url)
    const view = { ws, device, used: Date.now(), events: [], size: 0 }
    const id = randomUUID()
    ws.binaryType = 'arraybuffer'
    const pending = new Map()
    let serial = 0
    const ask = (method, params = {}) =>
      new Promise((resolve, reject) => {
        const id = ++serial
        const t = setTimeout(() => {
          pending.delete(id)
          reject(Error('workyd 응답 없음'))
        }, 8000)
        pending.set(id, (r) => {
          clearTimeout(t)
          if (r.error) reject(Error(r.error.message))
          else resolve(r.result)
        })
        ws.send(JSON.stringify({ id, method, params }))
      })
    // Only a size owner can answer terminal queries. Keep the existing size
    // and leave an attached desktop in control until it releases ownership.
    const takeSize = async () => {
      const { status, sizeOwner, cols, rows } = view.info
      if (status !== 'running' || sizeOwner !== null || view.claiming || view.closed) return
      view.claiming = true
      try {
        await ask('terminal.resize', { channel: view.channel, cols, rows })
      } finally {
        view.claiming = false
      }
    }
    ws.onmessage = ({ data }) => {
      if (typeof data === 'string') {
        const msg = JSON.parse(data)
        pending.get(msg.id)?.(msg)
        pending.delete(msg.id)
        if (view.session && msg.data?.session?.id === view.session) {
          const previous = view.info.sizeOwner
          view.info = msg.data.session
          if (view.info.status === 'exited') view.exited = true
          if (previous && !view.info.sizeOwner && this.views.has(id))
            takeSize().catch(() => this.close(id))
        }
        if (msg.event === 'session.closed' && msg.data.sessionId === view.session) view.exited = true
        return
      }
      const frame = decodeFrame(new Uint8Array(data))
      if (!frame) return
      if (frame.type === 'output') view.end = frame.offset + frame.payload.length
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
        this.views.delete(id)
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
      view.info = selected
      view.exited = selected.status === 'exited'
      const result = await ask('terminal.attach', { sessionId: selected.id, backlog: 256 * 1024 })
      view.channel = result.channel
      view.head = result.head
      await takeSize()
      if (!this.enabled || view.closed) throw Error('터미널 연결이 종료됐어요.')
      this.views.set(id, view)
      return { id, session: view.info, head: view.head }
    } catch (error) {
      ws.close()
      throw error
    }
  }
  poll({ viewId, input, replies, detach }, device) {
    const v = this.views.get(viewId)
    if (v && v.device !== device) throw Error('이 기기에 연결된 터미널이 아닙니다.')
    if (detach) {
      this.close(viewId)
      return {}
    }
    if (!v || v.closed) throw Error('터미널 연결이 끊겼어요. 다시 열어 주세요.')
    v.used = Date.now()
    if (!v.exited && replies) {
      for (const { offset, data } of replies) {
        if (!Number.isSafeInteger(offset) || !(offset > v.head && offset <= v.end)) continue
        if (typeof data !== 'string' || !data || Buffer.byteLength(data) > 65536)
          throw Error('잘못된 터미널 응답입니다.')
        v.ws.send(encodeFrame({ type: 'reply', channel: v.channel, offset, payload: Buffer.from(data) }))
      }
    }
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
