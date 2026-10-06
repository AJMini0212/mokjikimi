# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

## Project
목지키미: AI posture-monitoring social Pomodoro study room (capstone, team 힘들조). Full plan: `계획서.docx`. UI text and code comments are in Korean — keep them Korean.

Planned features:
1. MediaPipe detects forward-head posture → Canvas draws a funny filter over the user's face.
2. Study rooms joined by 6-char room code or invite link (`/room/[code]`, code = Firestore doc ID). Sync only the shared Pomodoro timer and posture state (no video streaming).
3. When posture collapses, auto-capture the filtered snapshot and sync it as the user's profile image to roommates.
4. Dashboard: daily/weekly posture-health score charts (Recharts) from accumulated data.
5. OpenAI-powered feedback bot ("팩폭/힐러 봇").

Stack: Next.js + Tailwind + Recharts, MediaPipe + Canvas, Firebase (Auth, Firestore/RTDB), OpenAI API, deployed on Vercel.

Ownership: 안정민 = AI vision, filters, snapshot capture · 박진규 = study room UI, shared timer, profile grid, dashboard · 김재호 = Firebase auth/DB, room create/join, realtime sync, OpenAI integration.

Architecture rules:
- Never expose the OpenAI API key to the client — call OpenAI only from server code (Route Handlers / Server Actions), with the key in a non-`NEXT_PUBLIC_` env var.
- Store snapshot images in Firebase Storage and sync only their URLs; don't put image data in Firestore docs (1MB limit).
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
