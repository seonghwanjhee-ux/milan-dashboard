import "server-only";
import { createClient } from "@supabase/supabase-js";

// 읽기 전용 공개 키(publishable)만 사용. 쓰기는 DB 권한에서 막혀 있다.
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

if (!url || !key) {
  throw new Error("NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY가 비어 있습니다 (web/.env.local 확인)");
}

export const supabase = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false },
});
