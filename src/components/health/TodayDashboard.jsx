import { useState, useEffect, useMemo } from 'react'
import { useAuth } from '../../context/useAuth'
import { getRows } from '../../services/sheets'
import { SHEETS } from '../../config'
import { todayStr, addDays } from '../calendar/dateUtils'
import { BUCKETS, dayActivity, meditationStreak, MINUTES_PER_SET } from './activity'

const sum = (rows, key) => rows.reduce((s, r) => s + (parseFloat(r[key]) || 0), 0)

function dayLabel(date) {
  const t = todayStr()
  const d = new Date(date + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
  if (date === t) return `Today · ${d}`
  if (date === addDays(t, -1)) return `Yesterday · ${d}`
  return d
}

// The landing page: what you ate and how you moved today, and the last 7 days.
export default function TodayDashboard({ onOpen }) {
  const { spreadsheetId } = useAuth()
  const [data, setData] = useState({ food: [], exercise: [], meditation: [] })
  const [loading, setLoading] = useState(true)
  const [date, setDate] = useState(todayStr())

  useEffect(() => {
    let live = true
    Promise.all([
      getRows(spreadsheetId, SHEETS.FOOD),
      getRows(spreadsheetId, SHEETS.EXERCISE),
      getRows(spreadsheetId, SHEETS.MEDITATION),
    ]).then(([food, exercise, meditation]) => {
      if (live) setData({ food, exercise, meditation })
    }).catch(e => console.error(e)).finally(() => live && setLoading(false))
    return () => { live = false }
  }, [spreadsheetId])

  const dayFood = data.food.filter(r => r.date === date)
  const food = {
    cal: Math.round(sum(dayFood, 'calories')),
    p: Math.round(sum(dayFood, 'protein')),
    f: Math.round(sum(dayFood, 'fat')),
    c: Math.round(sum(dayFood, 'carbs')),
    meals: new Set(dayFood.map(r => r.meal_type)).size,
  }
  const act = dayActivity(date, data.exercise, data.meditation)

  const week = useMemo(() => {
    const today = todayStr()
    return Array.from({ length: 7 }, (_, i) => {
      const d = addDays(today, i - 6)
      return {
        date: d,
        ...dayActivity(d, data.exercise, data.meditation),
        cal: Math.round(sum(data.food.filter(r => r.date === d), 'calories')),
      }
    })
  }, [data])
  const weekMax = Math.max(60, ...week.map(d => d.cardio + d.strength + d.meditation))
  const streak = meditationStreak(data.meditation, todayStr(), addDays)

  if (loading) {
    return (
      <div className="flex justify-center py-16">
        <div className="w-6 h-6 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  return (
    <div className="px-4 py-4 space-y-3">
      <div className="flex items-center justify-between">
        <button onClick={() => setDate(addDays(date, -1))} className="text-gray-400 active:text-white px-2 py-1 text-lg">‹</button>
        <span className="text-white text-sm font-medium">{dayLabel(date)}</span>
        <button onClick={() => setDate(addDays(date, 1))} disabled={date >= todayStr()} className="text-gray-400 active:text-white px-2 py-1 text-lg disabled:opacity-20">›</button>
      </div>

      {/* Food */}
      <button onClick={() => onOpen('food')} className="w-full text-left bg-gray-800 rounded-2xl px-4 py-3 active:bg-gray-700">
        <div className="flex items-baseline justify-between">
          <span className="text-gray-400 text-xs font-semibold uppercase tracking-wider">🥗 Food</span>
          <span className="text-gray-600 text-xs">{food.meals ? `${food.meals} meal${food.meals === 1 ? '' : 's'}` : 'nothing logged'} ›</span>
        </div>
        <div className="flex items-end justify-between mt-1">
          <div>
            <span className="text-3xl font-bold text-indigo-400">{food.cal}</span>
            <span className="text-gray-500 text-sm ml-1">kcal</span>
          </div>
          <div className="flex gap-3 text-xs pb-1">
            <span className="text-blue-400">P {food.p}g</span>
            <span className="text-amber-400">F {food.f}g</span>
            <span className="text-green-400">C {food.c}g</span>
          </div>
        </div>
      </button>

      {/* Movement and mind */}
      <div className="bg-gray-800 rounded-2xl px-4 py-3">
        <div className="flex items-baseline justify-between mb-2">
          <span className="text-gray-400 text-xs font-semibold uppercase tracking-wider">💪 Exercise & 🧘 meditation</span>
          <span className="text-gray-600 text-xs">{act.cardio + act.strength + act.meditation} min</span>
        </div>
        <div className="space-y-2.5">
          {BUCKETS.map(b => {
            const mins = act[b.id]
            const pct = Math.min(100, (mins / b.goal) * 100)
            const note = b.id === 'strength' && act.sets
              ? `${act.sets} sets${act.estimated ? ` · ≈${MINUTES_PER_SET} min a set` : ''}`
              : b.id === 'meditation' && act.sessions ? `${act.sessions} session${act.sessions === 1 ? '' : 's'}` : ''
            return (
              <button key={b.id} onClick={() => onOpen(b.id === 'meditation' ? 'meditate' : 'exercise')} className="w-full text-left">
                <div className="flex items-baseline justify-between">
                  <span className="text-gray-300 text-sm">{b.label}</span>
                  <span className={`text-sm font-semibold ${b.text}`}>{mins} min</span>
                </div>
                <div className="h-2 bg-gray-700 rounded-full overflow-hidden mt-1">
                  <div className={`h-full rounded-full ${b.color}`} style={{ width: `${pct}%` }} />
                </div>
                {note && <div className="text-gray-500 text-[11px] mt-0.5">{note}</div>}
              </button>
            )
          })}
        </div>
      </div>

      {/* Last 7 days */}
      <div className="bg-gray-800 rounded-2xl px-4 py-3">
        <div className="flex items-baseline justify-between mb-2">
          <span className="text-gray-400 text-xs font-semibold uppercase tracking-wider">Last 7 days</span>
          {streak > 0 && <span className="text-violet-300 text-xs">🧘 {streak}-day streak</span>}
        </div>
        <div className="flex items-end gap-1.5 h-28">
          {week.map(d => {
            const total = d.cardio + d.strength + d.meditation
            return (
              <button key={d.date} onClick={() => setDate(d.date)} className="flex-1 h-full flex flex-col justify-end items-center min-w-0">
                <span className="text-gray-500 text-[10px] mb-0.5">{total || ''}</span>
                <div className={`w-full flex flex-col-reverse rounded-md overflow-hidden ${d.date === date ? 'ring-1 ring-indigo-400' : ''}`} style={{ height: `${(total / weekMax) * 80}%`, minHeight: total ? 4 : 2 }}>
                  {BUCKETS.map(b => d[b.id] > 0 && (
                    <div key={b.id} className={b.color} style={{ height: `${(d[b.id] / (total || 1)) * 100}%` }} />
                  ))}
                  {!total && <div className="bg-gray-700 h-full" />}
                </div>
              </button>
            )
          })}
        </div>
        <div className="flex gap-1.5 mt-1">
          {week.map(d => (
            <div key={d.date} className="flex-1 text-center min-w-0">
              <div className={`text-[11px] ${d.date === date ? 'text-white' : 'text-gray-500'}`}>
                {new Date(d.date + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'narrow' })}
              </div>
              <div className="text-[10px] text-indigo-400/80 truncate">{d.cal ? d.cal : '·'}</div>
            </div>
          ))}
        </div>
        <div className="flex gap-3 mt-2 text-[11px] text-gray-500 flex-wrap">
          {BUCKETS.map(b => (
            <span key={b.id} className="flex items-center gap-1"><span className={`w-2 h-2 rounded-sm ${b.color}`} />{b.label}</span>
          ))}
          <span className="text-indigo-400/80">kcal under each day</span>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <button onClick={() => onOpen('food')} className="bg-gray-800 rounded-xl py-2.5 text-sm text-indigo-300 active:bg-gray-700">+ Food</button>
        <button onClick={() => onOpen('exercise')} className="bg-gray-800 rounded-xl py-2.5 text-sm text-emerald-300 active:bg-gray-700">+ Exercise</button>
        <button onClick={() => onOpen('meditate')} className="bg-gray-800 rounded-xl py-2.5 text-sm text-violet-300 active:bg-gray-700">Meditate</button>
      </div>
    </div>
  )
}
