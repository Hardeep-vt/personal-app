// The kinds of change a capture can propose, and the allowed values for their
// fields. Kept in one place so the prompt, the checker and the edit form agree.
// The worker passes Claude's answer through as is, so adding a kind here and in
// prompt.js is enough; the worker doesn't need redeploying.

export const HORIZONS = ['Short-term', 'Long-term']
export const CONTEXTS = ['Personal', 'Professional']
export const PRIORITIES = ['High', 'Medium', 'Low']
export const RELATIONSHIPS = ['Friend', 'Colleague', 'Family', 'Acquaintance', 'Mentor', 'Other']
// Person fields a capture may fill in, and only while they are empty (tags are merged instead).
export const FILL_FIELDS = ['birthday', 'how_met', 'location', 'tags']
export const MEAL_TYPES = ['Breakfast', 'Lunch', 'Dinner', 'Snack']
export const EXERCISE_CATEGORIES = ['Strength', 'Cardio', 'Yoga', 'Sports', 'Other']
export const MEDITATION_TYPES = ['Breath', 'Body scan', 'Guided', 'Mantra', 'Walking', 'Other']
export const MOODS = ['1', '2', '3', '4', '5']

export const FILL_FIELD_LABELS = {
  birthday: 'birthday',
  how_met: 'how you met',
  location: 'location',
  tags: 'tags',
}

export const KIND_LABELS = {
  todo_add: 'Todo',
  note_add: 'Note',
  person_add: 'New person',
  interaction_add: 'Log a chat',
  person_note_append: 'Add to notes',
  person_fill: 'Fill in',
  journal_set: 'Check-in',
  food_add: 'Food',
  exercise_add: 'Exercise',
  meditation_add: 'Meditation',
  journal_add: 'Journal',
}

// Order the review screen groups items in, and the order they are saved in
// (new people first, so chats with them can point at their new row).
export const KIND_ORDER = [
  'person_add', 'interaction_add', 'person_note_append', 'person_fill',
  'todo_add', 'journal_set', 'note_add',
  'food_add', 'exercise_add', 'meditation_add',
  // Journal last: that's where it usually comes in what you say.
  'journal_add',
]

// The editable fields of each kind, in form order. `type` drives the edit form.
export const KIND_FIELDS = {
  todo_add: [
    { key: 'title', label: 'Title', type: 'text' },
    { key: 'description', label: 'Description', type: 'textarea' },
    { key: 'horizon', label: 'Horizon', type: 'choice', options: HORIZONS },
    { key: 'context', label: 'Context', type: 'choice', options: CONTEXTS },
    { key: 'priority', label: 'Priority', type: 'choice', options: PRIORITIES },
    { key: 'due_date', label: 'Due date', type: 'date' },
  ],
  note_add: [
    { key: 'title', label: 'Title', type: 'text' },
    { key: 'body', label: 'Body', type: 'textarea' },
    { key: 'tags', label: 'Tags (comma separated)', type: 'text' },
  ],
  person_add: [
    { key: 'name', label: 'Name', type: 'text' },
    { key: 'relationship', label: 'Relationship', type: 'choice', options: RELATIONSHIPS },
    { key: 'how_met', label: 'How you met', type: 'text' },
    { key: 'location', label: 'Location', type: 'text' },
    { key: 'tags', label: 'Tags (comma separated)', type: 'text' },
    { key: 'notes', label: 'Notes', type: 'textarea' },
  ],
  interaction_add: [
    { key: 'person', label: 'Person', type: 'person' },
    { key: 'date', label: 'Date', type: 'date' },
    { key: 'summary', label: 'What happened', type: 'textarea' },
  ],
  person_note_append: [
    { key: 'person', label: 'Person', type: 'person' },
    { key: 'text', label: 'Add to the end of their notes', type: 'textarea' },
  ],
  person_fill: [
    { key: 'person', label: 'Person', type: 'person' },
    { key: 'field', label: 'Field', type: 'choice', options: FILL_FIELDS },
    { key: 'value', label: 'Value', type: 'text' },
  ],
  journal_set: [
    { key: 'metric', label: 'Tracker', type: 'metric' },
    { key: 'date', label: 'Date', type: 'date' },
    { key: 'value', label: 'Value', type: 'text' },
  ],
  food_add: [
    { key: 'food_name', label: 'Food', type: 'text' },
    { key: 'meal_type', label: 'Meal', type: 'choice', options: MEAL_TYPES },
    { key: 'date', label: 'Date', type: 'date' },
    { key: 'quantity', label: 'Quantity', type: 'number' },
    { key: 'unit', label: 'Unit (piece, bowl, g, cup…)', type: 'text' },
    { key: 'calories', label: 'Calories (kcal)', type: 'number' },
    { key: 'protein', label: 'Protein (g)', type: 'number' },
    { key: 'fat', label: 'Fat (g)', type: 'number' },
    { key: 'carbs', label: 'Carbs (g)', type: 'number' },
  ],
  exercise_add: [
    { key: 'name', label: 'Exercise', type: 'text' },
    { key: 'category', label: 'Category', type: 'choice', options: EXERCISE_CATEGORIES },
    { key: 'date', label: 'Date', type: 'date' },
    { key: 'sets', label: 'Sets', type: 'number' },
    { key: 'reps', label: 'Reps (12 or 12,10,8)', type: 'text' },
    { key: 'weight_kg', label: 'Weight (kg)', type: 'number' },
    { key: 'duration_min', label: 'Minutes', type: 'number' },
    { key: 'notes', label: 'Notes', type: 'text' },
  ],
  meditation_add: [
    { key: 'minutes', label: 'Minutes', type: 'number' },
    { key: 'type', label: 'Type', type: 'choice', options: MEDITATION_TYPES },
    { key: 'date', label: 'Date', type: 'date' },
    { key: 'notes', label: 'Notes', type: 'text' },
  ],
  journal_add: [
    { key: 'text', label: 'Entry', type: 'longtext' },
    { key: 'date', label: 'Date', type: 'date' },
    { key: 'mood', label: 'Mood (1 low to 5 great)', type: 'choice', options: MOODS },
    { key: 'themes', label: 'Themes (comma separated)', type: 'text' },
  ],
}
