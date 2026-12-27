import { useSyncExternalStore } from 'react'
import type PDFJSWrapper from './pdf-js-wrapper'

// The rail lives outside the viewer subtree. Publish only initialized documents.
let active: PDFJSWrapper | null = null
const listeners = new Set<() => void>()

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function registerPdfViewer(wrapper: PDFJSWrapper) {
  function publish() {
    active = wrapper
    listeners.forEach(listener => listener())
  }
  wrapper.eventBus.on('pagesinit', publish)
  return () => {
    wrapper.eventBus.off('pagesinit', publish)
    if (active === wrapper) {
      active = null
      listeners.forEach(listener => listener())
    }
  }
}

export function useActivePdf() {
  const pdf = useSyncExternalStore(subscribe, () => active?.viewer.pdfDocument)
  return { pdf, wrapper: active }
}
