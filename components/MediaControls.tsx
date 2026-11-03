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

// 내 캠 타일 안에 두는 작은 카메라·마이크 버튼
export function MediaControls({ cameraOn, cameraLoading, onToggleCamera, micOn, micStarting, micError, onToggleMic, isFocusing }: Props) {
  const cameraLabel = cameraLoading ? 'AI 모델 준비 중' : cameraOn ? '카메라 끄기' : '카메라 켜기'
  const micLabel = micStarting ? '마이크 준비 중' : micOn ? '마이크 끄기' : '마이크 켜기'
  const micHint = isFocusing
    ? '집중 시간이라 마이크가 자동으로 꺼졌어요. 필요할 때만 켜 주세요.'
    : '집중 시간이 시작되면 마이크가 자동으로 꺼져요.'

  return <div className="tile-control-wrap">
    {micError && <p className="tile-media-error" role="alert">{micError}</p>}
    <div className="tile-controls" aria-label="카메라와 마이크">
      <button type="button" className={`tile-control ${cameraOn ? 'is-on' : ''}`} aria-pressed={cameraOn} aria-label={cameraLabel} title={cameraOn ? '카메라를 끄면 참여자에게 영상이 보이지 않아요' : '카메라를 켜면 참여자에게 내 캠이 보이고 자세 감지가 시작돼요'} onClick={onToggleCamera} disabled={cameraLoading}>
        <Icon name={cameraOn ? 'video' : 'camera'} size={15} />
      </button>
      <button type="button" className={`tile-control ${micOn ? 'is-on' : ''}`} aria-pressed={micOn} aria-label={micLabel} title={micHint} onClick={onToggleMic} disabled={micStarting}>
        <Icon name={micOn ? 'mic' : 'mic-off'} size={15} />
      </button>
    </div>
    <p className="sr-only" role="status" aria-live="polite">카메라 {cameraOn ? '켜짐' : '꺼짐'}, 마이크 {micOn ? '켜짐' : '꺼짐'}</p>
  </div>
}
