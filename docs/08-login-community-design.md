# 8. 로그인·게시판 설계안 (5단계, 구현 전 검토용)

> 상태: **1차 구현 완료(2026-12-03)**, 구글·카카오 키 입력 전. 결정 사항은 8번, 키 만들기는 docs/09-oauth-setup.md.
> 원칙: ① 개인정보는 최소한만 받는다(소셜 고유 ID·닉네임) ② Supabase 무료 플랜 안에서 운영한다 ③ 글쓰기는 모두 DB 함수(RPC)를 거쳐 서버에서 검사한다.

---

## 1. 로그인

### 1-1. 제공자

| 제공자 | 방식 | 받는 정보 | 비고 |
|---|---|---|---|
| **구글** | Supabase 기본 제공 | 고유 ID, 이름(닉네임 기본값으로만) | 구글은 이메일을 항상 함께 준다. **Supabase 인증 테이블(auth.users)에는 이메일이 저장되지만, 우리 테이블로 복사하지 않고 화면·알림 어디에도 쓰지 않는다.** 처리방침에 그대로 적는다 |
| **카카오** | Supabase 기본 제공 | 고유 ID, 닉네임 | 동의 항목에서 `account_email` 을 빼고, Supabase 카카오 설정의 **"Allow users without an email"** 을 켠다. 일반(비즈앱 아님) 앱에서도 `account_email` 이 요청에 섞여 KOE205 오류가 난 사례가 있어, 그때는 요청 범위를 확인하고 안 되면 비즈앱 전환(사업자 정보 필요)을 검토 |
| **네이버** | **제안만** (아래 1-2) | 고유 ID, 닉네임 | Supabase 기본 제공 아님 |

### 1-2. 네이버 연동 방법 (조사 결과, 제안)

1. **추천: Supabase "커스텀 OAuth 제공자" + 응답 변환 함수**
   - Supabase가 표준 OAuth2/OIDC 제공자를 직접 추가하는 기능을 제공한다. **무료 플랜도 최대 3개까지** 추가 가능.
   - 네이버를 `custom:naver` 로 등록(authorization/token/userinfo 주소, `email_optional: true` 로 이메일 없이 가입 허용).
   - 문제: 네이버 프로필 응답은 `{"resultcode":"00","message":"success","response":{"id":…,"nickname":…}}` 처럼 **값이 `response` 안에 들어 있는 비표준 형식**(구현 때 네이버 문서로 재확인). Supabase는 표준 userinfo(`sub` 등)를 기대하므로, **userinfo 주소를 우리 Edge Function으로 바꿔** 네이버 응답을 `{ sub, name }` 형태로 펴서 돌려준다. 같은 방식의 공개 프로젝트가 있다(검토 후 참고만).
   - 장점: 로그인 흐름·세션이 구글·카카오와 똑같다. 단점: 함수 하나 유지보수.
2. 대안: Next.js 서버 라우트에서 네이버 OAuth를 직접 처리하고 Supabase 관리자 API로 사용자를 만든 뒤 세션을 발급. 직접 처리할 게 많고 보안 실수 위험이 커서 비추천.

→ **1단계 출시는 구글·카카오**, 네이버는 위 1번 방식으로 이후 추가 제안.

### 1-3. 가입 흐름

```
헤더 [로그인] → /login (구글·카카오 버튼) → 제공자 동의 → /auth/callback
   ├─ 처음 온 사용자 → /welcome
   │     · 닉네임 (2~12자, 한·영·숫자, 금칙어·중복 검사)
   │     · [필수] 만 14세 이상입니다
   │     · [필수] 이용약관·개인정보처리방침 동의 (링크)
   │     → complete_signup() 함수가 profiles 행을 만든다
   └─ 이미 가입 → 원래 보던 페이지로
```
- `/welcome` 을 마치기 전에는 profiles 행이 없어서 **글·평점·예측을 쓸 수 없다**(RLS·함수가 profiles 존재를 확인).
- 만 14세 미만은 가입할 수 없다고 안내(체크 안 하면 진행 불가). 법정대리인 동의 절차는 두지 않는다.

### 1-4. 탈퇴

- `/me` → [탈퇴] → 확인 → Edge Function `delete-account`(서비스 키로 auth 사용자 삭제) → profiles 등 연결 행 정리.
- **작성 글 처리 (결정: 글은 남긴다):**
  - 댓글: **본문은 그대로 두고**, 작성자 표시만 "탈퇴한 사용자"로 바뀐다(`author_id` → null). 본인이 탈퇴 전에 지우고 싶은 글은 직접 삭제하도록 탈퇴 화면에서 안내.
  - 공감·신고: 삭제.
  - 팬 평점·승부 예측: 통계(평균, 정답률)에는 남기되 **사용자 연결을 끊어** 누구 것인지 알 수 없게.
  - 내 포메이션: 삭제.
- 처리방침에 위 내용을 그대로 적는다.

### 1-5. 개인정보처리방침·이용약관 페이지

`/privacy`, `/terms` 정적 페이지. 처리방침 필수 항목:
- 수집 항목: 소셜 계정 고유 ID, 닉네임, (구글만) 이메일 — Supabase 인증 시스템에 저장되나 서비스에서 이용하지 않음. 접속 기록(서버 로그).
- 목적: 회원 식별, 댓글·평점·예측 기능, 부정 이용 방지.
- 보유 기간: 탈퇴 즉시 삭제(위 1-4 예외 명시). 신고 처리 기록은 6개월.
- 처리 위탁·보관 위치: **Supabase(DB·인증, 서울 리전 ap-northeast-2)**, **Vercel(웹 호스팅, 미국)** — Vercel을 거치는 요청은 국외 이전에 해당하므로 이전 국가·항목·목적을 적는다. 수집기는 Google Cloud(밀라노)지만 회원 정보는 다루지 않음.
- 만 14세 미만 가입 제한, 이용자 권리(열람·정정·삭제·탈퇴), 문의처: **이메일** (주소는 `web/lib/site.ts` 의 `contactEmail` 에 넣는다).

---

## 2. 게시판: 경기 스레드 중심

### 2-1. 스레드 종류

| 종류 | 생기는 때 | 닫히는 때 | 위치 |
|---|---|---|---|
| `match_preview` 프리뷰 | 킥오프 48시간 전 (pg_cron, 매시간) | 킥오프 | 경기 상세 탭, 홈 프리뷰 |
| `match_live` 라이브 | 킥오프 30분 전 | 킥오프 + 3시간 | 경기 상세 탭 (10~15초 새로고침) |
| `match_review` 리뷰 | 킥오프 + 2시간 | 열린 채 유지 | 경기 상세 탭, 홈 '경기 결과' |
| `player` / `match_stats` / `chart` / `news` | **첫 댓글이 달릴 때** 자동 생성 | 열린 채 유지 | 선수 카드·경기 기록·차트·뉴스의 💬 숫자 → 누르면 해당 스레드 |

- 스레드는 `(kind, target_key)` 로 하나만 생긴다. 예: `match_review` + `match:13`, `player` + `player:27`, `chart` + `stats:goals_by_15`, `news` + `news:812`.
- 💬 숫자는 `threads.comment_count` (트리거로 유지)로 한 번에 읽어서 표시.

### 2-2. 댓글 기능

- 댓글 + **대댓글 1단계**(`parent_id`, 대댓글의 대댓글은 같은 부모 아래로).
- 공감(👍, 1인 1회 토글), 신고(사유 선택, 1인 1회). **신고 5건이면 자동 숨김** → 관리자 확인.
- 작성 간격: **같은 사용자 15초에 1개, 1시간 30개**까지. 라이브 스레드는 10초.
- 금칙어: **1차 출시에서는 쓰지 않는다** (결정). 신고·관리자 숨김으로 대응하고, 필요해지면 `banned_words` 테이블과 검사를 추가한다.
- 수정: 작성 후 10분 안, 본인만("수정됨" 표시). 삭제: 본인 소프트 삭제("삭제된 댓글입니다").
- 관리자: `profiles.role = 'admin'`. 숨김·해제, 사용자 정지(기간). `/admin` 간단 화면(신고 목록).

### 2-3. 라이브 스레드: Realtime 대신 폴링

- 탭이 보일 때만 **12초마다** `id > 마지막 id` 인 새 댓글만 요청(인덱스 `(thread_id, id)`). 탭이 숨으면 멈춘다.
- 무료 플랜 Realtime 동시 연결 한도(약 200)를 쓰지 않으므로 접속자가 몰려도 끊기지 않는다.
- 부하 추정: 동시 300명 × 분당 5회 = 분당 1,500 요청, 새 댓글만 오므로 응답은 대부분 빈 배열(수백 바이트). 경기당 전송량 수십 MB 수준.

### 2-4. 팬 평점

- 경기 종료 후(결과가 들어온 뒤) **72시간 동안**, 로그인 사용자가 그 경기에 뛴 밀란 선수에게 **1~10점**(0.5 단위 없음). 선수당 1회, 기간 안에 수정 가능.
- 표시: 경기 상세(선수별 평균·참여 수), 선수 페이지(경기별 평점 추이, 시즌 평균 — 3경기 이상).
- ⚠️ **"그 경기에 뛴 선수" 목록이 필요**한데, Transfermarkt 차단 뒤 경기는 출전 기록이 없다. 임시로 **실제 선발(라인업) + 교체 투입 선수 직접 추가(관리자)** 로 운영하고, 출전 기록 소스를 찾으면 자동으로 바꾼다.

### 2-5. 기존 팬 기능과 로그인 연결

| 기능 | 지금 | 바뀌는 점 |
|---|---|---|
| 승부 예측 | 익명(기기) | **익명 그대로 가능** (결정). 로그인 상태로 예측하면 사용자 ID도 기록돼 **랭킹에 참여**(정확한 스코어 3점·승무패 적중 1점 → `/ranking`). 익명 예측은 집계에만 |
| MOTM 투표 | 익명(기기) | 익명 유지. 로그인 상태면 사용자 ID도 기록(중복 방지 강화) |
| 팬 선발 투표·내 포메이션 | 익명, 링크 공유 | 로그인하면 **내 포메이션 저장·목록**(/me). 투표는 익명 유지 |

---

## 3. 테이블 구조

```sql
-- 회원 (이메일 칸 없음)
profiles(
  id uuid pk references auth.users on delete cascade,
  nickname text unique not null check (char_length(nickname) between 2 and 12),
  provider text not null,                -- google | kakao | naver
  role text not null default 'user',     -- user | admin
  age_confirmed_at timestamptz not null, -- 만 14세 이상 확인 시각
  terms_version text not null,           -- 동의한 약관 버전
  suspended_until timestamptz,
  created_at timestamptz default now()
)

threads(
  id bigint pk, kind text not null, target_key text not null,   -- unique(kind, target_key)
  match_id bigint references matches, title text not null,
  opens_at timestamptz, closes_at timestamptz,                    -- 라이브 등 쓰기 가능 시간
  comment_count int not null default 0, last_comment_at timestamptz,
  created_at timestamptz default now()
)

comments(
  id bigint pk, thread_id bigint not null references threads on delete cascade,
  parent_id bigint references comments,                -- 대댓글 (1단계)
  author_id uuid references profiles on delete set null,
  body text not null check (char_length(body) between 1 and 1000),
  status text not null default 'visible',              -- visible | deleted | hidden_reports | hidden_admin
  like_count int not null default 0, report_count int not null default 0,
  created_at timestamptz default now(), edited_at timestamptz
)  -- index (thread_id, id), (author_id, created_at)

comment_likes(comment_id, user_id, created_at)          -- pk(comment_id, user_id)
comment_reports(comment_id, user_id, reason, created_at) -- pk(comment_id, user_id)

player_ratings(match_id, player_id, user_id uuid null, score smallint check (score between 1 and 10), updated_at)
  -- pk(match_id, player_id, user_id); 탈퇴 시 user_id → null 대신 별도 익명 키로 바꿔 통계 유지
rating_eligible(match_id, player_id, source)            -- 평점 줄 수 있는 선수 (라인업/관리자 추가)

-- 승부 예측: 기존 fan_votes(익명 기기 해시)에 user_id uuid null 칸만 추가. 랭킹은 user_id 있는 표만
saved_formations(id, user_id, formation, players int[], match_id null, created_at)
```
- 집계는 뷰로: `rating_summary`(경기·선수별 평균·참여 수), `prediction_ranking`(닉네임·점수·적중 수).
- 2026년 Supabase 변경(새 테이블은 PostgREST 접근 권한을 명시해야 함)에 맞춰 마이그레이션마다 `grant` 를 명시한다(지금 테이블들도 이미 그렇게 함).

## 4. 접근 규칙 (RLS)

| 테이블 | 읽기 | 쓰기 |
|---|---|---|
| profiles | 누구나: 닉네임만 보이는 뷰 `public_profiles` / 본인: 전체 | 직접 쓰기 막음 → `complete_signup()`, `update_nickname()` 함수 |
| threads | 누구나 | 막음 → `ensure_thread()` 함수, pg_cron(경기 스레드) |
| comments | 누구나: `status = 'visible'` 이거나 deleted(자리표시만) / 본인 숨김글은 본인에게 | 직접 insert·update 막음 → `post_comment()`(로그인·정지·간격·금칙어·스레드 열림 검사), `edit_comment()`, `delete_comment()` |
| comment_likes | 본인 것만 | 본인 행만 insert/delete (`user_id = auth.uid()`) |
| comment_reports | 관리자만 | 본인 행 insert (`report_comment()` 이 5건 자동 숨김 처리) |
| player_ratings | 집계 뷰만 공개, 원본은 본인 것만 | `rate_player()` (종료 후 72시간·대상 선수 검사) |
| predictions | 랭킹 뷰 공개, 원본은 본인 것만 | 지금의 익명 예측 함수(`cast_vote`)를 그대로 쓰고, 로그인 상태면 `user_id` 를 함께 저장. 킥오프 전까지 |
| saved_formations | 본인만 | 본인만 |
| 관리 함수 | — | `admin_hide_comment()`, `admin_suspend()` 는 `role = 'admin'` 확인 |

- 함수들은 `security definer` + `search_path` 고정 + `auth.uid()` 로 사용자 확인(지금 팬 투표 함수와 같은 방식).

## 5. 페이지 흐름

```
[헤더]  로그인 전: (로그인)       로그인 후: 닉네임 ▾ → 내 정보 /me · 로그아웃
/login            구글 · 카카오 (· 네이버는 나중에)
/welcome          닉네임 · 만 14세 확인 · 약관 동의
/me               닉네임 변경 · 내 예측과 점수 · 내 포메이션 · 내 댓글 · 탈퇴
/matches/[id]     [경기 기록] [프리뷰 💬] [라이브 💬] [리뷰 💬] 탭 + 팬 평점(종료 후)
/t/[kind]/[key]   지표·선수·뉴스 스레드 (💬 숫자에서 이동). 예: /t/player/27
/ranking          승부 예측 랭킹
/privacy /terms   개인정보처리방침 · 이용약관
/admin            신고 목록 · 숨김/해제 · 정지 (관리자만)
```
- 글을 읽는 건 로그인 없이. 쓰기·공감·신고·평점·예측만 로그인.
- 로그인 안 한 사용자가 쓰기를 누르면 "로그인하고 참여하기" 안내 → 로그인 후 원래 위치로.

## 6. 비용 (Supabase 무료 플랜 안)

| 항목 | 한도 | 예상 |
|---|---|---|
| 월간 활성 사용자 | 50,000 | 소규모 팬 커뮤니티 수백~수천 |
| DB 용량 | 500MB | 지금 데이터 + 댓글 1개 ≈ 0.5KB → 댓글 수십만 개까지 여유 |
| 파일 | 1GB | **v1은 댓글에 이미지 첨부 없음**(텍스트만). 나중에 넣으면 브라우저에서 긴 변 1280px·WebP·300KB 이하로 줄여 올리고, Vercel 이미지 캐시를 거쳐 보여준다 |
| 전송량 | 5GB/월 | 폴링은 새 댓글만, 목록은 페이지당 50개. 사진은 이미 Vercel 캐시 경유 |
| Edge Function | 월 50만 회 | 탈퇴·(네이버 변환)만 사용 |
| Realtime | 동시 약 200 | 쓰지 않음 (폴링) |

## 7. 사용자가 해야 할 일 (키는 직접 입력)

1. 구글 클라우드 콘솔: OAuth 클라이언트 만들기(리디렉션 주소는 Supabase가 알려주는 콜백) → Supabase 대시보드 Auth > Google에 ID·비밀값 입력
2. 카카오 개발자: 앱 만들기, 카카오 로그인 켜기, 동의 항목 **닉네임만**, Redirect URI 등록 → Supabase Auth > Kakao에 키 입력, "Allow users without an email" 켜기
3. 관리자 계정 지정(처음 가입 후 알려주면 role을 admin으로)
4. 처리방침 문의처(이메일 또는 구글폼) 결정

## 8. 결정 사항 (2026-12-01)

1. 탈퇴해도 **글은 남긴다** (작성자만 "탈퇴한 사용자")
2. 승부 예측은 **로그인 없이도 가능** 유지, 로그인하면 랭킹 참여
3. 네이버는 **나중에** (커스텀 제공자 방식)
4. 처리방침 문의처는 **이메일**
5. 금칙어는 **1차 출시에서 빼기**

## 9. 구현 순서 (확인 후)

1. profiles·로그인(구글·카카오)·/welcome·/me·탈퇴·처리방침/약관
2. threads·comments·공감·신고·금칙어·간격 제한·관리자 화면
3. 경기 스레드 자동 생성(pg_cron) + 경기 상세 탭 + 라이브 폴링
4. 지표·선수·뉴스 💬 연결
5. 팬 평점, 예측 랭킹, 내 포메이션
6. (선택) 네이버 커스텀 제공자

## 참고

- Supabase 카카오 로그인: https://supabase.com/docs/guides/auth/social-login/auth-kakao
- Supabase 커스텀 OAuth/OIDC 제공자(무료 플랜 3개, `email_optional`): https://supabase.com/docs/guides/auth/custom-oauth-providers
- 카카오 KOE205 사례: https://devtalk.kakao.com/t/koe205-account-email/147207
- 네이버 OIDC 변환 프록시(공개 프로젝트, 참고만): https://github-users.yhajoa.workers.dev/h2026kr/supabase-naver-oidc-proxy
