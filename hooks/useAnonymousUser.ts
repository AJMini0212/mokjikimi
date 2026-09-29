"use client";

import { useEffect, useState } from "react";
import { onAuthStateChanged, signInAnonymously, type User } from "firebase/auth";
import { getFirebaseAuth, isFirebaseConfigured } from "@/lib/firebase";

// ----------------------------------------------------
// 익명 로그인: 로그인 상태가 없으면 자동으로 익명 계정을 만듭니다.
// (같은 브라우저에서는 uid 가 유지되어 재입장 시 같은 참가자로 인식)
// ----------------------------------------------------
export function useAnonymousUser() {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(isFirebaseConfigured);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isFirebaseConfigured) return;
    const auth = getFirebaseAuth();
    return onAuthStateChanged(auth, (current) => {
      if (current) {
        setUser(current);
        setIsLoading(false);
        return;
      }
      signInAnonymously(auth).catch((err: unknown) => {
        console.error("익명 로그인 실패:", err);
        setError("로그인에 실패했습니다. Firebase 콘솔에서 익명 로그인이 활성화되어 있는지 확인하세요.");
        setIsLoading(false);
      });
    });
  }, []);

  return { user, isLoading, error };
}
