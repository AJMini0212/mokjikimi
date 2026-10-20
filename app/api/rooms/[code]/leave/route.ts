import { adminAuth, adminDb, isAdminConfigured } from '@/lib/server/firebaseAdmin'
import { countOnlineMembers, deleteRoom } from '@/lib/server/rooms'
import { ROOM_CODE_PATTERN } from '@/lib/roomCode'

// ----------------------------------------------------
// 방 나가기: 내 참가자 정보를 지우고, 접속 중인 사람이 아무도 남지 않으면 방 전체를 삭제
// 요청자는 Firebase ID 토큰으로 확인합니다. (새로고침·탭 닫기에는 호출하지 않음)
// ----------------------------------------------------
export async function POST(request: Request, ctx: RouteContext<'/api/rooms/[code]/leave'>) {
  if (!isAdminConfigured) return Response.json({ deleted: false, reason: 'admin-not-configured' }, { status: 501 })

  const { code } = await ctx.params
  if (!ROOM_CODE_PATTERN.test(code)) return Response.json({ error: '잘못된 방 코드입니다.' }, { status: 400 })

  const token = request.headers.get('authorization')?.match(/^Bearer (.+)$/)?.[1]
  if (!token) return Response.json({ error: '로그인이 필요합니다.' }, { status: 401 })
  let uid: string
  try {
    uid = (await adminAuth().verifyIdToken(token)).uid
  } catch {
    return Response.json({ error: '로그인 정보가 올바르지 않습니다.' }, { status: 401 })
  }

  const db = adminDb()
  const roomRef = db.collection('rooms').doc(code)
  const memberRef = roomRef.collection('members').doc(uid)
  if (!(await memberRef.get()).exists) return Response.json({ deleted: false, reason: 'not-member' }, { status: 403 })

  await Promise.all([memberRef.delete(), roomRef.collection('snapshots').doc(uid).delete()])
  if ((await countOnlineMembers(roomRef, uid)) > 0) return Response.json({ deleted: false })

  await deleteRoom(db, roomRef)
  return Response.json({ deleted: true })
}
