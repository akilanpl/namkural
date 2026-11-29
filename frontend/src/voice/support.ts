import type { Recognition } from './types'

export function recognitionConstructor() {
  const browser = globalThis as typeof globalThis & {
    SpeechRecognition?: new () => Recognition
    webkitSpeechRecognition?: new () => Recognition
  }
  return browser.SpeechRecognition ?? browser.webkitSpeechRecognition
}

export const isSttSupported = () => Boolean(recognitionConstructor())
export const isTtsSupported = () => typeof globalThis.speechSynthesis !== 'undefined' &&
  typeof globalThis.SpeechSynthesisUtterance !== 'undefined'
