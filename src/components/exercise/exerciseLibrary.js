// The exercises the log offers, grouped the way you'd look for them at the gym.
// mode 'sets' is logged as sets × reps (and weight); mode 'time' as minutes.
// You can still log anything not on this list: type its name and pick a category.
// Voice Capture names are matched against these (and their aliases).

export const CATEGORIES = ['Strength', 'Cardio', 'Yoga', 'Sports', 'Other']

const S = (name, group, aliases = []) => ({ name, group, category: 'Strength', mode: 'sets', aliases })
const ST = (name, group, aliases = []) => ({ name, group, category: 'Strength', mode: 'time', aliases })
const C = (name, aliases = []) => ({ name, group: 'Cardio', category: 'Cardio', mode: 'time', aliases })
const Y = (name, aliases = []) => ({ name, group: 'Yoga & stretching', category: 'Yoga', mode: 'time', aliases })
const SP = (name, aliases = []) => ({ name, group: 'Sports', category: 'Sports', mode: 'time', aliases })

export const EXERCISES = [
  // Chest
  S('Bench press', 'Chest', ['bench', 'flat bench', 'barbell bench press', 'flat bench press']),
  S('Incline bench press', 'Chest', ['incline bench', 'incline press', 'incline barbell press']),
  S('Decline bench press', 'Chest', ['decline bench', 'decline press']),
  S('Dumbbell bench press', 'Chest', ['dumbbell press', 'db bench', 'flat dumbbell press']),
  S('Incline dumbbell press', 'Chest', ['incline db press']),
  S('Chest press machine', 'Chest', ['chest press', 'machine press']),
  S('Dumbbell fly', 'Chest', ['chest fly', 'flyes', 'flys', 'dumbbell flyes']),
  S('Cable fly', 'Chest', ['cable crossover', 'cable crossovers', 'cable flyes']),
  S('Pec deck', 'Chest', ['pec fly', 'machine fly', 'butterfly']),
  S('Push-ups', 'Chest', ['pushups', 'push ups', 'pushup', 'push-up']),
  S('Chest dips', 'Chest', ['dips']),
  // Shoulders
  S('Overhead press', 'Shoulders', ['ohp', 'military press', 'barbell shoulder press', 'standing press']),
  S('Dumbbell shoulder press', 'Shoulders', ['shoulder press', 'seated dumbbell press', 'db shoulder press']),
  S('Shoulder press machine', 'Shoulders', ['machine shoulder press']),
  S('Arnold press', 'Shoulders'),
  S('Lateral raise', 'Shoulders', ['lateral raises', 'side raises', 'side lateral raise', 'laterals']),
  S('Front raise', 'Shoulders', ['front raises']),
  S('Rear delt fly', 'Shoulders', ['rear delt', 'reverse fly', 'reverse pec deck', 'rear delt flyes']),
  S('Face pull', 'Shoulders', ['face pulls']),
  S('Upright row', 'Shoulders', ['upright rows']),
  S('Shrugs', 'Shoulders', ['shrug', 'dumbbell shrugs', 'barbell shrugs']),
  // Back
  S('Deadlift', 'Back', ['deadlifts', 'conventional deadlift']),
  S('Pull-ups', 'Back', ['pullups', 'pull ups', 'pull-up', 'pullup']),
  S('Chin-ups', 'Back', ['chinups', 'chin ups']),
  S('Lat pulldown', 'Back', ['lat pull down', 'pulldown', 'pulldowns', 'lat pulldowns']),
  S('Barbell row', 'Back', ['bent over row', 'bent-over row', 'barbell rows']),
  S('Dumbbell row', 'Back', ['one arm row', 'single arm row', 'db row', 'dumbbell rows']),
  S('Seated cable row', 'Back', ['cable row', 'seated row', 'cable rows']),
  S('T-bar row', 'Back', ['t bar row']),
  S('Straight-arm pulldown', 'Back', ['straight arm pulldown']),
  S('Back extension', 'Back', ['back extensions', 'hyperextension', 'hyperextensions']),
  // Legs
  S('Squat', 'Legs', ['squats', 'back squat', 'barbell squat']),
  S('Front squat', 'Legs', ['front squats']),
  S('Goblet squat', 'Legs', ['goblet squats']),
  S('Leg press', 'Legs'),
  S('Lunges', 'Legs', ['lunge', 'walking lunges', 'dumbbell lunges']),
  S('Bulgarian split squat', 'Legs', ['split squat', 'split squats', 'bulgarian split squats']),
  S('Romanian deadlift', 'Legs', ['rdl', 'rdls', 'romanian deadlifts']),
  S('Leg extension', 'Legs', ['leg extensions']),
  S('Leg curl', 'Legs', ['leg curls', 'hamstring curl', 'hamstring curls']),
  S('Hip thrust', 'Legs', ['hip thrusts', 'glute bridge']),
  S('Calf raise', 'Legs', ['calf raises', 'calves']),
  S('Step-ups', 'Legs', ['step ups', 'step-up']),
  // Arms
  S('Bicep curl', 'Arms', ['bicep curls', 'biceps curl', 'curls', 'dumbbell curl', 'barbell curl']),
  S('Hammer curl', 'Arms', ['hammer curls']),
  S('Preacher curl', 'Arms', ['preacher curls']),
  S('Cable curl', 'Arms', ['cable curls']),
  S('Tricep pushdown', 'Arms', ['triceps pushdown', 'tricep pushdowns', 'rope pushdown', 'cable pushdown']),
  S('Overhead tricep extension', 'Arms', ['overhead extension', 'tricep extension', 'tricep extensions']),
  S('Skull crushers', 'Arms', ['skullcrushers', 'skull crusher']),
  S('Tricep dips', 'Arms', ['bench dips']),
  // Core
  ST('Plank', 'Core', ['planks', 'plank hold']),
  ST('Side plank', 'Core', ['side planks']),
  S('Crunches', 'Core', ['crunch', 'sit-ups', 'situps', 'sit ups']),
  S('Hanging leg raise', 'Core', ['hanging leg raises', 'hanging knee raise']),
  S('Leg raises', 'Core', ['leg raise', 'lying leg raises']),
  S('Russian twist', 'Core', ['russian twists']),
  S('Cable crunch', 'Core', ['cable crunches']),
  S('Ab wheel rollout', 'Core', ['ab wheel', 'ab rollout', 'rollouts']),
  S('Mountain climbers', 'Core', ['mountain climber']),
  S('Dead bug', 'Core', ['dead bugs']),
  // Cardio
  C('Run', ['running', 'ran', 'jog', 'jogging', 'outdoor run']),
  C('Treadmill run', ['treadmill', 'treadmill running']),
  C('Walk', ['walking', 'walked', 'stroll']),
  C('Incline walk', ['incline walking', 'incline treadmill walk', 'treadmill incline walk', 'incline treadmill']),
  C('Cycling', ['cycle', 'bike ride', 'biking', 'cycled']),
  C('Stationary bike', ['exercise bike', 'spin', 'spin class', 'spinning']),
  C('Elliptical', ['cross trainer', 'elliptical trainer']),
  C('Rowing machine', ['rowing', 'rower', 'erg']),
  C('Stair climber', ['stairmaster', 'stair master', 'stairs']),
  C('Swimming', ['swim', 'swam', 'laps']),
  C('Jump rope', ['skipping', 'skipping rope']),
  C('HIIT', ['hiit workout', 'interval training', 'circuit']),
  // Yoga and stretching
  Y('Yoga', ['yoga session', 'yoga class']),
  Y('Stretching', ['stretch', 'stretches', 'stretched']),
  Y('Mobility', ['mobility work', 'mobility drills']),
  Y('Foam rolling', ['foam roller', 'foam roll']),
  Y('Sun salutations', ['surya namaskar', 'sun salutation']),
  Y('Pilates'),
  // Sports
  SP('Badminton'),
  SP('Tennis'),
  SP('Cricket'),
  SP('Football', ['soccer']),
  SP('Basketball'),
  SP('Squash'),
]

export const GROUPS = [...new Set(EXERCISES.map(e => e.group))]

const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim()

// The library entry for a spoken or typed name, or null.
export function findExercise(name) {
  const n = norm(name)
  if (!n) return null
  const exact = EXERCISES.find(e => norm(e.name) === n || e.aliases.some(a => norm(a) === n))
  if (exact) return exact
  // "barbell bench press" or "bench press with dumbbells": longest name contained wins.
  const contained = EXERCISES
    .flatMap(e => [e.name, ...e.aliases].map(label => ({ e, label: norm(label) })))
    .filter(x => x.label.length >= 4 && (` ${n} `).includes(` ${x.label} `))
    .sort((a, b) => b.label.length - a.label.length)
  return contained[0]?.e || null
}

export function searchExercises(query) {
  const q = norm(query)
  if (!q) return []
  return EXERCISES.filter(e => norm(e.name).includes(q) || e.aliases.some(a => norm(a).includes(q))).slice(0, 8)
}
