import { agent, action, button as btn, esc, icon, logo, names } from './icons.js'
import { api, connected, pair, clear, enterDemo, preview, native, address, route } from './api.js'
import { decodeLink } from './pairing.js'
import { chooseModel, draftSettings, sendDraft, syncDraft } from './draft.js'
import * as terminal from './terminal.js'
import { GitPanel } from './git.js'
const root = document.querySelector('#wg2-screen')
const wide = matchMedia('(min-width:800px)')
const labels = {
  none: '없음',
  minimal: '최소',
  low: '낮음',
  medium: '보통',
  high: '높음',
  xhigh: '매우 높음',
  extra: '매우 높음',
  max: '최대',
}
const decisions = {
  decline: '거절',
  cancel: '취소',
  accept: '이번만 허용',
  acceptForSession: '세션 동안 허용',
}
const agents = ['codex', 'claude', 'gemini', 'agy']
const themes = ['graphite', 'neutral', 'charcoal', 'light']
function preferences() {
  let saved
  try {
    saved = JSON.parse(localStorage.getItem('wg:prefs'))
  } catch {}
  return {
    theme: themes.includes(saved?.theme) ? saved.theme : 'graphite',
    group: saved?.group === true,
    agent: agents.includes(saved?.agent) ? saved.agent : 'codex',
    notify: saved?.notify === true,
    star: Array.isArray(saved?.star) ? saved.star : [],
    seen: saved?.seen && typeof saved.seen === 'object' && !Array.isArray(saved.seen) ? saved.seen : {},
  }
}
const prefs = preferences()
let state = { list: [], trees: [], revision: -1 },
  f = null,
  id = '',
  page = 'list',
  section = 'list',
  modal = '',
  filter = '전체',
  repo = '',
  query = '',
  search = false
let dir = '',
  directory = {},
  changed = [],
  patch = '',
  picked = -1,
  diffPath = '',
  rawLines = [],
  terms = [],
  treeIndex = 0,
  agentIndex = agents.indexOf(prefs.agent)
let steps = false,
  offline = false,
  loading = false,
  ime = false,
  pendingRender = false,
  liveTerminal = false,
  navigation = 0,
  changesRequest = 0,
  photoDraft,
  toastTimer,
  polling = false,
  epoch = 0
const drafts = new Map()
let gitPanel, lastWatch = '', lastScan = 0, scanning = false
function draft() {
  if (!drafts.has(id)) drafts.set(id, { text: '', ref: null, photo: '', mode: 'queue', answers: new Map() })
  return drafts.get(id)
}
function setting() {
  try {
    localStorage.setItem('wg:prefs', JSON.stringify(prefs))
  } catch {
    // Quota and privacy settings should not interrupt synchronization.
  }
  document.documentElement.dataset.theme = prefs.theme
  if (native?.platform === 'ios') native.theme(prefs.theme)
}
function toast(t) {
  const el = document.querySelector('#toast')
  el.textContent = String(t).slice(0, 500)
  el.hidden = false
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => (el.hidden = true), 4200)
}
function error(e) {
  toast(e.message || e)
}
const tree = (cwd) => state.trees.find((t) => t.cwd === cwd) || { project: '—', branch: '—' }
const fmt = (ts) => new Date(ts).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })
const mark = (s) => agent(agents.indexOf(s.agent))
const tag = (s) =>
  s.waiting
    ? '<span class="tag wait">' + icon('wait', 14) + '답변 필요</span>'
    : s.busy
      ? '<span class="tag busy">' + icon('busy', 14) + '진행 중</span>'
      : !s.ready
        ? '<span class="tag">' + icon('resume', 14) + '재개</span>'
        : ''
const counts = (list = state.list) => ({
  running: list.filter((x) => x.busy).length,
  waiting: list.filter((x) => x.waiting).length,
})
const project = (s) => esc(tree(s.cwd).project)
const treeLabel = (t) => [t.title, t.branch].filter(Boolean).join(' · ')
const branch = (s) => esc(treeLabel(tree(s.cwd)))
const meta = (s) => (project(s) === 'Worky' ? logo : '') + project(s) + ' · ' + icon('branch', 14) + branch(s)
function model() {
  if (!f) return
  const selected = draftSettings(draft(), f).model
  return f.models.find((m) => m.id === selected)
}
function brand() {
  return '<img width="100" alt="Worky" src="logo' + (prefs.theme === 'light' ? '' : '-dark') + '.png">'
}
let joinMode = native ? 'scan' : 'manual'
function join() {
  const mode = joinMode
  const scan =
    '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 9V4h5m8 0h5v5M3 15v5h5m8 0h5v-5M2 12h20"/></svg>'
  const prompt =
    mode === 'scan'
      ? 'PC에서 Worky 사이드바 하단의 휴대폰 아이콘을 누르고 모바일 연결을 켜세요. 기기 추가를 누르면 QR 코드가 나타납니다.'
      : mode === 'link'
        ? 'PC에서 복사한 연결 링크를 붙여넣으세요. 링크는 5분 동안 한 번만 쓸 수 있어요.'
        : native?.platform === 'ios'
          ? '별도 HTTPS 연결용입니다. PC의 모바일 브리지에서 일회용 코드를 발급하세요.'
          : 'USB 또는 별도로 설정한 HTTPS 연결에 사용합니다. PC의 모바일 브리지에서 일회용 코드를 발급하세요.'
  const direct =
    (native
      ? '<label>PC 주소<input type="url" id="address" value="' +
        esc(address()) +
        '" placeholder="https://worky.example.com" autocapitalize="none" spellcheck="false"></label>'
      : '') +
    '<label>연결 코드<input type="password" autocomplete="off" id="pair" placeholder="PC에 표시된 일회용 코드"></label>'
  return (
    '<div class="join"><div class="hero">' +
    brand() +
    '</div><h1>' +
    (mode === 'scan'
      ? 'PC에서 하던 작업을 이어가세요'
      : mode === 'link'
        ? '연결 링크 붙여넣기'
        : '직접 연결') +
    '</h1><p>' +
    prompt +
    '</p>' +
    (mode === 'scan'
      ? btn('scan', loading ? 'PC에 연결 중…' : scan + 'QR 코드 스캔', 'primary', '', loading) +
        btn('join:link', '연결 링크 붙여넣기', 'full link-option', '', loading) +
        btn('join:manual', '직접 연결 · 고급 설정', 'full sub', '', loading)
      : (mode === 'link'
          ? '<label>연결 링크<input id="link" type="password" placeholder="worky://pair…" autocomplete="off"></label>'
          : direct) +
        btn('pair', loading ? '연결 중…' : 'PC 연결', 'primary', '', loading) +
        (native ? btn('join:scan', '돌아가기', 'full', '', loading) : '')) +
    '<p class="join-note">연결한 기기는 PC에서 명령을 실행할 수 있어요. 본인 PC에서 발급한 코드와 링크만 사용하세요.</p>' +
    btn('demo', '예시 대화 둘러보기', 'teal full', '', loading) +
    '</div>'
  )
}

async function register(link) {
  if (loading || connected()) return
  const info =
    link != null
      ? decodeLink(link)
      : {
          address: root.querySelector('#address')?.value.trim(),
          code: root.querySelector('#pair').value.trim(),
        }
  if (!info.code) throw Error('PC에 표시된 연결 코드를 입력하세요.')
  loading = true
  render()
  try {
    await pair(info.code, info.address)
    joinMode = native ? 'scan' : 'manual'
    await sync(true)
  } finally {
    loading = false
    render()
  }
}
window.workyScan = (link) => register(link).catch(error)
function header(title, sub = '', right = '', back = 'back') {
  return (
    '<header>' +
    action(back, 'back', '뒤로') +
    '<div class="flex"><div class="title">' +
    esc(title) +
    '</div><div class="meta">' +
    sub +
    '</div></div>' +
    right +
    '</header>'
  )
}
function tabbar() {
  return (
    '<nav>' +
    ['list', 'projects', 'settings']
      .map((key, i) =>
        btn(
          'tab:' + key,
          icon(['chat', 'folder', 'gear'][i], 21) + ['대화', '프로젝트', '설정'][i],
          key === section ? 'active' : '',
        ),
      )
      .join('') +
    '</nav>'
  )
}
function matching() {
  return state.list
    .filter(
      (s) =>
        (!repo || tree(s.cwd).project === repo) &&
        [s.name, s.last, tree(s.cwd).project, treeLabel(tree(s.cwd)), s.agent]
          .join(' ')
          .toLowerCase()
          .includes(query.toLowerCase()),
    )
}
function sorted() {
  return matching()
    .filter((s) => filter === '전체' || (filter === '답변 필요' ? s.waiting : s.busy))
    .sort((a, b) => b.updated - a.updated)
}
function rows() {
  const groups = new Map()
  groups.set('즐겨찾기', [])
  for (const s of sorted()) {
    const group = prefs.star.includes(s.id) ? '즐겨찾기' : prefs.group ? tree(s.cwd).project : '최근 대화'
    if (!groups.has(group)) groups.set(group, [])
    groups.get(group).push(s)
  }
  let html = ''
  for (const [label, items] of groups) {
    if (!items.length) continue
    html += '<div class="section">' + esc(label) + ' · ' + items.length + '</div>'
    for (const s of items) {
      const unread = (prefs.seen[s.id] || 0) < s.updated && s.id !== id
      const starred = prefs.star.includes(s.id)
      html +=
        '<div class="session row ' +
        (id === s.id ? 'here' : '') +
        '">' +
        btn(
          'open:' + s.id,
          mark(s) +
            '<span class="flex"><span class="row">' +
            (unread ? '<span class="badge" aria-label="읽지 않음">●</span>' : '') +
            '<span class="title flex">' +
            esc(s.name) +
            '</span><span class="tiny">' +
            fmt(s.updated) +
            '</span></span>' +
            '<span class="ellipsis">' +
            esc(
              drafts.get(s.id)?.text ? '초안 · ' + drafts.get(s.id).text : s.last || '첫 메시지를 입력하세요',
            ) +
            '</span><span class="meta">' +
            project(s) +
            ' · ' +
            branch(s) +
            '<span class="flex"></span>' +
            tag(s) +
            '</span></span>',
          'flex open',
        ) +
        btn(
          'star:' + s.id,
          starred ? '★' : '☆',
          starred ? 'sq teal' : 'sq plain',
          starred ? '즐겨찾기 해제' : '즐겨찾기 추가',
        ) +
        '</div>'
    }
  }
  return (
    html ||
    '<div class="empty">' + logo + '<b>대화가 없어요</b>' + btn('new', '새 대화 시작', 'teal') + '</div>'
  )
}
function home() {
  const bar =
    '<header><div class="wordmark">' +
    brand() +
    '</div><span class="flex"></span>' +
    (section === 'list' ? action('search', 'search', '대화 검색') : action('refresh', 'resume', '새로고침')) +
    action('new', 'new', '새 대화') +
    '</header>'
  if (section === 'projects') {
    const repos = [...new Set(state.trees.map((t) => t.project))]
    return (
      bar +
      '<div class="pane">' +
      repos
        .map(
          (r) =>
            '<div class="section">' +
            esc(r) +
            '</div>' +
            state.trees
              .map((t, i) =>
                t.project !== r
                  ? ''
                  : btn(
                      'project:' + i,
                      icon('branch') +
                        '<span class="flex">' +
                        esc(treeLabel(t)) +
                        '<span class="meta">' +
                        esc(t.cwd) +
                        '</span></span>' +
                        icon('next', 15),
                      'full listline',
                    ),
              )
              .join(''),
        )
        .join('') +
      '</div>' +
      tabbar()
    )
  }
  if (section === 'settings') {
    const opt = (a, label, value) =>
      btn(
        a,
        '<span class="flex">' + label + '</span><span class="sub">' + value + '</span>' + icon('next', 16),
        'full listline',
      )
    return (
      bar +
      '<div class="pane"><div class="section">연결된 기기</div>' +
      opt('device', esc(state.host), preview() ? '예시 모드' : offline ? '연결 끊김' : route() || '연결됨') +
      '<div class="section">대화</div>' +
      opt('agent', '기본 에이전트', names[agents.indexOf(prefs.agent)]) +
      opt('group', '프로젝트별로 묶기', prefs.group ? '켬' : '끔') +
      opt('notify', '작업 알림 · 실시간 현황', prefs.notify ? '켬' : '끔') +
      '<div class="section">화면 테마</div>' +
      themes
        .map((t) =>
          btn(
            'theme:' + t,
            '<span class="swatch" style="background:' +
              { graphite: '#15181c', neutral: '#101010', charcoal: '#332a24', light: '#fafafa' }[t] +
              '"></span><span class="flex">' +
              t[0].toUpperCase() +
              t.slice(1) +
              '</span>' +
              (prefs.theme === t ? icon('tick') : ''),
            'full listline',
          ),
        )
        .join('') +
      '<div class="section">Worky Mobile · 0.2</div></div>' +
      tabbar()
    )
  }
  return (
    (repo ? header(repo, '', action('new', 'new', '새 대화'), 'all') : bar) +
    (search
      ? '<div class="search row">' +
        icon('search') +
        '<input class="flex" id="search" placeholder="제목, 프로젝트, 브랜치" value="' +
        esc(query) +
        '">' +
        action('search', 'x', '검색 닫기') +
        '</div>'
      : '') +
    '<div class="filters">' +
    filters() +
    '</div><div class="pane" id="rows">' +
    rows() +
    '</div>' +
    tabbar()
  )
}
function filters() {
  const list = matching()
  const total = counts(list)
  return (
    ['전체', '답변 필요', '진행 중']
      .map((s, i) =>
        btn(
          'filter:' + s,
          s + ' ' + [list.length, total.waiting, total.running][i],
          filter === s ? 'active' : '',
        ),
      )
      .join('') +
    action('group', 'folder', '프로젝트 그룹 전환')
  )
}
function create() {
  const options = (items, selected) =>
    items
      .map(
        (s, i) =>
          '<option value="' + i + '" ' + (i === selected ? 'selected' : '') + '>' + esc(s) + '</option>',
      )
      .join('')
  return (
    header('새 대화') +
    '<div class="pane newtask"><div class="empty">' +
    logo +
    '<b>작업할 곳을 선택하세요</b></div>' +
    '<label>' +
    icon('branch') +
    '워크트리<select id="tree"' + (loading ? ' disabled' : '') + '>' +
    (!state.trees[treeIndex] ? '<option value="-1" disabled selected>작업 폴더를 다시 선택하세요</option>' : '') +
    options(
      state.trees.map((t) => t.project + ' · ' + treeLabel(t)),
      treeIndex,
    ) +
    '</select></label>' +
    '<label>' +
    mark({ agent: agents[agentIndex] }) +
    '에이전트<select id="agent"' + (loading ? ' disabled' : '') + '>' +
    options(names, agentIndex) +
    '</select></label>' +
    '<p class="notice">PC에서 선택한 에이전트의 모델과 지원 기능을 확인합니다. 첫 요청은 대화를 연 뒤 보낼 수 있어요.</p>' +
    btn('create', loading ? '에이전트에 연결 중…' : '대화 열기', 'primary', '', loading || offline || !state.trees[treeIndex]) +
    '</div>'
  )
}
function stats(files) {
  const sum = (key) => files.reduce((v, x) => v + x[key], 0)
  return (
    '<span class="stats"><span class="add">+' +
    sum('add') +
    '</span><span class="del">−' +
    sum('del') +
    '</span></span>'
  )
}
function changes(all) {
  if (!changed.length) return all
    ? '<div class="empty">변경 파일이 없어요.' + btn('refresh', '새로고침', 'teal') + '</div>'
    : ''
  return (
    '<div class="patch">' +
    btn(
      all ? 'refresh' : 'review',
      icon('diff', 17) +
        '<span class="flex">워크트리 변경 ' +
        changed.length +
        '개</span>' +
        stats(changed) +
        icon(all ? 'resume' : 'next', 16),
      'full first',
    ) +
    changed
      .slice(0, all ? changed.length : 3)
      .map((x, i) =>
        btn(
          'diff:' + i,
          icon('file', 16) +
            '<span class="flex fname">' +
            esc(all ? x.name : x.name.split('/').pop()) +
            '</span>' +
            (x.binary ? '바이너리' : x.new ? '<span class="add">신규</span>' : stats([x])) +
            (x.binary ? '' : icon('next', 14)),
          'full', '', !!x.binary,
        ),
      )
      .join('') +
    '</div>'
  )
}
function approval(r) {
  return (
    '<div class="approval"><b class="wait">' +
    esc(r.label) +
    '</b><pre>' +
    esc(r.detail) +
    '</pre>' +
    (r.questions
      ? r.questions
          .map(
            (q, i) =>
              '<label>' +
              esc(q.question) +
              `<input id="a-${r.key}-${i}" list="l-${r.key}-${i}"><datalist id="l-${r.key}-${i}">` +
              (q.options || []).map((o) => '<option value="' + esc(o.label) + '">').join('') +
              '</datalist></label>',
          )
          .join('') + btn('answer:' + r.key, '답변 보내기', 'primary')
      : '<div class="row">' +
        r.choices
          .map((v) =>
            btn('approve:' + r.key + ':' + v, decisions[v], v === 'accept' ? 'teal' : 'plain', '', offline),
          )
          .join('') +
        '</div>') +
    '</div>'
  )
}
function queuedRequests() {
  return f.queue
    .map(
      (q) =>
        '<div class="row notice"><span class="flex ellipsis">예약 · ' +
        esc(q.text) +
        '</span>' +
        btn('cancel:' + q.id, '취소', 'teal') +
        '</div>',
    )
    .join('')
}
function sendDisabled(d, selected) {
  return d.sending || ime || offline || d.choosing || !selected || (d.photo && !selected.image) || !d.text.trim()
}
function composer() {
  if (!f.ready)
    return (
      '<div class="dock">' +
      btn(
        'resume',
        icon('resume') + (loading ? '연결 중…' : '대화 이어하기'),
        'primary',
        '',
        loading || offline,
      ) +
      btn('new', '같은 브랜치에서 새 대화', 'full teal') +
      '</div>'
    )
  const d = draft(),
    m = model()
  const { effort } = draftSettings(d, f)
  const queue = f.busy && d.mode === 'queue'
  const modelLabel = d.choosing ? '모델 변경 중…' : m?.label || m?.id || '모델 다시 선택'
  return (
    '<div class="dock">' +
    (f.busy
      ? '<div class="row">' +
        btn(
          'mode',
          queue ? '작업 후 전송 ' + icon('down', 14) : '즉시 지시 ' + icon('down', 14),
          'teal',
          '',
          !f.steer,
        ) +
        '<span class="flex"></span>' +
        btn(f.runId ? 'stop:' + f.runId : 'stop', icon('stop', 15) + '중지', 'del', '', offline) +
        '</div>'
      : '') +
    '<div class="field">' +
    (d.ref
      ? '<div class="attach row"><span class="flex">' +
        esc(d.ref.label) +
        '</span>' +
        action('unref', 'x', '인용 제거') +
        '</div>'
      : '') +
    (d.photo
      ? '<div class="attach row"><img class="picture" alt="첨부 사진" src="' +
        esc(d.photo) +
        '"><span class="flex">' +
        (m && !m.image ? '사진을 지원하는 모델을 선택하거나 사진을 삭제하세요.' : '사진 1장') +
        '</span>' +
        action('unphoto', 'x', '사진 삭제') +
        '</div>'
      : '') +
    '<textarea id="draft" rows="1" maxlength="16000" placeholder="' +
    (offline
      ? '연결 끊김 · 초안 작성 가능'
      : queue
        ? '다음에 할 작업'
        : f.busy
          ? '현재 작업에 추가 지시'
          : f.messages.length
            ? '추가로 요청할 내용'
            : '어떤 작업을 할까요?') +
    '">' +
    esc(d.text) +
    '</textarea>' +
    '<div class="row tools">' +
    action('attach', 'plus', '사진, 파일, 명령어') +
    btn(
      'model',
      '<span>' + esc(modelLabel) + '</span>' + icon('down', 13),
      'compact flex',
      '모델 선택',
      d.choosing || (f.busy && !queue),
    ) +
    btn(
      'effort',
      m?.efforts.length
        ? '생각 · ' + esc(labels[effort] || effort || '기본') + icon('down', 13)
        : '모델 기본값',
      'compact level',
      '생각 수준 선택',
      d.choosing || !m?.efforts.length || (f.busy && !queue),
    ) +
    action('voice', 'mic', '음성 입력') +
    btn(
      'send',
      '<span>' + icon(queue ? 'sendlater' : 'up', 22) + '</span>',
      'sq send',
      queue ? '다음 요청 예약' : '메시지 보내기',
      sendDisabled(d, m),
    ) +
    '</div></div></div>'
  )
}
function timeline() {
  return f.steps
    .map(
      (s) =>
        '<div class="entry"><span class="tiny">' +
        fmt(s.at) +
        ' · ' +
        esc(s.status) +
        '</span><br>' +
        esc(s.title) +
        (s.output ? '<pre class="log">' + esc(s.output) + '</pre>' : '') +
        '</div>',
    )
    .join('')
}
function chat() {
  if (!f) return header('대화') + '<div class="empty">' + logo +
    (offline ? '대화를 불러올 수 없어요.' : '대화를 불러오는 중…') + '</div>'
  const heading =
    (!wide.matches ? action('back', 'back', '대화 목록') : '') +
    btn(
      'switch',
      '<span class="flex"><span class="row title">' +
        esc(f.name.slice(0, 21)) +
        icon('down', 14) +
        '</span><span class="meta">' +
        meta(f) +
        '</span></span>',
      'flex',
      '대화 전환',
    ) +
    action('terminal', 'shell', '터미널') +
    action('menu', 'more', '작업 메뉴')
  let history = f.messages
    .map((m) =>
      m.mine
        ? '<div class="mine">' + esc(m.text) + '</div>'
        : '<div class="row by">' +
          mark(f) +
          names[agents.indexOf(f.agent)] +
          '</div><div class="answer">' +
          esc(m.text) +
          '</div>',
    )
    .join('')
  if (!history)
    history =
      '<div class="empty">' +
      logo +
      '<b>' +
      project(f) +
      '에서 시작하기</b><div class="sub">' +
      branch(f) +
      '</div></div>'
  return (
    '<header>' +
    heading +
    '</header><div class="pane thread">' +
    history +
    (f.steps.length
      ? btn(
          'steps',
          icon('done', 15) + '작업 기록 ' + f.steps.length + '개' + icon(steps ? 'down' : 'next', 14),
          'steps',
        ) + (steps ? '<div class="stepbox">' + timeline() + '</div>' : '')
      : '') +
    (f.busy && !f.pending.length ? '<div class="busy sub">작업 중…</div>' : '') +
    changes(false) +
    queuedRequests() +
    f.pending.map(approval).join('') +
    '</div>' +
    composer()
  )
}

function explorer() {
  const body = directory.entries
    ? directory.entries
        .map((x, i) =>
          btn(
            'browse:' + i,
            icon(x.dir ? 'folder' : 'file') +
              '<span class="flex">' +
              esc(x.name) +
              '</span>' +
              icon('next', 15),
            'full listline',
          ),
        )
        .join('') + (directory.truncated ? '처음 3,000개만 표시됩니다.' : '')
    : '<pre class="filesCode">' + esc(directory.text) + '</pre>'
  return (
    header('파일 탐색기', meta(f)) +
    '<div class="pane"><div class="tree">' +
    esc(dir || '/') +
    '</div>' +
    body +
    '</div>' +
    (directory.entries ? '' : '<div class="dock">' + btn('ref', '파일을 대화에 참조', 'primary') + '</div>')
  )
}
function review() {
  if (page === 'review') return header('전체 변경', meta(f)) + '<div class="pane">' + changes(true) + '</div>'
  let a = 0,
    b = 0
  rawLines = []
  const lines = patch
    .split('\n')
    .map((line) => {
      const h = line.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)/)
      if (h) {
        a = +h[1]
        b = +h[2]
        return '<div class="hunk">' + esc(line) + '</div>'
      }
      if (!(a || b) || !/^[-+ ]/.test(line)) return ''
      const k = line[0],
        n = k === '-' ? a : b
      if (k !== '+') a++
      if (k !== '-') b++
      const i = rawLines.push({ number: n, line, old: k === '-' }) - 1
      return btn(
        'line:' + i,
        '<span class="ln">' +
          n +
          '</span><span>' +
          k +
          '</span><span class="flex">' +
          esc(line.slice(1)) +
          '</span>',
        'line ' + (k === '+' ? 'added' : k === '-' ? 'deleted' : '') + (picked === i ? ' chosen' : ''),
      )
    })
    .join('')
  const title = header(diffPath.split('/').pop(), branch(f))
  if (!rawLines.length)
    return title + '<div class="pane"><div class="empty">변경된 텍스트 줄이 없어요.</div><pre>' +
      esc(patch || '빈 파일') + '</pre></div>'
  return (
    title +
    '<div class="pane source">' +
    lines +
    '</div><div class="dock">' +
    btn(
      'quote',
      picked < 0 ? '인용할 줄을 선택하세요' : '선택한 줄을 대화에 인용',
      'primary',
      '',
      picked < 0,
    ) +
    '</div>'
  )
}
const keys = {
  Esc: '\x1b',
  Tab: '\t',
  'Ctrl+C': '\x03',
  'Ctrl+D': '\x04',
  '↑': '\x1b[A',
  '↓': '\x1b[B',
  '←': '\x1b[D',
  '→': '\x1b[C',
  Enter: '\r',
}
function terminalView() {
  const context = f || state.trees[treeIndex]
  const zoom = btn('minus', 'A−', 'sq') + btn('plus', 'A+', 'sq')
  if (page === 'log')
    return (
      header('명령 기록', meta(f), zoom) +
      '<div class="pane term">' +
      (timeline() || '실행 기록이 없습니다.') +
      '</div>'
    )
  return (
    header('터미널', meta(context), zoom) +
    '<div class="row termInfo"><span class="flex" id="termStatus"></span>' +
    '<button type="button" id="termRestart" class="teal" data-do="restart" hidden>다시 실행</button></div>' +
    '<div class="terminal-area"><div id="vt"></div></div><div class="keys">' +
    Object.keys(keys)
      .map((k, i) => btn('key:' + i, k, 'keyInput'))
      .join('') +
    '</div><div class="dock row"><input id="tty" class="terminalInput keyInput" placeholder="터미널에 보낼 입력" autocomplete="off">' +
    btn('write', '전송', 'teal keyInput') +
    '</div>'
  )
}
const shortcuts = [
  ['/files', '파일 탐색기', 'files'],
  ['/diff', '변경 검토', 'review'],
  ['/model', '모델 선택', 'model'],
  ['/effort', '생각 수준', 'effort'],
  ['/terminal', '터미널', 'terminal'],
  ['/new', '새 대화', 'new'],
  ['/review', '코드 리뷰 요청', 'reviewPrompt'],
]
function sheet() {
  const row = (key, label, symbol = 'next', selected = false) =>
    btn(
      key,
      icon(symbol, 18) + '<span class="flex">' + esc(label) + '</span>' + (selected ? icon('tick') : ''),
      'full model' + (selected ? ' teal' : ''),
    )
  const d = draft()
  let title = '',
    body = ''
  switch (modal) {
    case 'model':
      title = '모델'
      body = f.models.map((m, i) => row('choose:' + i, m.label, 'codex', d.model === m.id)).join('')
      break
    case 'effort':
      title = '생각 수준'
      body =
        model()
          ?.efforts.map((e) => row('level:' + encodeURIComponent(e), (labels[e] || e) + ' · ' + e, 'busy', d.effort === e))
          .join('') || '<p>이 모델은 기본 설정을 사용합니다.</p>'
      break
    case 'switch':
      title = '대화 전환'
      body = state.list
        .slice()
        .sort((a, b) => b.updated - a.updated)
        .map((s) =>
          btn(
            'open:' + s.id,
            mark(s) +
              '<span class="flex">' +
              esc(s.name) +
              '<span class="meta">' +
              meta(s) +
              '</span></span>' +
              tag(s),
            'full',
          ),
        )
        .join('')
      break
    case 'menu':
      title = '작업 메뉴'
      body =
        row('files', '파일 탐색기', 'folder') +
        row('review', '전체 변경 검토', 'diff') +
        (state.pty ? row('git', 'Git · 변경 및 브랜치', 'branch') : '') +
        row('new', '같은 브랜치에서 새 대화', 'new') +
        row('star:' + id, prefs.star.includes(id) ? '즐겨찾기 해제' : '즐겨찾기에 추가', 'plus') +
        row('tab:settings', '설정', 'gear')
      break
    case 'attach':
      title = '메시지에 추가'
      body =
        (model()?.image ? row('photo', '사진 선택', 'picture') : '') +
        row('files', '파일 참조', 'folder') +
        row('review', '변경된 코드 인용', 'diff') +
        row('slash', '슬래시 명령어', 'codex')
      break
    case 'slash':
      title = '슬래시 명령어'
      body = shortcuts.map(([cmd, name, op]) => row('shortcut:' + op, cmd + ' · ' + name)).join('')
      break
    case 'agent':
      title = '기본 에이전트'
      body = agents
        .map((v, i) =>
          row('default:' + i, names[i], ['codex', 'claude', 'gemini', 'gemini'][i], prefs.agent === v),
        )
        .join('')
      break
    case 'mode':
      title = '요청 보내기'
      body =
        row('next', '작업 후 전송', 'sendlater', d.mode === 'queue') +
        row('now', '즉시 지시 · 진행 중인 생각 수준 유지', 'up', d.mode === 'steer')
      break
    case 'terminal':
      title = '터미널'
      body =
        (f ? row('log', '에이전트 명령 기록', 'shell') : '') +
        terms
          .map((t, i) => row('pty:' + i, terminal.summary(t), 'shell'))
          .join('') +
        (state.pty
          ? row('pty:new', '이 워크트리에서 새 터미널', 'plus')
          : '<p class="sub">실시간 터미널은 PC에서 workyd를 연결하면 사용할 수 있습니다.</p>')
      break
    case 'project':
      title = treeLabel(state.trees[treeIndex])
      body =
        row('repo', '프로젝트 대화', 'chat') +
        row('newProject', '이 워크트리에서 새 대화', 'new') +
        (state.pty ? row('git', 'Git · 변경 및 브랜치', 'branch') : '') +
        row('terminal', '워크트리 터미널', 'shell')
      break
    case 'device':
      title = state.host
      body =
        '<p class="sub">' +
        (preview() ? '예시 데이터로 동작 중입니다.' : '연결 해제 시 PC의 작업은 계속됩니다.') +
        '</p>' +
        row('disconnect', preview() ? '미리보기 나가기' : '기기 연결 해제', 'x')
      break
  }
  return (
    '<div class="floating"><div class="sheet" role="dialog" aria-modal="true"><div class="row"><b class="title flex">' +
    esc(title) +
    '</b>' +
    action('close', 'x', '닫기') +
    '</div>' +
    body +
    '</div></div>'
  )
}
function resetConnection() {
  leave()
  epoch++
  changesRequest++
  polling = offline = ime = search = false
  id = repo = query = dir = patch = diffPath = ''
  page = section = 'list'
  filter = '전체'
  f = photoDraft = null
  directory = {}
  changed = []
  terms = []
  rawLines = []
  drafts.clear()
  gitPanel = null
  lastWatch = ''
  state = { list: [], trees: [], revision: -1 }
}
// A poll may finish after composition has started. The next poll can return
// "same", so the committed revision must still reach the screen after the IME.
function renderUpdate(scroll) {
  if (ime) pendingRender = true
  else render('', scroll)
}
function render(focus = '', scroll = 'preserve') {
  if (!connected() && (id || state.instance || liveTerminal)) resetConnection()
  if (liveTerminal && page === 'pty') return
  // Replacing the input can remove it without a compositionend event.
  ime = pendingRender = false
  const pane = root.querySelector('.thread,.main .pane')
  const offset = pane?.scrollTop || 0
  const bottom = pane && pane.scrollHeight - pane.clientHeight - offset < 32
  const sideOffset = root.querySelector('#rows')?.scrollTop || 0
  const answers = draft().answers
  const joining = !connected() ? [...root.querySelectorAll('.join input')] : []
  const active = document.activeElement
  const saved =
    active?.id === 'draft' || active?.id === 'search' || active?.id === 'commitMessage' || answers.has(active?.id)
      ? [active.id, active.selectionStart, active.selectionEnd]
      : null
  const valid = connected()
  const nav = page === 'list'
  const split = valid && wide.matches && (section === 'list' || !nav)
  const warning = offline
    ? btn('refresh', '연결 끊김 · 다시 연결', 'warn')
    : preview()
      ? btn('disconnect', '예시 모드 · PC 연결하기', 'warn')
      : ''
  let main = ''
  if (!valid) main = join()
  else if (nav && !split) main = home()
  else if (nav)
    main =
      '<div class="empty">' + logo + '<b>대화를 선택하세요</b>' + btn('new', '새 대화', 'teal') + '</div>'
  else if (page === 'new') main = create()
  else if (page === 'files') main = explorer()
  else if (page === 'git') main = header('Git', esc(tree(gitPanel.cwd).project),
    action('gitRefresh', 'resume', '새로고침')) + gitPanel.view()
  else if (page === 'review' || page === 'diff') main = review()
  else if (page === 'log' || page === 'pty') main = terminalView()
  else main = chat()
  root.innerHTML =
    (split ? '<div class="column side">' + home() + '</div>' : '') +
    '<div class="column main">' +
    (valid ? warning : '') +
    main +
    '</div>' +
    (modal && valid ? sheet() : '')
  if (modal) root.querySelectorAll('.column').forEach((el) => (el.inert = true))
  for (const prev of joining) {
    const input = root.querySelector('#' + prev.id)
    if (input) {
      input.value = prev.value
      input.disabled = loading
    }
  }
  for (const el of root.querySelectorAll('.approval input')) el.value = answers.get(el.id) || ''
  const input = root.querySelector('#draft')
  if (input) grow(input)
  const rowsEl = root.querySelector('#rows')
  if (rowsEl) rowsEl.scrollTop = sideOffset
  const next = root.querySelector('.thread,.main .pane')
  if (next && next !== rowsEl) {
    const follow = scroll === 'end' || (scroll === 'preserve' && bottom && next.classList.contains('thread'))
    next.scrollTop = follow ? next.scrollHeight : scroll === 'top' ? 0 : offset
  }
  if (modal) root.querySelector('.sheet button')?.focus({ preventScroll: true })
  else if (focus) root.querySelector('#' + focus)?.focus({ preventScroll: true })
  else if (saved) {
    const el = root.querySelector('#' + saved[0])
    if (el) {
      el.focus({ preventScroll: true })
      el.setSelectionRange(saved[1], saved[2])
    }
  }
}
function grow(el) {
  el.style.height = 'auto'
  el.style.height = Math.min(115, Math.max(43, el.scrollHeight + 1)) + 'px'
}
function update() {
  const el = root.querySelector('#draft')
  if (!el) return
  const d = draft()
  d.text = el.value
  grow(el)
  root.querySelector('[data-do="send"]').disabled = sendDisabled(d, model())
}
// Object identity changes on every sync. Compare the route and the actual
// workspace, including a generation for navigating away and back to the same ID.
function pageContext() {
  const nav = navigation
  const origin = page
  const cwd = () => (page === 'new' ? state.trees[treeIndex] : f || state.trees[treeIndex])?.cwd
  const target = { id, cwd: cwd() }
  const current = () =>
    nav === navigation && page === origin && id === target.id && cwd() === target.cwd
  return { target, current }
}
async function refreshChanges() {
  if (!id || !f) return false
  const request = ++changesRequest
  const { target } = pageContext()
  const result = await api('changes', target).catch((e) => {
    if (request === changesRequest && target.id === id && target.cwd === f?.cwd) throw e
  })
  if (request !== changesRequest || target.id !== id || target.cwd !== f?.cwd) return false
  changed = result.files
  return true
}
async function refreshGit() {
  const panel = gitPanel
  if (page !== 'git' || panel.running || panel.selecting) return
  panel.failure = ''
  try {
    return await panel.refresh()
  } catch (e) {
    panel.failure = e.message
    throw e
  } finally {
    if (page === 'git' && gitPanel === panel) renderUpdate()
  }
}
function visibleTree() {
  if (document.hidden || modal || preview()) return
  if (page === 'git') return gitPanel.cwd
  if (['thread', 'review', 'diff'].includes(page)) return f?.cwd
}
// Changes on disk need not change the conversation revision. A watch token
// also changes when the daemon reconnects. Older hosts get a slow fallback.
async function followChanges(cwd, version) {
  if (!cwd || scanning || cwd !== visibleTree()) return
  if (page === 'git' && (gitPanel.running || gitPanel.selecting || !gitPanel.data)) return
  const token = [page, cwd, version].join('\n')
  if (version ? token === lastWatch : Date.now() - lastScan < 15000) return
  const { current, target } = pageContext()
  scanning = true
  lastScan = Date.now()
  try {
    if (page === 'git') {
      if (!await refreshGit()) return
    } else {
      if (!(await refreshChanges()) || !current()) return
      if (page === 'diff') {
        const file = changed.find((x) => x.name === diffPath)
        if (!file || file.binary) page = 'review'
        else {
          const result = await api('diff', { ...target, path: diffPath })
          if (!current()) return
          if (patch !== result.text) {
            patch = result.text
            picked = -1
          }
        }
      }
      if (!modal) renderUpdate()
    }
    if (current()) lastWatch = token
  } catch (e) {
    if (current()) {
      lastWatch = token
      error(e)
    }
  } finally {
    scanning = false
  }
}
function report() {
  if (preview()) return
  const { running, waiting } = counts()
  native?.report(running, waiting, prefs.notify)
}
async function sync(force = false, trees = false) {
  if (!connected() || (polling && !force)) return
  const req = ++epoch
  const requestedId = id
  const watch = visibleTree()
  polling = true
  try {
    const data = await api('sync', {
      id,
      instance: state.instance,
      revision: force || offline ? -1 : state.revision,
      refresh: trees,
      watch,
    })
    if (req !== epoch || requestedId !== id || !connected()) return
    const recovered = offline
    offline = false
    if (
      !force &&
      !recovered &&
      (data.same || (state.instance === data.instance && state.revision === data.revision))
    ) {
      if (section === 'settings' && !modal) renderUpdate()
      void followChanges(watch, data.watch)
      if (native?.platform === 'ios') report()
      return
    }
    const done = f?.busy && !data.active?.busy
    if (page === 'new' || modal === 'project' || (modal === 'terminal' && !f)) {
      const selected = state.trees[treeIndex]?.cwd
      treeIndex = data.trees.findIndex((tree) => tree.cwd === selected)
      if (treeIndex < 0) leave()
    }
    state = data
    if (page === 'git' && !state.trees.some((t) => t.cwd === gitPanel.cwd)) {
      leave()
      page = 'list'
    }
    f = data.active || null
    if (f) {
      const d = draft()
      syncDraft(d, f)
      const fields = new Set(f.pending.flatMap((r) => r.questions?.map((_, i) => 'a-' + r.key + '-' + i) || []))
      for (const field of d.answers.keys()) if (!fields.has(field)) d.answers.delete(field)
    }
    if (id && !f) {
      leave()
      id = ''
      page = 'list'
    }
    if (f && page === 'thread' && !modal && !document.hidden) {
      prefs.seen[id] = f.updated
      setting()
    }
    report()
    renderUpdate()
    if (page === 'thread' && (force || done)) {
      // Git has its own ordering guard. A long scan must not hold polling,
      // the send button or the first render of a newly opened conversation.
      void refreshChanges().then((updated) => {
        if (updated && !modal && (page === 'thread' || page === 'review')) renderUpdate()
      }).catch(error)
    } else void followChanges(watch, data.watch)
  } catch (e) {
    if (req !== epoch || (requestedId !== id && connected())) return
    if (!offline || force) error(e)
    offline = true
    if (!connected()) resetConnection()
    renderUpdate()
  } finally {
    if (req === epoch) polling = false
  }
}
async function open(key) {
  leave()
  lastScan = Date.now()
  lastWatch = ''
  id = key
  f = null
  section = 'list'
  page = 'thread'
  steps = false
  changed = []
  changesRequest++
  render()
  await sync(true)
  if (id === key && f && page === 'thread') renderUpdate('end')
}
async function change(op, extra = {}) {
  const before = id
  await api(op, { id, ...extra }).catch((e) => {
    if ((op === 'stop' || op === 'cancel') && before === id) void sync(true)
    throw e
  })
  // An action response can be older than a poll that already updated the
  // composer. Only a fresh, ordered sync may replace the active session.
  await sync(true)
}
function leave() {
  navigation++
  if (liveTerminal) {
    terminal.dispose()
    liveTerminal = false
    if (page === 'pty') page = f ? 'thread' : 'list'
  }
  modal = ''
}
function back() {
  const dismiss = !!modal
  const terminalOpen = liveTerminal
  leave()
  if (dismiss || terminalOpen) {
    render()
    return true
  }
  if (!connected() && native && joinMode !== 'scan') {
    joinMode = 'scan'
    render()
    return true
  }
  if (search && page === 'list') {
    query = ''
    search = false
  } else if (page === 'files' && dir) return files(dir.split('/').slice(0, -1).join('/'))
  else if (page === 'git' && gitPanel.back()) page = 'git'
  else if (page === 'diff') page = 'review'
  else if (page === 'list' && section !== 'list') section = 'list'
  else if (page === 'list' && repo) repo = ''
  else if (page === 'list') return false
  else if (page === 'thread' || page === 'new') {
    page = 'list'
    id = ''
    f = null
  } else page = f ? 'thread' : 'list'
  render()
  return true
}
async function files(name) {
  const { target, current } = pageContext()
  const data = await api('files', { ...target, path: name })
  if (!current()) return
  dir = name
  directory = data
  page = 'files'
  render('', 'top')
}
async function send() {
  if (!f || ime || offline) return
  const d = draft()
  if (d.sending || d.choosing) return
  if (pendingRender) {
    renderUpdate()
    throw Error('작업 상태가 바뀌었어요. 현재 설정을 확인하고 다시 전송하세요.')
  }
  const text = d.text.trim()
  if (!text) return
  const cmd = shortcuts.find((x) => x[0] === text)
  if (cmd) {
    d.text = ''
    await perform(cmd[2])
    return
  }
  const previous = id
  const selected = model()
  if (!selected) throw Error('사용할 모델을 다시 선택하세요.')
  if (d.photo && !selected.image) throw Error('사진을 지원하는 모델을 선택하거나 사진을 삭제하세요.')
  const current = () => id === previous && drafts.get(id) === d
  d.sending = true
  update()
  try {
    await sendDraft(d, f, (payload) => api('send', { id, ...payload }))
    if (!current()) return
    renderUpdate('end')
    await sync(true)
  } catch (e) {
    if (current()) void sync(true)
    throw e
  } finally {
    delete d.sending
    if (current()) renderUpdate('end')
  }
}

async function showTerminal(sessionId) {
  const { target, current } = pageContext()
  render()
  let result
  try {
    result = state.pty ? await api('terminal', { ...target, sessionId }) : { sessions: [] }
  } catch (e) {
    if (current()) throw e
    return
  }
  if (!current()) {
    if (result.id) terminal.detach(result.id)
    return
  }
  if (result.sessions) {
    terms = result.sessions
    modal = 'terminal'
    render()
    return
  }
  page = 'pty'
  render()
  liveTerminal = true
  terminal.start(result, (e) => {
    liveTerminal = false
    page = f ? 'thread' : 'list'
    render()
    error(e)
  })
}

async function perform(key) {
  const [op, arg, value] = key.split(':'),
    n = Number(arg)
  const d = draft()
  if (op === 'back') return back()
  if (!['write', 'key', 'plus', 'minus', 'restart'].includes(op)) leave()
  switch (op) {
    case 'close':
      break
    case 'tab':
      section = arg
      page = 'list'
      id = ''
      f = null
      search = false
      repo = query = ''
      filter = '전체'
      break
    case 'demo':
      enterDemo()
      offline = false
      await open('preview0')
      return
    case 'disconnect':
      if (!preview()) await api('forget').catch(() => {})
      await clear()
      location.reload()
      return
    case 'scan':
      return native.scan()
    case 'join':
      joinMode = arg
      break
    case 'pair':
      return register(root.querySelector('#link')?.value)
    case 'refresh':
      await sync(true, true)
      if (page === 'review') await refreshChanges()
      break
    case 'theme':
      prefs.theme = arg
      setting()
      break
    case 'default':
      prefs.agent = agents[n]
      setting()
      break
    case 'notify': {
      if (!native) throw Error('설치된 모바일 앱에서 설정할 수 있어요.')
      prefs.notify = !prefs.notify
      setting()
      if (prefs.notify) await native.enableAlerts()
      report()
      break
    }
    case 'group':
      prefs.group = !prefs.group
      setting()
      toast(prefs.group ? '프로젝트별로 묶었습니다.' : '최근 대화 순으로 정렬했습니다.')
      break
    case 'star':
      prefs.star = prefs.star.includes(arg) ? prefs.star.filter((x) => x !== arg) : [...prefs.star, arg]
      setting()
      break
    case 'filter':
      filter = arg
      break
    case 'search':
      search = !search
      query = ''
      render(search ? 'search' : '')
      return
    case 'project':
      treeIndex = n
      modal = 'project'
      break
    case 'repo':
      repo = state.trees[treeIndex].project
      filter = '전체'
      section = 'list'
      break
    case 'all':
      repo = ''
      break
    case 'new':
    case 'newProject':
      if (op === 'new')
        treeIndex = Math.max(
          0,
          state.trees.findIndex((t) => (f ? t.cwd === f.cwd : t.project === repo)),
        )
      agentIndex = agents.indexOf(prefs.agent)
      page = 'new'
      break
    case 'create': {
      if (loading) return
      const { target, current } = pageContext()
      loading = true
      render()
      try {
        const result = await api('create', { cwd: target.cwd, agent: agents[agentIndex] })
        if (current()) await open(result.id)
        else await sync(true)
      } finally {
        loading = false
      }
      break
    }
    case 'open':
      await open(arg)
      return
    case 'resume':
      loading = true
      render()
      try {
        await change('connect')
      } finally {
        loading = false
      }
      break
    case 'menu':
    case 'switch':
    case 'attach':
    case 'mode':
    case 'agent':
    case 'device':
    case 'slash':
      modal = op
      break
    case 'model':
    case 'effort':
      if (d.choosing) throw Error('모델 변경이 진행 중입니다.')
      if (f.busy && d.mode === 'steer') throw Error('모델과 생각 수준은 작업 후 전송에서 선택하세요.')
      modal = op
      break
    case 'level':
      d.effort = decodeURIComponent(arg)
      break
    case 'choose': {
      const before = id
      let remote = false
      const select = (model) => {
        remote = true
        renderUpdate()
        return api('choose', { id: before, model })
      }
      try {
        await chooseModel(d, f, f.models[n], preview() ? null : select)
      } finally {
        if (before === id && drafts.get(id) === d) {
          renderUpdate()
          if (remote) void sync(true)
        }
      }
      return
    }
    case 'steps':
      steps = !steps
      break
    case 'now':
      if (f.busy && f.steer) d.mode = 'steer'
      break
    case 'next':
      d.mode = 'queue'
      break
    case 'send':
      return send()
    case 'stop':
      await change('stop', { runId: arg })
      return
    case 'cancel':
      await change('cancel', { key: arg })
      return
    case 'approve':
      if (value === 'acceptForSession' && !confirm('이 세션 동안 같은 범위의 권한을 허용할까요?')) break
      await change('answer', { key: arg, value })
      return
    case 'answer': {
      // During IME composition a sync can retire the request before its button disappears.
      const questions = f?.pending.find((x) => x.key === arg)?.questions
      if (!questions) return render()
      const inputs = questions.map((_, i) => root.querySelector(`#a-${arg}-${i}`))
      if (inputs.some((input) => !input)) return render()
      const answers = Object.fromEntries(
        questions.map((q, i) => [q.id, { answers: [inputs[i].value] }]),
      )
      await change('answer', { key: arg, value: answers })
      return
    }
    case 'git': {
      gitPanel = new GitPanel(pageContext().target.cwd)
      lastWatch = ''
      page = 'git'
      render('', 'top')
      return refreshGit()
    }
    case 'gitRefresh':
      await refreshGit()
      return
    case 'gitTab':
      gitPanel.seq++
      gitPanel.tab = arg
      return render('', 'top')
    case 'gitFile': {
      const panel = gitPanel
      const { current } = pageContext()
      if (panel.selecting) return
      panel.selecting = true
      try {
        if (await panel.select(n, value) && current() && panel === gitPanel) render('', 'top')
      } finally {
        panel.selecting = false
      }
      return
    }
    case 'gitRun': {
      const panel = gitPanel
      const request = panel.prepare(arg, Number(value))
      if (!request) return
      const instance = state.instance
      const active = () => connected() && state.instance === instance
      const pending = panel.run(request, active)
      render()
      try {
        const message = await pending
        if (active() && message) toast(message)
      } catch (e) {
        if (active()) error(e)
      } finally {
        if (active()) {
          if (page === 'git' && gitPanel === panel) await refreshGit()
          void sync(true, ['switch', 'pull'].includes(arg))
        }
      }
      return
    }
    case 'review': {
      const { current } = pageContext()
      if (!(await refreshChanges()) || !current()) return
      page = 'review'
      return render('', 'top')
    }
    case 'diff': {
      const { target, current } = pageContext()
      const path = changed[n].name
      const data = await api('diff', { ...target, path })
      if (!current()) return
      diffPath = path
      patch = data.text
      picked = -1
      page = 'diff'
      return render('', 'top')
    }
    case 'line':
      picked = picked === n ? -1 : n
      break
    case 'quote': {
      const r = rawLines[picked]
      const label = diffPath + ':' + r.number + (r.old ? ' (변경 전)' : '')
      d.ref = { label, text: label + '\n> ' + r.line.slice(1) }
      page = 'thread'
      render('draft', 'end')
      return
    }
    case 'files':
      return files('')
    case 'browse':
      return files((dir ? dir + '/' : '') + directory.entries[n].name)
    case 'ref':
      d.ref = { label: dir, text: '참조 파일: ' + dir }
      page = 'thread'
      render('draft', 'end')
      return
    case 'unref':
      d.ref = null
      break
    case 'unphoto':
      d.photo = ''
      break
    case 'photo':
      if (native?.platform === 'ios') {
        const who = id
        render()
        const photo = await native.photo()
        if (photo && drafts.get(who) === d) {
          d.photo = photo
          if (id === who) render('draft')
        }
        return
      } else {
        photoDraft = d
        document.querySelector('#photo').click()
      }
      break
    case 'voice': {
      if (native) {
        await native.dictate(id)
        break
      }
      const Speech = window.SpeechRecognition || window.webkitSpeechRecognition
      if (!Speech) throw Error('기기의 음성 입력을 사용하세요.')
      const who = id,
        r = new Speech()
      r.lang = 'ko-KR'
      r.onresult = (e) => window.workyVoice(who, e.results[0][0].transcript)
      r.onerror = () => toast('마이크 권한과 음성 인식을 확인하세요.')
      r.start()
      break
    }
    case 'shortcut':
      if (d.text.trim() === '/') d.text = ''
      return perform(arg)
    case 'reviewPrompt':
      d.text += '변경된 코드에서 오류 가능성과 빠진 테스트를 검토해 줘.'
      render('draft')
      return
    case 'terminal':
      return showTerminal()
    case 'log':
      page = 'log'
      break
    case 'pty':
      return showTerminal(arg === 'new' ? 'new' : terms[n].id)
    case 'restart':
      return terminal.restart()
    case 'key':
      await terminal.key(Object.values(keys)[n])
      return
    case 'write': {
      const el = root.querySelector('#tty')
      if (el.readOnly || !el.value) return
      if (/[\x00-\x1f\x7f]/.test(el.value)) throw Error('제어 문자는 특수키로 보내세요.')
      const sent = el.value
      el.readOnly = true
      try {
        await terminal.key(sent)
        if (el.value === sent) el.value = ''
      } finally {
        el.readOnly = false
      }
      return
    }
    case 'plus':
    case 'minus':
      terminal.zoom(op === 'plus' ? 1 : -1)
      return
  }
  render()
}
root.addEventListener('click', (e) => {
  const b = e.target.closest('[data-do]')
  const key = b?.dataset.do || (e.target.classList.contains('floating') ? 'close' : '')
  if (key && !b?.disabled) {
    const action = perform(key)
    const nav = navigation
    action.catch((e) => {
      if (nav !== navigation) return
      modal = ''
      render()
      error(e)
    })
  }
})
root.addEventListener('input', (e) => {
  if (e.target.id === 'commitMessage' && gitPanel) gitPanel.draft = e.target.value
  if (e.target.id?.startsWith('a-')) draft().answers.set(e.target.id, e.target.value)
  if (e.target.id === 'draft') {
    update()
    if (!ime && draft().text === '/') {
      modal = 'slash'
      render()
    }
  }
  if (e.target.id === 'search') {
    query = e.target.value
    root.querySelector('.filters').innerHTML = filters()
    root.querySelector('#rows').innerHTML = rows()
  }
})
root.addEventListener('compositionstart', () => {
  ime = true
  update()
})
root.addEventListener('compositionend', () => {
  ime = false
  update()
  if (pendingRender) setTimeout(() => {
    if (pendingRender && !ime) render()
  }, 0)
})
root.addEventListener('change', (e) => {
  if (e.target.id === 'agent') agentIndex = +e.target.value
  if (e.target.id === 'tree') treeIndex = +e.target.value
  if (e.target.tagName === 'SELECT') render()
})
root.addEventListener('keydown', (e) => {
  if (e.isComposing || ime) return
  if (e.key === 'Escape') back()
  if (e.key === 'Enter' && e.target.id === 'draft' && (e.ctrlKey || e.metaKey)) {
    e.preventDefault()
    send().catch(error)
  }
})
document.querySelector('#photo').addEventListener('change', async (e) => {
  const file = e.target.files[0],
    d = photoDraft
  photoDraft = null
  e.target.value = ''
  if (!file || !d) return
  try {
    if (!file.type.startsWith('image/') || file.size > 20000000)
      throw Error('20 MB 이하의 사진을 선택하세요.')
    const img = await createImageBitmap(file)
    const scale = Math.min(1, 1600 / Math.max(img.width, img.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(img.width * scale)
    canvas.height = Math.round(img.height * scale)
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height)
    img.close()
    d.photo = canvas.toDataURL('image/jpeg', 0.83)
    if (drafts.get(id) === d) render('draft')
  } catch (e) {
    error(e)
  }
})
window.workyVoice = (who, text) => {
  const d = drafts.get(who)
  if (d && text) {
    d.text += (d.text ? ' ' : '') + text
    if (id === who) render('draft')
  }
}
window.workyDisconnected = () => {
  resetConnection()
  render()
  toast('PC에서 등록이 해제됐어요. 다시 연결하세요.')
}
window.workyResume = () => {
  if (!preview() && !loading && !drafts.get(id)?.sending) sync(true)
}
window.workyBack = () => {
  const used = back()
  if (used?.catch) used.catch(error)
  return used !== false
}
window.workyPermission = (granted) => {
  prefs.notify = granted
  setting()
  report()
  render()
}
window.addEventListener('pagehide', leave)
wide.addEventListener('change', () => render())
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) sync(true)
})
setting()
render()
sync(true)
setInterval(() => {
  if (!document.hidden && connected() && !loading && !drafts.get(id)?.sending && !ime && !modal) sync()
}, 1800)
