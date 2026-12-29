import React, { useState, useRef, useEffect, useReducer } from 'react'
import { Image, ScrollView, View, Modal, Pressable } from 'react-native'
import * as Crypto from 'expo-crypto'
import * as Picker from 'expo-image-picker'
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator'
import { requireOptionalNativeModule } from 'expo'
import { syncDraft, draftSettings, sendDraft, chooseModel } from './core/draft.mjs'
import { agents, type Client, type Session, type Draft, type Tree, type Approval } from './protocol'
import { Button, Field, Header, Panel, s, Txt, useColors, useTask, mono, fail } from './ui'
import type { Nav } from './App'

const speech =
  requireOptionalNativeModule<typeof import('expo-speech-recognition').ExpoSpeechRecognitionModule>(
    'ExpoSpeechRecognition',
  )
const labels: Record<string, string> = {
  none: '없음',
  minimal: '최소',
  low: '낮음',
  medium: '보통',
  high: '높음',
  xhigh: '매우 높음',
  extra: '매우 높음',
  max: '최대',
  accept: '이번만 허용',
  decline: '거절',
  cancel: '취소',
  acceptForSession: '세션 동안 허용',
}
type Props = {
  sent?: (session: Session) => void
  session: Session
  draft: Draft
  tree: Tree
  client: Client
  nav: Nav
  pty: boolean
  offline: boolean
  refresh: () => Promise<void>
}
function Request({
  request,
  draft,
  busy,
  answer,
}: {
  draft: Draft
  request: Approval
  busy: boolean
  answer: (value: unknown) => void
}) {
  const c = useColors(),
    [values, update] = useState<Map<string, string>>(() => draft.answers.get(request.key) ?? new Map())
  function set(id: string, value: string) {
    const next = new Map(values).set(id, value)
    draft.answers.set(request.key, next)
    update(next)
  }
  const questions = request.questions
  return (
    <Panel>
      <Txt bold color={c.gold}>
        {request.label}
      </Txt>
      <Txt selectable style={{ fontFamily: mono, fontSize: 13 }}>
        {request.detail}
      </Txt>
      {questions ? (
        <>
          {questions.map((q) => (
            <View key={q.id} style={{ gap: 8 }}>
              <Txt>{q.question}</Txt>
              <View style={s.wrap}>
                {q.options?.map((o) => (
                  <Button
                    key={o.label}
                    active={values.get(q.id) === o.label}
                    label={o.label}
                    onPress={() => set(q.id, o.label)}
                  />
                ))}
              </View>
              <Field placeholder="답변" value={values.get(q.id) || ''} onChangeText={(v) => set(q.id, v)} />
            </View>
          ))}
          <Button
            primary
            disabled={busy || questions.some((q) => !values.get(q.id)?.trim())}
            label="답변 보내기"
            onPress={() =>
              answer(Object.fromEntries(questions.map((q) => [q.id, { answers: [values.get(q.id)] }])))
            }
          />
        </>
      ) : (
        <View style={s.wrap}>
          {request.choices.map((x) => (
            <Button
              key={x}
              disabled={busy}
              active={x === 'accept'}
              label={labels[x] || x}
              onPress={() => answer(x)}
            />
          ))}
        </View>
      )}
    </Panel>
  )
}
export function Chat({ session: f, draft: d, tree, client, nav, pty, offline, refresh, sent }: Props) {
  const c = useColors(),
    { busy, run } = useTask(),
    [, redraw] = useReducer((x) => x + 1, 0)
  const [menu, setMenu] = useState(''),
    [steps, toggle] = useState(false),
    [listening, listen] = useState(false)
  const log = useRef<ScrollView>(null),
    bottom = useRef(true)
  const [height, setHeight] = useState(600)
  const compact = height < 330
  const live = useRef(true)
  useEffect(() => {
    live.current = true
    const results = speech?.addListener('result', (e) => {
      if (e.isFinal && e.results.length) {
        d.text += (d.text ? ' ' : '') + e.results[0].transcript
        redraw()
      }
    })
    const end = speech?.addListener('end', () => listen(false))
    const error = speech?.addListener('error', (e) => {
      listen(false)
      if (e.error !== 'aborted') fail(e.message)
    })
    return () => {
      live.current = false
      results?.remove()
      end?.remove()
      error?.remove()
      speech?.abort()
    }
  }, [])
  useEffect(() => {
    for (const key of d.answers.keys()) {
      if (!f.pending.some((p) => p.key === key)) d.answers.delete(key)
    }
    syncDraft(d, f)
    redraw()
  }, [f])
  const settings = draftSettings(d, f),
    model = f.models.find((m) => m.id === settings.model)
  const steering = f.busy && d.mode === 'steer'
  function change(op: string, params: object = {}) {
    run(async () => {
      try {
        await client.api(op, { id: f.id, ...params })
      } finally {
        await refresh()
      }
    })
  }
  function send() {
    if (d.sending) return
    const shortcut = shortcuts[d.text.trim()]
    if (typeof shortcut === 'function' && d.text.trim().startsWith('/')) {
      d.text = ''
      shortcut()
      redraw()
      return
    }
    if (!f.ready) {
      change('connect')
      return
    }
    run(async () => {
      d.sending = true
      try {
        if (d.photo && !model?.image) throw Error('사진을 지원하는 모델을 선택하거나 사진을 삭제하세요.')
        bottom.current = true
        const accepted = await sendDraft(
          d,
          f,
          (payload: object) => client.api<Session>('send', { id: f.id, ...payload }),
          () => Crypto.randomUUID().replaceAll('-', ''),
        )
        sent?.(accepted)
      } finally {
        d.sending = false
        redraw()
        await refresh()
      }
    })
  }
  function photo() {
    setMenu('')
    run(async () => {
      const result = await Picker.launchImageLibraryAsync({ mediaTypes: ['images'] })
      if (result.canceled) return
      const a = result.assets[0]
      const resize =
        Math.max(a.width, a.height) > 1800
          ? [{ resize: a.width > a.height ? { width: 1800 } : { height: 1800 } }]
          : []
      const file = await manipulateAsync(a.uri, resize, {
        compress: 0.82,
        format: SaveFormat.JPEG,
        base64: true,
      })
      if (!file.base64 || file.base64.length > 5999900) throw Error('더 작은 사진을 선택하세요.')
      d.photo = 'data:image/jpeg;base64,' + file.base64
      redraw()
    })
  }
  function voice() {
    run(async () => {
      if (!speech) throw Error('음성 입력을 지원하지 않는 빌드입니다.')
      if (listening) {
        speech.stop()
        return
      }
      if (!(await speech.requestPermissionsAsync()).granted)
        throw Error('마이크와 음성 인식 권한을 허용하세요.')
      if (live.current) {
        speech.start({ lang: 'ko-KR', interimResults: false })
        listen(true)
      }
    })
  }
  function go(page: 'files' | 'changes' | 'git' | 'terminal') {
    setMenu('')
    nav.go({ page, tree })
  }
  const shortcuts: Record<string, () => void> = {
    '/files': () => go('files'),
    '/diff': () => go('changes'),
    '/model': () => setMenu('모델'),
    '/effort': () => setMenu('생각 수준'),
    '/new': () => nav.go({ page: 'projects' }),
    '/review': () => {
      d.text = '현재 변경사항을 검토하고 문제점을 알려줘.'
    },
    ...(pty ? { '/terminal': () => go('terminal'), '/git': () => go('git') } : {}),
  }
  const choices = d.text.startsWith('/')
    ? Object.keys(shortcuts).filter((k) => k.startsWith(d.text.trim()))
    : []
  return (
    <View style={s.flex} onLayout={(e) => setHeight(e.nativeEvent.layout.height)}>
      {height >= 180 && (
        <Header
          title={f.name}
          sub={[agents[f.agent], tree?.project, tree?.branch].filter(Boolean).join(' · ')}
          back={nav.back}
        >
          {pty && <Button icon="terminal" only label="터미널" onPress={() => go('terminal')} />}
          <Button icon="more-horizontal" only label="작업 메뉴" onPress={() => setMenu('작업 메뉴')} />
        </Header>
      )}
      <View style={s.flex}>
        <ScrollView
          style={s.flex}
          ref={log}
          contentContainerStyle={[s.pad, { gap: 18 }]}
          keyboardShouldPersistTaps="handled"
          onScroll={(e) => {
            const { contentOffset, layoutMeasurement, contentSize } = e.nativeEvent
            bottom.current = contentOffset.y + layoutMeasurement.height >= contentSize.height - 80
          }}
          scrollEventThrottle={80}
          onContentSizeChange={() => {
            if (bottom.current) log.current?.scrollToEnd({ animated: false })
          }}
        >
          {!f.messages.length && <Txt bold>{tree?.project}에서 새 작업을 시작하세요.</Txt>}
          {f.messages.map((m, i) =>
            m.mine ? (
              <View
                key={i}
                style={{
                  backgroundColor: c.raised,
                  alignSelf: 'flex-end',
                  maxWidth: '90%',
                  padding: 13,
                  borderRadius: 18,
                  borderBottomRightRadius: 5,
                }}
              >
                <Txt selectable>{m.text}</Txt>
              </View>
            ) : (
              <View key={i} style={{ gap: 6 }}>
                <Txt small color={c.accent} bold>
                  {agents[f.agent]}
                </Txt>
                <Txt selectable>{m.text}</Txt>
              </View>
            ),
          )}
          {!!f.steps.length && (
            <Button
              icon={steps ? 'chevron-up' : 'chevron-down'}
              label={'작업 기록 ' + f.steps.length + '개'}
              onPress={() => {
                bottom.current = false
                toggle(!steps)
              }}
            />
          )}
          {steps &&
            f.steps.map((x, i) => (
              <Panel key={i}>
                <Txt small>
                  {new Date(x.at).toLocaleTimeString()} · {x.status}
                </Txt>
                <Txt selectable>{x.title}</Txt>
                {!!x.output && (
                  <Txt small selectable style={{ fontFamily: mono }}>
                    {x.output}
                  </Txt>
                )}
              </Panel>
            ))}
          {f.busy && !f.pending.length && <Txt color={c.accent}>작업 중…</Txt>}
          {f.pending.map((r) => (
            <Request
              key={r.key}
              draft={d}
              request={r}
              busy={busy || offline}
              answer={(value) => change('answer', { key: r.key, value })}
            />
          ))}
          {f.queue.map((q) => (
            <View key={q.id} style={s.row}>
              <Txt small style={s.flex} lines={3}>
                예약 · {q.text}
              </Txt>
              <Button
                disabled={busy || offline}
                label="예약 취소"
                onPress={() => change('cancel', { key: q.id })}
              />
            </View>
          ))}
        </ScrollView>
        <View
          style={[
            s.dock,
            {
              borderColor: c.line,
              backgroundColor: c.panel,
              maxHeight: '76%',
              flexShrink: 1,
              ...(compact ? { paddingVertical: 3, gap: 4 } : {}),
            },
          ]}
        >
          <ScrollView
            style={{ flexGrow: 0, flexShrink: 1, maxHeight: compact ? 48 : 220 }}
            contentContainerStyle={{ gap: 8 }}
            keyboardShouldPersistTaps="handled"
          >
            {!!choices.length && (
              <View style={s.wrap}>
                {choices.map((k) => (
                  <Button
                    label={k}
                    key={k}
                    onPress={() => {
                      d.text = ''
                      shortcuts[k]()
                      redraw()
                    }}
                  />
                ))}
              </View>
            )}
            {!f.ready && <Txt small>종료된 대화예요. 다시 연결한 뒤 초안을 보낼 수 있어요.</Txt>}
            {f.busy && (
              <View style={s.row}>
                <Button
                  label={steering ? '즉시 지시' : '작업 후 전송'}
                  active
                  icon="repeat"
                  disabled={!f.steer || busy}
                  onPress={() => {
                    d.mode = steering ? 'queue' : 'steer'
                    redraw()
                  }}
                />
                <View style={s.flex} />
                <Button
                  label="중지"
                  icon="square"
                  danger
                  disabled={busy || offline}
                  onPress={() => change('stop', { runId: f.runId })}
                />
              </View>
            )}
            {d.ref && (
              <View style={s.row}>
                <Txt small style={s.flex} lines={2}>
                  {d.ref.text}
                </Txt>
                <Button
                  label="인용 제거"
                  only
                  icon="x"
                  onPress={() => {
                    d.ref = null
                    redraw()
                  }}
                />
              </View>
            )}
            {!!d.photo && (
              <View style={s.row}>
                <Image source={{ uri: d.photo }} style={{ width: 42, height: 42, borderRadius: 8 }} />
                <Txt small style={s.flex}>
                  {model?.image ? '사진 1장' : '사진 지원 모델을 선택하세요.'}
                </Txt>
                <Button
                  label="사진 삭제"
                  only
                  icon="x"
                  onPress={() => {
                    d.photo = ''
                    redraw()
                  }}
                />
              </View>
            )}
            <View style={s.row}>
              <Button icon="plus" only label="첨부" onPress={() => setMenu('작업 메뉴')} />
              <Button
                style={s.flex}
                label={model?.label || model?.id || '모델'}
                disabled={busy || steering || !f.ready}
                onPress={() => setMenu('모델')}
              />
              <Button
                label={
                  model?.efforts.length
                    ? '생각 · ' + (labels[settings.effort] || settings.effort || '기본')
                    : '기본'
                }
                active
                disabled={busy || steering || !model?.efforts.length}
                onPress={() => setMenu('생각 수준')}
              />
              <Button
                icon={listening ? 'mic-off' : 'mic'}
                only
                label="음성 입력"
                active={listening}
                onPress={voice}
              />
            </View>
          </ScrollView>
          <View style={s.row}>
            <Field
              multiline
              maxLength={16000}
              style={{ flex: 1, maxHeight: compact ? 48 : Math.min(116, height * 0.22) }}
              value={d.text}
              onChangeText={(t) => {
                d.text = t
                redraw()
              }}
              placeholder={
                offline
                  ? '연결 끊김 · 초안 작성 가능'
                  : f.busy && !steering
                    ? '다음에 할 작업'
                    : '메시지 입력 또는 /'
              }
            />
            <Button
              icon={f.ready ? 'arrow-up' : 'refresh-cw'}
              only={f.ready}
              primary
              label={f.ready ? '전송' : '다시 연결'}
              disabled={
                busy ||
                offline ||
                listening ||
                d.sending ||
                (f.ready && (!model || !d.text.trim() || !!d.choosing))
              }
              onPress={send}
            />
          </View>
        </View>
      </View>
      <Modal visible={!!menu} transparent animationType="slide" onRequestClose={() => setMenu('')}>
        <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: '#0008' }}>
          <Pressable style={s.flex} onPress={() => setMenu('')} />
          <View
            style={{
              backgroundColor: c.panel,
              borderTopLeftRadius: 24,
              borderTopRightRadius: 24,
              maxHeight: '75%',
              paddingBottom: 30,
            }}
          >
            <Header title={menu}>
              <Button only icon="x" label="닫기" onPress={() => setMenu('')} />
            </Header>
            <ScrollView contentContainerStyle={s.pad}>
              {menu === '모델' ? (
                f.models.map((m) => (
                  <Button
                    key={m.id}
                    label={m.label || m.id}
                    active={d.model === m.id}
                    disabled={busy || steering || !f.ready}
                    onPress={() => {
                      setMenu('')
                      run(async () => {
                        try {
                          await chooseModel(
                            d,
                            f,
                            m,
                            client.sample
                              ? undefined
                              : (model: string) => client.api('choose', { id: f.id, model }),
                          )
                        } finally {
                          redraw()
                          await refresh()
                        }
                      })
                    }}
                  />
                ))
              ) : menu === '생각 수준' ? (
                model?.efforts.map((x) => (
                  <Button
                    key={x}
                    label={labels[x] || x}
                    active={d.effort === x}
                    disabled={steering}
                    onPress={() => {
                      d.effort = x
                      setMenu('')
                    }}
                  />
                ))
              ) : (
                <>
                  <Button icon="image" label="사진 첨부" onPress={photo} />
                  <Button icon="folder" label="파일 · 코드 인용" onPress={() => go('files')} />
                  <Button icon="file-text" label="전체 변경 검토" onPress={() => go('changes')} />
                  {pty && (
                    <>
                      <Button icon="git-branch" label="Git · 변경 및 브랜치" onPress={() => go('git')} />
                      <Button icon="terminal" label="터미널" onPress={() => go('terminal')} />
                    </>
                  )}
                  <Button
                    icon="edit"
                    label="새 대화"
                    onPress={() => {
                      setMenu('')
                      nav.go({ page: 'projects' })
                    }}
                  />
                </>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  )
}
