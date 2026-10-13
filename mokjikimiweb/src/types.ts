export type TimerMode = 'focus' | 'break'
export type ParticipantStatus = 'focus' | 'break' | 'away' | 'ready'
export type PostureStatus = 'disconnected' | 'good' | 'poor'

export interface Room { code: string; name: string }

export interface Participant {
  id: string
  nickname: string
  status: ParticipantStatus
  isSample: boolean
  avatar: 'sprout' | 'bear' | 'cat' | 'bunny'
  posture: PostureStatus
  snapshotUrl?: string
}

// Firebase 구현에서도 같은 비동기 계약을 유지하면 화면을 재사용할 수 있습니다.
export interface RoomService {
  createRoom(name: string): Promise<Room>
  joinRoom(code: string): Promise<Room>
}
