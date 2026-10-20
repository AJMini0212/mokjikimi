'use client'

import type { PostureMetrics } from '@/hooks/usePostureDetection'
import { FILTERS, type FilterId, type FilterMode } from '@/lib/filters'
import { Icon } from './Icon'

const statusText: Record<PostureMetrics['status'], string> = { perfect: '바른 자세', warning: '자세 주의', danger: '거북목!' }

interface Props {
  metrics: PostureMetrics | null
  isDetecting: boolean
  isModelLoading: boolean
  error: string | null
  onToggleCamera: () => void
  isCalibrated: boolean
  isCalibrating: boolean
  calibrationProgress: number
  onCalibrate: () => void
  filterId: FilterId
  onFilterChange: (id: FilterId) => void
  filterMode: FilterMode
  onFilterModeChange: (mode: FilterMode) => void
  showStats: boolean
  onToggleStats: () => void
  shareSnapshots: boolean
  onShareSnapshotsChange: (enabled: boolean) => void
  hasSharedSnapshot: boolean
  onDeleteSnapshot: () => void
}

// 내 카메라·자세 감지 조작 패널 (영상은 캠 그리드의 내 타일에 표시)
export function PosturePanel(props: Props) {
  const { metrics, isDetecting, isModelLoading, error, onToggleCamera, isCalibrated, isCalibrating, calibrationProgress, onCalibrate, filterId, onFilterChange, filterMode, onFilterModeChange, showStats, onToggleStats, shareSnapshots, onShareSnapshotsChange, hasSharedSnapshot, onDeleteSnapshot } = props

  return <section className="camera-panel" aria-labelledby="posture-title">
    <div className="timer-heading"><h2 id="posture-title"><Icon name="video" size={19} />내 자세 지킴이</h2>{isDetecting && metrics && !isCalibrating && <span className="panel-score">{Math.round(metrics.postureScore)}점 · {statusText[metrics.status]}</span>}</div>

    {isCalibrating && <div className="calibration-inline" role="status">
      <strong>바른 자세로 앉아 주세요</strong>
      <span>어깨를 펴고 화면을 편하게 바라보세요</span>
      <div className="calibration-bar"><div style={{ width: `${Math.round(calibrationProgress * 100)}%` }} /></div>
    </div>}
    {error && <p className="camera-error" role="alert">{error}</p>}
    {isDetecting && !isCalibrating && (isCalibrated
      ? <p className="calibration-note"><Icon name="check" size={14} />내 기준 자세에 맞춰 점수를 매기고 있어요. <button onClick={onCalibrate}>기준 다시 맞추기</button></p>
      : <div className="calibration-prompt">
          <p><strong>노트북 카메라를 쓰고 있나요?</strong> 바르게 앉은 뒤 기준을 맞추면 내 카메라 각도에 맞게 점수를 매겨요.</p>
          <button className="secondary-button" onClick={onCalibrate}><Icon name="leaf" size={17} />지금 자세를 기준으로 맞추기 (3초)</button>
        </div>)}

    <button className={isDetecting ? 'secondary-button' : 'primary-button w-full'} onClick={onToggleCamera} disabled={isModelLoading}>
      <Icon name={isDetecting ? 'camera' : 'video'} size={17} />{isModelLoading ? 'AI 모델을 불러오는 중…' : isDetecting ? '카메라 끄기' : '카메라 켜고 함께 공부하기'}
    </button>
    <p className="panel-note">카메라를 켜면 참여자에게 내 캠 화면이 실시간으로 보여요. 소리는 전송되지 않아요.</p>

    <fieldset className="filter-picker">
      <legend>내 얼굴 필터</legend>
      <div className="filter-grid" role="radiogroup" aria-label="필터 고르기">
        {FILTERS.map((f) => <button key={f.id} type="button" role="radio" aria-checked={filterId === f.id} className="filter-option" onClick={() => onFilterChange(f.id)}>
          <span aria-hidden="true">{f.icon}</span>{f.name}
        </button>)}
      </div>
      <div className="filter-mode" role="radiogroup" aria-label="필터 표시 방식">
        <button type="button" role="radio" aria-checked={filterMode === 'slouch'} onClick={() => onFilterModeChange('slouch')}>거북목일 때만</button>
        <button type="button" role="radio" aria-checked={filterMode === 'always'} onClick={() => onFilterModeChange('always')}>항상 쓰기</button>
      </div>
      <p className="panel-note">{filterMode === 'slouch' ? '자세가 무너지면 필터가 씌워져요. 다른 참여자 화면에도 보여요.' : '필터를 계속 쓰고 있어요. 다른 참여자 화면에도 보여요.'}{!isDetecting && ' 카메라를 켜면 적용돼요.'}</p>
    </fieldset>

    <div className="share-toggle">
      <label>
        <input type="checkbox" role="switch" checked={shareSnapshots} onChange={e => onShareSnapshotsChange(e.target.checked)} />
        <span className="switch-track" aria-hidden="true" />
        <span><strong>웃긴 스냅샷 남기기</strong>거북목이 된 순간의 사진이 내 타일에 남아, 카메라를 꺼도 보여요 (최대 1분에 1장)</span>
      </label>
      {hasSharedSnapshot && <button className="link-button" onClick={onDeleteSnapshot}>내 스냅샷 지우기</button>}
    </div>
    <button type="button" className="stats-toggle" aria-pressed={showStats} onClick={onToggleStats}>
      <Icon name="info" size={13} />{showStats ? '연결 정보 숨기기' : '연결 정보 보기 (화질·지연 확인)'}
    </button>
  </section>
}
