'use client'

import { FILTERS, type FilterId, type FilterMode } from '@/lib/filters'
import { Icon } from './Icon'

interface Props {
  filterId: FilterId
  onFilterChange: (id: FilterId) => void
  filterMode: FilterMode
  onFilterModeChange: (mode: FilterMode) => void
  isDetecting: boolean
}

// 캠 화면 아래에 두는 얼굴 필터 선택
export function FilterDock({ filterId, onFilterChange, filterMode, onFilterModeChange, isDetecting }: Props) {
  return <section className="filter-dock" aria-labelledby="filter-title">
    <div className="filter-dock-heading">
      <h2 id="filter-title"><Icon name="leaf" size={18} />내 얼굴 필터</h2>
      <div className="filter-mode" role="radiogroup" aria-label="필터 표시 방식">
        <button type="button" role="radio" aria-checked={filterMode === 'slouch'} onClick={() => onFilterModeChange('slouch')}>거북목일 때만</button>
        <button type="button" role="radio" aria-checked={filterMode === 'always'} onClick={() => onFilterModeChange('always')}>항상 쓰기</button>
      </div>
    </div>
    <div className="filter-grid" role="radiogroup" aria-label="필터 고르기">
      {FILTERS.map((f) => <button key={f.id} type="button" role="radio" aria-checked={filterId === f.id} className="filter-option" onClick={() => onFilterChange(f.id)}>
        <span aria-hidden="true">{f.icon}</span>{f.name}
      </button>)}
    </div>
    <p className="panel-note">{filterMode === 'slouch' ? '자세가 무너지면 필터가 씌워져요. 다른 참여자 화면에도 보여요.' : '필터를 계속 쓰고 있어요. 다른 참여자 화면에도 보여요.'}{!isDetecting && ' 카메라를 켜면 적용돼요.'}</p>
  </section>
}
