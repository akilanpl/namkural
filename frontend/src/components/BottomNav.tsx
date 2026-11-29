import type { Lang } from '../api/types'
import { careStrings } from '../i18n/care'
import { strings } from '../i18n/strings'

const tabs = [['home', '⌂'], ['followups', '◷'], ['kit', '▤']] as const
export type Tab = typeof tabs[number][0]

export function BottomNav({ lang, tab, onTab }: { lang: Lang; tab: Tab; onTab(tab: Tab): void }) {
  const t = strings[lang]
  return <nav className="sticky bottom-0 grid grid-cols-3 gap-1 border-t border-teal-900/10 bg-white p-2">
    {tabs.map(([key, icon]) => <button key={key} type="button" onClick={() => onTab(key)}
      aria-current={tab === key ? 'page' : undefined}
      className={`min-h-12 rounded-lg px-1 text-xs font-semibold ${tab === key ? 'bg-teal-50 text-teal-950' : 'text-slate-600'}`}>
      <span aria-hidden="true" className="block text-lg">{icon}</span>{key === 'home' ? t.home : careStrings[lang][key === 'kit' ? 'kitTitle' : 'title']}
    </button>)}
  </nav>
}
