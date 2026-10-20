"use client";

import { useCallback, useEffect, useState } from "react";
import { sendChatMessage, subscribeChat, type ChatMessage } from "@/lib/chat";

// ----------------------------------------------------
// 채팅 구독 + 읽지 않은 메시지 수
//   joinedAtMs: 내가 방에 들어온 시각(서버 기준). 그 이후에 온 다른 사람 메시지만 '안 읽음'으로 셈
//   isOpen: 채팅 탭이 열려 있으면 받는 즉시 읽음 처리
// ----------------------------------------------------
export function useChat(roomId: string, uid: string | null, nickname: string, isJoined: boolean, isOpen: boolean, joinedAtMs: number) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [readUntil, setReadUntil] = useState(0); // 채팅 탭에서 이 시각까지의 메시지를 읽음

  useEffect(() => {
    if (!uid || !isJoined) return;
    return subscribeChat(roomId, setMessages);
  }, [roomId, uid, isJoined]);

  const latestAt = messages.at(-1)?.createdAt?.toMillis() ?? 0;
  const readBoundary = isOpen ? Math.max(readUntil, latestAt, joinedAtMs) : Math.max(readUntil, joinedAtMs);
  // 채팅 탭을 닫을 때 호출 → 그때까지 본 메시지를 읽음으로 기록
  const markRead = useCallback(() => setReadUntil((prev) => Math.max(prev, latestAt)), [latestAt]);

  // 입장 시각을 아직 모르면(참가자 정보 저장 전) 배지를 띄우지 않음
  const unread = joinedAtMs === 0 ? 0 : messages.filter((m) => m.uid !== uid && (m.createdAt?.toMillis() ?? 0) > readBoundary).length;

  const send = useCallback(
    (text: string) => {
      if (!uid) return Promise.resolve();
      return sendChatMessage(roomId, uid, nickname, text);
    },
    [roomId, uid, nickname]
  );

  return { messages, unread, send, markRead };
}
