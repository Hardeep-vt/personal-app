// The app's bottom-bar sections and the switcher shown above the bar for the
// ones that have parts. Kept apart from App.jsx so tabs can link to each other.
//
// Flashcards are switched off but kept intact (code and the flashcards sheet).
// To bring them back, add { id: 'flashcards', … } here and its tabContent line
// in App.jsx (search for "DISABLED (Flashcards)").

export const SECTIONS = [
  { id: 'health', label: 'Health', icon: '💚' },
  { id: 'capture', label: 'Capture', icon: '🎙️' },
  { id: 'life', label: 'Life', icon: '📋' },
]

export const SUB_TABS = {
  health: [
    { id: 'today', label: 'Today', icon: '📊' },
    { id: 'food', label: 'Food', icon: '🥗' },
    { id: 'exercise', label: 'Exercise', icon: '💪' },
    { id: 'meditate', label: 'Meditate', icon: '🧘' },
  ],
  life: [
    { id: 'todos', label: 'Todos', icon: '✅' },
    { id: 'notes', label: 'Notes', icon: '📝' },
    { id: 'people', label: 'People', icon: '👥' },
    { id: 'journal', label: 'Journal', icon: '📔' },
    // Rarely used, so it gets a narrow icon-only slot at the end.
    { id: 'trash', label: 'Trash', icon: '🗑', compact: true },
  ],
}

export const DEFAULT_SUB = { health: 'today', life: 'todos' }
