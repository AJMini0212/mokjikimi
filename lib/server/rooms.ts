import "server-only";
import type { DocumentData, DocumentReference, Firestore } from "firebase-admin/firestore";
import { ONLINE_THRESHOLD_MS } from "@/lib/presence";

// ----------------------------------------------------
// 방 정리 (서버 전용)
//   - 방 나가기: 마지막 접속자가 나가면 즉시 삭제
//   - 자동 청소(Cron): 일정 시간 아무도 접속하지 않은 방 삭제 (창을 강제로 닫는 등 정상 퇴장이 안 된 경우)
// 방 문서와 하위 컬렉션(members, snapshots, signals)을 모두 지웁니다.
// ----------------------------------------------------

// 이 시간 동안 접속 신호가 없으면 버려진 방으로 보고 자동 청소
export const ABANDONED_AFTER_MS = 30 * 60_000;

const lastSeenMs = (data: DocumentData) => data.lastSeen?.toMillis?.() ?? 0;

// 지금 접속 중인 참가자 수 (exceptUid 는 제외)
export async function countOnlineMembers(roomRef: DocumentReference, exceptUid?: string, now = Date.now()) {
  const members = await roomRef.collection("members").get();
  return members.docs.filter((d) => d.id !== exceptUid && now - lastSeenMs(d.data()) < ONLINE_THRESHOLD_MS).length;
}

export async function deleteRoom(db: Firestore, roomRef: DocumentReference) {
  await db.recursiveDelete(roomRef);
}

// 버려진 방 찾아 지우기. 지운 방 코드 목록 반환
export async function cleanupAbandonedRooms(db: Firestore, now = Date.now()): Promise<string[]> {
  const rooms = await db.collection("rooms").get();
  const deleted: string[] = [];
  for (const room of rooms.docs) {
    const createdAt = room.get("createdAt")?.toMillis?.() ?? 0;
    if (now - createdAt < ABANDONED_AFTER_MS) continue; // 방금 만든 방은 건너뜀
    const members = await room.ref.collection("members").get();
    const lastActivity = Math.max(createdAt, ...members.docs.map((d) => lastSeenMs(d.data())));
    if (now - lastActivity < ABANDONED_AFTER_MS) continue;
    await deleteRoom(db, room.ref);
    deleted.push(room.id);
  }
  return deleted;
}
