"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * 브라우저에만 저장하는 개인 설정 (즐겨찾기 선수, 홈 화면 구성, 투표용 기기 ID).
 * 서버에는 아무것도 보내지 않는다. 사생활 보호 모드 등으로 저장이 막혀도 기본값으로 동작한다.
 */
const PREFIX = "milanhub:";
const listeners = new Set<() => void>();

function read<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(PREFIX + key);
    return raw == null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

function write<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch { /* 저장이 막힌 브라우저: 이번 방문 동안만 화면에 반영 */ }
  cache.set(key, value);
  listeners.forEach((l) => l());
}

// useSyncExternalStore는 같은 값이면 같은 참조를 돌려줘야 해서 읽은 값을 기억해 둔다
const cache = new Map<string, unknown>();

function subscribe(cb: () => void) {
  listeners.add(cb);
  const onStorage = (e: StorageEvent) => {
    if (e.key?.startsWith(PREFIX)) { cache.delete(e.key.slice(PREFIX.length)); cb(); }
  };
  window.addEventListener("storage", onStorage);
  return () => { listeners.delete(cb); window.removeEventListener("storage", onStorage); };
}

/** [값, 바꾸기]. 서버 렌더와 첫 화면은 기본값 → 브라우저에서 저장된 값으로 바뀐다 */
export function usePref<T>(key: string, fallback: T): [T, (v: T) => void] {
  const value = useSyncExternalStore(
    subscribe,
    () => {
      if (!cache.has(key)) cache.set(key, read(key, fallback));
      return cache.get(key) as T;
    },
    () => fallback,
  );
  const set = useCallback((v: T) => write(key, v), [key]);
  return [value, set];
}

/** 투표 중복 방지용 무작위 기기 ID (개인정보 아님, 이 브라우저에만 저장) */
export function deviceId(): string {
  let id = read<string | null>("device", null);
  if (!id) {
    id = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
    write("device", id);
  }
  return id;
}
