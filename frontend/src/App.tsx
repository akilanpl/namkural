import { useEffect, useState, useSyncExternalStore } from 'react'
import { BottomNav } from './components/BottomNav'
import type { Tab } from './components/BottomNav'
import { CarePanel } from './components/CarePanel'
import { CareWorkspace } from './components/CareWorkspace'
import { careStrings } from './i18n/care'
import { ConversationScreen } from './components/ConversationScreen'
import { DemoDrawer } from './components/DemoDrawer'
import { Header } from './components/Header'
import { HomeScreen } from './components/HomeScreen'
import { ListeningScreen } from './components/ListeningScreen'
import { SavedScreen } from './components/SavedScreen'
import { TranscriptReview } from './components/TranscriptReview'
import { SpeechBubble } from './components/SpeechBubble'
import { createVoiceCoreController } from './dialogue/controller'
import { strings } from './i18n/strings'

export default function App() {
  const [controller] = useState(createVoiceCoreController)
  const [tab, setTab] = useState<Tab>('home')
  const snapshot = useSyncExternalStore(controller.subscribe, controller.getSnapshot)
  const { state } = snapshot
  const { dispatch, mic, finish, cancel } = controller
  const t = strings[state.lang]
  useEffect(() => {
    controller.start()
    return controller.stopAudio
  }, [controller])
  useEffect(() => { document.documentElement.lang = state.lang }, [state.lang])

  const reviewFlow = tab === "home" && state.phase !== "idle" && state.phase !== "error"
  return <main className={reviewFlow ? "app-shell app-shell--review" : "app-shell"}>
    <Header snapshot={snapshot} onSilence={controller.setSilenceMs} onPreference={controller.setPreference} onLang={lang => dispatch({ type: 'SET_LANG', lang })} />
    <div className="app-content">
      {state.notice && <p role="status" className="mx-5 mt-4 rounded-xl bg-slate-100 px-4 py-3 text-sm text-slate-800">{t[state.notice]}</p>}
      {tab !== 'home' ? <CareWorkspace key={tab} mode={tab === 'followups' ? 'timeline' : 'kit'} lang={state.lang}
        people={state.beneficiaries} today={state.serverToday} onSaved={controller.refreshFollowups} /> : <>
        {snapshot.careResult && <p className="px-5 pt-4" role="status">{careStrings[state.lang][snapshot.careResult]}</p>}
        {snapshot.care && <div className="px-5 pt-4"><CarePanel draft={snapshot.care} lang={state.lang}
          busy={snapshot.careBusy || snapshot.speaking || snapshot.listening || snapshot.processingAudio}
          onAnswer={answer => void controller.careAnswer(answer)} onClose={controller.clearCare} /></div>}
        {state.phase === 'idle' || state.phase === 'error' ? <>
          <HomeScreen snapshot={snapshot} onMic={mic} />
          {state.lines.length > 0 && <div className="px-5 pb-4"><SpeechBubble lines={state.lines} line={snapshot.line} /></div>}
        </> : state.phase === 'listening' && state.listenMode === 'new_visit' ?
          <ListeningScreen snapshot={snapshot} onMic={mic} onFinish={finish} onCancel={cancel} /> : state.phase === 'saved' ?
            <SavedScreen snapshot={snapshot} onMic={mic} onWork={() => { cancel(); setTab("followups") }} /> :
            <ConversationScreen snapshot={snapshot} dispatch={dispatch} onMic={mic} onFinish={finish} onCancel={cancel} />}
        {(state.phase === "idle" || state.phase === "error") && <TranscriptReview snapshot={snapshot} dispatch={dispatch} />}
        <DemoDrawer busy={snapshot.listening || snapshot.processingAudio || snapshot.speaking || snapshot.extracting || snapshot.careBusy} state={state} dispatch={dispatch} />
      </>}
    </div>
    <BottomNav lang={state.lang} tab={tab} onTab={next => { if (next !== tab) cancel(); setTab(next) }} />
  </main>
}
