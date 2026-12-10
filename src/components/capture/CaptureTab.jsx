import { useState, useEffect, useCallback } from 'react'
import { useAuth } from '../../context/useAuth'
import { getRows, maybeRunDailyBackup, getLastBackupDate } from '../../services/sheets'
import { SHEETS, SPREADSHEET_NAME, APPLE_ENABLED } from '../../config'
import { claudeConfigured, sortWithClaude, openAppleShortcut, readAppleAnswerFromClipboard } from '../../services/captureAI'
import { todayStr, addDays } from '../calendar/dateUtils'
import { sortMetrics } from '../journal/metricTypes'
import { buildPrompt, buildApplePrompt, APPLE_PROMPT_CHAR_LIMIT } from './prompt'
import { parseModelText, normalizeAnswer, checkItem, personLabel } from './checkItems'
import { saveItems } from './saveItems'
import { newCaptureId, logNewCapture, updateCapture, getCaptures, compareStats } from './captureLog'
import { KIND_LABELS, KIND_FIELDS, FILL_FIELD_LABELS } from './itemTypes'
import { splitJournal } from './journalCue'

const DRAFT_KEY = 'capture_draft'
const SESSION_KEY = 'capture_session_v1'
// Apple's column only shows while APPLE_ENABLED is on (src/config.js).
const SOURCES = [
  { id: 'claude', label: 'Claude', sub: 'Haiku 5.5' },
  { id: 'apple', label: 'Apple', sub: 'on iPhone' },
].filter(s => s.id !== 'apple' || APPLE_ENABLED)

// A capture in progress lives in localStorage, not just React state: going to the
// Shortcuts app and back can reload the page, and the review must survive that.
function loadSession() {
  try {
    const s = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null')
    if (s?.claude?.status === 'running') {
      s.claude = { status: 'error', error: 'Interrupted before Claude answered. Tap Retry.' }
    }
    return s
  } catch {
    return null
  }
}

function persistSession(s) {
  if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s))
  else localStorage.removeItem(SESSION_KEY)
}

// Everything the AIs and the checks need to know about the sheet right now.
async function loadContext(spreadsheetId) {
  const [people, metrics, entries] = await Promise.all([
    getRows(spreadsheetId, SHEETS.PEOPLE),
    getRows(spreadsheetId, SHEETS.JOURNAL_METRICS),
    getRows(spreadsheetId, SHEETS.JOURNAL_ENTRIES),
  ])
  const today = todayStr()
  const from = addDays(today, -14)
  const entryMap = {}
  for (const e of entries) if (e.date >= from && e.date <= today) entryMap[`${e.metric_id}|${e.date}`] = e.value
  return {
    today,
    people: people.filter(p => p.id && p.name).map(p => ({
      id: p.id, name: p.name, relationship: p.relationship, birthday: p.birthday,
      how_met: p.how_met, location: p.location, tags: p.tags,
    })),
    metrics: sortMetrics(metrics.filter(m => m.active !== 'false')).map(m => ({ id: m.id, name: m.name, type: m.type, unit: m.unit })),
    entries: entryMap,
  }
}

export default function CaptureTab() {
  const { spreadsheetId, sandboxMode } = useAuth()
  const [session, setSessionState] = useState(loadSession)
  const [draft, setDraft] = useState(() => localStorage.getItem(DRAFT_KEY) || '')
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState('')

  const setSession = useCallback(update => {
    setSessionState(prev => {
      const next = typeof update === 'function' ? update(prev) : update
      persistSession(next)
      return next
    })
  }, [])

  function updateDraft(v) {
    setDraft(v)
    localStorage.setItem(DRAFT_KEY, v)
  }

  // Best-effort write to the captures tab; never interrupts the capture.
  const log = useCallback((id, fields) => {
    updateCapture(spreadsheetId, id, fields).catch(e => console.error('Capture log failed', e))
  }, [spreadsheetId])

  const runClaude = useCallback(async (s) => {
    if (!claudeConfigured()) return
    setSession(prev => ({ ...prev, claude: { status: 'running' } }))
    const t0 = Date.now()
    try {
      const raw = await sortWithClaude(s.prompt)
      const ms = Date.now() - t0
      const { items, unplaced } = normalizeAnswer(raw, s.context)
      setSession(prev => ({
        ...prev,
        claude: { status: 'done', ms, items, unplaced },
        chosen: prev.chosen || 'claude',
      }))
      log(s.id, { claude_result: { ok: true, ms, items: raw?.items || [], unplaced: raw?.unplaced || [] } })
    } catch (e) {
      const ms = Date.now() - t0
      setSession(prev => ({ ...prev, claude: { status: 'error', error: e.message, ms } }))
      log(s.id, { claude_result: { ok: false, ms, error: e.message } })
    }
  }, [setSession, log])

  async function startSort() {
    const transcript = draft.trim()
    if (!transcript) return
    setStarting(true)
    setError('')
    try {
      const id = newCaptureId()
      const { cue, journal } = splitJournal(transcript)
      const context = { ...(await loadContext(spreadsheetId)), captureId: id, journalCue: cue, journalText: journal }
      const s = {
        id, transcript, context,
        prompt: buildPrompt(context, transcript),
        applePrompt: buildApplePrompt(context, transcript),
        createdAt: new Date().toISOString(),
        claude: { status: claudeConfigured() ? 'running' : 'off' },
        apple: { status: 'idle' },
        chosen: null,
        results: null,
        newIds: {},
      }
      setSession(s)
      // The transcript is in the session now, so the draft can go.
      updateDraft('')
      logNewCapture(spreadsheetId, id, transcript).catch(e => console.error('Capture log failed', e))
      runClaude(s)
    } catch (e) {
      setError(e.message)
    }
    setStarting(false)
  }

  if (session) {
    return <Review session={session} setSession={setSession} runClaude={runClaude} log={log} spreadsheetId={spreadsheetId} sandboxMode={sandboxMode} />
  }

  return (
    <Compose
      draft={draft} onDraft={updateDraft} onSort={startSort} starting={starting} error={error}
      spreadsheetId={spreadsheetId} sandboxMode={sandboxMode}
    />
  )
}

// ── Compose ─────────────────────────────────────────────────────────────────

function Compose({ draft, onDraft, onSort, starting, error, spreadsheetId, sandboxMode }) {
  const [captures, setCaptures] = useState([])
  const [openId, setOpenId] = useState(null)
  const lastBackup = getLastBackupDate(spreadsheetId)

  useEffect(() => {
    getCaptures(spreadsheetId).then(setCaptures).catch(e => console.error(e))
  }, [spreadsheetId])

  const recent = [...captures].reverse().slice(0, 15)
  const stats = compareStats(captures)
  const anyRuns = APPLE_ENABLED && stats.claude.ran + stats.apple.ran > 0

  return (
    <div className="px-4 py-4 space-y-4">
      <div>
        <textarea
          value={draft}
          onChange={e => onDraft(e.target.value)}
          rows={8}
          placeholder="Tap here, then the 🎤 on the keyboard and talk…"
          className="w-full bg-gray-800 text-white rounded-xl px-4 py-3 text-base border border-gray-700 outline-none focus:border-indigo-500 resize-none"
        />
        {error && <p className="text-red-400 text-sm mt-2">{error}</p>}
        <button
          onClick={onSort}
          disabled={!draft.trim() || starting}
          className="w-full mt-2 bg-indigo-600 text-white font-medium py-3 rounded-xl text-base active:scale-95 transition-transform disabled:opacity-40"
        >
          {starting ? 'Reading your sheet…' : 'Sort it'}
        </button>
        <p className="text-gray-600 text-xs text-center mt-2">
          {sandboxMode
            ? 'Sandbox: saves go to the test spreadsheet. No backups.'
            : lastBackup ? `Last backup: ${formatDay(lastBackup)}` : 'No backup made from this phone yet'}
        </p>
      </div>

      {anyRuns && <CompareCard stats={stats} />}

      {recent.length > 0 && (
        <div>
          <h3 className="text-gray-400 text-xs font-semibold uppercase tracking-wider mb-2">Recent captures</h3>
          <div className="space-y-2">
            {recent.map(c => (
              <button
                key={c.id}
                onClick={() => setOpenId(openId === c.id ? null : c.id)}
                className="w-full text-left bg-gray-800 rounded-xl px-4 py-3 active:bg-gray-700"
              >
                <div className="flex justify-between gap-2 text-xs">
                  <span className="text-gray-400">{formatTime(c.created_at)}</span>
                  <span className="text-gray-500">{captureOutcome(c)}</span>
                </div>
                <p className={`text-gray-200 text-sm mt-1 ${openId === c.id ? 'whitespace-pre-wrap' : 'line-clamp-2'}`}>{c.transcript}</p>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function CompareCard({ stats }) {
  const rows = [
    ['Runs', s => s.ran],
    ['Failed', s => s.failed],
    ['Avg items found', s => s.avgItems.toFixed(1)],
    ['Times you picked it', s => s.chosen],
    ['Suggestions you kept', s => (s.keptPct == null ? '–' : `${s.keptPct}%`)],
    ['Items you edited', s => s.edited],
    ['Avg time (s)', s => (s.avgSeconds == null ? '–' : s.avgSeconds.toFixed(1))],
  ]
  return (
    <div className="bg-gray-800/60 rounded-xl px-4 py-3">
      <h3 className="text-gray-400 text-xs font-semibold uppercase tracking-wider mb-2">Compare</h3>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-gray-500 text-xs">
            <th className="text-left font-normal" />
            <th className="text-right font-normal">Claude</th>
            <th className="text-right font-normal">Apple</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, f]) => (
            <tr key={label}>
              <td className="text-gray-400 py-0.5">{label}</td>
              <td className="text-right text-white">{f(stats.claude)}</td>
              <td className="text-right text-white">{f(stats.apple)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-gray-600 text-xs mt-2">Apple's time includes you switching apps and pasting.</p>
    </div>
  )
}

function captureOutcome(c) {
  if (c.chosen === 'discarded') return 'Discarded'
  if (c.savedInfo) return `Saved ${c.savedInfo.saved} from ${c.chosen === 'apple' ? 'Apple' : 'Claude'}`
  return 'Not saved'
}

// ── Review ──────────────────────────────────────────────────────────────────

function Review({ session, setSession, runClaude, log, spreadsheetId, sandboxMode }) {
  const [editing, setEditing] = useState(null) // { src, item }
  const [showTranscript, setShowTranscript] = useState(false)
  const [saving, setSaving] = useState(false)
  const { context, chosen, results } = session

  const chosenState = chosen ? session[chosen] : null
  const toSave = chosenState?.status === 'done'
    ? chosenState.items.filter(i => i.ticked && !i.problem && !results?.[i.key]?.ok)
    : []
  const saved = results ? Object.values(results).filter(r => r.ok).length : 0
  const failed = results ? Object.values(results).filter(r => !r.ok).length : 0
  const locked = saved > 0 // once anything is saved, the choice of AI is fixed

  function updateItems(src, fn) {
    setSession(prev => ({ ...prev, [src]: { ...prev[src], items: fn(prev[src].items) } }))
  }

  function toggle(src, item) {
    if (src !== chosen || results?.[item.key]?.ok) return
    if (item.problem) { setEditing({ src, item }); return }
    updateItems(src, items => items.map(i => (i.key === item.key ? { ...i, ticked: !i.ticked } : i)))
  }

  function saveEdit(src, edited) {
    const newNames = session[src].items.filter(i => i.kind === 'person_add' && i.name).map(i => i.name)
    const checked = checkItem({ ...edited, edited: true }, context, newNames)
    checked.ticked = !checked.problem
    updateItems(src, items => items.map(i => (i.key === edited.key ? checked : i)))
    setEditing(null)
  }

  async function handleSave() {
    if (!toSave.length) return
    setSaving(true)
    try {
      if (!sandboxMode) {
        const backedUp = await maybeRunDailyBackup(spreadsheetId, SPREADSHEET_NAME)
        if (!backedUp && !window.confirm("Today's backup of your sheet failed. Save anyway?")) {
          setSaving(false)
          return
        }
      }
      const newIds = { ...(session.newIds || {}) }
      const out = await saveItems(spreadsheetId, toSave, context, newIds)
      const nextResults = { ...(results || {}) }
      for (const r of out) nextResults[r.key] = r
      setSession(prev => ({ ...prev, results: nextResults, newIds }))

      const all = session[chosen].items
      const okKeys = new Set(Object.values(nextResults).filter(r => r.ok).map(r => r.key))
      log(session.id, {
        chosen,
        saved: {
          proposed: all.length,
          saved: okKeys.size,
          edited: all.filter(i => i.edited && okKeys.has(i.key)).length,
          results: Object.values(nextResults).map(r => ({ kind: r.kind, ok: r.ok, message: r.message })),
          items: all.filter(i => okKeys.has(i.key)).map(stripUi),
        },
      })
    } catch (e) {
      window.alert(e.message)
    }
    setSaving(false)
  }

  function finish() {
    setSession(null)
  }

  function discard() {
    if (!window.confirm('Discard this capture? The transcript stays in the captures tab of your sheet.')) return
    if (!locked) log(session.id, { chosen: 'discarded' })
    setSession(null)
  }

  function startApple() {
    setSession(prev => ({ ...prev, apple: { status: 'waiting', startedAt: Date.now() } }))
    // Saved to localStorage synchronously by setSession, so a reload while in Shortcuts is safe.
    setTimeout(() => openAppleShortcut(session.applePrompt || session.prompt), 50)
  }

  function receiveApple(text) {
    const ms = session.apple.startedAt ? Date.now() - session.apple.startedAt : null
    try {
      const raw = parseModelText(text)
      const { items, unplaced } = normalizeAnswer(raw, context)
      setSession(prev => ({ ...prev, apple: { status: 'done', ms, items, unplaced }, chosen: prev.chosen || 'apple' }))
      log(session.id, { apple_result: { ok: true, ms, items: raw?.items || [], unplaced: raw?.unplaced || [] } })
    } catch (e) {
      setSession(prev => ({ ...prev, apple: { status: 'error', ms, error: e.message, raw: text.slice(0, 3000) } }))
      log(session.id, { apple_result: { ok: false, ms, error: e.message, raw: text.slice(0, 3000) } })
    }
  }

  return (
    <div className="px-3 py-3 pb-44">
      <div className="flex items-center justify-between mb-2">
        <button onClick={() => setShowTranscript(s => !s)} className="text-gray-400 text-sm active:text-white">
          {showTranscript ? '▾' : '▸'} Transcript
        </button>
        {results
          ? <button onClick={finish} className="text-indigo-400 text-sm font-medium">Done</button>
          : <button onClick={discard} className="text-gray-500 text-sm active:text-red-400">Discard</button>}
      </div>
      {showTranscript && (
        <p className="bg-gray-800/60 rounded-xl px-3 py-2 text-gray-300 text-sm whitespace-pre-wrap mb-3">{session.transcript}</p>
      )}

      {results && (
        <div className={`rounded-xl px-3 py-2 mb-3 text-sm ${failed ? 'bg-red-900/30 text-red-300' : 'bg-emerald-900/30 text-emerald-300'}`}>
          Saved {saved} item{saved === 1 ? '' : 's'}{failed ? `, ${failed} failed. Tap Retry below.` : '. Tap Done to finish.'}
        </div>
      )}

      <div className={`grid gap-2 ${SOURCES.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>
        {SOURCES.map(src => (
          <Column
            key={src.id}
            src={src}
            state={session[src.id]}
            isChosen={chosen === src.id}
            canChoose={!locked && session[src.id].status === 'done'}
            onChoose={() => setSession(prev => ({ ...prev, chosen: src.id }))}
            onToggle={item => toggle(src.id, item)}
            onEdit={item => !results?.[item.key]?.ok && src.id === chosen && setEditing({ src: src.id, item })}
            results={src.id === chosen ? results : null}
            context={context}
            promptTooLong={src.id === 'apple' && (session.applePrompt || session.prompt).length > APPLE_PROMPT_CHAR_LIMIT}
            onRetryClaude={() => runClaude(session)}
            claudeBusy={session.claude.status === 'running'}
            onStartApple={startApple}
            onAppleText={receiveApple}
          />
        ))}
      </div>

      {chosenState?.status === 'done' && (toSave.length > 0 || !results) && (
        <div className="fixed left-0 right-0 bottom-24 px-4 z-30">
          <button
            onClick={handleSave}
            disabled={saving || toSave.length === 0}
            className="w-full bg-indigo-600 text-white font-medium py-3 rounded-xl text-base shadow-lg active:scale-95 transition-transform disabled:opacity-40"
          >
            {saving ? 'Saving…'
              : failed ? `Retry ${toSave.length} failed`
              : `Save ${toSave.length} from ${chosen === 'apple' ? 'Apple' : 'Claude'}`}
          </button>
        </div>
      )}

      {editing && (
        <EditSheet
          item={editing.item}
          context={context}
          newNames={session[editing.src].items.filter(i => i.kind === 'person_add' && i.name).map(i => i.name)}
          onCancel={() => setEditing(null)}
          onSave={edited => saveEdit(editing.src, edited)}
        />
      )}
    </div>
  )
}

// The item as saved to the captures log, without the review screen's own fields.
function stripUi(item) {
  const rest = { ...item }
  for (const k of ['key', 'ticked', 'problem', 'warning']) delete rest[k]
  return rest
}

function Column({
  src, state, isChosen, canChoose, onChoose, onToggle, onEdit, results, context,
  promptTooLong, onRetryClaude, claudeBusy, onStartApple, onAppleText,
}) {
  return (
    <div className={`rounded-xl border p-2 min-w-0 ${isChosen ? 'border-indigo-500 bg-indigo-950/20' : 'border-gray-800'}`}>
      <div className="flex items-start justify-between gap-1 mb-2">
        <div>
          <div className="text-white text-sm font-semibold">{src.label}</div>
          <div className="text-gray-500 text-[11px]">{src.sub}{state.ms ? ` · ${(state.ms / 1000).toFixed(1)}s` : ''}</div>
        </div>
        {state.status === 'done' && (
          <button
            onClick={onChoose}
            disabled={!canChoose && !isChosen}
            className={`shrink-0 text-[11px] px-2 py-1 rounded-full ${isChosen ? 'bg-indigo-600 text-white' : 'bg-gray-800 text-gray-400'}`}
          >
            {isChosen ? '◉ Using' : '○ Use'}
          </button>
        )}
      </div>

      {src.id === 'claude' && <ClaudeStatus state={state} onRetry={onRetryClaude} />}
      {src.id === 'apple' && (
        <AppleStatus state={state} onStart={onStartApple} onText={onAppleText} promptTooLong={promptTooLong} claudeBusy={claudeBusy} />
      )}

      {state.status === 'done' && (
        <div className="space-y-1.5">
          {state.items.length === 0 && <p className="text-gray-500 text-xs">Found nothing to add.</p>}
          {state.items.map(item => (
            <ItemCard
              key={item.key} item={item} active={isChosen} result={results?.[item.key]} context={context}
              onToggle={() => onToggle(item)} onEdit={() => onEdit(item)}
            />
          ))}
          {state.unplaced?.length > 0 && (
            <div className="pt-1">
              <div className="text-gray-500 text-[11px] uppercase tracking-wider">Couldn't place</div>
              {state.unplaced.map((u, i) => <p key={i} className="text-gray-400 text-xs">“{u}”</p>)}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function ClaudeStatus({ state, onRetry }) {
  if (state.status === 'off') {
    return <p className="text-gray-500 text-xs">Not set up yet. Deploy the capture-sort worker and add its URL to config.js.</p>
  }
  if (state.status === 'running') return <Spinner label="Thinking…" />
  if (state.status === 'error') {
    return (
      <div className="space-y-1">
        <p className="text-red-400 text-xs break-words">{state.error}</p>
        <button onClick={onRetry} className="text-indigo-400 text-xs font-medium">Retry</button>
      </div>
    )
  }
  return null
}

function AppleStatus({ state, onStart, onText, promptTooLong, claudeBusy }) {
  const [manual, setManual] = useState('')
  const [pasteError, setPasteError] = useState('')

  async function paste() {
    setPasteError('')
    try {
      const text = await readAppleAnswerFromClipboard()
      if (!text?.trim()) { setPasteError('The clipboard is empty.'); return }
      onText(text)
    } catch (e) {
      setPasteError(e.message || "Couldn't read the clipboard. Paste into the box instead.")
    }
  }

  if (state.status === 'done') return null

  return (
    <div className="space-y-2">
      {state.status === 'error' && <p className="text-red-400 text-xs break-words">{state.error}</p>}
      {promptTooLong && state.status === 'idle' && (
        <p className="text-amber-400 text-[11px]">This is long for Apple's model and may not fit.</p>
      )}
      <button
        onClick={onStart}
        disabled={claudeBusy}
        className="w-full bg-gray-700 text-white text-xs font-medium py-2 rounded-lg active:bg-gray-600 disabled:opacity-40"
      >
        {state.status === 'idle' ? 'Run on iPhone ▸' : 'Run again ▸'}
      </button>
      {claudeBusy && <p className="text-gray-500 text-[11px]">Waiting for Claude to finish first…</p>}
      {(state.status === 'waiting' || state.status === 'error') && (
        <>
          <button onClick={paste} className="w-full bg-indigo-600 text-white text-xs font-medium py-2 rounded-lg active:bg-indigo-500">
            Paste Apple's answer
          </button>
          {pasteError && <p className="text-red-400 text-[11px]">{pasteError}</p>}
          <textarea
            value={manual} onChange={e => setManual(e.target.value)} rows={2}
            placeholder="…or long-press here and Paste"
            className="w-full bg-gray-800 text-white rounded-lg px-2 py-1.5 text-[11px] border border-gray-700 outline-none resize-none"
          />
          {manual.trim() && (
            <button onClick={() => onText(manual)} className="text-indigo-400 text-xs font-medium">Use pasted text</button>
          )}
        </>
      )}
    </div>
  )
}

function ItemCard({ item, active, result, context, onToggle, onEdit }) {
  const { title, detail } = describe(item, context)
  const done = result?.ok
  return (
    <div className={`rounded-lg px-2 py-1.5 ${active ? 'bg-gray-800' : 'bg-gray-800/40'} ${!active ? 'opacity-70' : ''}`}>
      <div className="flex items-start gap-1.5">
        {active && (
          <button onClick={onToggle} className="pt-0.5 shrink-0" aria-label={item.ticked ? 'Untick' : 'Tick'}>
            {done
              ? <span className="w-4 h-4 rounded bg-emerald-600 text-white text-[10px] flex items-center justify-center">✓</span>
              : <span className={`w-4 h-4 rounded border flex items-center justify-center text-[10px] ${item.ticked ? 'bg-indigo-600 border-indigo-600 text-white' : 'border-gray-500'}`}>{item.ticked ? '✓' : ''}</span>}
          </button>
        )}
        <button onClick={onEdit} className="text-left min-w-0 flex-1">
          <div className="text-gray-500 text-[10px] uppercase tracking-wider">{KIND_LABELS[item.kind]}{item.edited ? ' · edited' : ''}</div>
          <div className="text-white text-xs font-medium break-words">{title}</div>
          {detail && <div className="text-gray-400 text-[11px] break-words whitespace-pre-wrap">{detail}</div>}
          {item.problem && <div className="text-red-400 text-[11px] mt-0.5">✗ {item.problem}</div>}
          {!item.problem && item.warning && <div className="text-amber-400 text-[11px] mt-0.5">⚠ {item.warning}</div>}
          {result && !result.ok && <div className="text-red-400 text-[11px] mt-0.5">Save failed: {result.message}</div>}
          {result?.ok && result.message && <div className="text-gray-400 text-[11px] mt-0.5">{result.message}</div>}
        </button>
      </div>
    </div>
  )
}

// What a review card shows for each kind of item.
function describe(item, context) {
  const who = personLabel(item.person, context.people)
  switch (item.kind) {
    case 'todo_add':
      return {
        title: item.title || '(no title)',
        detail: [[item.horizon, item.context, item.priority].join(' · '), item.due_date && `due ${formatDay(item.due_date)}`, item.description]
          .filter(Boolean).join('\n'),
      }
    case 'note_add':
      return { title: item.title || '(no title)', detail: [item.body, item.tags && `#${item.tags}`].filter(Boolean).join('\n') }
    case 'person_add':
      return { title: item.name || '(no name)', detail: [item.relationship, item.location, item.how_met, item.notes].filter(Boolean).join(' · ') }
    case 'interaction_add':
      return { title: `${who} · ${formatDay(item.date)}`, detail: item.summary }
    case 'person_note_append':
      return { title: who, detail: `+ "${context.today}: ${item.text}"` }
    case 'person_fill':
      return { title: `${who}: ${FILL_FIELD_LABELS[item.field] || item.field}`, detail: item.value }
    case 'journal_set': {
      const m = context.metrics.find(x => x.id === item.metric)
      return {
        title: m ? m.name : '(unknown metric)',
        detail: `${item.value}${m?.unit ? ` ${m.unit}` : ''} · ${formatDay(item.date)}`,
      }
    }
    case 'food_add':
      return {
        title: `${item.food_name || '(no food)'}${item.quantity ? ` · ${item.quantity} ${item.unit}` : ''}`,
        detail: `${item.meal_type} · ${formatDay(item.date)} · ${item.calories || '?'} kcal${item.source === 'estimate' ? ' (estimate)' : ''}\nP ${item.protein || 0}g · F ${item.fat || 0}g · C ${item.carbs || 0}g`,
      }
    case 'exercise_add': {
      const parts = []
      if (item.sets || item.reps) parts.push(`${item.sets || '?'} × ${item.reps || '?'}${item.weight_kg ? ` @ ${item.weight_kg} kg` : ''}`)
      if (item.duration_min) parts.push(`${item.duration_min} min`)
      return { title: item.name || '(no name)', detail: [item.category, ...parts, formatDay(item.date), item.notes].filter(Boolean).join(' · ') }
    }
    case 'meditation_add':
      return { title: `${item.minutes || '?'} min · ${item.type}`, detail: [formatDay(item.date), item.notes].filter(Boolean).join(' · ') }
    case 'journal_add':
      return {
        title: `${formatDay(item.date)}${item.mood ? ` · mood ${item.mood}/5` : ''}${item.themes ? ` · ${item.themes}` : ''}`,
        detail: item.text,
      }
    default:
      return { title: item.kind, detail: '' }
  }
}

// ── Edit sheet ──────────────────────────────────────────────────────────────

function EditSheet({ item, context, newNames, onCancel, onSave }) {
  const [form, setForm] = useState(item)
  const fields = KIND_FIELDS[item.kind] || []
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))
  const inputCls = 'w-full bg-gray-800 text-white rounded-lg px-3 py-2.5 text-sm border border-gray-700 outline-none focus:border-indigo-500'

  return (
    <div className="fixed inset-0 bg-black/70 flex items-end z-50" onClick={onCancel}>
      <div onClick={e => e.stopPropagation()} className="bg-gray-900 w-full rounded-t-2xl p-5 space-y-3 max-h-[85vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <h2 className="text-white font-semibold text-base">{KIND_LABELS[item.kind]}</h2>
          <button onClick={onCancel} className="text-gray-400 text-sm">Cancel</button>
        </div>
        {item.problem && <p className="text-red-400 text-sm">✗ {item.problem}</p>}
        {fields.map(f => (
          <div key={f.key}>
            <label className="text-gray-500 text-xs mb-1 block">{f.label}</label>
            {f.type === 'textarea' && (
              <textarea value={form[f.key] || ''} onChange={e => set(f.key, e.target.value)} rows={3} className={`${inputCls} resize-none`} />
            )}
            {f.type === 'longtext' && (
              <textarea value={form[f.key] || ''} onChange={e => set(f.key, e.target.value)} rows={8} className={`${inputCls} resize-none`} />
            )}
            {f.type === 'text' && <input value={form[f.key] || ''} onChange={e => set(f.key, e.target.value)} className={inputCls} />}
            {f.type === 'number' && (
              <input type="number" inputMode="decimal" step="any" value={form[f.key] || ''} onChange={e => set(f.key, e.target.value)} className={inputCls} />
            )}
            {f.type === 'date' && <input type="date" value={form[f.key] || ''} onChange={e => set(f.key, e.target.value)} className={inputCls} />}
            {f.type === 'choice' && (
              <div className="flex gap-2 flex-wrap">
                {f.options.map(o => (
                  <button
                    key={o} type="button" onClick={() => set(f.key, o)}
                    className={`px-3 py-1 rounded-full text-xs font-medium ${form[f.key] === o ? 'bg-indigo-600 text-white' : 'bg-gray-800 text-gray-400'}`}
                  >
                    {FILL_FIELD_LABELS[o] && f.key === 'field' ? FILL_FIELD_LABELS[o] : o}
                  </button>
                ))}
              </div>
            )}
            {f.type === 'person' && (
              <select value={form.person || ''} onChange={e => set('person', e.target.value)} className={inputCls}>
                <option value="">Choose a person…</option>
                {newNames.map(n => <option key={`new:${n}`} value={`new:${n}`}>{n} (new, from this capture)</option>)}
                {[...context.people].sort((a, b) => a.name.localeCompare(b.name)).map(p => (
                  <option key={p.id} value={p.id}>{p.name}{p.relationship ? ` · ${p.relationship}` : ''}</option>
                ))}
              </select>
            )}
            {f.type === 'metric' && (
              <select value={form.metric || ''} onChange={e => set('metric', e.target.value)} className={inputCls}>
                <option value="">Choose a metric…</option>
                {context.metrics.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            )}
          </div>
        ))}
        <button
          onClick={() => onSave(form)}
          className="w-full bg-indigo-600 text-white font-medium py-3 rounded-xl text-sm active:scale-95 transition-transform"
        >
          Done
        </button>
      </div>
    </div>
  )
}

// ── Small helpers ───────────────────────────────────────────────────────────

function Spinner({ label }) {
  return (
    <div className="flex items-center gap-2 py-2">
      <div className="w-4 h-4 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
      <span className="text-gray-400 text-xs">{label}</span>
    </div>
  )
}

function formatDay(dateStr) {
  if (!dateStr) return ''
  const today = todayStr()
  if (dateStr === today) return 'today'
  if (dateStr === addDays(today, -1)) return 'yesterday'
  return new Date(dateStr + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

function formatTime(iso) {
  if (!iso) return ''
  return new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}
