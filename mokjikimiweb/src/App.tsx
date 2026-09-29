import { useState } from 'react'
import { Header } from './components/Header'
import { Icon } from './components/Icon'
import { Lobby } from './pages/Lobby'
import { StudyRoom } from './pages/StudyRoom'
import type { Room } from './types'

export default function App() {
  const [room, setRoom] = useState<Room | null>(null)
  const [nickname, setNickname] = useState('')
  return <div className="app-shell"><a className="skip-link" href="#main-content">본문으로 건너뛰기</a><Header inRoom={!!room} />{room ? <StudyRoom room={room} nickname={nickname} onLeave={() => setRoom(null)} /> : <Lobby nickname={nickname} onNicknameChange={setNickname} onEnter={setRoom} />}<footer className="site-footer"><span><Icon name="leaf" size={15} />목지키미</span><p>바른 자세로, 함께 오래.</p><span className="footer-version">첫 번째 새싹 · 데모 버전</span></footer></div>
}
