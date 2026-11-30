// Four screens, one question each: how the member eats, what they avoid, the foods they like, and
// how they want to be reminded to log. The answers are the member's own settings
// (lib/onboarding-v2.js); the meal feedback and the meal reminders read them. No time is preset:
// a meal without a time gets no reminder.
import { t } from '../../lib/i18n.js'
import { ALLERGIES, DIETS, MEALS, REMINDER_MODES, likedChoices } from '../../lib/onboarding-v2.js'
import Icon from '../Icon.jsx'

export const DIET_TEXT = {
  none: () => t('No specific diet'), vegetarian: () => t('Vegetarian'), vegan: () => t('Vegan'),
  pescatarian: () => t('Pescatarian'), keto: () => t('Keto'), halal: () => t('Halal'),
}
export const ALLERGY_TEXT = {
  gluten: () => t('Gluten'), dairy: () => t('Dairy'), nuts: () => t('Nuts'), eggs: () => t('Eggs'),
  shellfish: () => t('Shellfish'), soy: () => t('Soy'),
}
export const FOOD_TEXT = {
  chicken: () => t('Chicken'), beef: () => t('Beef'), lamb: () => t('Lamb'), fish: () => t('Fish'), eggs: () => t('Eggs'),
  rice: () => t('Rice'), bread: () => t('Bread'), pasta: () => t('Pasta'), potatoes: () => t('Potatoes'), oats: () => t('Oats'),
  hummus: () => t('Hummus'), lentils: () => t('Lentils and beans'), yoghurt: () => t('Yoghurt'), cheese: () => t('Cheese'),
  salad: () => t('Salad'), fruit: () => t('Fruit'), nuts: () => t('Nuts'), dates: () => t('Dates'),
}
export const MEAL_TEXT = { breakfast: () => t('Breakfast'), lunch: () => t('Lunch'), dinner: () => t('Dinner'), daily: () => t('Every day at') }
export const REMINDER_TEXT = {
  meals: () => [t('A reminder for each meal'), t('At the times you set.')],
  daily: () => [t('One reminder a day'), t('Log all your meals at once.')],
  off: () => [t('No reminders'), t('Nothing is sent.')],
}
const REMINDER_ICON = { meals: 'bell', daily: 'clock', off: 'bellSlash' }

const Pills = ({ all, on, text, onPick, labelledBy }) => (
  <div className="ob2-pills" role="group" aria-labelledby={labelledBy}>
    {all.map(id => <button key={id} type="button" className={'ob2-pillb' + (on(id) ? ' on' : '')} aria-pressed={on(id)} onClick={() => onPick(id)}>{text[id]()}</button>)}
  </div>
)

export function DietPick({ diet, onDiet }) {
  return <>
    <div className="ob-eyebrow">{t('Your food')}</div>
    <h1 tabIndex={-1} id="ob2-diet-l" className="ob-h">{t('How do you eat?')}</h1>
    <p className="ob-p">{t('Meal feedback and next-meal ideas stay inside this.')}</p>
    <div className="ob-choices ob2-low ob2-compact" role="group" aria-labelledby="ob2-diet-l">
      {DIETS.map(d => (
        <button key={d} type="button" aria-pressed={diet === d} className={'ob-choice' + (diet === d ? ' on' : '')} onClick={() => onDiet(d)}>
          <span className="ob-choice-t">{DIET_TEXT[d]()}</span>
        </button>
      ))}
    </div>
  </>
}

export function AllergyPick({ allergies, onAllergy }) {
  return <>
    <div className="ob-eyebrow">{t('Your food')}</div>
    <h1 tabIndex={-1} id="ob2-allergy-l" className="ob-h">{t('Any allergies or foods you avoid?')}</h1>
    <p className="ob-p">{t('This guides suggestions only. With an allergy, always check the label yourself.')}</p>
    <Pills all={ALLERGIES} on={a => allergies.includes(a)} text={ALLERGY_TEXT} onPick={onAllergy} labelledBy="ob2-allergy-l" />
  </>
}

export function LikesPick({ diet, allergies, likes, onLike }) {
  return <>
    <div className="ob-eyebrow">{t('Your food')}</div>
    <h1 tabIndex={-1} id="ob2-like-l" className="ob-h">{t('What do you like to eat?')}</h1>
    <p className="ob-p">{t('Pick any. Next-meal ideas start from these.')}</p>
    <Pills all={likedChoices(diet, allergies)} on={f => likes.includes(f)} text={FOOD_TEXT} onPick={onLike} labelledBy="ob2-like-l" />
  </>
}

export function ReminderPick({ mode, onMode, times, onTime }) {
  const slots = mode === 'meals' ? MEALS : mode === 'daily' ? ['daily'] : []
  return <>
    <div className="ob-eyebrow">{t('Your food')}</div>
    <h1 tabIndex={-1} id="ob2-remind-l" className="ob-h">{t('Reminders to log your meals')}</h1>
    <div className="ob2-low">
      <div className="ob-choices" role="radiogroup" aria-labelledby="ob2-remind-l">
        {REMINDER_MODES.map(id => { const [title, sub] = REMINDER_TEXT[id](); return (
          <button key={id} type="button" role="radio" aria-checked={mode === id} className={'ob-choice' + (mode === id ? ' on' : '')} onClick={() => onMode(id)}>
            <Icon name={REMINDER_ICON[id]} /><span className="ob-choice-t">{title}<span className="ob-choice-s">{sub}</span></span>
          </button>
        ) })}
      </div>
      {slots.length > 0 && <div className="ob2-times">
        {slots.map(k => <label key={k} className="ob2-time">
          <span>{MEAL_TEXT[k]()}</span>
          <input type="time" className="field" value={times[k] || ''} onChange={e => onTime(k, e.target.value)} />
        </label>)}
      </div>}
      {slots.length > 0 && <div className="ob-note">{t('Your phone will ask to allow notifications. Tap Allow to get your reminders.')}</div>}
    </div>
  </>
}
