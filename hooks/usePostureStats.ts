"use client";

import { useCallback, useEffect, useRef } from "react";
import { emptyStats, flushStats, hasPendingStats, localDateKey, type PendingStats } from "@/lib/stats";

const FLUSH_INTERVAL_MS = 60_000;

// ----------------------------------------------------
// 스터디룸에서 자세 기록을 모아 주기적으로 Firestore 에 저장
//   - recordScore: 카메라가 켜져 있는 동안 1초마다 호출
//   - recordSlouch / recordSnapshot: 이벤트 발생 시 호출
//   - 집중 시간은 isFocusing(공동 타이머가 집중 모드로 진행 중) 동안 1초씩 누적
// ----------------------------------------------------
export function usePostureStats(uid: string | null, isFocusing: boolean) {
  const pendingRef = useRef<{ dateKey: string; stats: PendingStats }>({ dateKey: "", stats: emptyStats() }); // 첫 기록 때 오늘 날짜로 맞춰짐
  const isFocusingRef = useRef(isFocusing);
  useEffect(() => {
    isFocusingRef.current = isFocusing;
  }, [isFocusing]);

  const flush = useCallback(() => {
    const { dateKey, stats } = pendingRef.current;
    pendingRef.current = { dateKey: localDateKey(), stats: emptyStats() };
    if (!uid || !hasPendingStats(stats)) return;
    flushStats(uid, dateKey, stats).catch((err) => console.error("자세 기록 저장 실패:", err));
  }, [uid]);

  // 날짜가 바뀌면 이전 날짜 기록을 먼저 저장하고 새 버퍼를 반환
  const current = useCallback(() => {
    if (pendingRef.current.dateKey !== localDateKey()) flush();
    return pendingRef.current.stats;
  }, [flush]);

  const hourBucket = (stats: PendingStats) => {
    const hour = String(new Date().getHours());
    return (stats.hours[hour] ??= { scoreSum: 0, scoreCount: 0, slouchCount: 0 });
  };

  const recordScore = useCallback((score: number) => {
    const stats = current();
    const bucket = hourBucket(stats);
    stats.scoreSum += score;
    stats.scoreCount += 1;
    bucket.scoreSum += score;
    bucket.scoreCount += 1;
  }, [current]);

  const recordSlouch = useCallback(() => {
    const stats = current();
    stats.slouchCount += 1;
    hourBucket(stats).slouchCount += 1;
  }, [current]);

  const recordSnapshot = useCallback(() => {
    current().snapshotCount += 1;
  }, [current]);

  useEffect(() => {
    if (!uid) return;
    const focusTimer = setInterval(() => {
      if (isFocusingRef.current) current().focusSec += 1;
    }, 1000);
    const flushTimer = setInterval(flush, FLUSH_INTERVAL_MS);
    // 탭을 닫거나 숨길 때도 최대한 저장
    const handleHide = () => flush();
    window.addEventListener("pagehide", handleHide);
    return () => {
      clearInterval(focusTimer);
      clearInterval(flushTimer);
      window.removeEventListener("pagehide", handleHide);
      flush();
    };
  }, [uid, current, flush]);

  return { recordScore, recordSlouch, recordSnapshot };
}
