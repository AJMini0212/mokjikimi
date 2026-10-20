"use client";

import { useEffect, useState } from "react";

// ----------------------------------------------------
// 말하는 중인지 감지 (음량이 일정 이상이면 true, 말이 끊겨도 잠깐 유지)
// 오디오 분석기는 페이지 전체에서 AudioContext 하나를 공유합니다.
// ----------------------------------------------------
const SPEAKING_LEVEL = 0.03; // RMS 기준 (0~1)
const HOLD_MS = 450; // 말이 잠깐 끊겨도 표시 유지
let sharedContext: AudioContext | null = null;

function getAudioContext() {
  if (!sharedContext) {
    sharedContext = new AudioContext();
    // 브라우저 자동재생 정책으로 멈춘 상태면 첫 클릭 때 다시 켬
    const resume = () => sharedContext?.resume().catch(() => {});
    window.addEventListener("pointerdown", resume, { once: true });
  }
  if (sharedContext.state === "suspended") sharedContext.resume().catch(() => {});
  return sharedContext;
}

export function useSpeaking(stream: MediaStream | null) {
  const [isSpeaking, setIsSpeaking] = useState(false);

  useEffect(() => {
    if (!stream || stream.getAudioTracks().length === 0) return;
    const ctx = getAudioContext();
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    source.connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    let lastLoudAt = 0;
    let current = false;

    const timer = setInterval(() => {
      analyser.getFloatTimeDomainData(samples);
      let sum = 0;
      for (const v of samples) sum += v * v;
      const rms = Math.sqrt(sum / samples.length);
      const now = performance.now();
      if (rms > SPEAKING_LEVEL) lastLoudAt = now;
      const next = now - lastLoudAt < HOLD_MS;
      if (next !== current) {
        current = next;
        setIsSpeaking(next);
      }
    }, 120);

    return () => {
      clearInterval(timer);
      source.disconnect();
      if (current) setIsSpeaking(false);
    };
  }, [stream]);

  return stream ? isSpeaking : false;
}
