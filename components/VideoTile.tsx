'use client'

import { useEffect, useRef, type ReactNode } from 'react'
import type { PostureStatus } from '@/lib/room'
import type { PeerState } from '@/hooks/useMeshVideo'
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

// 스냅샷은 Firestore 에 저장된 작은 data URL 이라 next/image 최적화가 필요 없음
function SnapshotImage({ src, nickname }: { src: string; nickname: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={`${nickname}님의 자세 스냅샷`} className="tile-snapshot" />
}

export function VideoTile({ id, nickname, isMe = false, status, posture, cameraOn, snapshotUrl, stream, peerState, getFace, children }: Props) {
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

  return <article className={`video-tile ${isMe ? 'is-me' : ''} ${isSlouching ? 'is-slouching' : ''} ${status === 'away' ? 'is-away' : ''}`} aria-label={`${nickname}${isMe ? ' (나)' : ''}`}>
    <div className={`tile-media ${isMe ? 'mirrored' : ''}`} style={{ opacity: showVideo ? 1 : 0 }}>
      {isMe ? children : showRemoteVideo && <RemoteVideo id={id} stream={stream!} getFace={getFace} />}
    </div>
    {placeholder && <div className="tile-placeholder">{placeholder}</div>}
    {isSlouching && <div className="tile-alert" role="status"><span aria-hidden="true">🐢</span>거북목 주의!</div>}
    <div className="tile-footer">
      <span className="tile-name">{nickname}{isMe && <em>나</em>}</span>
      <span className={`tile-chip status-${status}`}><span />{statusLabels[status]}</span>
      {postureLabel && cameraOn && <span className={`tile-chip ${postureLabel.className}`}>{postureLabel.text}</span>}
    </div>
  </article>
}
