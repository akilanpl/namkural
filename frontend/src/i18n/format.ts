import type { Beneficiary, Draft, Lang } from '../api/types'
import { months, strings, weekdays } from './strings'

export function format(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ''))
}

export function displayName(person: Pick<Beneficiary, 'name' | 'aliases'>, lang: Lang): string {
  const script = lang === 'ta' ? /[\u0b80-\u0bff]/ : lang === 'hi' ? /[\u0900-\u097f]/ : null
  return (script && person.aliases.find(alias => script.test(alias))) || person.name
}

export function dateText(iso: string, lang: Lang): string {
  const date = new Date(iso.slice(0, 10) + 'T00:00:00Z')
  const weekday = weekdays[lang].split(' ')[(date.getUTCDay() + 6) % 7]
  const month = months[lang].split(' ')[date.getUTCMonth()]
  return [weekday, date.getUTCDate(), month].join(' ')
}

export function daysAfter(iso: string, count: number): string {
  const date = new Date(iso + 'T00:00:00Z')
  date.setUTCDate(date.getUTCDate() + count)
  return date.toISOString().slice(0, 10)
}

export function draftName(draft: Draft, lang: Lang, people: Beneficiary[]): string {
  const person = people.find(person => person.id === draft.beneficiary_id)
  return person ? displayName(person, lang) : draft.beneficiary_name ?? ''
}

export function summary(draft: Draft, lang: Lang, people: Beneficiary[] = []): string {
  const t = strings[lang]
  const { category, activity, gestation_or_age_months: age, next_visit_date: next, next_visit_place: place } = draft
  let phrase = category && category !== 'other' ? t[category] : ''
  if (lang === 'en' && category && category !== 'tb') phrase = phrase.toLowerCase()
  if (age !== null && (category === 'pregnant' || category === 'child')) {
    phrase = format(category === 'pregnant' ? t.pregnantMonths : t.childMonths, { n: age })
  }
  return [draftName(draft, lang, people), phrase, activity && t[activity],
    next && format(t.nextPhrase, { date: dateText(next, lang) }), place].filter(Boolean).join(', ')
}

export function confirmSentence(draft: Draft, lang: Lang, people: Beneficiary[] = []): string {
  return summary(draft, lang, people) + '. ' + strings[lang].confirm
}

export function reminderText(iso: string, lang: Lang): string {
  const [hour, minute] = iso.slice(11, 16).split(':').map(Number)
  return dateText(iso, lang) + ', ' + (hour % 12 || 12) + ':' + String(minute).padStart(2, '0') + (hour < 12 ? ' AM' : ' PM')
}
