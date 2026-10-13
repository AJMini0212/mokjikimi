import type { Participant } from '../types'
import { Avatar } from './Avatar'
import { Icon } from './Icon'

const statusLabels = { focus: '집중 중', break: '휴식 중', away: '자리 비움', ready: '준비 중' }
const postureLabels = { disconnected: '연결 예정', good: '바른 자세', poor: '자세를 확인해 주세요' }

export function ParticipantCard({ participant, isMe = false }: { participant: Participant; isMe?: boolean }) {
  return <article className={`participant-card ${isMe ? 'my-card' : ''}`}>
    <div className="participant-top"><span className={`person-badge ${isMe ? 'me-badge' : ''}`}>{isMe ? '나' : participant.isSample ? '샘플' : '참여자'}</span><span className={`status status-${participant.status}`}><span />{statusLabels[participant.status]}</span></div>
    {isMe ? <div className="snapshot-area">
      {participant.snapshotUrl ? <img src={participant.snapshotUrl} alt={`${participant.nickname}님의 자세 스냅샷`} className="snapshot-image" /> : <><Avatar kind={participant.avatar} /><span className="snapshot-caption"><Icon name="camera" size={13} />스냅샷 연결 예정</span></>}
    </div> : <div className="sample-avatar"><Avatar kind={participant.avatar} /></div>}
    <h3 className="participant-name">{participant.nickname}</h3>
    {isMe ? <div className="posture-line"><span><Icon name="leaf" size={15} />자세 상태</span><span>{postureLabels[participant.posture]}</span></div> : <p className="sample-caption">데모 참여자</p>}
  </article>
}
