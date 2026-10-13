import { useEffect, useRef, useState } from 'react'
import type { FormEvent, KeyboardEvent } from 'react'
import { Icon } from '../components/Icon'
import { DeskIllustration } from '../components/DeskIllustration'
import { roomService, validateNickname, validateRoomCode, validateRoomName } from '../services/roomService'
import type { Room } from '../types'

interface Props { nickname: string; onNicknameChange: (name: string) => void; onEnter: (room: Room) => void }
type Errors = { nickname?: string; room?: string }

export function Lobby({ nickname, onNicknameChange, onEnter }: Props) {
  const [tab, setTab] = useState<'create' | 'join'>('create')
  const [roomName, setRoomName] = useState('')
  const [code, setCode] = useState('')
  const [errors, setErrors] = useState<Errors>({})
  const [busy, setBusy] = useState(false)
  const pending = useRef(false)
  const nicknameInput = useRef<HTMLInputElement>(null)
  const roomInput = useRef<HTMLInputElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const createTab = useRef<HTMLButtonElement>(null)
  const joinTab = useRef<HTMLButtonElement>(null)

  useEffect(() => { heading.current?.focus() }, [])

  function switchTab(next: 'create' | 'join') {
    setTab(next)
    setErrors({})
  }

  function handleTabKey(event: KeyboardEvent) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    const next = event.key === 'Home' ? 'create' : event.key === 'End' ? 'join' : tab === 'create' ? 'join' : 'create'
    switchTab(next)
    ;(next === 'create' ? createTab : joinTab).current?.focus()
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (pending.current) return
    const next = {
      nickname: validateNickname(nickname),
      room: tab === 'create' ? validateRoomName(roomName) : validateRoomCode(code),
    }
    setErrors(next)
    if (next.nickname || next.room) {
      ;(next.nickname ? nicknameInput : roomInput).current?.focus()
      return
    }
    pending.current = true
    setBusy(true)
    try {
      const room = tab === 'create' ? await roomService.createRoom(roomName) : await roomService.joinRoom(code)
      onNicknameChange(nickname.trim())
      onEnter(room)
    } catch (error) {
      setErrors({ room: error instanceof Error ? error.message : '잠시 후 다시 시도해 주세요.' })
      roomInput.current?.focus()
    } finally {
      pending.current = false
      setBusy(false)
    }
  }

  return <main id="main-content" className="lobby-main">
    <div className="page-eyebrow"><span className="small-line" />집중이 자라는 곳</div>
    <div className="lobby-grid">
      <section className="lobby-intro">
        <h1 ref={heading} tabIndex={-1}>오늘의 집중을<br className="desktop-break" /> 시작해 볼까요?</h1>
        <p className="intro-copy">공부는 차근차근, 자세는 반듯하게.<br />작은 집중이 모여 더 나은 하루가 돼요.</p>
        <div className="illustration-wrap"><span className="illustration-caption">조금씩, 함께 자라는 시간</span><DeskIllustration /></div>
        <div className="intro-features">
          <div><span className="feature-icon"><Icon name="clock" /></span><div><strong>25분의 작은 몰입</strong><p>집중과 휴식의 균형을 찾아요</p></div></div>
          <div><span className="feature-icon"><Icon name="leaf" /></span><div><strong>내 자세도 소중하게</strong><p>자세 감지 기능은 연결 예정이에요</p></div></div>
        </div>
      </section>

      <section className="entry-panel" aria-label="스터디룸 시작">
        <div className="entry-heading"><span className="entry-icon"><Icon name="book" size={23} /></span><div><h2>나의 스터디룸</h2><p>집중할 준비, 여기서 시작해요.</p></div></div>
        <div className="tabs" role="tablist" aria-label="방 이용 방법" onKeyDown={handleTabKey}>
          <button ref={createTab} role="tab" id="create-tab" aria-controls="room-form" aria-selected={tab === 'create'} tabIndex={tab === 'create' ? 0 : -1} onClick={() => switchTab('create')} disabled={busy}><Icon name="plus" size={17} />방 만들기</button>
          <button ref={joinTab} role="tab" id="join-tab" aria-controls="room-form" aria-selected={tab === 'join'} tabIndex={tab === 'join' ? 0 : -1} onClick={() => switchTab('join')} disabled={busy}><Icon name="door" size={17} />코드로 입장</button>
        </div>
        <div role="tabpanel" id="room-form" aria-labelledby={`${tab}-tab`}>
          <form onSubmit={submit} noValidate>
            <div className="field">
              <label htmlFor="nickname">닉네임</label>
              <input ref={nicknameInput} id="nickname" autoComplete="nickname" placeholder="어떻게 불러드릴까요?" value={nickname} onChange={e => { onNicknameChange(e.target.value); setErrors(old => ({ ...old, nickname: undefined })) }} aria-invalid={!!errors.nickname} aria-describedby={errors.nickname ? 'nickname-error' : 'nickname-help'} disabled={busy} />
              {errors.nickname ? <p id="nickname-error" className="field-error" role="alert">{errors.nickname}</p> : <p id="nickname-help" className="field-help">스터디룸에서 사용할 이름 · 최대 12자</p>}
            </div>
            <div className="field">
              <label htmlFor="room-input">{tab === 'create' ? '방 이름' : '방 코드'}</label>
              <input ref={roomInput} id="room-input" key={tab} autoComplete="off" spellCheck={false} autoCapitalize={tab === 'join' ? 'characters' : 'off'} placeholder={tab === 'create' ? '예: 오늘도 차근차근 공부방' : '예: STUDY1'} value={tab === 'create' ? roomName : code} onChange={e => { tab === 'create' ? setRoomName(e.target.value) : setCode(e.target.value.toUpperCase()); setErrors(old => ({ ...old, room: undefined })) }} aria-invalid={!!errors.room} aria-describedby={errors.room ? 'room-error' : 'room-help'} disabled={busy} className={tab === 'join' ? 'code-input' : ''} />
              {errors.room ? <p id="room-error" className="field-error" role="alert">{errors.room}</p> : <p id="room-help" className="field-help">{tab === 'create' ? '우리만의 공간에 이름을 붙여 주세요 · 최대 30자' : '영문·숫자 6자리 코드를 입력해 주세요'}</p>}
            </div>
            <button className="primary-button w-full" type="submit" disabled={busy}>{busy ? '준비하고 있어요…' : tab === 'create' ? '스터디룸 만들기' : '스터디룸 입장하기'}<Icon name="arrow" size={19} /></button>
          </form>
        </div>
        <div className="demo-note"><Icon name="info" size={18} /><p>지금은 로컬 데모예요.<br /><span>다른 사용자와 연결되지 않으며, 새로고침하면 만든 방이 초기화돼요.</span></p></div>
        <div className="demo-entry"><span>먼저 둘러보고 싶다면?</span><button onClick={() => { switchTab('join'); setCode('STUDY1'); nicknameInput.current?.focus() }} disabled={busy}>데모 코드 사용 <Icon name="arrow" size={14} /></button></div>
      </section>
    </div>
    <div className="lobby-bottom"><Icon name="shield" size={16} /><span>편안하게 시작하세요. 이 데모에서는 로그인도, 카메라도 필요 없어요.</span></div>
  </main>
}
