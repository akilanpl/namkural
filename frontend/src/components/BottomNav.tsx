import type { Lang } from '../api/types'
import { careStrings } from '../i18n/care'
import { profileStrings } from '../i18n/profile'
import { strings } from '../i18n/strings'
import { InterfaceIcon } from './InterfaceIcon'

export type Tab = 'home' | 'followups' | 'kit'

export function BottomNav({ lang, tab, profile, onTab, onProfile, onMic, micDisabled }: {
  lang: Lang; tab: Tab; profile?: boolean; onTab(tab: Tab): void; onProfile?(): void; onMic?(): void; micDisabled?: boolean
}) {
  const t = strings[lang]
  const care = careStrings[lang]
  const profileLabel = profileStrings[lang].profile
  return <nav className="app-nav" aria-label={t.workspaceNav}>
    <button type="button" onClick={() => onTab('home')} aria-current={!profile && tab === 'home' ? 'page' : undefined}>
      <InterfaceIcon name="home" /><span>{t.home}</span>
    </button>
    <button type="button" onClick={() => onTab('followups')} aria-current={!profile && tab === 'followups' ? 'page' : undefined}>
      <InterfaceIcon name="work" /><span>{care.title}</span>
    </button>
    {onMic && <button type="button" className="nav-mic" aria-label={t.startRecording} onClick={onMic} disabled={micDisabled}>
      <InterfaceIcon name="mic" /><span>{t.startRecording}</span>
    </button>}
    <button type="button" onClick={() => onTab('kit')} aria-current={!profile && tab === 'kit' ? 'page' : undefined}>
      <InterfaceIcon name="kit" /><span>{care.kitTitle}</span>
    </button>
    {onProfile && <button type="button" onClick={onProfile} aria-current={profile ? 'page' : undefined}>
      <InterfaceIcon name="profile" /><span>{profileLabel}</span>
    </button>}
  </nav>
}
