export async function chooseModel(draft, session, model, choose) {
  // Idle ACP sessions discover effort options immediately. Queued turns switch models at start.
  if (choose && !session.busy && ['gemini', 'agy'].includes(session.agent)) {
    const result = await choose(model.id)
    draft.model = result.model
    draft.effort = result.effort
    return
  }
  draft.model = model.id
  draft.effort =
    [draft.effort, model.default, 'medium'].find((v) => model.efforts.includes(v)) || model.efforts[0] || ''
  if (!model.image) draft.photo = ''
}

// A queued turn can replace the active one without an intervening idle state.
// Use the live selection for steering and keep the draft's own selection for later.
export function draftSettings(draft, session) {
  return session.busy && draft.mode === 'steer' ? session : draft
}

export async function sendDraft(draft, session, send) {
  const { text, ref, photo, mode } = draft
  const { model, effort } = draftSettings(draft, session)
  const result = await send({
    text: (ref ? ref.text + '\n\n' : '') + text.trim(),
    model,
    effort,
    mode: session.busy ? mode : 'start',
    ...(session.busy && mode === 'steer' && session.runId ? { runId: session.runId } : {}),
    photo,
  })
  if (draft.text === text) draft.text = ''
  if (draft.ref === ref) draft.ref = null
  if (draft.photo === photo) draft.photo = ''
  if (draft.mode === mode) draft.mode = 'queue'
  return result
}
