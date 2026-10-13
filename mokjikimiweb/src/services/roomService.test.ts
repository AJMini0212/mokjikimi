import { describe, expect, it } from 'vitest'
import { createDemoRoomService, validateNickname } from './roomService'

describe('데모 방', () => {
  it('방을 만들고 정규화된 코드로 다시 입장한다', async () => {
    const service = createDemoRoomService()
    const room = await service.createRoom('  오늘의 공부  ')
    expect(room.name).toBe('오늘의 공부')
    expect(room.code).toMatch(/^[A-Z0-9]{6}$/)
    expect(await service.joinRoom(` ${room.code.toLowerCase()} `)).toEqual(room)
  })
  it('빈 이름과 너무 긴 이름을 거절한다', async () => {
    const service = createDemoRoomService()
    await expect(service.createRoom('   ')).rejects.toThrow()
    await expect(service.createRoom('가'.repeat(31))).rejects.toThrow()
    expect(validateNickname('  ')).toBeTruthy()
    expect(validateNickname('가'.repeat(13))).toBeTruthy()
    expect(validateNickname(' 진규 ')).toBeUndefined()
  })
  it('잘못된 코드와 존재하지 않는 방을 구별하며 샘플 방을 제공한다', async () => {
    const service = createDemoRoomService()
    await expect(service.joinRoom('?!')).rejects.toThrow('6자리')
    await expect(service.joinRoom('ZZZZZZ')).rejects.toThrow('찾을 수')
    expect((await service.joinRoom('study1')).name).toBe('초록빛 스터디룸')
  })
})
