# 9. 구글·카카오 로그인 키 만들기 (직접 하는 일)

> 비밀 키는 대화창에 붙여 넣지 말고 **Supabase 대시보드에 직접** 넣는다. 둘 다 무료.
> 메뉴 이름은 콘솔 개편으로 조금 다를 수 있다 (2026-12 기준으로 정리).

공통으로 쓰는 주소

| 용도 | 값 |
|---|---|
| Supabase 콜백 (구글·카카오에 등록) | `https://udsfhwhmrqtwabozjsis.supabase.co/auth/v1/callback` |
| 사이트 주소 | `https://milan-dashboard-alpha.vercel.app` |
| 로컬 개발 | `http://localhost:3000` |
| 개인정보처리방침 (5단계 1차 배포 후 생김) | `https://milan-dashboard-alpha.vercel.app/privacy` |
| 이용약관 | `https://milan-dashboard-alpha.vercel.app/terms` |

---

## A. 구글 (Google Cloud 콘솔)

수집기를 올린 프로젝트 `milan-hub-516301` 을 그대로 써도 된다. OAuth는 요금이 나가지 않는다.

1. https://console.cloud.google.com 접속 → 위쪽 프로젝트 선택에서 **milan-hub-516301**.
2. 왼쪽 메뉴(☰) → **API 및 서비스 → OAuth 동의 화면** (새 화면에서는 **Google 인증 플랫폼**). 처음이면 **시작하기**.
   - 앱 이름: `MILAN HUB`
   - 사용자 지원 이메일: 본인 구글 계정 선택 (로그인 화면에 노출될 수 있음)
   - 대상(Audience): **외부(External)**
   - 연락처 이메일: 본인 이메일 → 정책 동의 → **만들기**
3. **브랜딩(Branding)** 메뉴
   - 애플리케이션 홈페이지: 사이트 주소
   - 개인정보처리방침 링크, 서비스 약관 링크: 위 표의 `/privacy`, `/terms` (5단계 1차가 배포된 뒤 넣어도 된다)
   - 승인된 도메인: `milan-dashboard-alpha.vercel.app`, `supabase.co` 는 넣지 않아도 됨
   - **로고는 올리지 않는다** — 로고를 올리면 구글 브랜드 심사가 필요해진다.
4. **데이터 액세스(Data access)** → 범위 추가: `openid`, `.../auth/userinfo.email`, `.../auth/userinfo.profile` 세 개만 (모두 '민감하지 않은 범위'라 심사 없음). 저장.
5. **대상(Audience)** → 게시 상태가 **테스트 중**이면 등록한 테스트 사용자(최대 100명)만 로그인된다.
   - 먼저 본인 구글 계정을 테스트 사용자로 추가해 확인하고,
   - 공개할 때 **앱 게시(Publish app)** → **프로덕션**. 민감하지 않은 범위만 쓰므로 심사 없이 바로 된다.
6. **클라이언트(Clients)** → **클라이언트 만들기**
   - 애플리케이션 유형: **웹 애플리케이션**
   - 이름: `MILAN HUB (Supabase)`
   - 승인된 JavaScript 원본: 사이트 주소, `http://localhost:3000`
   - 승인된 리디렉션 URI: **Supabase 콜백 주소** (위 표 첫 줄) — 사이트 주소가 아니라 Supabase 주소다
   - 만들기 → **클라이언트 ID**와 **클라이언트 보안 비밀번호**가 뜬다. 비밀번호는 지금 화면에서만 볼 수 있으니 **JSON 다운로드**로 보관(깃에 올리지 말 것).
7. Supabase 대시보드 → 프로젝트 **AC MILAN FAN DASHBOARD** → **Authentication → Sign In / Providers → Google**
   - Enable 켜기 → Client ID, Client Secret 붙여 넣기 → Save
8. 같은 Authentication → **URL Configuration**
   - Site URL: 사이트 주소
   - Redirect URLs에 추가: `https://milan-dashboard-alpha.vercel.app/**`, `http://localhost:3000/**`

알아 둘 점: 구글 로그인 화면에 "**udsfhwhmrqtwabozjsis.supabase.co(으)로 이동**" 처럼 Supabase 주소가 보인다. 이걸 사이트 이름으로 바꾸려면 Supabase 커스텀 도메인(유료)이 필요해서 지금은 그대로 둔다.

---

## B. 카카오 (Kakao Developers)

### B-1. 가입
1. https://developers.kakao.com 접속 → 오른쪽 위 **로그인** → 평소 쓰는 **카카오 계정**으로 로그인.
2. 처음이면 **개발자 등록** 화면이 나온다: 약관 동의 → (요청하면) 휴대폰 본인 확인 → 완료. 개인 개발자로 가입하면 되고, 사업자 정보는 필요 없다.

### B-2. 앱 만들기
3. 위쪽 **내 애플리케이션 → 애플리케이션 추가하기**
   - 앱 이름: `MILAN HUB`
   - 회사명: 개인이면 본인 이름이나 팀 이름
   - 카테고리: 스포츠(또는 커뮤니티)
   - 운영정책 동의 → 저장
4. 만든 앱을 누르면 **앱 키** 가 보인다. 이 중 **REST API 키**가 Supabase에 넣을 Client ID다.

### B-3. 설정
5. **앱 설정 → 플랫폼 → Web 플랫폼 등록**: 사이트 도메인에 사이트 주소, `http://localhost:3000`.
6. **제품 설정 → 카카오 로그인**
   - 활성화 설정: **ON**
   - Redirect URI 등록: **Supabase 콜백 주소** (구글과 같은 주소)
7. **카카오 로그인 → 동의항목**
   - **닉네임(profile_nickname)**: 필수 동의 (사용 목적: 서비스 내 닉네임 기본값)
   - 프로필 사진, **카카오계정(이메일)**: 설정하지 않음 (이메일은 받지 않기로 했으므로)
8. **카카오 로그인 → 보안 → Client Secret**: 코드 생성 → 활성화 상태 **사용함**. 이 값이 Client Secret.
9. Supabase 대시보드 → **Authentication → Sign In / Providers → Kakao**
   - Enable 켜기 → REST API 키(Client ID), Client Secret 붙여 넣기
   - **Allow users without an email** 켜기 → Save

알아 둘 점: 이메일 동의 항목을 쓰지 않아도 로그인 요청에 이메일이 섞여 **KOE205 오류**가 났다는 사례가 있다. 시험 로그인에서 이 오류가 나면 알려 주면 된다 — 요청 범위를 고쳐 보고, 그래도 안 되면 비즈앱 전환(사업자 정보 필요)을 검토한다.

---

## C. 다 됐으면

- 키를 넣은 뒤 알려 주면, 로컬과 배포 사이트에서 구글·카카오 로그인을 시험한다.
- 처음 가입한 본인 계정을 관리자로 지정한다.
