export const GOOGLE_CLIENT_ID = '1002595393352-moml2mjleukgs1o3p77qjes2j949a0th.apps.googleusercontent.com'


export const SCOPES = 'https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/drive.file'

export const SPREADSHEET_NAME = 'MyApp Data'
export const SANDBOX_SPREADSHEET_NAME = 'MyApp Data (Sandbox)'

export const SHEETS = {
  FOOD: 'food_log',
  EXERCISE: 'exercise_log',
  NOTES: 'notes',
  TODOS: 'todos',
  PEOPLE: 'people',
  INTERACTIONS: 'interactions',
  MEAL_TIMES: 'meal_times',
  TRASH: 'trash',
  CALENDAR_EVENTS: 'calendar_events',
  RECURRING_TEMPLATES: 'recurring_templates',
  HABIT_COMPLETIONS: 'habit_completions',
  JOURNAL_METRICS: 'journal_metrics',
  JOURNAL_ENTRIES: 'journal_entries',
  FLASHCARDS: 'flashcards',
  CAPTURES: 'captures',
  MEDITATION: 'meditation_log',
  JOURNAL_LOG: 'journal_log',
}

// Voice capture: the Cloudflare Worker that sorts a transcript with Claude
// (cloudflare-worker/capture-sort). Leave empty until it's deployed; the Claude
// column then says it isn't set up yet.
export const CAPTURE_WORKER_URL = 'https://capture-sort.hardeep240.workers.dev'

// Apple's on-device model as a second sorter, side by side with Claude. Switched
// off: it's too small to sort reliably yet. Set to true to bring it back (the
// iPhone Shortcut below must still exist).
export const APPLE_ENABLED = false

// The iPhone Shortcut that sorts a transcript with Apple's on-device model.
// Must match the shortcut's name in the Shortcuts app exactly.
export const APPLE_SHORTCUT_NAME = 'MyApp Sort'

export const DAYS_OF_WEEK = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
