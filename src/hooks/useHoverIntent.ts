'use client'
import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * Hover "intent" for popups and flyout panels.
 *
 * Why delays are needed:
 *  - Open delay (~120ms): the cursor sweeps across many nodes on its way to
 *    the one the user actually wants. Without a delay every node it crosses
 *    would flash its popup open and shut.
 *  - Close delay (~300ms): there is usually a small gap between the node and
 *    its popup, and the pointer is often a little jittery. Closing instantly
 *    on mouseleave would make the popup vanish before the cursor can reach it.
 *    Re-entering the node OR the popup within the delay cancels the close, so
 *    the popup stays open while the mouse is over either one.
 *
 * Usage: call `enter(key)` from mouseenter on both the trigger and the popup
 * (passing the same key) and `leave()` from mouseleave on both.
 * `open(key)` / `close()` skip the delays (used for touch and Escape-style closes).
 */
export function useHoverIntent<T>(openDelay = 120, closeDelay = 300) {
  const [active, setActive] = useState<T | null>(null)
  const activeRef = useRef<T | null>(null)
  const openTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const apply = useCallback((v: T | null) => {
    activeRef.current = v
    setActive(v)
  }, [])

  const clearTimers = useCallback(() => {
    if (openTimer.current) clearTimeout(openTimer.current)
    if (closeTimer.current) clearTimeout(closeTimer.current)
    openTimer.current = null
    closeTimer.current = null
  }, [])

  const enter = useCallback((key: T) => {
    if (closeTimer.current) { clearTimeout(closeTimer.current); closeTimer.current = null }
    if (openTimer.current) { clearTimeout(openTimer.current); openTimer.current = null }
    if (activeRef.current === key) return
    openTimer.current = setTimeout(() => { openTimer.current = null; apply(key) }, openDelay)
  }, [apply, openDelay])

  const leave = useCallback(() => {
    if (openTimer.current) { clearTimeout(openTimer.current); openTimer.current = null }
    if (closeTimer.current) clearTimeout(closeTimer.current)
    closeTimer.current = setTimeout(() => { closeTimer.current = null; apply(null) }, closeDelay)
  }, [apply, closeDelay])

  const open = useCallback((key: T) => { clearTimers(); apply(key) }, [apply, clearTimers])
  const close = useCallback(() => { clearTimers(); apply(null) }, [apply, clearTimers])

  useEffect(() => clearTimers, [clearTimers])

  return { active, enter, leave, open, close }
}
