import {
  collection,
  doc,
  getDocs,
  increment,
  orderBy,
  query,
  setDoc,
  where,
} from "firebase/firestore";
import { getDb } from "@/lib/firebase";

// ----------------------------------------------------
// 자세 기록 데이터 구조 (대시보드용)
//   users/{uid}/daily/{YYYY-MM-DD} : 하루 누적 통계 + 시간대별 통계
// 매 초 쓰지 않고 브라우저에서 모았다가 약 1분마다 increment() 로 더합니다.
// (익명 로그인이므로 기록은 같은 브라우저에서만 이어집니다.)
// ----------------------------------------------------
export interface HourStats {
  scoreSum: number;
  scoreCount: number;
  slouchCount: number;
}

export interface DailyStats {
  date: string; // YYYY-MM-DD (로컬 날짜)
  scoreSum: number; // 1초마다 측정한 자세 점수의 합
  scoreCount: number; // 측정 횟수 (= 카메라로 자세를 확인한 초)
  slouchCount: number; // 거북목으로 바뀐 횟수
  focusSec: number; // 공동 타이머 집중 시간 동안 방에 있었던 시간
  snapshotCount: number;
  hours: Record<string, HourStats>; // "0" ~ "23"
}

export type PendingStats = Omit<DailyStats, "date">;

export const emptyStats = (): PendingStats => ({
  scoreSum: 0,
  scoreCount: 0,
  slouchCount: 0,
  focusSec: 0,
  snapshotCount: 0,
  hours: {},
});

// 로컬 시간 기준 날짜 키 (sv-SE 로케일은 YYYY-MM-DD 형식)
export const localDateKey = (date = new Date()) => date.toLocaleDateString("sv-SE");

export const hasPendingStats = (s: PendingStats) =>
  s.scoreCount > 0 || s.slouchCount > 0 || s.focusSec > 0 || s.snapshotCount > 0;

const dailyCol = (uid: string) => collection(getDb(), "users", uid, "daily");

export async function flushStats(uid: string, dateKey: string, pending: PendingStats) {
  const hours: Record<string, Record<string, unknown>> = {};
  for (const [hour, h] of Object.entries(pending.hours)) {
    hours[hour] = {
      scoreSum: increment(h.scoreSum),
      scoreCount: increment(h.scoreCount),
      slouchCount: increment(h.slouchCount),
    };
  }
  await setDoc(
    doc(dailyCol(uid), dateKey),
    {
      date: dateKey,
      scoreSum: increment(pending.scoreSum),
      scoreCount: increment(pending.scoreCount),
      slouchCount: increment(pending.slouchCount),
      focusSec: increment(pending.focusSec),
      snapshotCount: increment(pending.snapshotCount),
      hours,
    },
    { merge: true }
  );
}

export async function fetchDailyStats(uid: string, fromDateKey: string): Promise<DailyStats[]> {
  const snap = await getDocs(query(dailyCol(uid), where("date", ">=", fromDateKey), orderBy("date", "asc")));
  return snap.docs.map((d) => ({ ...emptyStats(), ...d.data() }) as DailyStats);
}

// ----------------------------------------------------
// 자세 건강 점수 = 평균 자세 점수 − 시간당 거북목 횟수 × 2 (최대 20점 감점)
// 짧게 측정한 날 한두 번의 거북목으로 점수가 급락하지 않도록 최소 30분으로 나눕니다.
// ----------------------------------------------------
export function averageScore(s: Pick<HourStats, "scoreSum" | "scoreCount">): number | null {
  return s.scoreCount > 0 ? s.scoreSum / s.scoreCount : null;
}

export function healthScore(s: Pick<DailyStats, "scoreSum" | "scoreCount" | "slouchCount">): number | null {
  const avg = averageScore(s);
  if (avg === null) return null;
  const hours = Math.max(s.scoreCount / 3600, 0.5);
  const penalty = Math.min(20, (s.slouchCount / hours) * 2);
  return Math.max(0, Math.round(avg - penalty));
}
