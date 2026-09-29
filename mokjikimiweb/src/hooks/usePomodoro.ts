import { useEffect, useRef, useState } from 'react'
import type { TimerMode } from '../types'

export const DURATIONS: Record<TimerMode, number> = { focus: 25 * 60, break: 5 * 60 }

export function usePomodoro() {
  const [mode, updateMode] = useState<TimerMode>('focus')
  const [remainingSeconds, setRemainingSeconds] = useState(DURATIONS.focus)
  const [isRunning, setIsRunning] = useState(false)
  const [isComplete, setIsComplete] = useState(false)
  const modeRef = useRef<TimerMode>('focus')
  const remainingMs = useRef(DURATIONS.focus * 1000)
  const deadline = useRef<number | null>(null)

  // Ref 안의 종료 시각이 실행 여부의 기준입니다. 빠른 연속 클릭도 중복 시작하지 않습니다.
  function start() {
    if (deadline.current !== null) return
    if (remainingMs.current <= 0) remainingMs.current = DURATIONS[modeRef.current] * 1000
    deadline.current = Date.now() + remainingMs.current
    setRemainingSeconds(Math.ceil(remainingMs.current / 1000))
    setIsComplete(false)
    setIsRunning(true)
  }

  function pause() {
    if (deadline.current === null) return
    remainingMs.current = Math.max(0, deadline.current - Date.now())
    deadline.current = null
    setRemainingSeconds(Math.ceil(remainingMs.current / 1000))
    setIsComplete(remainingMs.current === 0)
    setIsRunning(false)
  }

  function reset() {
    deadline.current = null
    remainingMs.current = DURATIONS[modeRef.current] * 1000
    setRemainingSeconds(DURATIONS[modeRef.current])
    setIsRunning(false)
    setIsComplete(false)
  }

  function setMode(next: TimerMode) {
    if (next === modeRef.current) return
    modeRef.current = next
    updateMode(next)
    reset()
  }

  useEffect(() => {
    if (!isRunning) return
    const tick = () => {
      if (deadline.current === null) return
      remainingMs.current = Math.max(0, deadline.current - Date.now())
      setRemainingSeconds(Math.ceil(remainingMs.current / 1000))
      if (remainingMs.current === 0) {
        deadline.current = null
        setIsRunning(false)
        setIsComplete(true)
      }
    }
    const interval = window.setInterval(tick, 250)
    const onVisible = () => { if (document.visibilityState === 'visible') tick() }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [isRunning])

  return { mode, remainingSeconds, isRunning, isComplete, start, pause, reset, setMode }
}
