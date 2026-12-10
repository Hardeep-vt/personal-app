// The instructions the AIs receive. Claude (through the worker) gets the full
// version, buildPrompt. Apple's on-device model (through the Shortcut) gets a
// shorter one, buildApplePrompt: it has a small context window (roughly 4,000
// tokens for prompt and answer together) and got confused by the full list of
// shapes once food, exercise, meditation and journal were added.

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

// The shorter version for Apple's model: fewer fields per kind (the app fills
// in defaults), plain names for each kind, and one worked example.
export function buildApplePrompt(context, transcript) {
  const { today, people, metrics, journalCue } = context
  const weekday = WEEKDAYS[new Date(today + 'T00:00:00').getDay()]
  const yesterday = addDays(today, -1)
  const peopleLines = people.length ? people.map(p => `${p.id} | ${p.name}`).join('\n') : '(none)'
  const metricLines = metrics.length ? metrics.map(m => `${m.id} | ${m.name} | ${metricTypeHint(m.type)}`).join('\n') : '(none)'

  return `Turn the note below into JSON for a personal tracker. Today is ${weekday} ${today}; yesterday was ${yesterday}.

Reply with ONLY one JSON object. "items" is a list of objects, never strings. Write each "kind" exactly as below, with the underscore.

Kinds and their fields:
- todo_add: title, due_date. Something to do.
- note_add: title, body. An idea worth keeping.
- person_add: name, notes. Someone new.
- interaction_add: person, date, summary. ONLY when the user met or talked to someone on the people list.
- person_note_append: person, text. A lasting fact about someone on the list.
- food_add: date, meal_type (${MEAL_TYPES.join('|')}), food_name, quantity, unit, calories. Food eaten; estimate calories.
- exercise_add: date, name, category (${EXERCISE_CATEGORIES.join('|')}), sets, reps, weight_kg, duration_min. A workout, run, walk, yoga or stretching.
- meditation_add: date, minutes, type (${MEDITATION_TYPES.join('|')}). Any meditation or breathwork.
- journal_add: date, text, mood (1-5). Feelings or reflections on the day, in the user's words.
- journal_set: metric, date, value. Only for metrics on the list.
person is an id from the people list. Dates are YYYY-MM-DD. Leave out fields that weren't said.${journalCue ? `
Everything after the word "${journalCue}" is a journal entry: give one journal_add for it with text "".` : ''}

Example. Note: "Did breathwork for 10 minutes, bench press 3 sets of 12 at 40 kilos, had poha for breakfast, call mom tomorrow."
Answer:
{"items":[{"kind":"meditation_add","date":"${today}","minutes":"10","type":"Breath"},{"kind":"exercise_add","date":"${today}","name":"Bench press","category":"Strength","sets":"3","reps":"12","weight_kg":"40"},{"kind":"food_add","date":"${today}","meal_type":"Breakfast","food_name":"Poha","quantity":"1","unit":"plate","calories":"250"},{"kind":"todo_add","title":"Call mom","due_date":"${addDays(today, 1)}"}],"unplaced":[]}

People (id | name):
${peopleLines}

Metrics (id | name | type):
${metricLines}

Note:
"""
${transcript.trim()}
"""`
}
