import { StrictMode } from 'react'
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { usePomodoro } from './usePomodoro'

describe('뽀모도로 타이머', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('25분으로 시작하고 연속 시작 요청에도 한 번만 흐른다', () => {
    const { result } = renderHook(() => usePomodoro(), { wrapper: StrictMode })
    expect(result.current.remainingSeconds).toBe(1500)
    act(() => { result.current.start(); result.current.start() })
    act(() => vi.advanceTimersByTime(3000))
    expect(result.current.remainingSeconds).toBe(1497)
    expect(result.current.isRunning).toBe(true)
  })

  it('일시정지 중 멈추고 남은 시간부터 재개한다', () => {
    const { result } = renderHook(() => usePomodoro())
    act(() => result.current.start())
    act(() => vi.advanceTimersByTime(2500))
    act(() => result.current.pause())
    act(() => vi.advanceTimersByTime(7000))
    expect(result.current.remainingSeconds).toBe(1498)
    act(() => result.current.start())
    act(() => vi.advanceTimersByTime(500))
    expect(result.current.remainingSeconds).toBe(1497)
  })

  it('초기화와 모드 변경 시 멈추고 기본 시간으로 돌아간다', () => {
    const { result } = renderHook(() => usePomodoro())
    act(() => result.current.start())
    act(() => vi.advanceTimersByTime(1000))
    act(() => result.current.reset())
    expect(result.current.remainingSeconds).toBe(1500)
    expect(result.current.isRunning).toBe(false)
    act(() => result.current.start())
    act(() => result.current.setMode('break'))
    act(() => vi.advanceTimersByTime(5000))
    expect(result.current.remainingSeconds).toBe(300)
    expect(result.current.isRunning).toBe(false)
  })

  it('지연된 콜백에서도 실제 경과시간을 반영하고 0에서 종료한다', () => {
    const { result } = renderHook(() => usePomodoro())
    act(() => result.current.setMode('break'))
    act(() => result.current.start())
    act(() => { vi.setSystemTime(Date.now() + 360_000); vi.advanceTimersByTime(250) })
    expect(result.current.remainingSeconds).toBe(0)
    expect(result.current.isRunning).toBe(false)
    expect(result.current.isComplete).toBe(true)
    act(() => vi.advanceTimersByTime(10_000))
    expect(result.current.remainingSeconds).toBe(0)
    act(() => result.current.start())
    expect(result.current.remainingSeconds).toBe(300)
    expect(result.current.isComplete).toBe(false)
  })

  it('화면을 나가면 interval이 정리된다', () => {
    const { result, unmount } = renderHook(() => usePomodoro())
    act(() => result.current.start())
    unmount()
    expect(vi.getTimerCount()).toBe(0)
  })
})
