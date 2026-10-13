"use client";

import { useState, useEffect, useRef, useCallback, useMemo, useSyncExternalStore } from "react";
import type { PoseLandmarker } from "@mediapipe/tasks-vision";

// MediaPipe WASM 파일 경로. 설치된 @mediapipe/tasks-vision 버전과 반드시 일치해야 합니다.
// (package.json 에서 버전을 고정해 두었으니, 패키지를 올릴 때 이 값도 함께 바꾸세요.)
const MEDIAPIPE_VERSION = "1.0.1";
const MEDIAPIPE_WASM_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/wasm`;
const POSE_MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";

// 캔버스 드로잉은 매 프레임, React 상태 갱신은 이 간격으로만 (불필요한 리렌더 방지)
const STATE_UPDATE_INTERVAL_MS = 200;

// 기준 자세 측정 시간과 최소 유효 프레임 수
const CALIBRATION_DURATION_MS = 3000;
const CALIBRATION_MIN_SAMPLES = 10;

// 공유용 스냅샷 썸네일 크기와 JPEG 품질 (Firestore 문서에 넣을 수 있도록 작게)
const SNAPSHOT_WIDTH = 240;
const SNAPSHOT_JPEG_QUALITY = 0.72;

// MediaPipe Landmark 및 분석 결과 타입 정의
export interface Landmark {
  x: number;
  y: number;
  z: number;
  visibility?: number;
  presence?: number;
}

export interface PostureMetrics {
  shoulderBalance: number;       // 좌우 어깨 수평도 편차 (0에 가까울수록 이상적)
  neckVerticalDistance: number;     // 양쪽 귀와 양쪽 어깨 간의 Y축 거리 평균
  normalizedEarShoulderY: number;   // 어깨 너비로 정규화된 귀-어깨 수직 비율 (원근 왜곡 방지용)
  zDepthOffset: number;             // 어깨 대비 귀의 전방 Z축 쏠림값 (카메라 쪽으로 돌출된 깊이)
  postureScore: number;          // 100점 만점의 자세 점수
  status: "perfect" | "warning" | "danger"; // 실시간 자세 분석 등급
}

interface UsePostureDetectionOptions {
  // 화면에서 video/canvas 를 CSS 로 좌우 반전(거울 모드)해 보여주는 경우 true.
  // 캔버스에 쓰는 경고 문구가 거꾸로 보이지 않도록 글자만 다시 뒤집어 그립니다.
  mirrored?: boolean;
}

interface UsePostureDetectionReturn {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  stream: MediaStream | null; // 켜진 카메라 스트림 (영상 공유에 사용)
  landmarks: Landmark[] | null;
  metrics: PostureMetrics | null;
  isModelLoading: boolean;
  isDetecting: boolean;
  isSlouching: boolean; // 거북목(구부정함) 최종 감지 여부
  error: string | null;
  startDetection: () => Promise<void>;
  stopDetection: () => void;
  toggleDetection: () => void;
  isCalibrated: boolean; // 내 기준 자세가 저장되어 있는지
  isCalibrating: boolean;
  calibrationProgress: number; // 0 ~ 1
  calibrate: () => void; // 지금 자세를 "바른 자세" 기준으로 측정
  clearCalibration: () => void;
  captureSnapshot: () => string | null; // 현재 화면(영상 + 필터 오버레이)을 JPEG data URL 로 캡처
}

// ----------------------------------------------------
// 거북목 정밀 판별 기하학 알고리즘 (Y축 & Z축 분석)
// ----------------------------------------------------

// 점수 계산 전 원시 특징값
interface PostureFeatures {
  shoulderBalance: number;
  neckVerticalDistance: number;
  normalizedEarShoulderY: number;
  zDepthOffset: number;
}

// 사용자가 "바른 자세"일 때 측정한 기준값.
// 노트북 웹캠처럼 카메라가 낮거나 기울어져 있으면 바른 자세여도 절대 수치가 달라지므로,
// 고정 기준 대신 내 기준값 대비 얼마나 무너졌는지로 점수를 매깁니다.
export interface PostureBaseline {
  normalizedEarShoulderY: number;
  zDepthOffset: number;
  shoulderBalance: number;
}

// 기준값을 측정하지 않았을 때 쓰는 기본값 (눈높이 정면 카메라 가정)
const DEFAULT_BASELINE: PostureBaseline = {
  normalizedEarShoulderY: 0.85,
  zDepthOffset: 0.08,
  shoulderBalance: 0.015,
};

// 거북목 판정 임계치 (기준값 대비 변화량)
const SLOUCH_Y_DROP_RATIO = 0.1; // 귀-어깨 수직 비율이 기준보다 10% 이상 줄면 머리 꺼짐
const SLOUCH_Z_RISE = 0.09;      // 귀가 기준보다 0.09 이상 카메라 쪽으로 나오면 머리 돌출

// 특징값 흔들림 완화용 지수 이동 평균 계수 (클수록 최신 프레임 반영 비중이 큼)
const SMOOTHING_ALPHA = 0.3;

function extractFeatures(landmarks: Landmark[]): PostureFeatures | null {
  // 랜드마크 맵핑
  // Nose: 0, Left Eye: 2, Right Eye: 5, Left Ear: 7, Right Ear: 8, Left Shoulder: 11, Right Shoulder: 12
  const leftEar = landmarks[7];
  const rightEar = landmarks[8];
  const leftShoulder = landmarks[11];
  const rightShoulder = landmarks[12];

  const minVisibility = 0.5;
  const isVisible =
    leftEar && rightEar && leftShoulder && rightShoulder &&
    (leftEar.visibility ?? 1) > minVisibility &&
    (rightEar.visibility ?? 1) > minVisibility &&
    (leftShoulder.visibility ?? 1) > minVisibility &&
    (rightShoulder.visibility ?? 1) > minVisibility;

  if (!isVisible) return null;

  // ------------------------------------------------------------
  // [수학적 알고리즘 1] 원근 스케일 왜곡 방지용 어깨 폭 정규화
  // 사용자가 카메라에 가까이 오면 거리가 넓어지고 멀어지면 좁아집니다.
  // 이를 보정하기 위해 양 어깨의 Euclidean 거리를 구해 스케일 척도(Shoulder Width)로 지정합니다.
  // ------------------------------------------------------------
  const shoulderWidth = Math.sqrt(
    Math.pow(leftShoulder.x - rightShoulder.x, 2) +
    Math.pow(leftShoulder.y - rightShoulder.y, 2)
  );

  // 1) 좌우 어깨 수평 편차 (Shoulder Balance) - 작을수록 대칭
  const shoulderBalance = Math.abs(leftShoulder.y - rightShoulder.y);

  // 2) 귀와 어깨 간의 Y축 절대적 수직 거리 (Neck Vertical Distance)
  const leftEarShoulderY = leftShoulder.y - leftEar.y;
  const rightEarShoulderY = rightShoulder.y - rightEar.y;
  const neckVerticalDistance = (leftEarShoulderY + rightEarShoulderY) / 2;

  // ------------------------------------------------------------
  // [수학적 알고리즘 2] 어깨 너비 기반 귀-어깨 수직 거리 비 (normalizedEarShoulderY)
  // 어깨 폭에 비해 귀-어깨의 수직 높이 차이가 좁아진다는 것은 머리가 아래로 꺼졌음을 의미합니다.
  // 정밀한 거북목 판별을 위해 '귀-어깨 Y간격 / 어깨 너비' 비율을 산출합니다. (원근 강건형)
  // ------------------------------------------------------------
  const normalizedEarShoulderY = neckVerticalDistance / (shoulderWidth || 1);

  // ------------------------------------------------------------
  // [수학적 알고리즘 3] Z축 깊이(Depth) 기반 목의 전방 돌출 감지 (zDepthOffset)
  // MediaPipe의 Z 좌표는 엉덩이 기준 카메라 방향으로의 '상대 깊이'입니다.
  // 귀의 Z좌표가 어깨의 Z좌표보다 월등히 더 가깝다면(더 작은 음수값) 머리가 앞으로 튀어나온 상태입니다.
  // 계산식: avgShoulderZ - avgEarZ (값이 클수록 귀가 어깨보다 카메라 방향으로 앞서 전진함)
  // ------------------------------------------------------------
  const avgEarZ = (leftEar.z + rightEar.z) / 2;
  const avgShoulderZ = (leftShoulder.z + rightShoulder.z) / 2;
  const zDepthOffset = avgShoulderZ - avgEarZ;

  return { shoulderBalance, neckVerticalDistance, normalizedEarShoulderY, zDepthOffset };
}

function smoothFeatures(prev: PostureFeatures | null, next: PostureFeatures): PostureFeatures {
  if (!prev) return next;
  const mix = (a: number, b: number) => a + (b - a) * SMOOTHING_ALPHA;
  return {
    shoulderBalance: mix(prev.shoulderBalance, next.shoulderBalance),
    neckVerticalDistance: mix(prev.neckVerticalDistance, next.neckVerticalDistance),
    normalizedEarShoulderY: mix(prev.normalizedEarShoulderY, next.normalizedEarShoulderY),
    zDepthOffset: mix(prev.zDepthOffset, next.zDepthOffset),
  };
}

// ------------------------------------------------------------
// [수학적 알고리즘 4] 기준값 대비 변화량으로 거북목 판정 및 점수 계산
// ------------------------------------------------------------
function scorePosture(features: PostureFeatures, baseline: PostureBaseline): { metrics: PostureMetrics; isSlouching: boolean } {
  // 기준 대비 귀-어깨 수직 비율 감소율 (0.1 = 10% 줄어듦)
  const yDropRatio = Math.max(0, (baseline.normalizedEarShoulderY - features.normalizedEarShoulderY) / baseline.normalizedEarShoulderY);
  // 기준 대비 귀의 전방 돌출 증가량
  const zRise = features.zDepthOffset - baseline.zDepthOffset;

  const isSlouching =
    yDropRatio > SLOUCH_Y_DROP_RATIO || // 머리가 아래로 수축되었거나
    zRise > SLOUCH_Z_RISE;             // 머리가 평소보다 심하게 앞서 나와 있으면 거북목!

  // 종합 건강 상태 점수 계산 (100점 만점)
  let score = 100;

  // 어깨 비대칭 패널티 (내 기준 편차 또는 0.015 중 큰 값을 넘을 때 급격한 감점)
  score -= Math.max(0, features.shoulderBalance - Math.max(baseline.shoulderBalance, 0.015)) * 450;

  // 거북목 쏠림에 따른 패널티 (기준 대비 하강 비율)
  score -= yDropRatio * 300;

  // Z축 쏠림에 따른 감점 가산
  score -= Math.max(0, zRise) * 200;

  const postureScore = Math.max(0, Math.min(100, Math.round(score)));

  // 종합 등급 분석
  let status: PostureMetrics["status"] = "perfect";
  if (isSlouching || postureScore < 68) {
    status = "danger"; // 거북목으로 판정되었거나 점수가 현저히 낮은 경우
  } else if (postureScore < 83) {
    status = "warning"; // 약한 거북목 전조 증세
  }

  return { metrics: { ...features, postureScore, status }, isSlouching };
}

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
};

// ----------------------------------------------------
// 기준값 저장소 (localStorage, 같은 기기·카메라에서 계속 사용)
// ----------------------------------------------------
const BASELINE_STORAGE_KEY = "mokjikimi:posture-baseline";
const baselineListeners = new Set<() => void>();

function subscribeBaseline(callback: () => void) {
  baselineListeners.add(callback);
  return () => {
    baselineListeners.delete(callback);
  };
}

function getBaselineSnapshot(): string | null {
  try {
    return localStorage.getItem(BASELINE_STORAGE_KEY);
  } catch {
    return null;
  }
}

function saveBaseline(baseline: PostureBaseline | null) {
  try {
    if (baseline) localStorage.setItem(BASELINE_STORAGE_KEY, JSON.stringify(baseline));
    else localStorage.removeItem(BASELINE_STORAGE_KEY);
  } catch {
    // 저장소 접근이 막힌 환경에서는 무시
  }
  baselineListeners.forEach((listener) => listener());
}

function parseBaseline(raw: string | null): PostureBaseline | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as PostureBaseline;
    return typeof value.normalizedEarShoulderY === "number" && value.normalizedEarShoulderY > 0 ? value : null;
  } catch {
    return null;
  }
}

// 거울 모드에서도 글자가 바르게 보이도록 x 좌표 기준으로 좌우 반전해 그리기
function fillTextUpright(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, mirrored: boolean) {
  if (!mirrored) {
    ctx.fillText(text, x, y);
    return;
  }
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(-1, 1);
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

// ----------------------------------------------------
// 랜드마크 및 거북목 얼굴 오버레이 필터 실시간 렌더링
// ----------------------------------------------------
function drawLandmarksAndFilter(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  landmarks: Landmark[],
  metrics: PostureMetrics,
  filterImage: HTMLImageElement | null,
  mirrored: boolean
) {
  ctx.clearRect(0, 0, width, height);

  const nose = landmarks[0];
  const leftEar = landmarks[7];
  const rightEar = landmarks[8];
  const leftShoulder = landmarks[11];
  const rightShoulder = landmarks[12];

  const isSlouch = metrics.status === "danger";

  // 1) 기본 골격 뼈대 렌더링 (어깨선)
  if (leftShoulder && rightShoulder) {
    ctx.beginPath();
    ctx.moveTo(leftShoulder.x * width, leftShoulder.y * height);
    ctx.lineTo(rightShoulder.x * width, rightShoulder.y * height);
    ctx.strokeStyle = isSlouch ? "rgba(239, 68, 68, 0.8)" : "rgba(99, 102, 241, 0.8)";
    ctx.lineWidth = 4;
    ctx.stroke();
  }

  // 2) 랜드마크 관절 마커 원형 드로잉
  const keyPoints = [0, 2, 5, 7, 8, 11, 12];
  keyPoints.forEach((idx) => {
    const p = landmarks[idx];
    if (p && (p.visibility ?? 1) > 0.5) {
      ctx.beginPath();
      ctx.arc(p.x * width, p.y * height, 6, 0, 2 * Math.PI);
      if (idx === 11 || idx === 12) {
        ctx.fillStyle = isSlouch ? "#ef4444" : "#3b82f6"; // 어깨 관절
      } else if (idx === 7 || idx === 8) {
        ctx.fillStyle = isSlouch ? "#f97316" : "#22c55e"; // 귀 관절
      } else {
        ctx.fillStyle = "#10b981"; // 얼굴 영역
      }
      ctx.fill();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  });

  // ------------------------------------------------------------
  // [얼굴 마스크 필터 렌더링] 거북목(isSlouching) 상태일 때 작동
  // ------------------------------------------------------------
  if (isSlouch && nose && leftEar && rightEar) {
    // 귀 사이의 거리를 계산해 얼굴 스케일링 인자(머리 너비)로 활용
    const earDistance = Math.sqrt(
      Math.pow(leftEar.x - rightEar.x, 2) +
      Math.pow(leftEar.y - rightEar.y, 2)
    );

    // 필터 이미지 가로 세로 치수 결정 (머리 크기에 딱 맞춰 3.2배 크기로 유연 스케일링)
    const filterWidth = earDistance * width * 3.2;
    const filterHeight = filterWidth; // 정사각형 이미지 상정

    // 코(Nose)를 중앙 기준으로 오프셋 연산하여 필터 위치 좌표 계산
    // 코가 얼굴의 약간 하부에 위치해 있으므로, 필터 Y 좌표를 약간 위로(y 치수의 10%가량) 당겨 정확히 얼굴 전체를 덮도록 유연 조율합니다.
    const filterX = nose.x * width - filterWidth / 2;
    const filterY = nose.y * height - filterHeight * 0.58;

    if (filterImage && filterImage.complete) {
      // A) 캐싱된 이미지 리소스(/filter.png)가 존재하고 전송 완료되었을 때 드로잉
      ctx.drawImage(filterImage, filterX, filterY, filterWidth, filterHeight);
    } else {
      // B) [최고 품질 Fallback] 이미지가 준비 중이거나 존재하지 않을 때,
      // 캔버스 자체 벡터 그래픽 엔진을 가동해 아주 멋진 공상과학(Sci-Fi) 형태의 '거북목 감지 경보 타겟 홀로그램 링'과 안내 메시지를 정렬해 렌더링합니다!

      ctx.save();

      // 얼굴 중심 주위에 홀로그램 타겟 링 그리기
      ctx.beginPath();
      ctx.arc(nose.x * width, nose.y * height - filterHeight * 0.08, filterWidth * 0.45, 0, 2 * Math.PI);
      ctx.strokeStyle = "rgba(239, 110, 110, 0.4)";
      ctx.lineWidth = 5;
      ctx.stroke();

      // 빨간 경보 점선 외부 링
      ctx.beginPath();
      ctx.arc(nose.x * width, nose.y * height - filterHeight * 0.08, filterWidth * 0.55, 0, 2 * Math.PI);
      ctx.strokeStyle = "#ef4444";
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.stroke();

      // 타겟 십자 정렬선 그리기
      ctx.setLineDash([]);
      ctx.strokeStyle = "rgba(239, 68, 68, 0.6)";
      ctx.lineWidth = 1.5;
      // 가로선
      ctx.beginPath();
      ctx.moveTo(nose.x * width - filterWidth * 0.65, nose.y * height - filterHeight * 0.08);
      ctx.lineTo(nose.x * width + filterWidth * 0.65, nose.y * height - filterHeight * 0.08);
      ctx.stroke();
      // 세로선
      ctx.beginPath();
      ctx.moveTo(nose.x * width, nose.y * height - filterHeight * 0.08 - filterHeight * 0.65);
      ctx.lineTo(nose.x * width, nose.y * height - filterHeight * 0.08 + filterHeight * 0.65);
      ctx.stroke();

      // 텍스트 경고 스캔 배너 오버레이 (얼굴 바로 윗단에 띄우기)
      ctx.fillStyle = "rgba(239, 68, 68, 0.95)";
      const bannerW = 200;
      const bannerH = 34;
      const bannerX = nose.x * width - bannerW / 2;
      const bannerY = nose.y * height - filterHeight * 0.72;

      ctx.beginPath();
      ctx.roundRect(bannerX, bannerY, bannerW, bannerH, 8);
      ctx.fill();

      ctx.font = "bold 12px monospace";
      ctx.fillStyle = "#ffffff";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      fillTextUpright(ctx, "⚠️ DETECT SLOUCHING! ⚠️", nose.x * width, bannerY + bannerH / 2, mirrored);

      // 하단 복귀 권장 안내선
      ctx.fillStyle = "rgba(255, 255, 255, 0.95)";
      ctx.font = "bold 11px sans-serif";
      fillTextUpright(ctx, "어깨를 펴고 머리를 뒤로 미세요!", nose.x * width, bannerY + bannerH + 15, mirrored);

      ctx.restore();
    }
  }
}

function describeStartError(err: unknown): string {
  if (err instanceof DOMException && (err.name === "NotAllowedError" || err.name === "PermissionDeniedError")) {
    return "카메라 권한 획득에 실패했습니다. 브라우저 장치 설정에서 카메라 권한을 승인해주세요.";
  }
  if (err instanceof DOMException && err.name === "NotFoundError") {
    return "사용할 수 있는 카메라를 찾지 못했습니다.";
  }
  return err instanceof Error && err.message ? err.message : "카메라 및 AI 자세 정렬 모듈 시동에 실패했습니다.";
}

export function usePostureDetection({ mirrored = true }: UsePostureDetectionOptions = {}): UsePostureDetectionReturn {
  // HTML 엘리먼트 참조를 위한 Ref
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // 미디어 스트림 및 분석 루프 관리 Ref
  const streamRef = useRef<MediaStream | null>(null);
  const animationFrameId = useRef<number | null>(null);
  const poseLandmarkerRef = useRef<PoseLandmarker | null>(null); // MediaPipe PoseLandmarker 인스턴스
  const isStartingRef = useRef(false); // 카메라 권한 대기 중 중복 시작 방지
  const smoothedRef = useRef<PostureFeatures | null>(null); // 흔들림 완화된 최신 특징값
  const calibrationRef = useRef<{ startedAt: number; samples: PostureFeatures[] } | null>(null);

  // 캔버스 오버레이 마스크 필터 이미지 캐싱 Ref
  const filterImageRef = useRef<HTMLImageElement | null>(null);

  // 상태 관리
  const [landmarks, setLandmarks] = useState<Landmark[] | null>(null);
  const [metrics, setMetrics] = useState<PostureMetrics | null>(null);
  const [isModelLoading, setIsModelLoading] = useState(false);
  const [isDetecting, setIsDetecting] = useState(false);
  const [isSlouching, setIsSlouching] = useState(false); // 거북목 상태
  const [error, setError] = useState<string | null>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [isCalibrating, setIsCalibrating] = useState(false);
  const [calibrationProgress, setCalibrationProgress] = useState(0);

  // 저장된 기준 자세 (렌더 루프에서는 ref 로 최신값을 읽음)
  const baselineRaw = useSyncExternalStore(subscribeBaseline, getBaselineSnapshot, () => null);
  const baseline = useMemo(() => parseBaseline(baselineRaw), [baselineRaw]);
  const baselineRef = useRef<PostureBaseline | null>(baseline);
  useEffect(() => {
    baselineRef.current = baseline;
  }, [baseline]);

  // ----------------------------------------------------
  // 1. 컴포넌트 마운트 시 필터용 이미지 사전에 로드
  // ----------------------------------------------------
  useEffect(() => {
    const img = new Image();
    img.src = "/filter.png";
    img.onload = () => {
      filterImageRef.current = img;
    };
    img.onerror = () => {
      // 이미지 미배치 상태일 때 수동 드로잉 Fallback 처리용으로 유지
      console.warn("필터 이미지(/filter.png)를 찾을 수 없습니다. 벡터 경고 오버레이 Fallback이 대신 가동됩니다.");
    };
  }, []);

  // ----------------------------------------------------
  // 2. MediaPipe PoseLandmarker 비동기 로드 및 초기화
  // ----------------------------------------------------
  const initPoseLandmarker = useCallback(async (): Promise<PoseLandmarker> => {
    if (poseLandmarkerRef.current) return poseLandmarkerRef.current;

    setIsModelLoading(true);
    setError(null);

    try {
      // SSR 방지 동적 임포트
      const { FilesetResolver, PoseLandmarker } = await import("@mediapipe/tasks-vision");
      const vision = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_URL);
      const landmarker = await PoseLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: POSE_MODEL_URL,
          delegate: "GPU",
        },
        runningMode: "VIDEO",
        numPoses: 1,
      });

      poseLandmarkerRef.current = landmarker;
      return landmarker;
    } catch (err) {
      console.error("MediaPipe PoseLandmarker 로드 실패:", err);
      throw new Error("AI 분석 모델 초기화에 실패했습니다. 네트워크 연결을 확인하세요.");
    } finally {
      setIsModelLoading(false);
    }
  }, []);

  // ----------------------------------------------------
  // 3. 실시간 프레임 분석 가이드 및 랜드마크 추출 루프
  // ----------------------------------------------------
  const startDetectionLoop = useCallback((landmarker: PoseLandmarker) => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let lastVideoTime = -1;
    let lastStateUpdate = 0;

    const renderLoop = () => {
      if (video.paused || video.ended) {
        animationFrameId.current = requestAnimationFrame(renderLoop);
        return;
      }

      // 비디오 해상도 정밀 동기화
      if (video.videoWidth > 0 && (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight)) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
      }

      const timestamp = performance.now();
      if (video.currentTime !== lastVideoTime) {
        lastVideoTime = video.currentTime;

        try {
          const result = landmarker.detectForVideo(video, timestamp);
          const currentLandmarks: Landmark[] | null = result.landmarks.length > 0 ? result.landmarks[0] : null;

          // 랜드마크 수학 연산 (특징값 추출 → 흔들림 완화 → 기준 대비 거북목 판정)
          const features = currentLandmarks ? extractFeatures(currentLandmarks) : null;
          smoothedRef.current = features ? smoothFeatures(smoothedRef.current, features) : null;
          const analysis = smoothedRef.current
            ? scorePosture(smoothedRef.current, baselineRef.current ?? DEFAULT_BASELINE)
            : null;

          // 기준 자세 측정 중이면 원시 특징값을 모았다가 중앙값으로 기준을 확정
          const calibration = calibrationRef.current;
          if (calibration) {
            if (features) calibration.samples.push(features);
            const elapsed = timestamp - calibration.startedAt;
            if (elapsed >= CALIBRATION_DURATION_MS) {
              calibrationRef.current = null;
              setIsCalibrating(false);
              if (calibration.samples.length < CALIBRATION_MIN_SAMPLES) {
                setError("기준 자세를 인식하지 못했어요. 양쪽 귀와 어깨가 화면에 보이도록 앉은 뒤 다시 시도해 주세요.");
              } else {
                const measured: PostureBaseline = {
                  normalizedEarShoulderY: median(calibration.samples.map((f) => f.normalizedEarShoulderY)),
                  zDepthOffset: median(calibration.samples.map((f) => f.zDepthOffset)),
                  shoulderBalance: median(calibration.samples.map((f) => f.shoulderBalance)),
                };
                // 귀가 어깨보다 거의 높지 않게 측정되면 기준으로 쓰기에 부정확
                if (measured.normalizedEarShoulderY <= 0.05) {
                  setError("귀와 어깨 높이를 제대로 측정하지 못했어요. 카메라 각도를 조금 조정한 뒤 다시 시도해 주세요.");
                } else {
                  saveBaseline(measured);
                }
              }
            }
          }

          // 캔버스 위에 골격 뼈대 및 어깨 수평선, 슬라우칭 필터 실시간 렌더링 (매 프레임)
          if (currentLandmarks && analysis) {
            drawLandmarksAndFilter(ctx, canvas.width, canvas.height, currentLandmarks, analysis.metrics, filterImageRef.current, mirrored);
          } else {
            // 사람이 감지되지 않는 경우 화면 청소
            ctx.clearRect(0, 0, canvas.width, canvas.height);
          }

          // React 상태는 일정 간격으로만 갱신
          if (timestamp - lastStateUpdate >= STATE_UPDATE_INTERVAL_MS) {
            lastStateUpdate = timestamp;
            setLandmarks(currentLandmarks);
            setMetrics(analysis?.metrics ?? null);
            setIsSlouching(analysis?.isSlouching ?? false);
            if (calibrationRef.current) {
              setCalibrationProgress(Math.min(1, (timestamp - calibrationRef.current.startedAt) / CALIBRATION_DURATION_MS));
            }
          }
        } catch (err) {
          console.error("분석 중 실시간 프레임 에러:", err);
        }
      }

      animationFrameId.current = requestAnimationFrame(renderLoop);
    };

    animationFrameId.current = requestAnimationFrame(renderLoop);
  }, [mirrored]);

  // ----------------------------------------------------
  // 4. 웹캠 장치 비활성화 및 리소스 클린업 (카메라 오프)
  // ----------------------------------------------------
  const stopDetection = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setStream(null);

    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }

    if (animationFrameId.current) {
      cancelAnimationFrame(animationFrameId.current);
      animationFrameId.current = null;
    }

    if (canvasRef.current) {
      const ctx = canvasRef.current.getContext("2d");
      ctx?.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
    }

    setIsDetecting(false);
    setLandmarks(null);
    setMetrics(null);
    setIsSlouching(false);
    smoothedRef.current = null;
    calibrationRef.current = null;
    setIsCalibrating(false);
  }, []);

  // ----------------------------------------------------
  // 5. 웹캠 장치 활성화 (카메라 온)
  // ----------------------------------------------------
  const startDetection = useCallback(async () => {
    if (streamRef.current || isStartingRef.current) return;
    isStartingRef.current = true;
    setError(null);

    try {
      const landmarker = await initPoseLandmarker();

      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 1280 },
          height: { ideal: 720 },
          facingMode: "user",
        },
        audio: false,
      });

      streamRef.current = stream;

      const video = videoRef.current;
      if (!video) {
        stopDetection();
        return;
      }
      video.srcObject = stream;
      video.setAttribute("playsinline", "true");
      await video.play();
      setStream(stream);
      setIsDetecting(true);
      startDetectionLoop(landmarker);
    } catch (err) {
      console.error("웹캠 모니터링 시동 오류:", err);
      setError(describeStartError(err));
      stopDetection();
    } finally {
      isStartingRef.current = false;
    }
  }, [initPoseLandmarker, startDetectionLoop, stopDetection]);

  const toggleDetection = useCallback(() => {
    if (isStartingRef.current) return;
    if (streamRef.current) {
      stopDetection();
    } else {
      void startDetection();
    }
  }, [startDetection, stopDetection]);

  // ----------------------------------------------------
  // 6. 기준 자세 측정 (카메라 켜진 상태에서 바르게 앉아 3초간 측정)
  // ----------------------------------------------------
  const calibrate = useCallback(() => {
    if (!streamRef.current || calibrationRef.current) return;
    setError(null);
    calibrationRef.current = { startedAt: performance.now(), samples: [] };
    setCalibrationProgress(0);
    setIsCalibrating(true);
  }, []);

  const clearCalibration = useCallback(() => saveBaseline(null), []);

  // ----------------------------------------------------
  // 6-1. 스냅샷 캡처: 화면에 보이는 그대로(거울 모드 포함) 영상과 필터를 합성
  // ----------------------------------------------------
  const captureSnapshot = useCallback((): string | null => {
    const video = videoRef.current;
    const overlay = canvasRef.current;
    if (!video || !overlay || !streamRef.current || video.videoWidth === 0) return null;

    const width = SNAPSHOT_WIDTH;
    const height = Math.round((video.videoHeight * width) / video.videoWidth);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    if (mirrored) {
      ctx.translate(width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, width, height);
    ctx.drawImage(overlay, 0, 0, width, height);
    return canvas.toDataURL("image/jpeg", SNAPSHOT_JPEG_QUALITY);
  }, [mirrored]);

  // ----------------------------------------------------
  // 7. 언마운트 시 카메라 정지 및 MediaPipe 모델 메모리 해제
  // ----------------------------------------------------
  useEffect(() => {
    return () => {
      stopDetection();
      if (poseLandmarkerRef.current) {
        try {
          poseLandmarkerRef.current.close();
        } catch (e) {
          console.error("MediaPipe 모델 소멸 실패:", e);
        }
        poseLandmarkerRef.current = null;
      }
    };
  }, [stopDetection]);

  return {
    videoRef,
    canvasRef,
    stream,
    landmarks,
    metrics,
    isModelLoading,
    isDetecting,
    isSlouching,
    error,
    startDetection,
    stopDetection,
    toggleDetection,
    isCalibrated: baseline !== null,
    isCalibrating,
    calibrationProgress,
    calibrate,
    clearCalibration,
    captureSnapshot,
  };
}
