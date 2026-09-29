'use client'

import { useEffect } from 'react'
import { usePostureDetection } from '@/hooks/usePostureDetection'
import type { PostureStatus } from '@/lib/room'
import { Icon } from './Icon'

// 자세 상태가 이 시간 이상 유지될 때만 방에 전송 (프레임 단위 깜빡임 방지 + 쓰기 절약)
const POSTURE_SYNC_DEBOUNCE_MS = 1000

// 내 카메라 + 자세 감지. 영상은 공유하지 않고 자세 상태만 상위로 전달합니다.
export function PostureCamera({ onPostureChange }: { onPostureChange: (posture: PostureStatus | null) => void }) {
  const { videoRef, canvasRef, metrics, isModelLoading, isDetecting, error, toggleDetection } = usePostureDetection()
  const posture = isDetecting ? (metrics?.status ?? null) : null

  useEffect(() => {
    const id = setTimeout(() => onPostureChange(posture), POSTURE_SYNC_DEBOUNCE_MS)
    return () => clearTimeout(id)
  }, [posture, onPostureChange])

  return <section className="camera-panel" aria-labelledby="camera-title">
    <div className="timer-heading"><h2 id="camera-title"><Icon name="video" size={19} />내 자세 지킴이</h2><span className="local-label">영상은 내 기기에만</span></div>
    <div className="camera-view">
      <video ref={videoRef} playsInline muted style={{ opacity: isDetecting ? 1 : 0 }} />
      <canvas ref={canvasRef} style={{ opacity: isDetecting ? 1 : 0 }} />
      {!isDetecting && <div className="camera-placeholder"><Icon name="camera" size={22} />{isModelLoading ? 'AI 자세 분석 모델을 불러오는 중이에요…' : '카메라가 꺼져 있어요'}</div>}
      {isDetecting && metrics && <span className="camera-score">자세 점수 {Math.round(metrics.postureScore)}</span>}
    </div>
    {error && <p className="camera-error" role="alert">{error}</p>}
    <button className="secondary-button" onClick={toggleDetection} disabled={isModelLoading}><Icon name={isDetecting ? 'camera' : 'video'} size={17} />{isDetecting ? '카메라 끄기' : '카메라 켜고 자세 감지 시작'}</button>
  </section>
}
