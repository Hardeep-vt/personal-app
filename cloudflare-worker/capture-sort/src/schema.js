// The shape Claude must answer in (structured output). It mirrors the shapes the
// app's prompt describes (src/components/capture/prompt.js and itemTypes.js):
// change them together.

const str = { type: 'string' }
const oneOf = values => ({ type: 'string', enum: values })

function shape(kind, fields) {
  return {
    type: 'object',
    properties: { kind: { type: 'string', const: kind }, ...fields },
    required: ['kind', ...Object.keys(fields)],
    additionalProperties: false,
  }
}

const ITEM = {
  anyOf: [
    shape('todo_add', {
      title: str, description: str,
      horizon: oneOf(['Short-term', 'Long-term']),
      context: oneOf(['Personal', 'Professional']),
      priority: oneOf(['High', 'Medium', 'Low']),
      due_date: str,
    }),
    shape('note_add', { title: str, body: str, tags: str }),
    shape('person_add', {
      name: str,
      relationship: oneOf(['Friend', 'Colleague', 'Family', 'Acquaintance', 'Mentor', 'Other']),
      how_met: str, location: str, tags: str, notes: str,
    }),
    shape('interaction_add', { person: str, date: str, summary: str }),
    shape('person_note_append', { person: str, text: str }),
    shape('person_fill', { person: str, field: oneOf(['birthday', 'how_met', 'location', 'tags']), value: str }),
    shape('journal_set', { metric: str, date: str, value: str }),
    shape('food_add', {
      date: str, meal_type: oneOf(['Breakfast', 'Lunch', 'Dinner', 'Snack']),
      food_name: str, quantity: str, unit: str, calories: str, protein: str, fat: str, carbs: str,
    }),
    shape('exercise_add', {
      date: str, name: str, category: oneOf(['Strength', 'Cardio', 'Yoga', 'Sports', 'Other']),
      sets: str, reps: str, weight_kg: str, duration_min: str, notes: str,
    }),
    shape('meditation_add', {
      date: str, minutes: str, type: oneOf(['Breath', 'Body scan', 'Guided', 'Mantra', 'Walking', 'Other']), notes: str,
    }),
    shape('journal_add', { date: str, text: str, mood: str, themes: str }),
  ],
}

export const ANSWER_SCHEMA = {
  type: 'object',
  properties: {
    items: { type: 'array', items: ITEM },
    unplaced: { type: 'array', items: str },
  },
  required: ['items', 'unplaced'],
  additionalProperties: false,
}
