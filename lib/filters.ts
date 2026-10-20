// ----------------------------------------------------
// 얼굴 필터 (Canvas 2D 로 그림, 이미지 파일 없음)
// 내 화면·다른 참가자 화면·스냅샷 모두 같은 함수로 그립니다.
// 좌표는 MediaPipe 정규화 좌표(0~1)로 받아 캔버스 크기에 맞춰 변환합니다.
// ----------------------------------------------------

export type FilterId = "radar" | "turtle" | "giraffe" | "sleepy" | "grandpa" | "snail" | "none";
export type FilterMode = "slouch" | "always"; // 거북목일 때만 / 항상

export interface FilterInfo {
  id: FilterId;
  name: string;
  icon: string; // 고르기 버튼에 보이는 이모지
}

export const FILTERS: FilterInfo[] = [
  { id: "turtle", name: "거북이 가면", icon: "🐢" },
  { id: "giraffe", name: "기린 응원단", icon: "🦒" },
  { id: "snail", name: "느림보 달팽이", icon: "🐌" },
  { id: "sleepy", name: "꾸벅꾸벅", icon: "😴" },
  { id: "grandpa", name: "할아버지", icon: "👴" },
  { id: "radar", name: "경고 레이더", icon: "🎯" },
  { id: "none", name: "필터 없음", icon: "🚫" },
];

export const DEFAULT_FILTER: FilterId = "turtle";
export const isFilterId = (value: unknown): value is FilterId => FILTERS.some((f) => f.id === value);

type Point = { x: number; y: number };

// 필터 위치 기준점 (정규화 좌표)
export interface FaceAnchor {
  nose: Point;
  leftEar: Point;
  rightEar: Point;
}

const EMOJI_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
const TEXT_FONT = '"Pretendard","Malgun Gothic","Apple SD Gothic Neo",sans-serif';

function emoji(ctx: CanvasRenderingContext2D, char: string, x: number, y: number, size: number) {
  ctx.font = `${size}px ${EMOJI_FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(char, x, y);
}

// 말풍선 (둥근 사각형 + 글자). 회전하지 않고 화면 기준으로 그림
function bubble(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, fontSize: number, fill: string, color: string) {
  ctx.font = `800 ${fontSize}px ${TEXT_FONT}`;
  const w = ctx.measureText(text).width + fontSize * 1.2;
  const h = fontSize * 1.9;
  ctx.fillStyle = fill;
  ctx.strokeStyle = "rgba(48, 82, 58, 0.25)";
  ctx.lineWidth = Math.max(1, fontSize * 0.08);
  ctx.beginPath();
  ctx.roundRect(x - w / 2, y - h / 2, w, h, h / 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x, y + fontSize * 0.04);
}

interface BubbleSpec {
  text: string;
  fill?: string;
  color?: string;
}

// 원점 = 코, 단위 s = 양 귀 사이 거리(px), 위쪽이 -y (머리 기울기에 맞춰 회전된 좌표계)
interface Painter {
  draw: (ctx: CanvasRenderingContext2D, s: number, t: number) => void;
  bubble?: BubbleSpec;
}

const painters: Record<Exclude<FilterId, "none">, Painter> = {
  // 얼굴을 덮는 거북이
  turtle: {
    draw(ctx, s, t) {
      emoji(ctx, "🐢", 0, -s * 0.15 + Math.sin(t / 260) * s * 0.04, s * 2.0);
    },
    bubble: { text: "엉금엉금… 목이 나왔어요!" },
  },
  // 머리 옆에서 목을 쭉 빼고 응원하는 기린
  giraffe: {
    draw(ctx, s, t) {
      ctx.save();
      ctx.translate(s * 0.95, -s * 0.55);
      ctx.rotate(Math.sin(t / 400) * 0.12);
      emoji(ctx, "🦒", 0, 0, s * 1.4);
      ctx.restore();
    },
    bubble: { text: "목을 쭉~ 펴요!" },
  },
  // 머리 위를 기어가는 달팽이
  snail: {
    draw(ctx, s, t) {
      emoji(ctx, "🐌", Math.sin(t / 900) * s * 0.4, -s * 1.05, s * 0.85);
    },
    bubble: { text: "느릿느릿… 자세도 느슨~" },
  },
  // 졸린 얼굴 + 떠오르는 Zzz
  sleepy: {
    draw(ctx, s, t) {
      emoji(ctx, "😴", 0, -s * 0.15, s * 1.75);
      ctx.fillStyle = "#4f6b43";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (let i = 0; i < 3; i++) {
        const phase = (t / 1400 + i / 3) % 1;
        ctx.globalAlpha = 1 - phase;
        ctx.font = `900 ${s * (0.28 + i * 0.1)}px ${TEXT_FONT}`;
        ctx.fillText("Z", s * (0.75 + phase * 0.5), -s * (0.75 + phase * 0.7));
      }
      ctx.globalAlpha = 1;
    },
  },
  // 할아버지 얼굴
  grandpa: {
    draw(ctx, s) {
      emoji(ctx, "👴", 0, -s * 0.15, s * 1.8);
    },
    bubble: { text: "아이고 목이야…" },
  },
  // 경고 홀로그램 링 (기존 기본 필터)
  radar: {
    draw(ctx, s, t) {
      const cy = -s * 0.2;
      const pulse = 1 + Math.sin(t / 250) * 0.04;
      ctx.beginPath();
      ctx.arc(0, cy, s * 1.15 * pulse, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(239, 110, 110, 0.45)";
      ctx.lineWidth = Math.max(3, s * 0.06);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, cy, s * 1.4, 0, Math.PI * 2);
      ctx.strokeStyle = "#ef4444";
      ctx.lineWidth = Math.max(1.5, s * 0.025);
      ctx.setLineDash([s * 0.12, s * 0.09]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = "rgba(239, 68, 68, 0.6)";
      ctx.beginPath();
      ctx.moveTo(-s * 1.65, cy);
      ctx.lineTo(s * 1.65, cy);
      ctx.moveTo(0, cy - s * 1.65);
      ctx.lineTo(0, cy + s * 1.65);
      ctx.stroke();
    },
    bubble: { text: "거북목 감지! 어깨를 펴세요", fill: "rgba(239, 68, 68, 0.95)", color: "#ffffff" },
  },
};

// ----------------------------------------------------
// 필터 그리기
//   mirrored: 캔버스를 CSS 로 좌우 반전해 보여주는 경우(내 화면) true → 글자·이모지가 뒤집혀 보이지 않게 보정
// ----------------------------------------------------
export function drawFilter(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  face: FaceAnchor,
  filterId: FilterId,
  { mirrored, time }: { mirrored: boolean; time: number }
) {
  if (filterId === "none") return;
  const painter = painters[filterId];
  const nose = { x: face.nose.x * width, y: face.nose.y * height };
  // 원본 영상 기준으로 오른쪽 귀 → 왼쪽 귀 방향이 얼굴의 가로축
  const dx = (face.leftEar.x - face.rightEar.x) * width;
  const dy = (face.leftEar.y - face.rightEar.y) * height;
  const s = Math.hypot(dx, dy);
  if (s < 8) return; // 얼굴이 너무 작으면 생략

  ctx.save();
  ctx.translate(nose.x, nose.y);
  ctx.rotate(Math.atan2(dy, dx));
  if (mirrored) ctx.scale(-1, 1);
  painter.draw(ctx, s, time);
  ctx.restore();

  if (!painter.bubble) return;
  // 말풍선: 머리 위에 자리가 없으면(얼굴이 화면 위쪽에 붙은 경우) 턱 아래로
  const fontSize = Math.max(12, Math.min(s * 0.24, width * 0.035));
  const halfH = fontSize;
  const above = nose.y - s * 1.55;
  // 아래쪽 15% 는 타일의 이름표 자리이므로 피함
  const y = above - halfH >= 4 ? above : Math.min(nose.y + s * 1.1, height * 0.85 - halfH);
  ctx.font = `800 ${fontSize}px ${TEXT_FONT}`;
  const halfW = (ctx.measureText(painter.bubble.text).width + fontSize * 1.2) / 2;
  const x = Math.min(Math.max(nose.x, halfW + 4), width - halfW - 4);
  ctx.save();
  ctx.translate(x, y);
  if (mirrored) ctx.scale(-1, 1);
  bubble(ctx, painter.bubble.text, 0, 0, fontSize, painter.bubble.fill ?? "#fffefa", painter.bubble.color ?? "#30523a");
  ctx.restore();
}

// ----------------------------------------------------
// P2P 데이터 채널로 보내는 얼굴 정보 (약 10회/초)
// ----------------------------------------------------
export interface FaceFrame {
  filterId: FilterId;
  active: boolean; // 지금 필터를 보여줘야 하는지 (항상 모드이거나 거북목 상태)
  face: FaceAnchor;
}

const r3 = (n: number) => Math.round(n * 1000) / 1000;

export function encodeFaceFrame({ filterId, active, face }: FaceFrame): string {
  return JSON.stringify({ f: filterId, a: active ? 1 : 0, p: [face.nose, face.leftEar, face.rightEar].flatMap((p) => [r3(p.x), r3(p.y)]) });
}

export function decodeFaceFrame(raw: string): FaceFrame | null {
  try {
    const data = JSON.parse(raw) as { f: unknown; a: unknown; p: unknown };
    if (!isFilterId(data.f) || !Array.isArray(data.p) || data.p.length !== 6 || !data.p.every((n) => typeof n === "number")) return null;
    const [nx, ny, lx, ly, rx, ry] = data.p as number[];
    return { filterId: data.f, active: data.a === 1, face: { nose: { x: nx, y: ny }, leftEar: { x: lx, y: ly }, rightEar: { x: rx, y: ry } } };
  } catch {
    return null;
  }
}
