"use client";

import { useCallback, useEffect, useRef, useState } from "react";

// ----------------------------------------------------
// 마이크 (카메라와 별개로 켜고 끔)
//   끌 때는 트랙을 완전히 멈춰 브라우저의 '마이크 사용 중' 표시도 꺼지게 합니다.
//   공부방이라 에코 제거·잡음 제거·자동 음량 조절을 켭니다.
// ----------------------------------------------------
export function useMicrophone() {
  const [track, setTrack] = useState<MediaStreamTrack | null>(null);
  const [isStarting, setIsStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const trackRef = useRef<MediaStreamTrack | null>(null);

  const stop = useCallback(() => {
    trackRef.current?.stop();
    trackRef.current = null;
    setTrack(null);
  }, []);

  const start = useCallback(async () => {
    if (trackRef.current || isStarting) return;
    setIsStarting(true);
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: false,
      });
      const next = stream.getAudioTracks()[0];
      trackRef.current = next;
      setTrack(next);
    } catch (err) {
      console.error("마이크 시작 실패:", err);
      setError(
        err instanceof DOMException && err.name === "NotAllowedError"
          ? "마이크 권한이 필요해요. 브라우저 주소창의 권한 설정에서 마이크를 허용해 주세요."
          : "마이크를 켜지 못했어요."
      );
    } finally {
      setIsStarting(false);
    }
  }, [isStarting]);

  const toggle = useCallback(() => (trackRef.current ? stop() : void start()), [start, stop]);

  // 페이지를 떠나면 마이크 끄기
  useEffect(() => stop, [stop]);

  return { track, isOn: track !== null, isStarting, error, start, stop, toggle };
}
