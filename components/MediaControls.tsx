'use client'

import { Icon } from './Icon'

interface Props {
  cameraOn: boolean
  cameraLoading: boolean
  onToggleCamera: () => void
  micOn: boolean
  micStarting: boolean
  micError: string | null
  onToggleMic: () => void
  isFocusing: boolean
}

// 카메라·마이크 켜고 끄기
export function MediaControls({ cameraOn, cameraLoading, onToggleCamera, micOn, micStarting, micError, onToggleMic, isFocusing }: Props) {
  return <section className="media-controls" aria-label="카메라와 마이크">
    <div className="media-buttons">
      <button type="button" className={`media-button ${cameraOn ? 'is-on' : ''}`} aria-pressed={cameraOn} onClick={onToggleCamera} disabled={cameraLoading}>
        <Icon name={cameraOn ? 'video' : 'camera'} size={20} />{cameraLoading ? 'AI 모델 준비 중…' : cameraOn ? '카메라 끄기' : '카메라 켜기'}
      </button>
      <button type="button" className={`media-button ${micOn ? 'is-on' : ''}`} aria-pressed={micOn} onClick={onToggleMic} disabled={micStarting}>
        <Icon name={micOn ? 'mic' : 'mic-off'} size={20} />{micStarting ? '마이크 준비 중…' : micOn ? '마이크 끄기' : '마이크 켜기'}
      </button>
    </div>
    <p className="sr-only" role="status" aria-live="polite">카메라 {cameraOn ? '켜짐' : '꺼짐'}, 마이크 {micOn ? '켜짐' : '꺼짐'}</p>
    {micError && <p className="camera-error" role="alert">{micError}</p>}
    <p className="panel-note">
      카메라를 켜면 참여자에게 내 캠 화면이 보이고 자세 감지가 시작돼요.
      {isFocusing ? ' 지금은 집중 시간이라 마이크가 자동으로 꺼졌어요. 꼭 필요할 때만 켜 주세요.' : ' 마이크는 집중 시간이 시작되면 자동으로 꺼져요.'}
    </p>
  </section>
}
