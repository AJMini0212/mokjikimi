'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { PostureStatus } from '@/lib/room'
import type { PeerState, PeerStats } from '@/hooks/useMeshVideo'
import { drawFilter, type FaceFrame } from '@/lib/filters'
import { Avatar, avatarFor } from './Avatar'
import { Icon } from './Icon'

export type ParticipantStatus = 'focus' | 'break' | 'away' | 'ready'

const statusLabels: Record<ParticipantStatus, string> = { focus: '집중 중', break: '휴식 중', away: '자리 비움', ready: '준비 중' }
const postureLabels: Record<PostureStatus, { text: string; className: string }> = {
  perfect: { text: '바른 자세', className: 'posture-good' },
  warning: { text: '자세 주의', className: 'posture-warning' },
  danger: { text: '거북목!', className: 'posture-poor' },
}

interface Props {
  id: string
  nickname: string
  isMe?: boolean
  status: ParticipantStatus
  posture: PostureStatus | null
  cameraOn: boolean
  snapshotUrl?: string
  stream?: MediaStream // 다른 참가자의 영상
  peerState?: PeerState
  getFace?: (id: string) => FaceFrame | null // 참가자의 최신 얼굴 위치 (필터 그리기용)
  getStats?: (id: string) => Promise<PeerStats | null> // 연결 진단 정보
  showStats?: boolean
  micOn?: boolean
  isSpeaking?: boolean
  controls?: ReactNode // 내 타일 하단의 카메라·마이크 버튼
  children?: ReactNode // 내 타일: 자세 감지용 video/canvas
}

// 다른 참가자 영상 + 그 위에 상대가 고른 필터 (srcObject 는 속성으로 넣을 수 없어 ref 로 연결)
function RemoteVideo({ id, stream, getFace }: { id: string; stream: MediaStream; getFace?: (id: string) => FaceFrame | null }) {
  const ref = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const video = ref.current
    if (!video) return
    video.srcObject = stream
    video.play().catch(() => {})
    return () => { video.srcObject = null }
  }, [stream])

  // 얼굴 정보는 초당 약 10번 오지만 필터 애니메이션을 위해 매 프레임 다시 그림
  useEffect(() => {
    if (!getFace) return
    let frameId = 0
    const render = (time: number) => {
      frameId = requestAnimationFrame(render)
      const video = ref.current
      const canvas = canvasRef.current
      const ctx = canvas?.getContext('2d')
      if (!video || !canvas || !ctx || video.videoWidth === 0) return
      // 영상과 같은 해상도로 맞춰야 object-fit: cover 로 함께 잘려 위치가 일치함
      if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
        canvas.width = video.videoWidth
        canvas.height = video.videoHeight
      }
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      const frame = getFace(id)
      if (frame?.active) drawFilter(ctx, canvas.width, canvas.height, frame.face, frame.filterId, { mirrored: false, time })
    }
    frameId = requestAnimationFrame(render)
    return () => cancelAnimationFrame(frameId)
  }, [getFace, id])

  return <>
    <video ref={ref} autoPlay playsInline muted />
    <canvas ref={canvasRef} aria-hidden="true" />
  </>
}

// 연결 진단 표시 (2초마다 갱신)
function StatsOverlay({ id, getStats }: { id: string; getStats: (id: string) => Promise<PeerStats | null> }) {
  const [stats, setStats] = useState<PeerStats | null>(null)
  useEffect(() => {
    let alive = true
    const load = () => getStats(id).then((s) => { if (alive) setStats(s) }).catch(() => {})
    load()
    const timer = setInterval(load, 2000)
    return () => { alive = false; clearInterval(timer) }
  }, [id, getStats])
  if (!stats) return <div className="tile-stats">연결 정보를 불러오는 중…</div>
  const { recv, send, route } = stats
  return <div className="tile-stats">
    <span>받는 영상 {recv ? `${recv.width}×${recv.height} · ${recv.fps}fps · ${recv.kbps}kbps${recv.codec ? ` · ${recv.codec}` : ''}` : '없음'}</span>
    <span>보내는 영상 {send ? `${send.width}×${send.height} · ${send.fps}fps · ${send.kbps}kbps · 화질 제한: ${send.limitedBy}` : '없음'}</span>
    <span>연결 {route ? `${route.relay ? 'TURN 중계' : '직접(P2P)'} · ${route.protocol.toUpperCase() || '?'}${route.rttMs !== null ? ` · 지연 ${route.rttMs}ms` : ''}` : '확인 중'}</span>
  </div>
}

// 스냅샷은 Firestore 에 저장된 작은 data URL 이라 next/image 최적화가 필요 없음
function SnapshotImage({ src, nickname }: { src: string; nickname: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={`${nickname}님의 자세 스냅샷`} className="tile-snapshot" />
}

export function VideoTile({ id, nickname, isMe = false, status, posture, cameraOn, snapshotUrl, stream, peerState, getFace, getStats, showStats = false, micOn = false, isSpeaking = false, controls, children }: Props) {
  const showRemoteVideo = !isMe && cameraOn && !!stream && peerState === 'connected'
  const showVideo = isMe ? cameraOn : showRemoteVideo
  const isSlouching = cameraOn && posture === 'danger'
  const postureLabel = posture ? postureLabels[posture] : null

  let placeholder: ReactNode = null
  if (!showVideo) {
    if (!isMe && cameraOn && peerState === 'failed') placeholder = <span className="tile-message"><Icon name="info" size={15} />영상 연결이 잘 되지 않아요<br />다시 연결을 시도하고 있어요</span>
    else if (!isMe && cameraOn) placeholder = <span className="tile-message">영상 연결 중…</span>
    else placeholder = snapshotUrl
      ? <SnapshotImage src={snapshotUrl} nickname={nickname} />
      : <><Avatar kind={avatarFor(id)} /><span className="tile-message"><Icon name="camera" size={14} />카메라 꺼짐</span></>
  }

  return <article className={`video-tile ${isMe ? 'is-me' : ''} ${isSlouching ? 'is-slouching' : ''} ${isSpeaking ? 'is-speaking' : ''} ${status === 'away' ? 'is-away' : ''}`} aria-label={`${nickname}${isMe ? ' (나)' : ''}`}>
    <div className={`tile-media ${isMe ? 'mirrored' : ''}`} style={{ opacity: showVideo ? 1 : 0 }}>
      {isMe ? children : showRemoteVideo && <RemoteVideo id={id} stream={stream!} getFace={getFace} />}
    </div>
    {placeholder && <div className="tile-placeholder">{placeholder}</div>}
    {showStats && !isMe && getStats && peerState && <StatsOverlay id={id} getStats={getStats} />}
    {isSlouching && <div className="tile-alert" role="status"><span aria-hidden="true">🐢</span>거북목 주의!</div>}
    <div className="tile-footer">
      <span className="tile-name"><span className={`tile-mic ${micOn ? 'on' : ''}`} aria-label={micOn ? '마이크 켜짐' : '마이크 꺼짐'}><Icon name={micOn ? 'mic' : 'mic-off'} size={12} /></span>{nickname}{isMe && <em>나</em>}</span>
      <span className={`tile-chip status-${status}`}><span />{statusLabels[status]}</span>
      {postureLabel && cameraOn && <span className={`tile-chip ${postureLabel.className}`}>{postureLabel.text}</span>}
      {controls}
    </div>
  </article>
}
