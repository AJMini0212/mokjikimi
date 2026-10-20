"use client";

import { useCallback, useEffect, useState } from "react";
import { sendChatMessage, subscribeChat, type ChatMessage } from "@/lib/chat";

// ----------------------------------------------------
// 채팅 구독 + 읽지 않은 메시지 수
//   isOpen: 채팅 탭이 열려 있으면 받는 즉시 읽음 처리
// ----------------------------------------------------
export function useChat(roomId: string, uid: string | null, nickname: string, isJoined: boolean, isOpen: boolean) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [readUntil, setReadUntil] = useState(0); // 이 시각까지의 메시지는 읽음

  useEffect(() => {
    if (!uid || !isJoined) return;
    let isFirst = true;
    return subscribeChat(roomId, (next) => {
      setMessages(next);
      // 입장 전에 오간 대화는 읽은 것으로 처리 (새로 온 메시지만 배지에 표시)
      if (isFirst) {
        isFirst = false;
        setReadUntil(next.at(-1)?.createdAt?.toMillis() ?? 0);
      }
    });
  }, [roomId, uid, isJoined]);

  const latestAt = messages.at(-1)?.createdAt?.toMillis() ?? 0;
  // 채팅 탭을 보고 있으면 최신 메시지까지 읽은 것으로 계산
  const effectiveReadUntil = isOpen ? Math.max(readUntil, latestAt) : readUntil;
  // 채팅 탭을 닫을 때 호출 → 그때까지 본 메시지를 읽음으로 기록
  const markRead = useCallback(() => setReadUntil((prev) => Math.max(prev, latestAt)), [latestAt]);

  const unread = messages.filter((m) => m.uid !== uid && (m.createdAt?.toMillis() ?? 0) > effectiveReadUntil).length;

  const send = useCallback(
    (text: string) => {
      if (!uid) return Promise.resolve();
      return sendChatMessage(roomId, uid, nickname, text);
    },
    [roomId, uid, nickname]
  );

  return { messages, unread, send, markRead };
}
