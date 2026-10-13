"use client";

import { useEffect, useRef } from "react";
import type { PostureMetrics } from "@/hooks/usePostureDetection";
import type { PostureStatus } from "@/lib/room";

// 자세 상태가 이 시간 이상 유지될 때만 방에 전송 (프레임 단위 깜빡임 방지 + 쓰기 절약)
const POSTURE_SYNC_DEBOUNCE_MS = 1000;
// 거북목이 이 시간 이상 이어지면 스냅샷 캡처 (필터가 확실히 씌워진 순간)
const SNAPSHOT_DELAY_MS = 1500;
// 스냅샷은 최대 1분에 1장
const SNAPSHOT_COOLDOWN_MS = 60_000;

interface Options {
  metrics: PostureMetrics | null;
  isMeasuring: boolean; // 카메라가 켜져 있고 기준 자세 측정 중이 아님
  captureSnapshot: () => string | null;
  shareSnapshots: boolean;
  onPostureChange: (posture: PostureStatus | null) => void;
  onScoreSample: (score: number) => void; // 1초마다 (대시보드 기록용)
  onSnapshot: (image: string) => void;
}

// ----------------------------------------------------
// 자세 감지 결과를 방(자세 상태·스냅샷)과 기록(점수)으로 내보내기
// ----------------------------------------------------
export function usePostureReporter({ metrics, isMeasuring, captureSnapshot, shareSnapshots, onPostureChange, onScoreSample, onSnapshot }: Options) {
  const posture = isMeasuring ? (metrics?.status ?? null) : null;

  useEffect(() => {
    const id = setTimeout(() => onPostureChange(posture), POSTURE_SYNC_DEBOUNCE_MS);
    return () => clearTimeout(id);
  }, [posture, onPostureChange]);

  // 1초마다 점수 기록
  const metricsRef = useRef<PostureMetrics | null>(null);
  useEffect(() => {
    metricsRef.current = metrics;
  }, [metrics]);
  useEffect(() => {
    if (!isMeasuring) return;
    const id = setInterval(() => {
      if (metricsRef.current) onScoreSample(metricsRef.current.postureScore);
    }, 1000);
    return () => clearInterval(id);
  }, [isMeasuring, onScoreSample]);

  // 거북목 순간 스냅샷 (공유를 켠 경우에만)
  const lastSnapshotAtRef = useRef(0);
  useEffect(() => {
    if (!shareSnapshots || posture !== "danger") return;
    const id = setTimeout(() => {
      const now = Date.now();
      if (now - lastSnapshotAtRef.current < SNAPSHOT_COOLDOWN_MS) return;
      const image = captureSnapshot();
      if (!image) return;
      lastSnapshotAtRef.current = now;
      onSnapshot(image);
    }, SNAPSHOT_DELAY_MS);
    return () => clearTimeout(id);
  }, [shareSnapshots, posture, captureSnapshot, onSnapshot]);
}
