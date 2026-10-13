import type { Participant, Room } from '../types'

export const sampleRoom: Room = { code: 'STUDY1', name: '초록빛 스터디룸' }
export const sampleParticipants: Participant[] = [
  { id: 'sample-1', nickname: '공부하는 곰', status: 'focus', isSample: true, avatar: 'bear', posture: 'disconnected' },
  { id: 'sample-2', nickname: '느긋한 고양이', status: 'break', isSample: true, avatar: 'cat', posture: 'disconnected' },
  { id: 'sample-3', nickname: '열정 토끼', status: 'away', isSample: true, avatar: 'bunny', posture: 'disconnected' },
]
