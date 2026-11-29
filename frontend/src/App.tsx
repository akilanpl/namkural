import { useEffect, useState, useSyncExternalStore } from 'react'
import { BottomNav } from './components/BottomNav'
import type { Tab } from './components/BottomNav'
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

  return <main className="mx-auto flex min-h-dvh w-full max-w-[480px] flex-col border-x border-teal-900/10">
    <Header snapshot={snapshot} onSilence={controller.setSilenceMs} onPreference={controller.setPreference} onLang={lang => dispatch({ type: 'SET_LANG', lang })} />
    {state.notice && <p role="status" className="mx-5 mt-4 rounded-xl bg-slate-100 px-4 py-3 text-sm text-slate-800">{t[state.notice]}</p>}
    <div className="flex-1">
      {tab !== 'home' ? <p className="p-8 text-center text-xl font-semibold">{t.comingSoon}</p> : <>
        {state.phase === 'idle' || state.phase === 'error' ? <>
          <HomeScreen snapshot={snapshot} onMic={mic} />
          {state.lines.length > 0 && <div className="px-5 pb-4"><SpeechBubble lines={state.lines} line={snapshot.line} /></div>}
        </> : state.phase === 'listening' && state.listenMode === 'new_visit' ?
          <ListeningScreen snapshot={snapshot} onMic={mic} onFinish={finish} onCancel={cancel} /> : state.phase === 'saved' ?
            <SavedScreen snapshot={snapshot} onMic={mic} /> :
            <ConversationScreen snapshot={snapshot} dispatch={dispatch} onMic={mic} onFinish={finish} onCancel={cancel} />}
        <TranscriptReview snapshot={snapshot} dispatch={dispatch} />
        <DemoDrawer busy={snapshot.listening || snapshot.processingAudio || snapshot.speaking || snapshot.extracting} state={state} dispatch={dispatch} />
      </>}
    </div>
    <BottomNav lang={state.lang} tab={tab} onTab={next => { if (next !== tab) cancel(); setTab(next) }} />
  </main>
}
