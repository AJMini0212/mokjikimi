'use client'

import { useEffect } from 'react'
import { usePostureDetection } from '@/hooks/usePostureDetection'
import type { PostureStatus } from '@/lib/room'
import { Icon } from './Icon'

// 자세 상태가 이 시간 이상 유지될 때만 방에 전송 (프레임 단위 깜빡임 방지 + 쓰기 절약)
const POSTURE_SYNC_DEBOUNCE_MS = 1000

// 내 카메라 + 자세 감지. 영상은 공유하지 않고 자세 상태만 상위로 전달합니다.
export function PostureCamera({ onPostureChange }: { onPostureChange: (posture: PostureStatus | null) => void }) {
  const {
    videoRef, canvasRef, metrics, isModelLoading, isDetecting, error, toggleDetection,
    isCalibrated, isCalibrating, calibrationProgress, calibrate,
  } = usePostureDetection()
  // 기준 자세를 재는 동안에는 상태를 공유하지 않음
  const posture = isDetecting && !isCalibrating ? (metrics?.status ?? null) : null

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
      {isDetecting && metrics && !isCalibrating && <span className="camera-score">자세 점수 {Math.round(metrics.postureScore)}</span>}
      {isCalibrating && <div className="calibration-overlay" role="status">
        <strong>바른 자세로 앉아 주세요</strong>
        <span>어깨를 펴고 화면을 편하게 바라보세요</span>
        <div className="calibration-bar"><div style={{ width: `${Math.round(calibrationProgress * 100)}%` }} /></div>
      </div>}
    </div>
    {error && <p className="camera-error" role="alert">{error}</p>}
    {isDetecting && !isCalibrating && (isCalibrated
      ? <p className="calibration-note"><Icon name="check" size={14} />내 기준 자세에 맞춰 점수를 매기고 있어요. <button onClick={calibrate}>기준 다시 맞추기</button></p>
      : <div className="calibration-prompt">
          <p><strong>노트북 카메라를 쓰고 있나요?</strong> 카메라 각도에 따라 바른 자세도 낮은 점수가 나올 수 있어요. 바르게 앉은 뒤 기준을 맞춰 주세요.</p>
          <button className="secondary-button" onClick={calibrate}><Icon name="leaf" size={17} />지금 자세를 기준으로 맞추기 (3초)</button>
        </div>)}
    <button className="secondary-button" onClick={toggleDetection} disabled={isModelLoading}><Icon name={isDetecting ? 'camera' : 'video'} size={17} />{isDetecting ? '카메라 끄기' : '카메라 켜고 자세 감지 시작'}</button>
  </section>
}
