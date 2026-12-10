import FoodTab from '../food/FoodTab'
import ExerciseTab from '../exercise/ExerciseTab'
import MeditateTab from '../meditation/MeditateTab'
import TodayDashboard from './TodayDashboard'

// The part shown is picked with the switcher above the bottom bar (App.jsx).
export default function HealthTab({ sub, goTo }) {
  if (sub === 'food') return <FoodTab />
  if (sub === 'exercise') return <ExerciseTab />
  if (sub === 'meditate') return <MeditateTab />
  return <TodayDashboard onOpen={part => goTo('health', part)} />
}
