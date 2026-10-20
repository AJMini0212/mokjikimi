import { addDoc, collection, deleteDoc, doc, onSnapshot, query, serverTimestamp, where } from "firebase/firestore";
import { getDb } from "@/lib/firebase";

// ----------------------------------------------------
// WebRTC 시그널링 (Firestore 를 우편함처럼 사용)
//   rooms/{roomId}/signals/{id} = { from, to, connId, type, payload }
//   받는 쪽은 처리 후 문서를 삭제합니다. 영상 자체는 브라우저끼리 직접(P2P) 주고받습니다.
// ----------------------------------------------------
export type SignalType = "offer" | "answer" | "candidate";

export interface Signal {
  id: string;
  from: string;
  to: string;
  fromSession: string; // 보낸 쪽의 rtcSession
  toSession: string; // 받는 쪽 rtcSession. 내 현재 접속이 아니면(이전 접속에 보낸 신호) 무시
  connId: string; // 연결(RTCPeerConnection) 1개마다 새로 만드는 ID. 이전 연결의 신호를 걸러냄
  type: SignalType;
  payload: string; // JSON 문자열 (SDP 또는 ICE candidate)
}

export const SIGNAL_MAX_PAYLOAD_LENGTH = 20_000;

const signalsCol = (roomId: string) => collection(getDb(), "rooms", roomId, "signals");

export async function sendSignal(roomId: string, signal: Omit<Signal, "id">) {
  await addDoc(signalsCol(roomId), { ...signal, createdAt: serverTimestamp() });
}

export async function deleteSignal(roomId: string, id: string) {
  await deleteDoc(doc(signalsCol(roomId), id));
}

export function subscribeSignals(roomId: string, uid: string, onSignal: (signal: Signal) => void) {
  return onSnapshot(
    query(signalsCol(roomId), where("to", "==", uid)),
    (snap) => {
      // 문서 ID 순서는 무작위이므로 보낸 시각 순으로 정렬 (같으면 offer → answer → candidate)
      const order: Record<SignalType, number> = { offer: 0, answer: 1, candidate: 2 };
      snap
        .docChanges()
        .filter((change) => change.type === "added")
        .map((change) => {
          const data = change.doc.data({ serverTimestamps: "estimate" });
          return { signal: { id: change.doc.id, ...data } as Signal, at: data.createdAt?.toMillis?.() ?? 0 };
        })
        .sort((a, b) => a.at - b.at || order[a.signal.type] - order[b.signal.type])
        .forEach(({ signal }) => onSignal(signal));
    },
    (err) => console.error("영상 연결 신호 구독 실패:", err)
  );
}

// ----------------------------------------------------
// ICE 서버 (STUN + TURN). TURN 임시 계정은 /api/turn 에서 발급받습니다.
// 임시 계정은 24시간 유효하므로 12시간마다 새로 받습니다.
// ----------------------------------------------------
const FALLBACK_ICE_SERVERS: RTCIceServer[] = [{ urls: ["stun:stun.cloudflare.com:3478", "stun:stun.l.google.com:19302"] }];
const ICE_REFRESH_MS = 12 * 60 * 60 * 1000;
let iceCache: { servers: RTCIceServer[]; fetchedAt: number } | null = null;

export async function fetchIceServers(): Promise<RTCIceServer[]> {
  if (iceCache && Date.now() - iceCache.fetchedAt < ICE_REFRESH_MS) return iceCache.servers;
  try {
    const res = await fetch("/api/turn", { cache: "no-store" });
    if (!res.ok) throw new Error(`ICE 서버 응답 ${res.status}`);
    const data = (await res.json()) as { iceServers: RTCIceServer[]; relay: boolean };
    if (!data.relay) console.warn("TURN 서버가 설정되지 않아 직접(P2P) 연결만 시도합니다. 다른 네트워크끼리는 연결되지 않을 수 있습니다.");
    iceCache = { servers: data.iceServers, fetchedAt: Date.now() };
    return data.iceServers;
  } catch (err) {
    console.error("ICE 서버를 받아오지 못했습니다:", err);
    return FALLBACK_ICE_SERVERS;
  }
}

// ----------------------------------------------------
// 전송 화질
//   메시 방식은 상대 수만큼 영상을 따로 올리므로, 상대가 적을수록 1명당 화질을 높게 줍니다.
//   (원본 카메라 1280×720 기준, 업로드 총량은 약 0.9~1.8Mbps 안쪽)
//   공부방 캠은 움직임이 적어 프레임보다 해상도가 중요 → 12fps 로 낮추고 그만큼 선명하게
// ----------------------------------------------------
export function videoSendLimits(peerCount: number): RTCRtpEncodingParameters {
  const maxFramerate = 12;
  if (peerCount <= 1) return { maxBitrate: 900_000, scaleResolutionDownBy: 1, maxFramerate }; // 720p
  if (peerCount === 2) return { maxBitrate: 650_000, scaleResolutionDownBy: 1.25, maxFramerate }; // 576p
  if (peerCount === 3) return { maxBitrate: 500_000, scaleResolutionDownBy: 1.5, maxFramerate }; // 480p
  return { maxBitrate: 350_000, scaleResolutionDownBy: 2, maxFramerate }; // 360p
}

// VP9 를 우선 사용 (같은 용량에서 VP8 보다 선명). 지원하지 않는 브라우저는 기존 순서 그대로
export function preferVp9(transceiver: RTCRtpTransceiver) {
  try {
    const codecs = RTCRtpReceiver.getCapabilities?.("video")?.codecs;
    if (!codecs || typeof transceiver.setCodecPreferences !== "function") return;
    const isVp9 = (c: { mimeType: string }) => c.mimeType.toLowerCase() === "video/vp9";
    if (!codecs.some(isVp9)) return;
    transceiver.setCodecPreferences([...codecs.filter(isVp9), ...codecs.filter((c) => !isVp9(c))]);
  } catch {
    // 코덱 지정이 안 되는 환경이면 브라우저 기본값 사용
  }
}
