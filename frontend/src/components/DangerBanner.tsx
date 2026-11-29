import type { Danger, Lang } from '../api/types'
import { strings } from '../i18n/strings'

export function DangerBanner({ signs, lang }: { signs: Danger[]; lang: Lang }) {
  if (!signs.length) return null
  const t = strings[lang]
  return <aside className="rounded-2xl border-2 border-red-500 bg-red-50 p-4 text-xl font-bold text-red-900">
    <p><span aria-hidden="true">⚠ </span>{t.danger}</p>
    <ul className="mt-2 list-disc pl-6 text-base">{signs.map(sign => <li key={sign}>{t[sign]}</li>)}</ul>
  </aside>
}
