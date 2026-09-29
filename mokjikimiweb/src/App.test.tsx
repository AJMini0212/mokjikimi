import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import App from './App'

describe('대기실과 스터디룸', () => {
  it('입력 오류를 안내하고 방 생성 후 나갈 수 있다', async () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: '스터디룸 만들기' }))
    expect(await screen.findByText('닉네임을 입력해 주세요.')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('닉네임'), { target: { value: '진규' } })
    fireEvent.change(screen.getByLabelText('방 이름'), { target: { value: '우리의 공부방' } })
    fireEvent.click(screen.getByRole('button', { name: '스터디룸 만들기' }))
    expect(await screen.findByRole('heading', { name: '우리의 공부방' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '시작하기' }))
    expect(screen.getByRole('button', { name: '일시정지' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '휴식 5분' }))
    expect(screen.getByRole('timer')).toHaveTextContent('05:00')
    expect(screen.getByRole('button', { name: '시작하기' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '방 나가기' }))
    expect(screen.getByRole('heading', { name: '오늘의 집중을 시작해 볼까요?' })).toBeInTheDocument()
    expect(screen.getByLabelText('닉네임')).toHaveValue('진규')
  })
  it('없는 방은 오류를 표시하고 데모 코드로 입장한다', async () => {
    render(<App />)
    fireEvent.click(screen.getByRole('tab', { name: '코드로 입장' }))
    fireEvent.change(screen.getByLabelText('닉네임'), { target: { value: '친구' } })
    fireEvent.change(screen.getByLabelText('방 코드'), { target: { value: 'ZZZZZZ' } })
    fireEvent.click(screen.getByRole('button', { name: '스터디룸 입장하기' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('찾을 수')
    fireEvent.change(screen.getByLabelText('방 코드'), { target: { value: 'study1' } })
    fireEvent.click(screen.getByRole('button', { name: '스터디룸 입장하기' }))
    expect(await screen.findByRole('heading', { name: '초록빛 스터디룸' })).toBeInTheDocument()
    expect(within(screen.getByLabelText('참여자 목록')).getAllByText('샘플')).toHaveLength(3)
    expect(screen.getByText('카메라를 사용하지 않고 있어요')).toBeInTheDocument()
  })
})
