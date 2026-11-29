// NEEDS NATIVE REVIEW
const common = {
  appName: 'NamKural – நம் குரல்', progress: '{i} / {n}',
  micDenied: 'Microphone blocked. Use the Demo panel or allow the mic in your browser.',
  unsupported: 'Voice input needs Chrome or Edge. Use the Demo panel.',
  network: 'Speech service unreachable. Use the Demo panel.',
  noVoice: 'No voice for this language in this browser; showing text.',
  saveFailed: 'Could not save. Tap Yes to retry.',
  cloudFallback: 'Cloud voice unavailable; using built-in voice.',
  cloudLimit: 'Cloud limit reached; using built-in voice.',
  cloudActive: 'Cloud voice active (Sarvam) · AI extraction (Groq)',
  settings: 'Settings', voiceEngine: 'Voice engine', cloudEngine: 'Cloud (Sarvam)', builtinEngine: 'Built-in',
  notConfigured: 'Not configured', speechStatus: 'Speech: {engine}', understandingStatus: 'Understanding: {engine}',
  repliesStatus: 'Replies: {engine}', saaras: 'Sarvam Saaras (code-mix)', sarvam: 'Sarvam',
  groqRules: 'Groq + rules', builtinRules: 'Built-in rules',
  builtInMode: 'Built-in voice and rules active. Add keys in .env for cloud AI.',
  dueToday: 'Due today: {n}', overdue: 'Overdue: {n}', session: 'Saved this session: {n}',
  home: 'Home', followups: 'Follow-ups', summary: 'Summary', register: 'Register', comingSoon: 'Coming soon',
  demo: 'Demo', simulate: 'Simulate speech', send: 'Send', noFollowup: 'No follow-up',
  langTa: 'தமிழ்', langHi: 'हिन्दी', langEn: 'English',
  iron_tablet: 'Iron tablet', folic_acid: 'Folic acid', calcium: 'Calcium', tt_injection: 'TT injection',
  bcg: 'BCG', opv: 'OPV', pentavalent: 'Pentavalent', mr_vaccine: 'MR vaccine', vitamin_a: 'Vitamin A',
  ors: 'ORS', bp_check: 'BP check', weight_check: 'Weight check', tb_medicine: 'TB medicine',
}

const en = {
  ...common,
  listening: 'Listening…', thinking: 'Understanding…', tapToSpeak: 'Tap to speak', tapToStop: 'Tap to stop',
  yes: 'Yes', no: 'No', retry: 'Please say that again', holdCloser: 'Hold the phone closer',
  danger: 'Possible danger-sign information detected. Please review before saving.', saved: 'Record saved', remindersSet: 'Reminder set', cancelled: 'Cancelled',
  askBeneficiary: 'Whom did you visit?', askWhich: 'Which {name}? {items}', whichItem: "{h}'s wife?",
  askCategory: 'Pregnant, newborn, child, or TB?', askGestation: 'How many months?',
  askActivity: 'What did you do? ANC, vaccination, follow-up, or referral?',
  askDate: '{name} — when is the next visit?', askDatePlace: '{name} — when is the next {place} visit?',
  askCorrection: 'What is wrong? Name, month, activity, or date?', confirm: 'Correct?',
  tomorrow: 'Tomorrow', nextWeek: 'Next week', fieldName: 'Name', fieldMonth: 'Month', fieldActivity: 'Activity', fieldDate: 'Date',
  cardName: 'Name', cardCategory: 'Category', cardActivity: 'Activity', cardNext: 'Next visit', cardPlace: 'Place',
  cardServices: 'Services', cardDanger: 'Danger signs', heardLabel: 'Heard', newVisit: 'New record',
  pregnant: 'Pregnant', newborn: 'Newborn', child: 'Child', tb: 'TB', other: 'Other',
  anc_visit: 'ANC visit', immunisation: 'vaccination', follow_up: 'follow-up', awareness: 'awareness session', referral: 'referral',
  bleeding: 'Bleeding', convulsions: 'Convulsions', severe_headache: 'Severe headache',
  no_fetal_movement: 'No fetal movement', newborn_fever: 'Newborn fever',
  pregnantMonths: '{n} months pregnant', childMonths: '{n}-month-old child', nextPhrase: 'next visit {date}', visitPhrase: 'visited {date}', reminderClock: '{time} {period}', datePattern: '{weekday} {day} {month}',
}

export const strings = {
  en,
  ta: {
    ...common,
    listening: 'கேட்கிறேன்…', thinking: 'புரிந்துகொள்கிறேன்…', tapToSpeak: 'பேச தட்டுங்கள்', tapToStop: 'நிறுத்த தட்டுங்கள்',
    yes: 'ஆமாம்', no: 'இல்லை', retry: 'மீண்டும் சொல்லுங்கள்', holdCloser: 'போனை அருகில் வையுங்கள்',
    danger: 'ஆபத்துக்குறி தொடர்பான தகவல் குறிப்பிடப்பட்டுள்ளது. பதிவு செய்வதற்கு முன் சரிபார்க்கவும்.', saved: 'பதிவு சேமிக்கப்பட்டது',
    remindersSet: 'நினைவூட்டல் அமைக்கப்பட்டது', cancelled: 'ரத்து செய்யப்பட்டது',
    askBeneficiary: 'யாரைப் பார்த்தீர்கள்?', askWhich: 'எந்த {name}? {items}', whichItem: '{h} மனைவியா?',
    askCategory: 'கர்ப்பிணியா, பச்சிளம் குழந்தையா, குழந்தையா, அல்லது காசநோயா?', askGestation: 'எத்தனை மாதம்?',
    askActivity: 'என்ன செய்தீர்கள்? ANC, தடுப்பூசி, follow-up, அல்லது பரிந்துரை?',
    askDate: '{name} — அடுத்த வருகை எப்போது?', askDatePlace: '{name} — அடுத்த {place} வருகை எப்போது?',
    askCorrection: 'எது தப்பு? பெயர், மாதம், செயல், அல்லது தேதி?', confirm: 'சரியா?',
    tomorrow: 'நாளை', nextWeek: 'அடுத்த வாரம்', fieldName: 'பெயர்', fieldMonth: 'மாதம்', fieldActivity: 'செயல்', fieldDate: 'தேதி',
    cardName: 'பெயர்', cardCategory: 'வகை', cardActivity: 'செயல்', cardNext: 'அடுத்த வருகை', cardPlace: 'இடம்',
    cardServices: 'சேவைகள்', cardDanger: 'ஆபத்து அறிகுறிகள்', heardLabel: 'கேட்டது', newVisit: 'புதிய பதிவு',
    pregnant: 'கர்ப்பிணி', newborn: 'பச்சிளம் குழந்தை', child: 'குழந்தை', tb: 'காசநோய்', other: 'மற்றவை',
    anc_visit: 'ANC பரிசோதனை', immunisation: 'தடுப்பூசி', follow_up: 'follow-up', awareness: 'விழிப்புணர்வு', referral: 'பரிந்துரை',
    bleeding: 'இரத்தப்போக்கு', convulsions: 'வலிப்பு', severe_headache: 'கடுமையான தலைவலி',
    no_fetal_movement: 'குழந்தை அசையவில்லை', newborn_fever: 'குழந்தைக்கு காய்ச்சல்',
    pregnantMonths: '{n} மாத கர்ப்பிணி', childMonths: '{n} மாதக் குழந்தை', nextPhrase: 'அடுத்த வருகை {date}', visitPhrase: 'வருகை தேதி {date}', reminderClock: 'காலை {time}', datePattern: '{weekday}, {month} {day}',
  },
  hi: {
    ...common,
    listening: 'सुन रहे हैं…', thinking: 'समझ रहे हैं…', tapToSpeak: 'बोलने के लिए दबाएँ', tapToStop: 'रोकने के लिए दबाएँ',
    yes: 'हाँ', no: 'नहीं', retry: 'फिर से बोलिए', holdCloser: 'फ़ोन को पास रखिए',
    danger: 'खतरे के संकेत से जुड़ी जानकारी मिली है। रिकॉर्ड सेव करने से पहले कृपया जाँच लें।', saved: 'रिकॉर्ड सेव हो गया', remindersSet: 'रिमाइंडर सेट हो गया',
    cancelled: 'रद्द किया गया',
    askBeneficiary: 'आप किससे मिलीं?', askWhich: 'कौन सी {name}? {items}', whichItem: '{h} की पत्नी?',
    askCategory: 'गर्भवती, नवजात, बच्चा, या टीबी?', askGestation: 'कितने महीने?',
    askActivity: 'क्या किया? ANC, टीकाकरण, फॉलो-अप, या रेफ़र?',
    askDate: '{name} — अगली विज़िट कब?', askDatePlace: '{name} — अगली {place} विज़िट कब?',
    askCorrection: 'क्या गलत है? नाम, महीना, काम, या तारीख?', confirm: 'सही है?',
    tomorrow: 'कल', nextWeek: 'अगले हफ्ते', fieldName: 'नाम', fieldMonth: 'महीना', fieldActivity: 'काम', fieldDate: 'तारीख',
    cardName: 'नाम', cardCategory: 'श्रेणी', cardActivity: 'काम', cardNext: 'अगली विज़िट', cardPlace: 'जगह',
    cardServices: 'सेवाएँ', cardDanger: 'खतरे के संकेत', heardLabel: 'सुना', newVisit: 'नया रिकॉर्ड',
    pregnant: 'गर्भवती', newborn: 'नवजात', child: 'बच्चा', tb: 'टीबी', other: 'अन्य',
    anc_visit: 'ANC जाँच', immunisation: 'टीकाकरण', follow_up: 'फॉलो-अप', awareness: 'जागरूकता', referral: 'रेफ़र',
    bleeding: 'खून बहना', convulsions: 'दौरे', severe_headache: 'तेज़ सिरदर्द',
    no_fetal_movement: 'बच्चा हिल नहीं रहा', newborn_fever: 'नवजात को बुखार',
    pregnantMonths: '{n} महीने की गर्भवती', childMonths: '{n} महीने का बच्चा', nextPhrase: 'अगली विज़िट {date}', visitPhrase: 'विज़िट की तारीख {date}', reminderClock: 'सुबह {time}', datePattern: '{weekday} {day} {month}',
  },
} satisfies Record<'en' | 'ta' | 'hi', Record<keyof typeof en, string>>

export const demos = {
  ta: 'இன்னிக்கு லட்சுமி வீட்டுக்குப் போனேன், 7 months pregnant, follow-up முடிச்சேன், அடுத்த PHC visit சொன்னேன்.',
  hi: 'Aaj Priya ke newborn ko BCG lagwaya, agli visit Monday',
  en: 'Visited her house today, 5 months pregnant, ANC done',
} as const

export const weekdays = {
  ta: 'திங்கட்கிழமை செவ்வாய்க்கிழமை புதன்கிழமை வியாழக்கிழமை வெள்ளிக்கிழமை சனிக்கிழமை ஞாயிற்றுக்கிழமை',
  hi: 'सोमवार मंगलवार बुधवार गुरुवार शुक्रवार शनिवार रविवार',
  en: 'Monday Tuesday Wednesday Thursday Friday Saturday Sunday',
}
export const months = {
  ta: 'ஜனவரி பிப்ரவரி மார்ச் ஏப்ரல் மே ஜூன் ஜூலை ஆகஸ்ட் செப்டம்பர் அக்டோபர் நவம்பர் டிசம்பர்',
  hi: 'जनवरी फ़रवरी मार्च अप्रैल मई जून जुलाई अगस्त सितंबर अक्टूबर नवंबर दिसंबर',
  en: 'January February March April May June July August September October November December',
}

export const placeLabels = {
  en: { PHC: 'PHC', CHC: 'CHC', SubCentre: 'sub-centre', Anganwadi: 'Anganwadi', Hospital: 'hospital' },
  ta: { PHC: 'PHC', CHC: 'CHC', SubCentre: 'துணை சுகாதார நிலையம்', Anganwadi: 'அங்கன்வாடி', Hospital: 'மருத்துவமனை' },
  hi: { PHC: 'PHC', CHC: 'CHC', SubCentre: 'उप स्वास्थ्य केंद्र', Anganwadi: 'आंगनवाड़ी', Hospital: 'अस्पताल' },
} as const
