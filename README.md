# 꼼지락 피아노 — 개인 레슨 관리 웹앱

피아노 개인 레슨 선생님을 위한 **학생 관리 · 수업 횟수 출석 체크 · 달력 · 수강료 납부 · 월별 수익 리포트** 웹앱입니다.  
**기존 Vercel 계정과 기존 Supabase 프로젝트를 그대로 공유**하면서도 기존 웹앱과 완전히 분리되어 안전하게 동작하도록 설계되었습니다.

---

## 주요 기능

- **홈 (대시보드)**: 이번 달 실수입, 미납 수강료, 완료 수업, 오늘의 레슨 빠른 출석 체크, 회차 달성 학생 알림
- **학생 관리**: 연락처(바로 전화 걸기), 정규 레슨 요일/시간, 월 기준 횟수(4회/8회 등), 월 수강료, 교재·메모, 학생별 수업 진행률 바 & 원클릭 `+1회 출석`
- **레슨 달력**: 월간 달력 뷰, **`정규 일정 자동 채우기`** 원클릭 버튼, 날짜별 출석/결석(이월)/보강 체크 및 레슨 일지 기록
- **수강료 납부**: 월별 전체/미납/부분납부/완납 필터, 원클릭 완납 처리, 납부일·결제 수단(계좌이체/현금/카드)·메모 관리
- **월별 수익 리포트**: 연간 누적 실수입·월 평균·미수금 요약, 1~12월 스택 막대 차트, 엑셀용 CSV 다운로드
- **선생님 전용 비밀번호 잠금**: HttpOnly 서명 쿠키(30일 유지)로 보호되며, Supabase `service_role` 키는 Vercel 서버에서만 사용되어 브라우저에 노출되지 않습니다.

---

## 기존 Supabase 프로젝트와 함께 써도 안전한 이유

1. 모든 테이블 이름에 **`piano_`** 접두사를 사용합니다 (`piano_students`, `piano_lessons`, `piano_payments`). 기존 웹앱의 테이블과 이름이 겹치지 않습니다.
2. 세 테이블 모두 **RLS(Row Level Security)** 가 켜져 있고 외부 공개 정책이 없으므로, 같은 Supabase 프로젝트의 다른 웹앱에 공개된 `anon` 키로는 피아노 학생 개인정보나 수익 데이터를 읽거나 수정할 수 없습니다.

---

## 5분 만에 배포하기 (Supabase + Vercel)

### 1단계. 기존 Supabase에 테이블 추가하기

1. [Supabase 대시보드](https://supabase.com/dashboard)에서 기존 프로젝트를 엽니다.
2. 왼쪽 메뉴에서 **SQL Editor** → **New query** 를 클릭합니다.
3. 이 프로젝트의 `supabase/schema.sql` 파일 내용을 전체 복사해 붙여넣고 **Run** 을 누릅니다.
4. 왼쪽 메뉴 **Project Settings → API** 에서 아래 두 값을 복사해 둡니다.
   - **Project URL** (`https://xxxx.supabase.co`)
   - **service_role** 키 (`Reveal` 클릭 후 복사 — 절대 외부에 공유하지 마세요)

### 2단계. GitHub 저장소에 올리기

이 폴더(`piano-lesson-manager`)를 새 GitHub 저장소(Private 권장)에 푸시합니다.

```bash
git init
git add .
git commit -m "Initial commit: Piano Lesson Manager"
git branch -M main
git remote add origin https://github.com/<내아이디>/piano-lesson-manager.git
git push -u origin main
```

### 3단계. 기존 Vercel 계정에 새 프로젝트로 배포하기

1. [Vercel 대시보드](https://vercel.com/dashboard)에서 **Add New... → Project** 를 클릭합니다.
2. 방금 만든 `piano-lesson-manager` 저장소를 **Import** 합니다.
   - Framework Preset은 `Other` 그대로 두시면 됩니다 (`vercel.json`이 자동 적용됩니다).
3. **Environment Variables** 항목에 아래 **3가지**를 추가합니다.

| Name | Value |
| --- | --- |
| `SUPABASE_URL` | 1단계에서 복사한 Project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | 1단계에서 복사한 `service_role` (또는 `sb_secret_...`) 키 |
| `APP_PASSWORD` | 아내분이 로그인할 비밀번호 (예: `piano2026!`) |
| `GEMINI_API_KEY` | (AI 음성비서용) [Google AI Studio](https://aistudio.google.com/apikey)에서 무료 발급한 Gemini API 키 |

4. **Deploy** 버튼을 누르면 약 10~20초 만에 전용 주소(`https://piano-lesson-manager-xxxx.vercel.app`)가 생성됩니다!

### 4단계. 스마트폰 홈 화면에 앱처럼 추가하기

- **아이폰 (Safari)**: 배포된 주소 접속 → 하단 **공유 버튼(□↑)** → **홈 화면에 추가**
- **안드로이드 (Chrome)**: 배포된 주소 접속 → 우측 상단 **⋮ 메뉴** → **홈 화면에 추가**

이제 아내분 스마트폰에서 일반 앱처럼 아이콘을 눌러 바로 레슨 출석과 수강료를 관리하실 수 있습니다.
