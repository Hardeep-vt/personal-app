// The kinds of change a capture can propose, and the allowed values for their
// fields. Kept in one place so the prompt, the checker and the edit form agree.
// cloudflare-worker/capture-sort/src/schema.js mirrors these for Claude's
// structured output: change both together.

export const HORIZONS = ['Short-term', 'Long-term']
export const CONTEXTS = ['Personal', 'Professional']
export const PRIORITIES = ['High', 'Medium', 'Low']
export const RELATIONSHIPS = ['Friend', 'Colleague', 'Family', 'Acquaintance', 'Mentor', 'Other']
// Person fields a capture may fill in, and only while they are empty (tags are merged instead).
export const FILL_FIELDS = ['birthday', 'how_met', 'location', 'tags']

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
  journal_set: 'Journal',
}

// Order the review screen groups items in, and the order they are saved in
// (new people first, so chats with them can point at their new row).
export const KIND_ORDER = [
  'person_add', 'interaction_add', 'person_note_append', 'person_fill',
  'todo_add', 'journal_set', 'note_add',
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
    { key: 'metric', label: 'Metric', type: 'metric' },
    { key: 'date', label: 'Date', type: 'date' },
    { key: 'value', label: 'Value', type: 'text' },
  ],
}
