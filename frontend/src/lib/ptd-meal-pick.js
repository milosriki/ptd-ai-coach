// The "PTD pick" on the Today room's meal card (components/today/TodayRoom.jsx): one simple,
// everyday Dubai meal a day, chosen from the foods the member said they like in the onboarding
// (S.ptdLikedFoods), and never one their diet or allergies rule out (S.ptdDiet, S.ptdAllergies).
//
// The table is fixed and small. Each meal names the liked foods it is made with (`foods`, the
// onboarding's own words), the diets it keeps to (`diets`, 'none' being no diet at all) and the
// allergies it carries (`allergens`, including ones no liked food shows, such as the shellfish in
// a shrimp bowl or the soy in edamame). No meal has calories or macros: the app has no trusted
// figure for them, so the card shows none. `img` is set only where the photo is of that meal.
import { ALLERGIES, DIETS, likedChoices } from './onboarding-v2.js'

const ALL = ['none', 'vegetarian', 'vegan', 'pescatarian', 'keto', 'halal']
const VEG = ['none', 'vegetarian', 'pescatarian', 'halal']
const PLANT = ['none', 'vegetarian', 'vegan', 'pescatarian', 'halal']

/** Today's fixed card, word for word: what a member with no liked foods saved still sees. */
export const FIXED_MEAL = {
  id: 'chicken-bowl', img: 'meal_chicken_bowl.jpg', title: 'Dubai grill chicken bowl',
  line: 'Grilled chicken, rice and greens. High in protein and easy to log.',
  foods: ['chicken', 'rice', 'salad'], diets: ['none', 'halal'], allergens: [],
  slots: ['lunch', 'dinner'], highProtein: true,
}

export const PTD_MEALS = [
  FIXED_MEAL,
  { id: 'shish-tawook', title: 'Shish tawook plate', line: 'Grilled chicken skewers with hummus and a crisp salad.',
    foods: ['chicken', 'hummus', 'salad'], diets: ['none', 'halal'], allergens: [], slots: ['lunch', 'dinner'], highProtein: true },
  { id: 'lamb-kofta', title: 'Lamb kofta with rice', line: 'Spiced lamb kofta, saffron rice and a tomato salad.',
    foods: ['lamb', 'rice', 'salad'], diets: ['none', 'halal'], allergens: [], slots: ['lunch', 'dinner'], highProtein: true },
  { id: 'beef-shawarma', title: 'Beef shawarma bowl', line: 'Sliced beef, rice and salad with a spoon of garlic yoghurt.',
    foods: ['beef', 'rice', 'salad', 'yoghurt'], diets: ['none', 'halal'], allergens: ['dairy'], slots: ['lunch', 'dinner'], highProtein: true },
  { id: 'steak-greens', title: 'Grilled steak and greens', line: 'A grilled beef steak with a big green salad.',
    foods: ['beef', 'salad'], diets: ['none', 'keto', 'halal'], allergens: [], slots: ['lunch', 'dinner'], highProtein: true },
  { id: 'chicken-pasta', title: 'Chicken and tomato pasta', line: 'Pasta with grilled chicken, tomato and spinach.',
    foods: ['chicken', 'pasta'], diets: ['none', 'halal'], allergens: ['gluten'], slots: ['lunch', 'dinner'], highProtein: true },
  { id: 'salmon-rice', img: 'meal_salmon_plate.jpg', title: 'Glazed salmon with rice', line: 'Glazed salmon, rice and edamame beans.',
    foods: ['fish', 'rice'], diets: ['none', 'pescatarian', 'halal'], allergens: ['soy'], slots: ['lunch', 'dinner'], highProtein: true },
  { id: 'hammour-potatoes', title: 'Grilled hammour with potatoes', line: 'Grilled local fish, roast potatoes and lemony greens.',
    foods: ['fish', 'potatoes', 'salad'], diets: ['none', 'pescatarian', 'halal'], allergens: [], slots: ['lunch', 'dinner'], highProtein: true },
  { id: 'shrimp-quinoa', img: 'meal_shrimp_quinoa.jpg', title: 'Shrimp and quinoa bowl', line: 'Grilled shrimp, quinoa, avocado, tomato and cucumber.',
    foods: ['salad'], diets: ['none', 'pescatarian'], allergens: ['shellfish'], slots: ['lunch', 'dinner'], highProtein: true },
  { id: 'egg-wrap', img: 'meal_egg_wrap.jpg', title: 'Egg and spinach wrap', line: 'Egg, spinach and avocado in a warm wholewheat wrap.',
    foods: ['eggs', 'bread'], diets: VEG, allergens: ['eggs', 'gluten'], slots: ['breakfast', 'lunch'], highProtein: true },
  { id: 'shakshuka', title: 'Shakshuka with bread', line: 'Eggs baked in a spiced tomato sauce, with bread to dip.',
    foods: ['eggs', 'bread'], diets: VEG, allergens: ['eggs', 'gluten'], slots: ['breakfast', 'lunch'], highProtein: true },
  { id: 'herb-omelette', title: 'Herb omelette and salad', line: 'A soft herb omelette with cucumber and tomato.',
    foods: ['eggs', 'salad'], diets: [...VEG, 'keto'], allergens: ['eggs'], slots: ['breakfast', 'lunch'], highProtein: true },
  { id: 'halloumi-salad', title: 'Grilled halloumi salad', line: 'Grilled halloumi, cucumber, tomato and olives.',
    foods: ['cheese', 'salad'], diets: [...VEG, 'keto'], allergens: ['dairy'], slots: ['lunch', 'dinner'], highProtein: true },
  { id: 'lentil-soup', title: 'Lentil soup and salad', line: 'Red lentil soup with lemon, and a fresh salad on the side.',
    foods: ['lentils', 'salad'], diets: PLANT, allergens: [], slots: ['lunch', 'dinner'], highProtein: true },
  { id: 'hummus-plate', title: 'Hummus plate', line: 'Hummus, a crunchy salad and warm bread to tear.',
    foods: ['hummus', 'salad', 'bread'], diets: PLANT, allergens: ['gluten'], slots: ['lunch', 'snack'], highProtein: false },
  { id: 'spiced-potatoes', title: 'Spiced potatoes and chickpeas', line: 'Roast potatoes and chickpeas with herbs and lemon.',
    foods: ['potatoes'], diets: PLANT, allergens: [], slots: ['lunch', 'dinner'], highProtein: false },
  { id: 'overnight-oats', title: 'Overnight oats with dates', line: 'Oats soaked in yoghurt, with chopped dates and fruit.',
    foods: ['oats', 'yoghurt', 'dates', 'fruit'], diets: VEG, allergens: ['dairy', 'gluten'], slots: ['breakfast', 'snack'], highProtein: false },
  { id: 'fruit-porridge', title: 'Fruit and nut porridge', line: 'Warm oats cooked with water, topped with dates, fruit and nuts.',
    foods: ['oats', 'dates', 'fruit', 'nuts'], diets: PLANT, allergens: ['gluten', 'nuts'], slots: ['breakfast'], highProtein: false },
  { id: 'yoghurt-bowl', title: 'Yoghurt bowl with nuts', line: 'Thick yoghurt with fresh fruit and a handful of nuts.',
    foods: ['yoghurt', 'fruit', 'nuts'], diets: VEG, allergens: ['dairy', 'nuts'], slots: ['breakfast', 'snack'], highProtein: true },
  { id: 'chocolate-pot', img: 'meal_protein_pudding.jpg', title: 'Chocolate yoghurt pot', line: 'Thick chocolate yoghurt with blueberries and cacao nibs.',
    foods: ['yoghurt', 'fruit'], diets: VEG, allergens: ['dairy'], slots: ['snack', 'breakfast'], highProtein: true },
  { id: 'garden-salad', title: 'Garden salad with avocado', line: 'Cucumber, tomato, avocado and olives with lemon.',
    foods: ['salad'], diets: ALL, allergens: [], slots: ['lunch', 'dinner', 'snack'], highProtein: false },
]

// A saved answer the app does not know reads as none given.
const dietOf = d => (DIETS.includes(d) ? d : 'none')
const known = (list, of) => (Array.isArray(list) ? list.filter(x => of.includes(x)) : [])
const DAY = 86400000
const dayNumber = iso => { const n = Math.floor(Date.parse(String(iso) + 'T12:00:00Z') / DAY); return Number.isFinite(n) ? n : 0 }

/** The meals a diet and a list of allergies allow, in the table's order. */
export function mealsFitting({ diet, allergies } = {}) {
  const d = dietOf(diet), out = known(allergies, ALLERGIES)
  const allowed = new Set(likedChoices(d, out))
  return PTD_MEALS.filter(m => m.diets.includes(d) && !m.allergens.some(a => out.includes(a)) && m.foods.every(f => allowed.has(f)))
}

/**
 * Today's pick. `liked` is S.ptdLikedFoods, `diet` S.ptdDiet, `allergies` S.ptdAllergies and
 * `today` 'YYYY-MM-DD'.
 */
export function mealPick({ liked = [], diet = 'none', allergies = [], today } = {}) {
  const d = dietOf(diet), out = known(allergies, ALLERGIES)
  const fits = mealsFitting({ diet: d, allergies: out })
  const likes = known(liked, likedChoices(d, out))
  if (!likes.length && fits.includes(FIXED_MEAL)) return FIXED_MEAL
  const withLikes = fits.filter(m => m.foods.some(f => likes.includes(f)))
  const pool = withLikes.length ? withLikes : fits
  return pool.length ? pool[((dayNumber(today) % pool.length) + pool.length) % pool.length] : null
}

/**
 * Macro- and time-aware next-meal prescription from the member's own onboarding preferences and
 * live food log. Never invents unverified macro counts; prioritizes high-protein options when
 * protein is still needed and matches the current meal window (breakfast / lunch / dinner).
 */
export function prescribeNextMeal({ liked = [], diet = 'none', allergies = [], remainingKcal = null, remainingProtein = null, hour = 13, today } = {}) {
  const slot = hour < 11 ? 'breakfast' : hour < 16 ? 'lunch' : 'dinner'
  const needProtein = Number.isFinite(remainingProtein) ? remainingProtein >= 25 : true
  const d = dietOf(diet), out = known(allergies, ALLERGIES)
  const fits = mealsFitting({ diet: d, allergies: out })
  const likes = known(liked, likedChoices(d, out))
  if (!likes.length && fits.includes(FIXED_MEAL)) {
    return { meal: FIXED_MEAL, slot, needProtein, remainingKcal, remainingProtein }
  }
  const bySlot = fits.filter(m => (m.slots || []).includes(slot))
  const slotPool = bySlot.length ? bySlot : fits
  const proteinPool = needProtein ? slotPool.filter(m => m.highProtein) : slotPool
  const basePool = proteinPool.length ? proteinPool : slotPool
  const likedPool = likes.length ? basePool.filter(m => m.foods.some(f => likes.includes(f))) : []
  const anyLiked = likes.length ? fits.filter(m => m.foods.some(f => likes.includes(f))) : []
  const pool = likedPool.length ? likedPool : anyLiked.length ? anyLiked : basePool
  const idx = ((dayNumber(today) % Math.max(1, pool.length)) + Math.max(1, pool.length)) % Math.max(1, pool.length)
  const meal = pool[idx] || mealPick({ liked, diet, allergies, today }) || FIXED_MEAL
  return { meal, slot, needProtein, remainingKcal, remainingProtein }
}
