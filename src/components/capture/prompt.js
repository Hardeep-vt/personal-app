// The one set of instructions both AIs receive. Claude (through the worker) and
// Apple's on-device model (through the Shortcut) get this exact text, so any
// difference in their answers comes from the model, not the prompt.
//
// It is kept short on purpose: Apple's on-device model has a small context window
// (roughly 4,000 tokens for prompt and answer together).

import { addDays } from '../calendar/dateUtils'
import { HORIZONS, CONTEXTS, PRIORITIES, RELATIONSHIPS, FILL_FIELDS, MEAL_TYPES, EXERCISE_CATEGORIES, MEDITATION_TYPES } from './itemTypes'

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

// Rough limit for Apple's model; above this the app warns that Apple may not cope.
export const APPLE_PROMPT_CHAR_LIMIT = 9000

export function buildPrompt(context, transcript) {
  const { today, people, metrics, journalCue } = context
  const weekday = WEEKDAYS[new Date(today + 'T00:00:00').getDay()]
  const yesterday = addDays(today, -1)

  const peopleLines = people.length
    ? people.map(p => `${p.id} | ${p.name}${p.relationship ? ` | ${p.relationship}` : ''}`).join('\n')
    : '(none yet)'
  const metricLines = metrics.length
    ? metrics.map(m => `${m.id} | ${m.name} | ${metricTypeHint(m.type)}${m.unit ? ` | ${m.unit}` : ''}`).join('\n')
    : '(none)'

  return `You turn a dictated note into changes for a personal tracker app. Today is ${weekday} ${today}; yesterday was ${yesterday}.

Reply with ONLY a JSON object, no other text:
{"items":[...],"unplaced":["..."]}

Each item must be one of these shapes. Use "" for anything not said.
{"kind":"todo_add","title":"","description":"","horizon":"${HORIZONS.join('|')}","context":"${CONTEXTS.join('|')}","priority":"${PRIORITIES.join('|')}","due_date":"YYYY-MM-DD or \\"\\""}
{"kind":"note_add","title":"","body":"","tags":"comma,separated"}
{"kind":"person_add","name":"","relationship":"${RELATIONSHIPS.join('|')}","how_met":"","location":"","tags":"","notes":""}
{"kind":"interaction_add","person":"PERSON","date":"YYYY-MM-DD","summary":""}
{"kind":"person_note_append","person":"PERSON","text":""}
{"kind":"person_fill","person":"PERSON","field":"${FILL_FIELDS.join('|')}","value":""}
{"kind":"journal_set","metric":"METRIC_ID","date":"YYYY-MM-DD","value":""}
{"kind":"food_add","date":"YYYY-MM-DD","meal_type":"${MEAL_TYPES.join('|')}","food_name":"","quantity":"","unit":"","calories":"","protein":"","fat":"","carbs":""}
{"kind":"exercise_add","date":"YYYY-MM-DD","name":"","category":"${EXERCISE_CATEGORIES.join('|')}","sets":"","reps":"","weight_kg":"","duration_min":"","notes":""}
{"kind":"meditation_add","date":"YYYY-MM-DD","minutes":"","type":"${MEDITATION_TYPES.join('|')}","notes":""}
{"kind":"journal_add","date":"YYYY-MM-DD","text":"","mood":"1-5 or \\"\\"","themes":"comma,separated"}

Rules:
- PERSON is an id from the people list. For someone not on the list, add a person_add item and use their name as PERSON.
- Meeting or talking to someone: interaction_add with what happened. Lasting facts about a person (job, family, likes, plans): person_note_append.
- person_fill is only for a birthday (YYYY-MM-DD, year 2000 if unknown), where you met, a location, or tags.
- journal_set only for metrics on the list. Value: a number for number metrics, "yes" or "no" for yes/no, "1" to "5" for 1-5 scales, short text for text.
- Todos: something the user needs or wants to do. Default Short-term, Personal, Medium.
- food_add: one item per food eaten. Estimate calories, protein, fat and carbs (grams) for the amount said, as plain numbers. Unit like piece, bowl, plate, cup, g.
- exercise_add: one item per exercise. Gym lifts: sets, reps (e.g. "12" or "12,10,8") and weight_kg if said. Runs, walks, yoga, stretching: duration_min. Stretching and mobility are Yoga.
- meditation_add: meditating, with its minutes.
- journal_add: reflections on the day, feelings, gratitude. text is the user's own words, only "um"/"uh" removed. mood 1 (low) to 5 (great) if clear, else "". themes: 1-3 short words like work, family, sleep.${journalCue ? `
- Everything after the word "${journalCue}" is the user's journal entry, saved automatically. Return exactly one journal_add for it with text "" and just date, mood and themes. Still make todos, people and other items from anything in it.` : ''}
- note_add only for thoughts or ideas worth keeping that fit nowhere else. Don't copy the whole note; it is saved anyway.
- Dates: resolve "today", "yesterday", weekday names and so on to YYYY-MM-DD.
- Keep the user's own words. Don't invent anything. Put anything you can't place in "unplaced".

People (id | name | relationship):
${peopleLines}

Journal metrics (id | name | type | unit):
${metricLines}

Note:
"""
${transcript.trim()}
"""`
}

function metricTypeHint(type) {
  if (type === 'boolean') return 'yes/no'
  if (type === 'scale') return '1-5'
  if (type === 'text') return 'text'
  return 'number'
}
