'use client'

import { use, useCallback, useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Icon } from '@/components/Icon'
import { TimerPanel } from '@/components/TimerPanel'
import { VideoTile, type ParticipantStatus } from '@/components/VideoTile'
import { PosturePanel } from '@/components/PosturePanel'
import { FirebaseSetupNotice } from '@/components/FirebaseSetupNotice'
import { isFirebaseConfigured } from '@/lib/firebase'
import { ONLINE_THRESHOLD_MS, deleteSnapshot, leaveRoomForGood, shareSnapshot, updateCameraOn, updatePosture, validateNickname, type Member, type PostureStatus, type Room } from '@/lib/room'
import { useAnonymousUser } from '@/hooks/useAnonymousUser'
import { useNickname } from '@/hooks/useNickname'
import { useStudyRoom } from '@/hooks/useStudyRoom'
import { useSharedTimer } from '@/hooks/useSharedTimer'
import { usePostureStats } from '@/hooks/usePostureStats'
import { usePostureDetection } from '@/hooks/usePostureDetection'
import { usePostureReporter } from '@/hooks/usePostureReporter'
import { useMeshVideo } from '@/hooks/useMeshVideo'
import { useFilterSettings } from '@/hooks/useFilterSettings'
import { encodeFaceFrame } from '@/lib/filters'

// heartbeat 가 이 시간 이상 끊긴 참가자는 목록에서 숨깁니다 (ONLINE_THRESHOLD_MS ~ 이 값 사이는 '자리 비움')
const HIDE_AFTER_MS = 10 * 60_000

// 참가자 상태: 접속이 끊긴 지 오래면 '자리 비움', 아니면 공동 타이머 상태를 따름
function memberStatus(member: Member, room: Room, serverNow: number, isMe: boolean): ParticipantStatus | null {
  const idleMs = member.lastSeen ? serverNow - member.lastSeen.toMillis() : 0
  if (!isMe && idleMs > HIDE_AFTER_MS) return null
  if (!isMe && idleMs > ONLINE_THRESHOLD_MS) return 'away'
  return room.timer.status === 'running' ? (room.timer.mode === 'work' ? 'focus' : 'break') : 'ready'
}

export default function StudyRoomPage({ params }: PageProps<'/room/[roomId]'>) {
  const roomId = use(params).roomId.toUpperCase()
  const router = useRouter()
  const { user, isLoading: isAuthLoading, error: authError } = useAnonymousUser()
  const [nickname, setNickname] = useNickname()
  const uid = user?.uid ?? null

  const { room, members, snapshots, rtcSession, isJoined, isLoading, notFound, error, serverOffsetMs } = useStudyRoom(roomId, uid, nickname)
  const { remainingMs, serverNow } = useSharedTimer(room, serverOffsetMs)
  const [copied, setCopied] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const isRoomReady = room !== null
  const isFocusing = room?.timer.status === 'running' && room.timer.mode === 'work'
  const { recordScore, recordSlouch, recordSnapshot } = usePostureStats(isRoomReady ? uid : null, isFocusing)
  // 스냅샷 공유는 사용자가 직접 켜야 함 (입장할 때마다 꺼진 상태로 시작)
  const [shareSnapshots, setShareSnapshots] = useState(false)

  const [isLeaving, setIsLeaving] = useState(false)
  // 연결 진단 표시 (Shift + D 또는 패널의 "연결 정보 보기")
  const [showStats, setShowStats] = useState(false)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.shiftKey && e.key.toLowerCase() === 'd' && !(e.target instanceof HTMLInputElement)) setShowStats((v) => !v)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // 내 카메라 + 자세 감지, 참가자끼리 캠 영상 공유 (P2P)
  const { filterId, filterMode, setFilterId, setFilterMode } = useFilterSettings()
  const detection = usePostureDetection({ filterId, filterMode })
  const localTrack = detection.stream?.getVideoTracks()[0] ?? null
  const { remoteStreams, peerStates, broadcastFace, getRemoteFace, getPeerStats } = useMeshVideo(roomId, uid, rtcSession, members, localTrack, isJoined && !isLeaving)
  const myMember = members.find((m) => m.uid === uid)
  const isMyCameraSynced = myMember?.cameraOn === detection.isDetecting

  // 내 얼굴 위치와 고른 필터를 초당 10번 P2P 로 전송 → 다른 참가자 화면에서 내 얼굴에 필터가 그려짐
  const { getFaceFrame, isDetecting } = detection
  useEffect(() => {
    if (!isDetecting) return
    const id = setInterval(() => {
      const frame = getFaceFrame()
      if (frame) broadcastFace(encodeFaceFrame({ ...frame, filterId }))
    }, 100)
    return () => clearInterval(id)
  }, [isDetecting, getFaceFrame, broadcastFace, filterId])

  // 카메라 켜짐 여부를 방에 알림 (다른 참가자 화면에서 내 영상 표시 여부 결정)
  useEffect(() => {
    if (!uid || !myMember || isMyCameraSynced) return
    updateCameraOn(roomId, uid, detection.isDetecting).catch((err) => console.error('카메라 상태 동기화 실패:', err))
  }, [roomId, uid, myMember, isMyCameraSynced, detection.isDetecting])

  useEffect(() => { if (isRoomReady) heading.current?.focus() }, [isRoomReady])

  // 자세 상태가 실제로 바뀌었을 때만 Firestore 에 기록
  const lastPostureRef = useRef<PostureStatus | null>(null)
  const handlePostureChange = useCallback((posture: PostureStatus | null) => {
    if (!uid || !isRoomReady || lastPostureRef.current === posture) return
    if (posture === 'danger') recordSlouch()
    lastPostureRef.current = posture
    updatePosture(roomId, uid, posture).catch((err) => console.error('자세 상태 동기화 실패:', err))
  }, [roomId, uid, isRoomReady, recordSlouch])

  const handleSnapshot = useCallback((image: string) => {
    if (!uid) return
    recordSnapshot()
    shareSnapshot(roomId, uid, image).catch((err) => console.error('스냅샷 공유 실패:', err))
  }, [roomId, uid, recordSnapshot])

  const handleDeleteSnapshot = useCallback(() => {
    if (!uid) return
    deleteSnapshot(roomId, uid).catch((err) => console.error('스냅샷 삭제 실패:', err))
  }, [roomId, uid])

  // 공유를 끄면 이미 올린 스냅샷도 함께 지움
  const handleShareSnapshotsChange = useCallback((enabled: boolean) => {
    setShareSnapshots(enabled)
    if (!enabled) handleDeleteSnapshot()
  }, [handleDeleteSnapshot])

  usePostureReporter({
    metrics: detection.metrics,
    isMeasuring: detection.isDetecting && !detection.isCalibrating,
    captureSnapshot: detection.captureSnapshot,
    shareSnapshots,
    onPostureChange: handlePostureChange,
    onScoreSample: recordScore,
    onSnapshot: handleSnapshot,
  })

  // 방 나가기: 마지막 접속자면 서버가 방을 통째로 삭제
  async function leave() {
    if (isLeaving) return
    setIsLeaving(true)
    detection.stopDetection()
    await new Promise((resolve) => setTimeout(resolve, 0)) // 영상 연결이 먼저 닫히도록 한 번 렌더링
    if (user) {
      const token = await user.getIdToken().catch(() => null)
      if (token) await leaveRoomForGood(roomId, user.uid, token)
    }
    router.push('/')
  }

  async function copyInviteLink() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/room/${roomId}`)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      window.prompt('초대 링크를 복사해 주세요', `${window.location.origin}/room/${roomId}`)
    }
  }

  if (isLeaving) return <StatePanel title="스터디룸을 나가는 중이에요…" />

  if (!isFirebaseConfigured) return <StatePanel title="스터디룸"><FirebaseSetupNotice /></StatePanel>

  const statusMessage = authError ?? error
  if (statusMessage) return <StatePanel title="연결에 문제가 생겼어요"><p className="field-error">{statusMessage}</p><BackToLobby /></StatePanel>

  if (!nickname) return <StatePanel title="스터디룸에 입장하기" description={`방 코드 ${roomId}`}><NicknameForm onSubmit={setNickname} /></StatePanel>

  if (isAuthLoading || isLoading) return <StatePanel title="스터디룸에 연결하고 있어요…" />

  if (notFound || !room || !uid) {
    return <StatePanel title="방을 찾을 수 없어요" description="코드가 올바른지, 방이 아직 있는지 확인해 주세요."><BackToLobby /></StatePanel>
  }

  const tiles = members
    .map((m) => ({ member: m, isMe: m.uid === uid, status: memberStatus(m, room, serverNow, m.uid === uid) }))
    .filter((t): t is { member: Member; isMe: boolean; status: ParticipantStatus } => t.status !== null)
    .sort((a, b) => Number(b.isMe) - Number(a.isMe)) // 내 타일을 맨 앞에
  const onlineCount = tiles.filter((t) => t.status !== 'away').length
  const gridSize = tiles.length <= 1 ? 1 : tiles.length <= 4 ? 2 : 3

  return <main id="main-content" className="room-main room-stage">
    <div className="stage-header">
      <div className="min-w-0">
        <div className="room-title"><span className="room-symbol"><Icon name="book" size={22} /></span><h1 ref={heading} tabIndex={-1}>{room.name}</h1></div>
        <div className="room-meta"><span>방 코드 <strong>{room.id}</strong></span><span className="meta-divider" /><button className="copy-button" onClick={copyInviteLink}><Icon name={copied ? 'check' : 'link'} size={13} />{copied ? '복사했어요' : '초대 링크 복사'}</button><span className="meta-divider" /><span><Icon name="users" size={13} /> 지금 {onlineCount}명</span></div>
      </div>
      <button className="leave-button" onClick={leave}><Icon name="door" size={17} />방 나가기</button>
    </div>
    <div className="stage-layout">
      <section className={`video-grid grid-${gridSize}`} aria-label="참여자 캠 화면">
        {tiles.map(({ member, isMe, status }) => isMe
          ? <VideoTile key={member.uid} id={member.uid} nickname={member.nickname} isMe status={status} posture={member.posture} cameraOn={detection.isDetecting} snapshotUrl={snapshots[member.uid]}>
              <video ref={detection.videoRef} playsInline muted />
              <canvas ref={detection.canvasRef} />
            </VideoTile>
          : <VideoTile key={member.uid} id={member.uid} nickname={member.nickname} status={status} posture={status === 'away' ? null : member.posture} cameraOn={member.cameraOn && status !== 'away'} snapshotUrl={snapshots[member.uid]} stream={remoteStreams[member.uid]} peerState={peerStates[member.uid]} getFace={getRemoteFace} getStats={getPeerStats} showStats={showStats} />)}
        {tiles.length === 1 && <div className="invite-tile"><Icon name="users" size={22} /><strong>함께 공부할 친구를 불러 보세요</strong><p>방 코드 <b>{room.id}</b>를 알려주거나 초대 링크를 보내면 서로의 캠 화면이 여기에 보여요.</p><button className="copy-button" onClick={copyInviteLink}><Icon name={copied ? 'check' : 'link'} size={13} />{copied ? '복사했어요' : '초대 링크 복사'}</button></div>}
      </section>
      <aside className="stage-aside">
        <TimerPanel room={room} remainingMs={remainingMs} serverNow={serverNow} />
        <PosturePanel
          metrics={detection.metrics} isDetecting={detection.isDetecting} isModelLoading={detection.isModelLoading} error={detection.error} onToggleCamera={detection.toggleDetection}
          isCalibrated={detection.isCalibrated} isCalibrating={detection.isCalibrating} calibrationProgress={detection.calibrationProgress} onCalibrate={detection.calibrate}
          filterId={filterId} onFilterChange={setFilterId} filterMode={filterMode} onFilterModeChange={setFilterMode}
          showStats={showStats} onToggleStats={() => setShowStats((v) => !v)}
          shareSnapshots={shareSnapshots} onShareSnapshotsChange={handleShareSnapshotsChange} hasSharedSnapshot={!!snapshots[uid]} onDeleteSnapshot={handleDeleteSnapshot}
        />
      </aside>
    </div>
  </main>
}

function StatePanel({ title, description, children }: { title: string; description?: string; children?: ReactNode }) {
  return <main id="main-content" className="room-main">
    <section className="entry-panel state-panel">
      <div className="entry-heading"><span className="entry-icon"><Icon name="book" size={23} /></span><div><h1 className="text-[19px] font-bold tracking-tight">{title}</h1>{description && <p>{description}</p>}</div></div>
      {children}
    </section>
  </main>
}

function BackToLobby() {
  return <Link href="/" className="primary-button w-full" style={{ marginTop: 20 }}>대기실로 돌아가기<Icon name="arrow" size={19} /></Link>
}

function NicknameForm({ onSubmit }: { onSubmit: (nickname: string) => void }) {
  const [value, setValue] = useState('')
  const [error, setError] = useState<string>()

  function submit(event: FormEvent) {
    event.preventDefault()
    const message = validateNickname(value)
    setError(message)
    if (!message) onSubmit(value.trim())
  }

  return <form onSubmit={submit} noValidate>
    <div className="field">
      <label htmlFor="nickname">닉네임</label>
      <input id="nickname" autoFocus autoComplete="nickname" placeholder="어떻게 불러드릴까요?" value={value} onChange={e => { setValue(e.target.value); setError(undefined) }} aria-invalid={!!error} aria-describedby={error ? 'nickname-error' : 'nickname-help'} />
      {error ? <p id="nickname-error" className="field-error" role="alert">{error}</p> : <p id="nickname-help" className="field-help">스터디룸에서 사용할 이름 · 최대 12자</p>}
    </div>
    <button className="primary-button w-full" type="submit">스터디룸 입장하기<Icon name="arrow" size={19} /></button>
  </form>
}
