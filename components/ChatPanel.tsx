'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { CHAT_MAX_LENGTH, type ChatMessage } from '@/lib/chat'
import { Icon } from './Icon'

interface Props {
  messages: ChatMessage[]
  myUid: string
  isFocusing: boolean
  onSend: (text: string) => Promise<void>
}

const timeLabel = (m: ChatMessage) => {
  const d = m.createdAt?.toDate()
  return d ? `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` : ''
}

// 스터디룸 채팅
export function ChatPanel({ messages, myUid, isFocusing, onSend }: Props) {
  const [text, setText] = useState('')
  const [isSending, setIsSending] = useState(false)
  const [sendError, setSendError] = useState('')
  const listRef = useRef<HTMLOListElement>(null)

  // 새 메시지가 오면 맨 아래로
  useEffect(() => {
    const list = listRef.current
    if (list) list.scrollTop = list.scrollHeight
  }, [messages.length])

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!text.trim() || isSending) return
    setIsSending(true)
    setSendError('')
    try {
      await onSend(text)
      setText('')
    } catch (err) {
      console.error('채팅 전송 실패:', err)
      setSendError('메시지를 보내지 못했어요. 연결을 확인한 뒤 다시 시도해 주세요.')
    } finally {
      setIsSending(false)
    }
  }

  return <section className="chat-panel" aria-label="채팅">
    <div className="timer-heading"><h2><Icon name="chat" size={19} />채팅</h2></div>
    {isFocusing && <p className="chat-focus-note"><Icon name="book" size={13} />집중 시간이에요. 필요한 말만 짧게 남겨 주세요.</p>}
    <ol ref={listRef} className="chat-list" aria-live="polite">
      {messages.length === 0 && <li className="chat-empty">아직 대화가 없어요. 휴식 시간에 가볍게 인사해 보세요!</li>}
      {messages.map((m) => {
        const mine = m.uid === myUid
        return <li key={m.id} className={`chat-message ${mine ? 'mine' : ''}`}>
          {!mine && <span className="chat-author">{m.nickname}</span>}
          <span className="chat-bubble">{m.text}</span>
          <time className="chat-time">{timeLabel(m)}</time>
        </li>
      })}
    </ol>
    <form className="chat-form" onSubmit={submit}>
      <label htmlFor="chat-input" className="sr-only">메시지</label>
      <div className="chat-input-wrap">
        <input id="chat-input" value={text} onChange={(e) => { setText(e.target.value); setSendError('') }} maxLength={CHAT_MAX_LENGTH} placeholder="메시지 입력" autoComplete="off" aria-describedby="chat-count chat-error" />
        <span id="chat-count" className="chat-count">{text.length}/{CHAT_MAX_LENGTH}</span>
      </div>
      <button type="submit" className="primary-button" disabled={!text.trim() || isSending} aria-label={isSending ? '메시지 전송 중' : '메시지 보내기'}><Icon name="arrow" size={17} /></button>
    </form>
    {sendError && <p id="chat-error" className="camera-error" role="alert">{sendError}</p>}
  </section>
}
