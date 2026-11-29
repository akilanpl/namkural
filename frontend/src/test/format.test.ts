import { expect, it } from 'vitest'
import type { Beneficiary, Draft, Lang } from '../api/types'
import { confirmSentence, dateText, daysAfter, displayName, reminderText } from '../i18n/format'
import { placeLabels } from '../i18n/strings'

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

const meenakshi: Draft = { ...lakshmi, beneficiary_id: 4, beneficiary_name: 'Meenakshi', activity: 'anc_visit',
  gestation_or_age_months: 4, visit_date: '2026-12-01', next_visit_date: '2026-12-16', next_visit_place: 'SubCentre' }
people.push({ ...people[0], id: 4, name: 'Meenakshi', aliases: ['Meenakshi', 'மீனாட்சி', 'मीनाक्षी'] })

it.each<[Draft, Lang, string]>([
  [lakshmi, 'ta', 'லட்சுமி, 7 மாத கர்ப்பிணி, தொடர் வருகை, அடுத்த வருகை செவ்வாய்க்கிழமை, டிசம்பர் 8, PHC. சரியா?'],
  [lakshmi, 'hi', 'लक्ष्मी, 7 महीने की गर्भवती, फॉलो-अप, अगली विज़िट मंगलवार 8 दिसंबर, PHC. सही है?'],
  [lakshmi, 'en', 'Lakshmi, 7 months pregnant, follow-up, next visit Tuesday 8 December, PHC. Correct?'],
  [priya, 'ta', 'ப்ரியா, பச்சிளம் குழந்தை, தடுப்பூசி, அடுத்த வருகை திங்கட்கிழமை, டிசம்பர் 7. சரியா?'],
  [meenakshi, 'en', 'Meenakshi, visited Tuesday 1 December, 4 months pregnant, ANC visit, next visit Wednesday 16 December, sub-centre. Correct?'],
  [meenakshi, 'hi', 'मीनाक्षी, विज़िट की तारीख मंगलवार 1 दिसंबर, 4 महीने की गर्भवती, ANC जाँच, अगली विज़िट बुधवार 16 दिसंबर, उप स्वास्थ्य केंद्र. सही है?'],
  [meenakshi, 'ta', 'மீனாட்சி, வருகை தேதி செவ்வாய்க்கிழமை, டிசம்பர் 1, 4 மாத கர்ப்பிணி, ANC பரிசோதனை, அடுத்த வருகை புதன்கிழமை, டிசம்பர் 16, துணை சுகாதார நிலையம். சரியா?'],
  [priya, 'en', 'Priya, newborn, vaccination, next visit Monday 7 December. Correct?'],
])('formats the exact confirmation for %j in %s', (draft, lang, expected) => {
  expect(confirmSentence(draft, lang, people, "2026-12-02")).toBe(expected)
})

it.each<[Lang, string, string, string]>([
  ['ta', 'லட்சுமி', 'ப்ரியா', 'செவ்வாய்க்கிழமை, டிசம்பர் 8'],
  ['hi', 'लक्ष्मी', 'प्रिया', 'मंगलवार 8 दिसंबर'],
  ['en', 'Lakshmi', 'Priya', 'Tuesday 8 December'],
])('localizes names and dates in %s', (lang, first, third, date) => {
  expect(displayName(people[0], lang)).toBe(first)
  expect(displayName(people[2], lang)).toBe(third)
  expect(dateText('2026-12-08', lang)).toBe(date)
})

it('uses the localized label for every place in every language', () => {
  for (const lang of ['en', 'ta', 'hi'] as const) {
    for (const place of Object.keys(placeLabels[lang]) as Array<keyof typeof placeLabels.en>) {
      const output = confirmSentence({ ...lakshmi, next_visit_place: place }, lang, people, '2026-12-02')
      const label = placeLabels[lang][place]
      expect(output).toContain(', ' + label + '. ')
      if (label !== place) expect(output).not.toContain(place)
    }
  }
})
it('formats all seven Tamil weekdays', () => {
  const names = ['திங்கட்கிழமை', 'செவ்வாய்க்கிழமை', 'புதன்கிழமை', 'வியாழக்கிழமை',
    'வெள்ளிக்கிழமை', 'சனிக்கிழமை', 'ஞாயிற்றுக்கிழமை']
  expect(names.map((_, i) => dateText(daysAfter('2026-12-07', i), 'ta')))
    .toEqual(names.map((name, i) => name + ', டிசம்பர் ' + (7 + i)))
})
it('omits the visit-date clause on the server day', () => {
  for (const [lang, clause] of [['en', 'visited'], ['ta', 'வருகை தேதி'], ['hi', 'विज़िट की तारीख']] as const) {
    expect(confirmSentence(lakshmi, lang, people, lakshmi.visit_date)).not.toContain(clause)
  }
})
it.each([
  ['ta', 'செவ்வாய்க்கிழமை, டிசம்பர் 8, காலை 8:00'],
  ['hi', 'मंगलवार 8 दिसंबर, सुबह 8:00'],
  ['en', 'Tuesday 8 December, 8:00 AM'],
] as const)('formats reminders in %s', (lang, expected) => {
  expect(reminderText('2026-12-08T08:00:00+05:30', lang)).toBe(expected)
})
