# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

## Project
목지키미: AI posture-monitoring social Pomodoro study room (capstone, team 힘들조). Full plan: `계획서.docx`. UI text and code comments are in Korean — keep them Korean.

Planned features:
1. MediaPipe detects forward-head posture → Canvas draws a funny filter over the user's face. Users pick a filter (`lib/filters.ts`, emoji/vector art, no image files) and whether it shows only when slouching or always; choice persists in localStorage.
2. Study rooms joined by 6-char room code or invite link (`/room/[code]`, code = Firestore doc ID). Cam-centric room: members share live webcam video peer-to-peer (WebRTC mesh, no media server) plus the shared Pomodoro timer and posture state.
3. When posture collapses, auto-capture the filtered snapshot and sync it as the user's profile image to roommates.
4. Dashboard: daily/weekly posture-health score charts (Recharts) from accumulated data.
5. OpenAI-powered feedback bot ("팩폭/힐러 봇").

Stack: Next.js + Tailwind + Recharts, MediaPipe + Canvas, Firebase (Auth, Firestore/RTDB), OpenAI API, deployed on Vercel.

Ownership: 안정민 = AI vision, filters, snapshot capture · 박진규 = study room UI, shared timer, profile grid, dashboard · 김재호 = Firebase auth/DB, room create/join, realtime sync, OpenAI integration.

Architecture rules:
- Never expose the OpenAI API key to the client — call OpenAI only from server code (Route Handlers / Server Actions), with the key in a non-`NEXT_PUBLIC_` env var.
- Snapshots are small JPEG data URLs (~240px, ≤100KB enforced in `firestore.rules`) in `rooms/{code}/snapshots/{uid}`, kept separate from `members` so heartbeats don't re-download images. Chosen over Firebase Storage because new projects need the Blaze plan for Storage. Never store full-size images in Firestore. Snapshot sharing is opt-in (off on every room entry).
- Cam sharing (`hooks/useMeshVideo.ts`, `lib/rtc.ts`): Firestore `rooms/{code}/signals` is only a signaling mailbox (receiver deletes after handling); video goes browser-to-browser. Lower uid sends the offer; each connection pre-opens one video transceiver and camera on/off uses `replaceTrack` (no renegotiation). Mesh is meant for ~6 people max; per-peer send quality scales down with headcount (`videoSendLimits()` in `lib/rtc.ts`: 720p@900kbps for 1 peer → 360p@350kbps for 4+), at 12fps with `maintain-resolution` + `contentHint = "detail"` (study cams are near-static, so sharpness beats frame rate), VP9 preferred. Shift+D (or the panel link) shows per-tile connection stats for diagnosing quality. Each connection pre-opens a video and an audio transceiver (find them by kind via `transceiverOf()`, not by index); mic on/off also uses `replaceTrack`. The mic is separate from the camera, always starts off, and is auto-muted when the shared timer enters focus mode (users may re-enable it). Others see the raw cam; filters are never baked into the video (that would freeze when the sender's tab is hidden). Instead each peer sends face anchors (nose/ears) + chosen filter ~10×/s over an unreliable WebRTC data channel (`face`, created by the offerer before the offer) and every viewer draws the filter on a canvas over the remote video with the same `drawFilter()`. TURN relay credentials (needed across different networks, e.g. mobile data ↔ Wi-Fi) are minted per request by `app/api/turn/route.ts` from Cloudflare using server-only `CLOUDFLARE_TURN_*` env vars (never `NEXT_PUBLIC_`); without them it falls back to STUN, which only works on the same network.
- Chat: `rooms/{code}/messages` (last 50 subscribed, ≤300 chars, create-only for members per `firestore.rules`; removed with the room). During focus mode the unread badge is hidden, not the chat itself.
- Dashboard stats live in `users/{uid}/daily/{YYYY-MM-DD}` (`lib/stats.ts`), buffered client-side and flushed ~once a minute with `increment()`; never write per-second.
- Room lifecycle: only the explicit "방 나가기" button calls `/api/rooms/[code]/leave`, which deletes the room recursively when no other member is online. Reloads/tab closes must never delete a room (a solo user's reload would destroy it). Abandoned rooms (no activity 30 min) are removed by the daily Vercel Cron `/api/cron/cleanup-rooms` (`vercel.json`, `CRON_SECRET`). Firebase Admin lives only in `lib/server/*` (`import "server-only"`) with `FIREBASE_ADMIN_*` env vars; shared constants that both sides need go in SDK-free modules (`lib/presence.ts`, `lib/roomCode.ts`), not `lib/room.ts`.
- Firebase config comes from `.env.local` (template: `.env.example`). Security rules live in `firestore.rules` — update them whenever you add collections or writable fields.
- Shared Pomodoro timer (`lib/room.ts`) stores `startedAt + remainingMs` and clients compute the countdown; never write per-second ticks. Mutate the timer only through the transaction helpers there.

## Commands
- npm (package-lock.json). No test framework yet.
- Verify changes with `npm run lint` (ESLint 9 flat config, next core-web-vitals + typescript) and `npx tsc --noEmit`.

## Conventions & gotchas
- Path alias `@/*` maps to the repo root (there is no `src/`), e.g. `@/hooks/usePostureDetection`.
- Tailwind v4 is set up CSS-first: there's no tailwind.config, and theme tokens go in `app/globals.css` (`@theme`).
- UI design (light green "새싹" theme) was ported from the Vite prototype in `mokjikimiweb/`. Styling uses semantic classes defined in `app/globals.css` (e.g. `.entry-panel`, `.primary-button`, `.field`) — reuse/extend those rather than adding long Tailwind utility strings. `mokjikimiweb/` is reference-only (excluded from tsc/eslint); don't edit or import from it.
- MediaPipe, webcam, canvas and WebAudio code is browser-only. It must live in `"use client"` components/hooks, and `@mediapipe/tasks-vision` is loaded with a dynamic `import()` inside effects.
- The MediaPipe WASM CDN URL in `hooks/usePostureDetection.ts` must match the installed `@mediapipe/tasks-vision` version (pinned exactly in package.json). The pose model is fetched from storage.googleapis.com at runtime.
- Posture score is relative to a per-user calibrated baseline (stored in localStorage) because laptop webcams sit low and skew absolute values; `DEFAULT_BASELINE` is only the uncalibrated fallback. Don't reintroduce absolute thresholds.
