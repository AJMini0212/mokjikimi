import type { usePomodoro } from '../hooks/usePomodoro'
import { DURATIONS } from '../hooks/usePomodoro'
import { Icon } from './Icon'

export function TimerPanel({ timer }: { timer: ReturnType<typeof usePomodoro> }) {
  const { mode, remainingSeconds, isRunning, isComplete, start, pause, reset, setMode } = timer
  const minutes = Math.floor(remainingSeconds / 60).toString().padStart(2, '0')
  const seconds = (remainingSeconds % 60).toString().padStart(2, '0')
  const progress = remainingSeconds / DURATIONS[mode]
  const label = isComplete ? (mode === 'focus' ? '한 번의 집중, 한 걸음의 성장' : '잘 쉬었어요. 다시 가볍게 시작해요.') : mode === 'focus' ? '지금은, 오롯이 집중할 시간' : '잠깐 쉬어가도 괜찮아요'

  return <section className={`timer-panel ${mode === 'break' ? 'break-mode' : ''}`} aria-label="뽀모도로 타이머">
    <div className="timer-heading"><h2><Icon name="clock" size={19} />뽀모도로 타이머</h2><span className="local-label">내 브라우저 전용</span></div>
    <div className="timer-modes" aria-label="타이머 모드">
      <button aria-pressed={mode === 'focus'} onClick={() => setMode('focus')}><Icon name="book" size={16} />집중 <span>25분</span></button>
      <button aria-pressed={mode === 'break'} onClick={() => setMode('break')}><Icon name="coffee" size={16} />휴식 <span>5분</span></button>
    </div>
    <div className="timer-dial">
      <svg className="timer-ring" viewBox="0 0 300 300" aria-hidden="true"><circle className="ring-track" cx="150" cy="150" r="139" /><circle className="ring-progress" cx="150" cy="150" r="139" pathLength="100" strokeDasharray="100" strokeDashoffset={100 - progress * 100} /></svg>
      <div className="timer-center"><span className="timer-state">{isComplete ? '완료했어요' : isRunning ? (mode === 'focus' ? '차곡차곡 집중 중' : '느긋하게 휴식 중') : remainingSeconds !== DURATIONS[mode] ? '잠시 멈춤' : '준비되셨나요?'}</span><div className="timer-digits" role="timer" aria-label={`남은 시간 ${Number(minutes)}분 ${Number(seconds)}초`}>{minutes}<span>:</span>{seconds}</div><span className="timer-session"><span />{mode === 'focus' ? '집중 시간' : '휴식 시간'}</span></div>
    </div>
    <p className="timer-message">{label}</p>
    <div className="timer-controls"><button className="primary-button" onClick={isRunning ? pause : start}><Icon name={isRunning ? 'pause' : 'play'} size={18} />{isRunning ? '일시정지' : isComplete ? '다시 시작하기' : remainingSeconds !== DURATIONS[mode] ? '이어하기' : '시작하기'}</button><button className="reset-button" aria-label="초기화" onClick={reset} title="초기화"><Icon name="reset" size={21} /></button></div>
    <div className="timer-announcement" role="status" aria-live="polite">{isComplete ? mode === 'focus' ? '집중 시간이 끝났어요! 휴식 모드로 잠시 쉬어가세요.' : '휴식 시간이 끝났어요! 다음 집중을 시작해 볼까요?' : '모드를 바꾸면 타이머가 초기화돼요.'}</div>
    <div className="timer-rhythm"><span><i className="rhythm-dot" />25분 집중</span><span className="rhythm-line" /><Icon name="coffee" size={15} /><span>5분 휴식</span><span className="rhythm-line" /><Icon name="reset" size={15} /><span>나만의 속도로</span></div>
  </section>
}
