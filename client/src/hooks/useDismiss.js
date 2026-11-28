// While `open`, closes on Escape or a tap / click outside `ref` (lib/dismiss.js).
import { useEffect, useRef } from 'react'
import { listenForDismiss } from '../lib/dismiss.js'

export function useDismiss(ref, open, onClose) {
  const latest = useRef(onClose)
  useEffect(() => {
    latest.current = onClose
  })
  useEffect(() => {
    if (!open) return undefined
    return listenForDismiss(document, ref.current, (reason) => latest.current(reason))
  }, [open, ref])
}
