// The four PTD AI Coach personas (onboarding's carousel, Today's brief). Pure data: each has a
// portrait in public/brand/, the two colours its orb is drawn in, and the three stops of the aura
// the screen takes on while that coach is in front. The names are product personas of the one
// coach engine (api/coach/), a tone the member picks, not four separate coaches.
export const COACHES = [
  {
    id: 'alex', gender: 'male', name: 'Coach Alex', role: 'Strategist', focus: 'Precision and longevity',
    tagline: 'Clear numbers, no fluff, built around your week.',
    quote: 'Keep protein high and give me thirty focused minutes before your evening.',
    portrait: 'brand/coach_alex.jpg', orb: ['#7ad5ff', '#38a7e8'], aura: ['#bfe4fc', '#e6f4fd', '#f8fafc'], ink: '#0e7490',
  },
  {
    id: 'maya', gender: 'female', name: 'Coach Maya', role: 'Warmth', focus: 'Consistency without guilt',
    tagline: 'Encouraging, steady momentum that fits real life.',
    quote: 'One brunch never breaks progress. Your week has plenty of room today.',
    portrait: 'brand/coach_maya.jpg', orb: ['#ffb085', '#de6969'], aura: ['#ffe0cc', '#fff2e8', '#fffbf8'], ink: '#a61b34',
  },
  {
    id: 'marcus', gender: 'male', name: 'Coach Marcus', role: 'Commander', focus: 'Strength and drive',
    tagline: 'High energy, progressive overload, new bests.',
    quote: 'Good week so far. Lock in four focused sets and beat your last session.',
    portrait: 'brand/coach_marcus.jpg', orb: ['#9c7cff', '#f5b042'], aura: ['#e6dcff', '#f5eeff', '#fbf9ff'], ink: '#4a2fcb',
  },
  {
    id: 'elena', gender: 'female', name: 'Coach Elena', role: 'Flow', focus: 'Mobility and recovery',
    tagline: 'Easy joints, deep sleep, energy that lasts.',
    quote: 'Let us open up your upper back and move smoothly today.',
    portrait: 'brand/coach_elena.jpg', orb: ['#a89bff', '#34d399'], aura: ['#e8e2ff', '#eff6ff', '#faf9ff'], ink: '#4a2fcb',
  },
]

export const DEFAULT_COACH = 'maya'

// "Who do you want to train with?": a man, a woman, or no preference (every coach).
export const COACH_GENDERS = ['male', 'female', 'any']

/** The coaches a gender choice shows; 'any', or a value this version does not know, is all four. */
export function coachesFor(gender) {
  const list = gender === 'male' || gender === 'female' ? COACHES.filter(c => c.gender === gender) : COACHES
  return list.length ? list : COACHES
}

/** The persona for an id; an id this version does not know is the default one. */
export function coachOf(id) {
  return COACHES.find(c => c.id === id) || COACHES.find(c => c.id === DEFAULT_COACH)
}

/** A portrait's address under the app's base path (the phone build is served from a file path). */
export function coachPortrait(coach, base = import.meta.env?.BASE_URL || '/') {
  return (base.endsWith('/') ? base : base + '/') + coach.portrait
}
