"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Member } from "@/lib/room";
import { decodeFaceFrame, type FaceFrame } from "@/lib/filters";
import { deleteSignal, fetchIceServers, preferVp9, sendSignal, subscribeSignals, videoSendLimits, type Signal, type SignalType } from "@/lib/rtc";

export type PeerState = "connecting" | "connected" | "failed";

interface Peer {
  remoteUid: string;
  remoteSession: string;
  connId: string;
  pc: RTCPeerConnection;
  isOfferer: boolean;
  pendingCandidates: RTCIceCandidateInit[]; // 상대 SDP 를 받기 전에 도착한 ICE 후보
  channel: RTCDataChannel | null; // 얼굴 위치(필터) 전송용 데이터 채널
}

// 연결 실패 시 다시 시도하기까지 대기 시간 (offer 를 보내는 쪽만 재시도)
const RECONNECT_DELAY_MS = 3000;
// 이 시간 안에 연결되지 않으면 처음부터 다시 연결 (상대가 응답을 못 보낸 경우 등)
const CONNECT_TIMEOUT_MS = 15_000;
// 이 횟수만큼 연결을 시도해도 안 되면 화면에 '연결 실패'로 표시 (재시도는 계속)
const FAILED_AFTER_ATTEMPTS = 2;
// 이 시간 넘게 얼굴 정보가 안 오면 필터를 지움 (상대가 카메라를 끄거나 탭을 숨긴 경우)
const FACE_STALE_MS = 700;

// 전송 화질 상한 적용 + 회선이 좁으면 프레임을 먼저 줄이고 해상도는 유지
function limitSendQuality(sender: RTCRtpSender, peerCount: number) {
  try {
    const params = sender.getParameters() as RTCRtpSendParameters & { degradationPreference?: string };
    if (!params.encodings || params.encodings.length === 0) return;
    Object.assign(params.encodings[0], videoSendLimits(peerCount));
    params.degradationPreference = "maintain-resolution";
    sender.setParameters(params).catch(() => {});
  } catch {
    // 협상 전이라 아직 설정할 수 없는 경우 무시 (협상 후 다시 호출됨)
  }
}

// ----------------------------------------------------
// 연결 진단 정보 (타일의 "연결 정보" 표시용)
// ----------------------------------------------------
export interface PeerStats {
  recv: { width: number; height: number; fps: number; kbps: number; codec: string } | null; // 상대 → 나
  send: { width: number; height: number; fps: number; kbps: number; limitedBy: string } | null; // 나 → 상대
  route: { relay: boolean; protocol: string; rttMs: number | null } | null;
}

type Stat = { type: string; id: string; [key: string]: unknown };
const num = (v: unknown) => (typeof v === "number" ? v : 0);
const str = (v: unknown) => (typeof v === "string" ? v : "");
const LIMIT_REASON: Record<string, string> = { none: "없음", bandwidth: "회선 대역폭", cpu: "기기 성능", other: "기타" };

// 연결 안의 영상/음성 트랜시버 찾기 (offer 를 받은 쪽도 같은 순서로 생기지만 종류로 찾는 것이 안전)
const transceiverOf = (pc: RTCPeerConnection, kind: "video" | "audio") =>
  pc.getTransceivers().find((t) => t.receiver.track.kind === kind);

// ----------------------------------------------------
// 참가자끼리 1:1 로 모두 연결하는 메시(mesh) 영상 공유
//   - uid 가 작은 쪽이 offer 를 보냄 (양쪽이 동시에 보내는 충돌 방지)
//   - 연결마다 영상·음성 트랜시버를 미리 열어 두고, 카메라·마이크를 켜고 끌 때는 트랙만 교체 (재협상 불필요)
//   - 소규모(약 6명 이하) 스터디룸 기준. 인원이 많으면 업로드 대역폭이 부족해질 수 있음
// ----------------------------------------------------
export function useMeshVideo(roomId: string, uid: string | null, rtcSession: string, members: Member[], localTrack: MediaStreamTrack | null, isJoined: boolean, micTrack: MediaStreamTrack | null = null) {
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [remoteAudio, setRemoteAudio] = useState<Record<string, MediaStream>>({});
  const micTrackRef = useRef(micTrack);
  const [peerStates, setPeerStates] = useState<Record<string, PeerState>>({});
  const peersRef = useRef(new Map<string, Peer>());
  const earlyCandidatesRef = useRef(new Map<string, RTCIceCandidateInit[]>()); // connId → 후보 (offer 보다 먼저 온 경우)
  const localTrackRef = useRef(localTrack);
  const queueRef = useRef<Promise<void>>(Promise.resolve()); // 신호를 도착 순서대로 하나씩 처리
  const attemptsRef = useRef(new Map<string, number>()); // 상대별 연속 연결 시도 횟수
  // 상대별 최신 얼굴 정보 (초당 약 10회 갱신 → 리렌더 없이 ref 로 보관, 타일 캔버스가 직접 읽음)
  const remoteFacesRef = useRef(new Map<string, { frame: FaceFrame; at: number }>());
  const statsPrevRef = useRef(new Map<string, { at: number; recvBytes: number; sendBytes: number }>()); // 전송률 계산용 이전 값

  // STUN/TURN 서버 정보를 받은 뒤에 연결 시작 (TURN 이 있어야 다른 네트워크끼리 연결 가능)
  const [iceServers, setIceServers] = useState<RTCIceServer[] | null>(null);
  const iceServersRef = useRef<RTCIceServer[]>([]);
  useEffect(() => {
    let cancelled = false;
    fetchIceServers().then((servers) => {
      if (cancelled) return;
      iceServersRef.current = servers;
      setIceServers(servers);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  const isReady = isJoined && iceServers !== null;

  const send = useCallback((peer: Peer, type: SignalType, payload: unknown) => {
    if (!uid) return;
    return sendSignal(roomId, {
      from: uid,
      to: peer.remoteUid,
      fromSession: rtcSession,
      toSession: peer.remoteSession,
      connId: peer.connId,
      type,
      payload: JSON.stringify(payload),
    }).catch((err) => {
      console.error("영상 연결 신호 전송 실패:", err);
      throw err;
    });
  }, [roomId, uid, rtcSession]);

  const setPeerState = (remoteUid: string, state: PeerState | null) =>
    setPeerStates((prev) => {
      const next = { ...prev };
      if (state) next[remoteUid] = state;
      else delete next[remoteUid];
      return next;
    });

  const closePeer = useCallback((remoteUid: string) => {
    const peer = peersRef.current.get(remoteUid);
    if (!peer) return;
    peersRef.current.delete(remoteUid);
    peer.pc.onicecandidate = null;
    peer.pc.ontrack = null;
    peer.pc.onconnectionstatechange = null;
    peer.pc.ondatachannel = null;
    peer.channel?.close();
    peer.pc.close();
    remoteFacesRef.current.delete(remoteUid);
    const without = (prev: Record<string, MediaStream>) => {
      const next = { ...prev };
      delete next[remoteUid];
      return next;
    };
    setRemoteStreams(without);
    setRemoteAudio(without);
    setPeerState(remoteUid, null);
  }, []);

  const flushCandidates = async (peer: Peer) => {
    const early = earlyCandidatesRef.current.get(peer.connId) ?? [];
    earlyCandidatesRef.current.delete(peer.connId);
    const candidates = [...peer.pendingCandidates, ...early];
    peer.pendingCandidates = [];
    for (const candidate of candidates) await peer.pc.addIceCandidate(candidate).catch(() => {});
  };

  const attachChannel = (peer: Peer, channel: RTCDataChannel) => {
    peer.channel = channel;
    channel.onmessage = (e) => {
      if (typeof e.data !== "string") return;
      const frame = decodeFaceFrame(e.data);
      if (frame) remoteFacesRef.current.set(peer.remoteUid, { frame, at: performance.now() });
    };
  };

  // startOffer 는 createPeer 의 재연결에서도 쓰이므로 ref 로 최신 함수를 참조
  const startOfferRef = useRef<(remoteUid: string, remoteSession: string) => void>(() => {});

  const createPeer = useCallback((remoteUid: string, remoteSession: string, connId: string, isOfferer: boolean): Peer => {
    closePeer(remoteUid);
    const pc = new RTCPeerConnection({ iceServers: iceServersRef.current });
    const peer: Peer = { remoteUid, remoteSession, connId, pc, isOfferer, pendingCandidates: [], channel: null };
    peersRef.current.set(remoteUid, peer);
    const attempts = (attemptsRef.current.get(remoteUid) ?? 0) + 1;
    attemptsRef.current.set(remoteUid, attempts);
    const hasFailedBefore = attempts > FAILED_AFTER_ATTEMPTS;
    setPeerState(remoteUid, hasFailedBefore ? "failed" : "connecting");

    pc.onicecandidate = (e) => {
      if (e.candidate) send(peer, "candidate", e.candidate.toJSON())?.catch(() => {});
    };
    // offer 를 받은 쪽은 상대가 연 데이터 채널을 받음
    pc.ondatachannel = (e) => attachChannel(peer, e.channel);
    pc.ontrack = (e) => {
      const stream = new MediaStream([e.track]);
      if (e.track.kind === "audio") setRemoteAudio((prev) => ({ ...prev, [remoteUid]: stream }));
      else setRemoteStreams((prev) => ({ ...prev, [remoteUid]: stream }));
    };
    pc.onconnectionstatechange = () => {
      if (peersRef.current.get(remoteUid) !== peer) return;
      const state = pc.connectionState;
      if (state === "connected") {
        attemptsRef.current.delete(remoteUid);
        setPeerState(remoteUid, "connected");
      }
      else if (state === "failed") {
        setPeerState(remoteUid, "failed");
        if (isOfferer) {
          setTimeout(() => {
            if (peersRef.current.get(remoteUid) === peer) startOfferRef.current(remoteUid, remoteSession);
          }, RECONNECT_DELAY_MS);
        }
      } else if (state === "connecting" || state === "disconnected") setPeerState(remoteUid, hasFailedBefore ? "failed" : "connecting");
    };
    return peer;
  }, [closePeer, send]);

  const startOffer = useCallback((remoteUid: string, remoteSession: string) => {
    const peer = createPeer(remoteUid, remoteSession, crypto.randomUUID(), true);
    const transceiver = peer.pc.addTransceiver("video", { direction: "sendrecv" });
    preferVp9(transceiver);
    const audioTransceiver = peer.pc.addTransceiver("audio", { direction: "sendrecv" });
    // 얼굴 위치는 최신 값만 의미 있으므로 순서 보장·재전송 없이 전송
    attachChannel(peer, peer.pc.createDataChannel("face", { ordered: false, maxRetransmits: 0 }));
    setTimeout(() => {
      if (peersRef.current.get(remoteUid) === peer && peer.pc.connectionState !== "connected") {
        startOfferRef.current(remoteUid, remoteSession);
      }
    }, CONNECT_TIMEOUT_MS);
    (async () => {
      await transceiver.sender.replaceTrack(localTrackRef.current);
      await audioTransceiver.sender.replaceTrack(micTrackRef.current);
      await peer.pc.setLocalDescription(await peer.pc.createOffer());
      await send(peer, "offer", peer.pc.localDescription);
    })().catch((err) => {
      // offer 를 못 보냈으면 연결을 정리 → 다음 참가자 목록 갱신(heartbeat) 때 다시 시도
      console.error("영상 연결 시작 실패:", err);
      if (peersRef.current.get(remoteUid) === peer) closePeer(remoteUid);
    });
  }, [createPeer, send, closePeer]);

  useEffect(() => {
    startOfferRef.current = startOffer;
  }, [startOffer]);

  // 받은 신호 처리
  const handleSignal = useCallback(async (signal: Signal) => {
    if (signal.toSession !== rtcSession) return; // 내 이전 접속으로 보낸 신호
    const payload = JSON.parse(signal.payload);
    const current = peersRef.current.get(signal.from);

    if (signal.type === "offer") {
      // offer 는 항상 새 연결: 기존 연결을 정리하고 응답
      const peer = createPeer(signal.from, signal.fromSession, signal.connId, false);
      await peer.pc.setRemoteDescription(payload);
      const transceiver = transceiverOf(peer.pc, "video");
      if (transceiver) {
        transceiver.direction = "sendrecv";
        preferVp9(transceiver);
        await transceiver.sender.replaceTrack(localTrackRef.current);
      }
      const audioTransceiver = transceiverOf(peer.pc, "audio");
      if (audioTransceiver) {
        audioTransceiver.direction = "sendrecv";
        await audioTransceiver.sender.replaceTrack(micTrackRef.current);
      }
      await peer.pc.setLocalDescription(await peer.pc.createAnswer());
      await send(peer, "answer", peer.pc.localDescription);
      await flushCandidates(peer);
      if (transceiver) limitSendQuality(transceiver.sender, peersRef.current.size);
      return;
    }

    if (signal.type === "answer") {
      if (!current || current.connId !== signal.connId || current.pc.signalingState !== "have-local-offer") return;
      await current.pc.setRemoteDescription(payload);
      await flushCandidates(current);
      const sender = transceiverOf(current.pc, "video")?.sender;
      if (sender) limitSendQuality(sender, peersRef.current.size);
      return;
    }

    // ICE 후보
    if (!current || current.connId !== signal.connId) {
      const list = earlyCandidatesRef.current.get(signal.connId) ?? [];
      list.push(payload);
      earlyCandidatesRef.current.set(signal.connId, list);
      return;
    }
    if (current.pc.remoteDescription) await current.pc.addIceCandidate(payload).catch(() => {});
    else current.pendingCandidates.push(payload);
  }, [rtcSession, createPeer, send]);

  // 1. 신호 구독 (처리 후 삭제). 내 참가자 문서가 저장된 뒤에만 연결 (보안 규칙상 참가자만 신호 전송 가능)
  useEffect(() => {
    if (!uid || !isReady) return;
    const peers = peersRef.current;
    const unsubscribe = subscribeSignals(roomId, uid, (signal) => {
      queueRef.current = queueRef.current
        .then(() => handleSignal(signal))
        .catch((err) => console.error("영상 연결 신호 처리 실패:", err))
        .finally(() => {
          deleteSignal(roomId, signal.id).catch(() => {});
        });
    });
    return () => {
      unsubscribe();
      [...peers.keys()].forEach(closePeer);
    };
  }, [roomId, uid, isReady, handleSignal, closePeer]);

  // 2. 참가자 목록에 맞춰 연결 생성/정리
  useEffect(() => {
    if (!uid || !isReady) return;
    const others = new Map(members.filter((m) => m.uid !== uid && m.rtcSession).map((m) => [m.uid, m]));

    // 나간 참가자, 새로고침으로 접속이 바뀐 참가자의 연결 정리
    for (const [remoteUid, peer] of peersRef.current) {
      const member = others.get(remoteUid);
      if (!member || member.rtcSession !== peer.remoteSession) {
        closePeer(remoteUid);
        attemptsRef.current.delete(remoteUid);
      }
    }
    // uid 가 작은 쪽이 먼저 연결 요청
    for (const [remoteUid, member] of others) {
      if (uid < remoteUid && !peersRef.current.has(remoteUid)) startOffer(remoteUid, member.rtcSession!);
    }
  }, [uid, isReady, members, closePeer, startOffer]);

  // 3. 카메라를 켜고 끌 때 모든 연결의 영상 트랙 교체
  useEffect(() => {
    localTrackRef.current = localTrack;
    for (const peer of peersRef.current.values()) {
      const sender = transceiverOf(peer.pc, "video")?.sender;
      if (!sender) continue;
      sender.replaceTrack(localTrack).then(() => limitSendQuality(sender, peersRef.current.size)).catch(() => {});
    }
  }, [localTrack]);

  // 4. 인원이 바뀌면 1명당 화질 상한을 다시 계산
  const peerCount = Object.keys(peerStates).length;
  useEffect(() => {
    for (const peer of peersRef.current.values()) {
      const sender = transceiverOf(peer.pc, "video")?.sender;
      if (sender?.track) limitSendQuality(sender, peerCount);
    }
  }, [peerCount]);

  // 5. 마이크를 켜고 끌 때 모든 연결의 음성 트랙 교체
  useEffect(() => {
    micTrackRef.current = micTrack;
    for (const peer of peersRef.current.values()) {
      transceiverOf(peer.pc, "audio")?.sender.replaceTrack(micTrack).catch(() => {});
    }
  }, [micTrack]);

  // 내 얼굴 정보를 연결된 모든 참가자에게 전송
  const broadcastFace = useCallback((message: string) => {
    for (const peer of peersRef.current.values()) {
      if (peer.channel?.readyState === "open") {
        try {
          peer.channel.send(message);
        } catch {
          // 채널이 막 닫히는 중이면 무시
        }
      }
    }
  }, []);

  // 상대의 최신 얼굴 정보 (오래됐으면 null)
  const getRemoteFace = useCallback((remoteUid: string): FaceFrame | null => {
    const entry = remoteFacesRef.current.get(remoteUid);
    return entry && performance.now() - entry.at < FACE_STALE_MS ? entry.frame : null;
  }, []);

  // 상대와의 연결 진단 정보 (약 2초마다 호출하면 전송률이 계산됨)
  const getPeerStats = useCallback(async (remoteUid: string): Promise<PeerStats | null> => {
    const peer = peersRef.current.get(remoteUid);
    if (!peer) return null;
    const report = await peer.pc.getStats();
    let inbound: Stat | undefined, outbound: Stat | undefined, pair: Stat | undefined;
    report.forEach((r: Stat) => {
      if (r.type === "inbound-rtp" && r.kind === "video") inbound = r;
      if (r.type === "outbound-rtp" && r.kind === "video") outbound = r;
      if (r.type === "transport" && r.selectedCandidatePairId) pair = report.get(str(r.selectedCandidatePairId));
    });
    if (!pair) report.forEach((r: Stat) => { if (r.type === "candidate-pair" && r.nominated && r.state === "succeeded") pair = r; });
    const local = pair ? (report.get(str(pair.localCandidateId)) as Stat | undefined) : undefined;

    const now = performance.now();
    const recvBytes = num(inbound?.bytesReceived);
    const sendBytes = num(outbound?.bytesSent);
    const prev = statsPrevRef.current.get(remoteUid);
    statsPrevRef.current.set(remoteUid, { at: now, recvBytes, sendBytes });
    const kbps = (bytes: number, before: number | undefined) => (prev && now > prev.at && before !== undefined ? Math.max(0, Math.round(((bytes - before) * 8) / (now - prev.at))) : 0);
    const codec = inbound ? str((report.get(str(inbound.codecId)) as Stat | undefined)?.mimeType).replace("video/", "") : "";

    return {
      recv: inbound && num(inbound.frameWidth) ? { width: num(inbound.frameWidth), height: num(inbound.frameHeight), fps: Math.round(num(inbound.framesPerSecond)), kbps: kbps(recvBytes, prev?.recvBytes), codec } : null,
      send: outbound && num(outbound.frameWidth) ? { width: num(outbound.frameWidth), height: num(outbound.frameHeight), fps: Math.round(num(outbound.framesPerSecond)), kbps: kbps(sendBytes, prev?.sendBytes), limitedBy: LIMIT_REASON[str(outbound.qualityLimitationReason)] ?? "없음" } : null,
      route: pair ? { relay: local?.candidateType === "relay", protocol: str(local?.relayProtocol) || str(local?.protocol), rttMs: typeof pair.currentRoundTripTime === "number" ? Math.round(pair.currentRoundTripTime * 1000) : null } : null,
    };
  }, []);

  return { remoteStreams, remoteAudio, peerStates, broadcastFace, getRemoteFace, getPeerStats };
}
