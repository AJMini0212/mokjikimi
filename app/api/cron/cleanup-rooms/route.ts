import { connection } from 'next/server'
import { adminDb, isAdminConfigured } from '@/lib/server/firebaseAdmin'
import { cleanupAbandonedRooms } from '@/lib/server/rooms'

// ----------------------------------------------------
// 버려진 방 자동 청소 (Vercel Cron 이 하루 1번 호출, vercel.json 참고)
// Vercel 은 CRON_SECRET 환경 변수 값을 Authorization: Bearer 헤더로 보내므로 그 값으로 호출자를 확인합니다.
// ----------------------------------------------------
export async function GET(request: Request) {
  await connection()
  const secret = process.env.CRON_SECRET
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return Response.json({ error: 'unauthorized' }, { status: 401 })
  }
  if (!isAdminConfigured) return Response.json({ error: 'admin-not-configured' }, { status: 501 })

  const deleted = await cleanupAbandonedRooms(adminDb())
  console.log(`버려진 방 ${deleted.length}개 삭제:`, deleted.join(', '))
  return Response.json({ deleted })
}
