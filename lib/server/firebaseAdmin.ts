import "server-only";
import { cert, getApps, initializeApp, type App } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

// ----------------------------------------------------
// Firebase Admin (서버 전용). 서비스 계정 키는 서버 환경 변수에만 둡니다.
//   FIREBASE_ADMIN_CLIENT_EMAIL, FIREBASE_ADMIN_PRIVATE_KEY (+ NEXT_PUBLIC_FIREBASE_PROJECT_ID)
// 보안 규칙을 거치지 않으므로 방 삭제처럼 서버에서 판단해야 하는 일에만 사용합니다.
// ----------------------------------------------------
export const isAdminConfigured = Boolean(
  process.env.FIREBASE_ADMIN_CLIENT_EMAIL && process.env.FIREBASE_ADMIN_PRIVATE_KEY && process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID
);

function getAdminApp(): App {
  if (!isAdminConfigured) throw new Error("Firebase 서비스 계정 환경 변수가 설정되지 않았습니다.");
  return (
    getApps()[0] ??
    initializeApp({
      credential: cert({
        projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
        clientEmail: process.env.FIREBASE_ADMIN_CLIENT_EMAIL,
        // 환경 변수에는 줄바꿈이 \n 문자로 들어가므로 실제 줄바꿈으로 복원
        privateKey: process.env.FIREBASE_ADMIN_PRIVATE_KEY!.replace(/\\n/g, "\n"),
      }),
    })
  );
}

export const adminDb = () => getFirestore(getAdminApp());
export const adminAuth = () => getAuth(getAdminApp());
