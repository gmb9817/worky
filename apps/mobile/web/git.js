import { api } from './api.js'
import { button as btn, icon, esc } from './icons.js'

const labels = {
  stage: '스테이지에 추가', unstage: '스테이지에서 제외', discard: '변경 버리기',
  fetch: '가져오기', pull: '당겨오기', push: '푸시', commit: '커밋', switch: '브랜치 전환',
}
const staged = (file) => !['.', '?'].includes(file.index)
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

export class GitPanel {
  tab = 'files'
  draft = ''
  seq = 0
  constructor(cwd) {
    this.cwd = cwd
  }
  async refresh() {
    const seq = ++this.seq
    const { cwd, selection } = this
    const data = await api('gitStatus', { cwd })
    if (seq !== this.seq) return false
    const present = selection && data.files.some((x) => x.path === selection.file &&
      (selection.staged ? staged(x) : x.worktree !== '.'))
    const patch = present ? await api('gitPatch', { cwd, ...selection, stamp: data.stamp }) : null
    if (seq !== this.seq) return false
    this.data = data
    this.patch = patch
    if (!present) this.selection = null
    return true
  }
  back() {
    if (!this.patch) return false
    this.seq++
    this.patch = this.selection = null
    return true
  }
  async select(index, side) {
    const seq = ++this.seq
    const selection = { file: this.data.files[index].path, staged: side === 'index' }
    const patch = await api('gitPatch', { cwd: this.cwd, ...selection, stamp: this.data.stamp })
    if (seq !== this.seq) return false
    this.patch = patch
    this.selection = selection
    return true
  }
  view() {
    const s = this.data
    if (!s) return '<div class="pane"><div class="empty">' +
      esc(this.failure || 'Git 상태를 가져오는 중…') +
      (this.failure ? btn('gitRefresh', '다시 시도', 'teal') : '') + '</div></div>'
    const locked = !!(this.running || s.busy)
    const action = (op, name = labels[op], disabled = false) =>
      btn('gitRun:' + op, esc(name), op === 'discard' ? 'del' : 'teal', '', locked || disabled)
    const bar = '<div class="gitHead"><b>' + icon('branch', 16) + esc(s.branch || '분리된 HEAD') +
      '</b><span class="meta">' + esc(s.upstream || '업스트림 없음') + '　↑ ' + s.ahead + '　↓ ' + s.behind +
      '</span></div>' + (locked ? '<p class="notice">' + esc(this.running || 'Git 작업') + ' 진행 중…</p>' : '')
    if (this.patch) {
      const { file, staged } = this.selection
      const { text, truncated, binary } = this.patch
      return bar + '<div class="pane gitView"><div class="section">' +
        (staged ? '스테이지' : '작업 폴더') + ' · ' + esc(file) + '</div>' +
        (truncated ? '<p class="notice">변경 내용의 일부만 표시됩니다.</p>' : '') +
        '<pre class="gitPatch">' + (binary ? '바이너리 파일' : text.split('\n').map((line) =>
          '<span class="' + (line.startsWith('+') ? 'add' : line.startsWith('-') ? 'del' : '') + '">' +
          esc(line) + '</span>').join('\n')) + (!text && !binary ? '빈 파일' : '') + '</pre></div>' +
        '<div class="dock row gitOps">' + (staged ? action('unstage') :
          action('stage') + action('discard', labels.discard, binary || truncated || !text)) + '</div>'
    }
    const tabs = '<div class="filters">' +
      btn('gitTab:files', '변경 ' + s.files.length, this.tab === 'files' ? 'active' : '') +
      btn('gitTab:branches', '브랜치 ' + s.branches.length, this.tab === 'branches' ? 'active' : '') +
      '</div>'
    let html = bar + tabs + '<div class="pane gitView"><div class="row gitOps">' +
      action('fetch', 'Fetch') + action('pull', 'Pull', !s.upstream || !!s.files.length) +
      action('push', 'Push', !s.branch || !s.head) + '</div>'
    if (this.tab === 'branches') {
      if (s.files.length) html += '<p class="notice">변경사항을 정리한 뒤 로컬 브랜치를 전환할 수 있어요.</p>'
      for (const remote of [false, true]) {
        html += '<div class="section">' + (remote ? '원격' : '로컬') + '</div>'
        html += s.branches.map((b, i) => {
          if (b.remote !== remote) return ''
          const current = !remote && s.branch === b.name
          const label = current ? '현재' : b.worktree ? '사용 중' : remote ? '' : '전환'
          const content = '<span class="flex">' + esc(b.name) + '</span><small>' + label + '</small>'
          if (remote || current || b.worktree) return '<div class="row gitRef">' + content + '</div>'
          return btn('gitRun:switch:' + i, content, 'full gitRef', '', locked || !!s.files.length || s.truncated)
        }).join('') || '<p class="sub">브랜치가 없어요.</p>'
      }
      return html + (s.moreBranches ? '<p>일부 브랜치만 표시됩니다.</p>' : '') + '</div>'
    }
    if (s.truncated) html += '<p class="notice">일부 파일만 표시됩니다. 커밋은 PC에서 확인하세요.</p>'
    if (!s.files.length) html += '<div class="empty">변경 파일이 없어요.</div>'
    for (const side of ['work', 'index']) {
      const indexed = side === 'index'
      const rows = s.files.map((file, i) => {
        if (indexed ? !staged(file) : file.worktree === '.') return ''
        return btn('gitFile:' + i + ':' + side,
          '<small>' + esc(indexed ? file.index : file.worktree) + '</small><span class="flex">' +
          esc(file.path) + '</span>' + icon('next', 14), 'full gitRef')
      }).join('')
      if (rows) html += '<div class="section">' + (indexed ? '스테이지 · 커밋 대상' : '작업 폴더') + '</div>' + rows
    }
    html += '</div>'
    if (s.files.some(staged) && !s.truncated)
      html += '<div class="dock row gitOps"><input id="commitMessage" maxlength="4000" autocomplete="off" ' +
        'placeholder="커밋 메시지" class="flex" value="' + esc(this.draft) + '"' +
        (locked ? ' disabled' : '') + '>' + action('commit') + '</div>'
    return html
  }
  prepare(action, index) {
    const { data, selection, patch, cwd } = this
    if (this.running || data.busy || !Object.hasOwn(labels, action)) return
    const branch = action === 'switch' ? data.branches[index].name : undefined
    const message = this.draft.trim()
    if (action === 'commit' && !message) throw Error('커밋 메시지를 입력하세요.')
    const details = {
      discard: (selection?.file || '') + '\n스테이지하지 않은 변경을 버립니다. 새 파일은 삭제되며 되돌릴 수 없습니다.',
      commit: message + '\n\n' + data.files.filter(staged).map((x) => x.path).join('\n'),
      push: '대상 · ' + (data.upstream || '기본 원격의 ' + data.branch) + '\n현재 브랜치의 커밋을 전송합니다.',
      pull: '대상 · ' + data.upstream + '\n병합 커밋 없이 앞으로만 이동합니다.',
      fetch: 'PC에서 원격 브랜치 정보를 가져옵니다.',
      switch: branch + '로 전환합니다. PC에서 실행 중인 작업에도 영향을 줍니다.',
    }
    if (details[action] && !confirm([labels[action], cwd, data.branch, details[action]].join('\n'))) return
    return { cwd, action, stamp: data.stamp, branch, file: selection?.file,
      version: patch?.version, message: action === 'commit' ? message : undefined, confirmed: true }
  }
  async run(request, connected) {
    this.running = labels[request.action]
    this.seq++
    try {
      const { id } = await api('gitAction', request)
      while (connected()) {
        const result = await api('gitResult', { job: id })
        if (result.error) throw Error(result.error)
        if (result.done) {
          if (request.action === 'commit') this.draft = ''
          this.back()
          return this.running + ' 완료' + (result.head ? ' · ' + result.head.slice(0, 8) : '')
        }
        await wait(900)
      }
    } finally {
      this.running = ''
    }
  }
}
