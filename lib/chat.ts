import { addDoc, collection, limit, onSnapshot, orderBy, query, serverTimestamp, type Timestamp } from "firebase/firestore";
import { getDb } from "@/lib/firebase";

// ----------------------------------------------------
// 스터디룸 채팅: rooms/{roomId}/messages/{id}
// 최근 50개만 구독합니다. 방이 삭제되면 함께 삭제됩니다(서버의 recursiveDelete).
// ----------------------------------------------------
export const CHAT_MAX_LENGTH = 300;
const CHAT_HISTORY = 50;

export interface ChatMessage {
  id: string;
  uid: string;
  nickname: string;
  text: string;
  createdAt: Timestamp | null;
}

const messagesCol = (roomId: string) => collection(getDb(), "rooms", roomId, "messages");

export async function sendChatMessage(roomId: string, uid: string, nickname: string, text: string) {
  const trimmed = text.trim().slice(0, CHAT_MAX_LENGTH);
  if (!trimmed) return;
  await addDoc(messagesCol(roomId), { uid, nickname, text: trimmed, createdAt: serverTimestamp() });
}

export function subscribeChat(roomId: string, onMessages: (messages: ChatMessage[]) => void) {
  return onSnapshot(
    query(messagesCol(roomId), orderBy("createdAt", "desc"), limit(CHAT_HISTORY)),
    (snap) => {
      // 최신 순으로 받아 오래된 순으로 뒤집기 (방금 보낸 메시지는 서버 시각 추정값으로 정렬)
      const messages = snap.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: "estimate" }) }) as ChatMessage);
      onMessages(messages.reverse());
    },
    (err) => console.error("채팅 구독 실패:", err)
  );
}
