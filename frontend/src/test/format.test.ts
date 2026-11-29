import { expect, it } from 'vitest'
import type { Beneficiary, Draft, Lang } from '../api/types'
import { confirmSentence, dateText, displayName } from '../i18n/format'

const people: Beneficiary[] = [
  { id: 1, name: 'Lakshmi', aliases: ['Lakshmi', 'லட்சுமி', 'लक्ष्मी'], husband_name: 'Murugan', village: 'Pudur',
    category: 'pregnant', husband_aliases: ['முருகன்', 'मुरुगन'], gestation_or_age_months: 6 },
  { id: 2, name: 'Lakshmi', aliases: ['Lakshmi', 'லட்சுமி', 'लक्ष्मी'], husband_name: 'Selvam', village: 'Melur',
    category: 'tb', husband_aliases: [], gestation_or_age_months: null },
  { id: 3, name: 'Priya', aliases: ['Priya', 'ப்ரியா', 'பிரியா', 'प्रिया'], husband_name: 'Karthik', village: 'Pudur',
    category: 'newborn', husband_aliases: [], gestation_or_age_months: 1 },
]

const lakshmi: Draft = {
  beneficiary_id: 1, beneficiary_name: 'Lakshmi', category: 'pregnant', gestation_or_age_months: 7, activity: 'follow_up',
  services_given: [], danger_signs: [], visit_date: '2026-12-02', next_visit_date: '2026-12-08', next_visit_place: 'PHC',
  field_confidence: {}, missing: [], ambiguous: {}, source_text: '',
}
const priya: Draft = { ...lakshmi, beneficiary_id: 3, beneficiary_name: 'Priya', category: 'newborn',
  gestation_or_age_months: null, activity: 'immunisation', next_visit_date: '2026-12-07', next_visit_place: null }

it.each<[Draft, Lang, string]>([
  [lakshmi, 'ta', 'லட்சுமி, 7 மாதம் கர்ப்பிணி, follow-up, அடுத்த வருகை செவ்வாய் 8 டிசம்பர், PHC. சரியா?'],
  [lakshmi, 'hi', 'लक्ष्मी, 7 महीने की गर्भवती, फॉलो-अप, अगली विज़िट मंगलवार 8 दिसंबर, PHC. सही है?'],
  [lakshmi, 'en', 'Lakshmi, 7 months pregnant, follow-up, next visit Tuesday 8 December, PHC. Correct?'],
  [priya, 'ta', 'ப்ரியா, பச்சிளம் குழந்தை, தடுப்பூசி, அடுத்த வருகை திங்கள் 7 டிசம்பர். சரியா?'],
  [priya, 'en', 'Priya, newborn, vaccination, next visit Monday 7 December. Correct?'],
])('formats the exact confirmation for %j in %s', (draft, lang, expected) => {
  expect(confirmSentence(draft, lang, people)).toBe(expected)
})

it.each<[Lang, string, string, string]>([
  ['ta', 'லட்சுமி', 'ப்ரியா', 'செவ்வாய் 8 டிசம்பர்'],
  ['hi', 'लक्ष्मी', 'प्रिया', 'मंगलवार 8 दिसंबर'],
  ['en', 'Lakshmi', 'Priya', 'Tuesday 8 December'],
])('localizes names and dates in %s', (lang, first, third, date) => {
  expect(displayName(people[0], lang)).toBe(first)
  expect(displayName(people[2], lang)).toBe(third)
  expect(dateText('2026-12-08', lang)).toBe(date)
})
