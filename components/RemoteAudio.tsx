'use client'

import { useEffect, useRef } from 'react'
import { useSpeaking } from '@/hooks/useSpeaking'

// 다른 참가자 목소리 재생 (화면에는 보이지 않음) + 말하는 중인지 위로 알림
export function RemoteAudio({ id, stream, unlockKey, onBlocked, onSpeaking }: {
  id: string
  stream: MediaStream
  unlockKey: number // 바뀌면 재생을 다시 시도 (자동재생이 막혔다가 사용자가 허용한 경우)
  onBlocked: () => void
  onSpeaking: (id: string, speaking: boolean) => void
}) {
  const ref = useRef<HTMLAudioElement>(null)
  const isSpeaking = useSpeaking(stream)

  useEffect(() => {
    const audio = ref.current
    if (!audio) return
    audio.srcObject = stream
    // 브라우저 자동재생 정책으로 막힌 경우(NotAllowedError)만 안내. 새 스트림으로 바뀌며 중단된 경우(AbortError)는 무시
    audio.play().catch((err: unknown) => {
      if (err instanceof DOMException && err.name === 'NotAllowedError') onBlocked()
    })
    return () => { audio.srcObject = null }
  }, [stream, unlockKey, onBlocked])

  useEffect(() => {
    onSpeaking(id, isSpeaking)
  }, [id, isSpeaking, onSpeaking])

  return <audio ref={ref} autoPlay />
}
