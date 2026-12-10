import TodosTab from '../todos/TodosTab'
import NotesTab from '../notes/NotesTab'
import PeopleTab from '../people/PeopleTab'
import TrashTab from '../trash/TrashTab'
import JournalFeed from '../journal/JournalFeed'

// The part shown is picked with the switcher above the bottom bar (App.jsx).
// onJumpToCalendar is only passed while the Calendar section is enabled (see App.jsx).
export default function LifeTab({ sub, onJumpToCalendar }) {
  const content = {
    todos: <TodosTab onJumpToCalendar={onJumpToCalendar} />,
    notes: <NotesTab />,
    people: <PeopleTab />,
    journal: <JournalFeed />,
    trash: <TrashTab />,
  }
  return <div className="life-scale">{content[sub] || content.todos}</div>
}
