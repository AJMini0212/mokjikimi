import { connection } from 'next/server'

// ----------------------------------------------------
// WebRTC ICE 서버 발급 (Cloudflare TURN)
// P2P 가 막힌 네트워크(모바일 데이터, 학교 와이파이 등)에서는 TURN 서버가 영상을 중계합니다.
// Cloudflare TURN 키는 서버에만 두고, 브라우저에는 24시간짜리 임시 계정만 내려줍니다.
// 키가 설정되지 않았으면 STUN 만 반환 (같은 네트워크에서는 그래도 동작)
// ----------------------------------------------------
const CREDENTIAL_TTL_SEC = 24 * 60 * 60
const FALLBACK_ICE_SERVERS: RTCIceServer[] = [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] }]

// 브라우저는 53번 포트를 막아서 해당 주소는 연결 시간만 늦추므로 제외
const withoutPort53 = (servers: RTCIceServer[]) =>
  servers.map((server) => ({
    ...server,
    urls: (Array.isArray(server.urls) ? server.urls : [server.urls]).filter((url) => !/:53(\?|$)/.test(url)),
  }))

export async function GET() {
  await connection() // 요청마다 새 임시 계정 발급 (빌드 시 미리 만들지 않음)

  const keyId = process.env.CLOUDFLARE_TURN_KEY_ID
  const apiToken = process.env.CLOUDFLARE_TURN_API_TOKEN
  const headers = { 'Cache-Control': 'no-store' }
  if (!keyId || !apiToken) return Response.json({ iceServers: FALLBACK_ICE_SERVERS, relay: false }, { headers })

  try {
    const res = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${keyId}/credentials/generate-ice-servers`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ttl: CREDENTIAL_TTL_SEC }),
      cache: 'no-store',
    })
    if (!res.ok) throw new Error(`Cloudflare TURN 응답 ${res.status}`)
    const data = (await res.json()) as { iceServers?: RTCIceServer[] }
    if (!data.iceServers?.length) throw new Error('Cloudflare TURN 응답에 iceServers 가 없음')
    return Response.json({ iceServers: withoutPort53(data.iceServers), relay: true }, { headers })
  } catch (err) {
    console.error('TURN 임시 계정 발급 실패:', err)
    return Response.json({ iceServers: FALLBACK_ICE_SERVERS, relay: false }, { headers })
  }
}
