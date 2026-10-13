import { sampleRoom } from '../data/sampleData'
import type { Room, RoomService } from '../types'

export function validateNickname(value: string): string | undefined {
  if (!value.trim()) return '닉네임을 입력해 주세요.'
  if (value.trim().length > 12) return '닉네임은 12자 이하로 입력해 주세요.'
}

export function validateRoomName(value: string): string | undefined {
  if (!value.trim()) return '방 이름을 입력해 주세요.'
  if (value.trim().length > 30) return '방 이름은 30자 이하로 입력해 주세요.'
}

export function validateRoomCode(value: string): string | undefined {
  if (!/^[A-Z0-9]{6}$/i.test(value.trim())) return '방 코드는 영문·숫자 6자리로 입력해 주세요.'
}

export function createDemoRoomService(): RoomService {
  const rooms = new Map<string, Room>([[sampleRoom.code, sampleRoom]])
  return {
    async createRoom(name) {
      const error = validateRoomName(name)
      if (error) throw new Error(error)
      let code: string
      const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
      do {
        code = Array.from(crypto.getRandomValues(new Uint8Array(6)), (n) => alphabet[n % alphabet.length]).join('')
      } while (rooms.has(code))
      const room = { name: name.trim(), code }
      rooms.set(code, room)
      return { ...room }
    },
    async joinRoom(value) {
      const error = validateRoomCode(value)
      if (error) throw new Error(error)
      const room = rooms.get(value.trim().toUpperCase())
      if (!room) throw new Error('방을 찾을 수 없어요. 이 페이지에서 만든 코드나 STUDY1을 입력해 주세요.')
      return { ...room }
    },
  }
}

// 연결 지점: Firebase 어댑터를 구현한 뒤 이 export만 교체합니다.
export const roomService: RoomService = createDemoRoomService()
