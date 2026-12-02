# 10. 아이폰에서 Transfermarkt 갱신 돌리기 (PC 없이)

Transfermarkt는 클라우드(데이터센터) IP만 막고 집 인터넷·휴대폰 데이터는 통과시킨다.
그래서 PC 대신 **아이폰의 a-Shell 앱**(무료, 파이썬 내장)에서 같은 수집기를 돌릴 수 있다.
경기 다음 날 한 번, 약 3~4분. 아이폰 15 Pro 기준으로 정리.

> 수집기는 lxml(아이폰에 설치 불가)이 없으면 파이썬 내장 파서로 자동 전환된다 — Transfermarkt 파서 테스트 50개 통과 확인.
> 필요한 설정은 `SUPABASE_URL`, `SUPABASE_SECRET_KEY` 두 개뿐이다.

## 처음 한 번 (약 10분)

1. App Store에서 **a-Shell** 설치 (개발자 Nicolas Holzschuch, 무료). `a-Shell mini`가 아닌 **a-Shell**.
2. a-Shell을 열고 한 줄씩 입력:
   ```
   cd ~/Documents
   lg2 clone https://github.com/seonghwanjhee-ux/milan-dashboard
   cd milan-dashboard
   pip install requests beautifulsoup4 python-dotenv
   ```
3. 설정 파일 만들기 (`<비밀 키>` 자리에 Supabase 대시보드 → Project Settings → API Keys의 **secret 키**를 붙여 넣기):
   ```
   echo "SUPABASE_URL=https://udsfhwhmrqtwabozjsis.supabase.co" > .env
   echo "SUPABASE_SECRET_KEY=<비밀 키>" >> .env
   ```
   - 이 키는 DB 전체 권한이라 **폰을 잃어버리면 Supabase에서 키를 새로 만들어 바꿔야** 한다.
   - `.env`는 깃에 올라가지 않는다 (.gitignore).

## 경기 다음 날 (3~4분)

```
cd ~/Documents/milan-dashboard
lg2 pull
python3 -m collectors.jobs.nightly --only-transfermarkt
```
- 끝나면 `success — 7xx건` 같은 줄이 나온다.
- 도는 동안 **a-Shell을 화면에 띄워 둔다** (다른 앱으로 가거나 화면이 꺼지면 iOS가 멈출 수 있다).
- `Blocked`(CAPTCHA)가 나오면 멈춘 것. 우회하지 말고 하루 뒤 다시.

## 버튼 하나로 (선택): 단축어

1. **단축어** 앱 → 새 단축어 → 동작 추가에서 **a-Shell → "Execute Command"** 선택
2. 명령: `cd ~/Documents/milan-dashboard; lg2 pull; python3 -m collectors.jobs.nightly --only-transfermarkt`
3. 이름 "밀란 기록 갱신" → 홈 화면에 추가
   (실행하면 a-Shell이 열리며 돌아간다. 끝날 때까지 화면 유지)

## 안 될 때

| 메시지 | 해결 |
|---|---|
| `No module named ...` | 2번의 `pip install` 줄을 다시 |
| `환경변수 SUPABASE_URL가 비어 있습니다` | 3번 `.env` 다시 (`cat .env`로 확인) |
| `lg2: command not found` | a-Shell **mini**를 깐 경우. 일반 a-Shell 설치 |
| `Blocked` / 405 | Transfermarkt CAPTCHA. 하루 뒤 다시 |
