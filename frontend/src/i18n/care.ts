import type { CareDraft } from '../api/care'
import type { Lang } from '../api/types'
import { dateText } from './format'
import { placeLabels } from './strings'

const en = {
  alreadyLinked: "This visit already created that follow-up.",
  title: "Today's work", due_today: 'Due today', upcoming: 'Upcoming', overdue: 'Overdue',
  done: 'Completed', cancelled: 'Cancelled', kitTitle: 'Medicine kit',
  maternal: 'Maternal care', child: 'Newborn and child', immunisation: 'Immunisation / VHND',
  tb: 'TB follow-up', ncd: 'NCD follow-up', general: 'General', referral: 'Referral', kit: 'Kit management',
  followup_create: 'Create follow-up', followup_complete: 'Mark completed', followup_reschedule: 'Reschedule',
  followup_cancel: 'Cancel follow-up', referral_create: 'Record referral', referral_status: 'Update attendance',
  kit_item: 'Add kit item', received: 'Received', issued: 'Issued', adjusted: 'Adjustment', discarded: 'Expired or discarded',
  worker_observed: 'Worker observed', beneficiary_reported: 'Beneficiary reported', clinician_reported: 'Clinician instruction reported',
  reported_unspecified: 'Attendance reported',
  pending: 'Pending', attended: 'Attended, as reported', not_attended: 'Not attended, as reported', unknown: 'Unknown',
  beneficiary: 'Which beneficiary?', task: 'Which pending record?', item: 'Which kit item?', date: 'What is the date?',
  facility: 'Which facility?', quantity: 'What is the quantity?', note: 'What is the reason?',
  confirm: 'Confirm update', cancel: 'Close', empty: 'No records', saved: 'Update saved', review: 'Review',
  noTask: 'No matching pending record. Close this draft and check the timeline.',
  error: 'Could not complete the update. Check the details and try again.',
  insufficient: 'There is not enough stock for this movement.', low: 'Low stock', name: 'Item name',
  unit: 'Unit', threshold: 'Low-stock threshold', batch: 'Batch', expires: 'Expiry date', search: 'Search beneficiary',
  programme: 'Programme', all: 'All', addReferral: 'Add referral', referrals: 'Referrals',
  clinician: 'Clinician, if reported', source: 'Source', expected: 'Expected attendance date',
  history: 'Movement history', choose: 'Select', loading: 'Loading…',
}
const ta: typeof en = {
  alreadyLinked: "இந்த வருகைக்கு அந்தத் தொடர் வருகை ஏற்கெனவே உருவாக்கப்பட்டது.",
  title: 'இன்றைய பணிகள்', due_today: 'இன்று', upcoming: 'வரவிருப்பவை', overdue: 'காலம் கடந்தவை',
  done: 'முடிந்தவை', cancelled: 'ரத்து செய்யப்பட்டது', kitTitle: 'மருந்துப் பெட்டி',
  maternal: 'தாய்மை பராமரிப்பு', child: 'பச்சிளம் குழந்தை பராமரிப்பு', immunisation: 'தடுப்பூசி / VHND',
  tb: 'காசநோய் தொடர் பார்வை', ncd: 'தொற்றா நோய் தொடர் பார்வை', general: 'பொதுப் பணி', referral: 'பரிந்துரை', kit: 'கையிருப்பு',
  followup_create: 'தொடர் வருகை சேர்', followup_complete: 'முடிந்ததாகப் பதிவு செய்', followup_reschedule: 'தேதியை மாற்று',
  followup_cancel: 'தொடர் வருகையை ரத்து செய்', referral_create: 'பரிந்துரையைப் பதிவு செய்', referral_status: 'சென்ற விவரத்தைப் பதிவு செய்',
  kit_item: 'பொருள் சேர்', received: 'பெற்றது', issued: 'வழங்கியது', adjusted: 'கையிருப்புத் திருத்தம்', discarded: 'காலாவதி அல்லது கழித்தது',
  worker_observed: 'பணியாளர் பார்த்தது', beneficiary_reported: 'பயனாளர் சொன்னது', clinician_reported: 'மருத்துவப் பணியாளர் சொன்னதாகத் தெரிவிக்கப்பட்டது',
  reported_unspecified: 'சென்ற விவரம் தெரிவிக்கப்பட்டது',
  pending: 'நிலுவையில்', attended: 'சென்றதாகத் தெரிவிக்கப்பட்டது', not_attended: 'செல்லவில்லை எனத் தெரிவிக்கப்பட்டது', unknown: 'தெரியவில்லை',
  beneficiary: 'எந்தப் பயனாளர்?', task: 'எந்த நிலுவைப் பதிவு?', item: 'எந்தப் பொருள்?', date: 'எந்த தேதி?',
  facility: 'எந்த மையம்?', quantity: 'எவ்வளவு?', note: 'என்ன காரணம்?',
  confirm: 'உறுதி செய்', cancel: 'மூடு', empty: 'பதிவுகள் இல்லை', saved: 'பதிவு சேமிக்கப்பட்டது', review: 'சரிபார்',
  noTask: 'பொருந்தும் நிலுவைப் பதிவு இல்லை. பணிப் பட்டியலைப் பாருங்கள்.',
  error: 'பதிவு செய்ய முடியவில்லை. விவரங்களைச் சரிபார்த்து மீண்டும் முயலுங்கள்.',
  insufficient: 'இந்த மாற்றத்திற்குப் போதுமான கையிருப்பு இல்லை.', low: 'கையிருப்பு குறைவு', name: 'பொருளின் பெயர்',
  unit: 'அலகு', threshold: 'குறைந்த கையிருப்பு அளவு', batch: 'தொகுதி எண்', expires: 'காலாவதி தேதி', search: 'பெயரைத் தேடுங்கள்',
  programme: 'திட்டம்', all: 'அனைத்தும்', addReferral: 'பரிந்துரை சேர்', referrals: 'பரிந்துரைகள்',
  clinician: 'தெரிவிக்கப்பட்ட மருத்துவர் பெயர்', source: 'தகவல் மூலம்', expected: 'செல்ல வேண்டிய தேதி',
  history: 'கையிருப்பு மாற்றங்கள்', choose: 'தேர்வு செய்', loading: 'ஏற்றுகிறது…',
}
export const careStrings = { ta, en, hi: en }

export function careSummary(draft: CareDraft, lang: Lang): string {
  const t = careStrings[lang]
  const a = draft.action
  return [t[a.kind], draft.subject ?? a.name, a.quantity, a.unit, a.place && placeLabels[lang][a.place],
    draft.previous_due && a.due ? dateText(draft.previous_due, lang) + " → " + dateText(a.due, lang) : a.due && dateText(a.due, lang), a.clinician, a.status && t[a.status]].filter(Boolean).join(' · ')
}
