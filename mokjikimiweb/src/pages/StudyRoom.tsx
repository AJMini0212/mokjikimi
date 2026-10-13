import { useEffect, useRef } from 'react'
import { Icon } from '../components/Icon'
import { ParticipantCard } from '../components/ParticipantCard'
import { TimerPanel } from '../components/TimerPanel'
import { sampleParticipants } from '../data/sampleData'
import { usePomodoro } from '../hooks/usePomodoro'
import type { Participant, Room } from '../types'

export function StudyRoom({ room, nickname, onLeave }: { room: Room; nickname: string; onLeave: () => void }) {
  const timer = usePomodoro()
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { heading.current?.focus() }, [])

  // 자세 감지 연결 지점: posture와 snapshotUrl을 MediaPipe 결과 상태로 전달합니다.
  const me: Participant = {
    id: 'me', nickname, isSample: false, avatar: 'sprout', posture: 'disconnected',
    status: timer.isRunning ? timer.mode : 'ready',
  }

  return <main id="main-content" className="room-main">
    <div className="room-breadcrumb">나의 공간 <span>/</span> 스터디룸</div>
    <div className="room-title-row"><div className="min-w-0"><div className="room-title"><span className="room-symbol"><Icon name="book" size={24} /></span><h1 ref={heading} tabIndex={-1}>{room.name}</h1></div><div className="room-meta"><span>방 코드 <strong>{room.code}</strong></span><span className="meta-divider" />이 페이지에서만 사용할 수 있는 데모 방</div></div><button className="leave-button" onClick={onLeave}><Icon name="door" size={17} />방 나가기</button></div>
    <div className="room-demo-banner"><Icon name="info" size={17} /><p><strong>지금은 데모 스터디룸이에요.</strong> 타이머는 내 브라우저에서만 동작하며, 샘플 참여자는 실제 접속자가 아니에요.</p></div>
    <div className="study-grid">
      <div className="timer-column"><TimerPanel timer={timer} /><div className="gentle-tip"><span className="tip-icon"><Icon name="leaf" size={21} /></span><div><strong>집중하는 동안, 나도 챙겨요.</strong><p>어깨는 가볍게 펴고, 화면은 눈높이에 맞춰 보세요.</p></div><span className="tip-decoration" aria-hidden="true">✧</span></div></div>
      <section className="participants-section" aria-labelledby="participants-title"><div className="participants-heading"><h2 id="participants-title"><Icon name="users" size={20} />함께하는 공간</h2><span>나 + 샘플 3명</span></div><p className="participants-description">각자의 자리에서, 같은 마음으로.</p><div className="participants-grid" aria-label="참여자 목록"><ParticipantCard participant={me} isMe />{sampleParticipants.map(person => <ParticipantCard key={person.id} participant={person} />)}</div><div className="privacy-note"><Icon name="shield" size={17} /><div><strong>카메라를 사용하지 않고 있어요</strong><p>자세 감지와 스냅샷은 연결 예정이에요.<br />이 데모에서는 카메라 권한을 요청하지 않아요.</p></div></div></section>
    </div>
  </main>
}
