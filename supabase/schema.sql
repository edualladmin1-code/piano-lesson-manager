-- ============================================================================
-- 피아노 개인 레슨 관리 웹앱 - Supabase 데이터베이스 스키마
-- ============================================================================
-- 기존 Supabase 프로젝트에 그대로 추가해도 안전하도록
-- 모든 테이블/인덱스/함수 이름에 `piano_` 접두사를 사용합니다.
-- 기존에 사용 중인 다른 웹앱의 테이블에는 전혀 영향을 주지 않습니다.
--
-- 사용 방법:
-- 1. Supabase 대시보드 -> 왼쪽 메뉴 [SQL Editor] -> [New query]
-- 2. 이 파일 내용을 전체 복사하여 붙여넣기 후 [Run] 클릭
-- ============================================================================

-- UUID 생성 확장 (Supabase에 기본 설치되어 있으나 안전을 위해 보장)
create extension if not exists pgcrypto;

-- updated_at 자동 갱신 트리거 함수 (기존 함수와 충돌 방지를 위해 전용 이름 사용)
create or replace function public.piano_set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- 1. 학생 테이블 (piano_students)
-- ----------------------------------------------------------------------------
create table if not exists public.piano_students (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text not null default '',
  parent_phone text not null default '',
  schedule_days integer[] not null default '{}',      -- 0:일, 1:월, 2:화, 3:수, 4:목, 5:금, 6:토
  lesson_time text not null default '',               -- 예: '15:30'
  lesson_duration integer not null default 40,        -- 수업 시간(분)
  lessons_per_cycle integer not null default 4,       -- 월(주기) 기준 수업 횟수 (예: 4회, 8회)
  monthly_fee integer not null default 150000,        -- 월 수강료 (원)
  payment_day integer not null default 1,             -- 매월 납부 예정일 (1~28)
  textbook text not null default '',                  -- 현재 교재 및 진도
  memo text not null default '',                      -- 특이사항 메모
  color text not null default '#8b6f47',              -- 캘린더 표시 색상
  status text not null default 'active'
    check (status in ('active', 'paused', 'ended')),
  started_at date default current_date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists piano_students_updated_at on public.piano_students;
create trigger piano_students_updated_at
  before update on public.piano_students
  for each row execute function public.piano_set_updated_at();

create index if not exists idx_piano_students_status
  on public.piano_students (status);

-- ----------------------------------------------------------------------------
-- 2. 수업(출석/일정) 테이블 (piano_lessons)
-- ----------------------------------------------------------------------------
create table if not exists public.piano_lessons (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.piano_students(id) on delete cascade,
  lesson_date date not null,                          -- YYYY-MM-DD
  lesson_time text not null default '',               -- 예: '15:30'
  billing_month text not null,                        -- 회차 집계 기준 월 'YYYY-MM'
  status text not null default 'scheduled'
    check (status in ('scheduled', 'completed', 'absent', 'makeup', 'cancelled')),
  counts_toward_cycle boolean not null default true,  -- 수업 횟수 카운트 포함 여부
  memo text not null default '',                      -- 레슨 일지 (오늘 진도, 숙제 등)
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists piano_lessons_updated_at on public.piano_lessons;
create trigger piano_lessons_updated_at
  before update on public.piano_lessons
  for each row execute function public.piano_set_updated_at();

create index if not exists idx_piano_lessons_billing_month
  on public.piano_lessons (billing_month);

create index if not exists idx_piano_lessons_date
  on public.piano_lessons (lesson_date);

create index if not exists idx_piano_lessons_student_month
  on public.piano_lessons (student_id, billing_month);

-- ----------------------------------------------------------------------------
-- 3. 수강료 납부 테이블 (piano_payments)
-- ----------------------------------------------------------------------------
create table if not exists public.piano_payments (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.piano_students(id) on delete cascade,
  billing_month text not null,                        -- 대상 월 'YYYY-MM'
  expected_amount integer not null default 0,         -- 청구 금액
  paid_amount integer not null default 0,             -- 실제 입금액
  status text not null default 'unpaid'
    check (status in ('unpaid', 'partial', 'paid')),
  paid_at date,                                       -- 실제 납부일
  payment_method text not null default 'transfer'
    check (payment_method in ('transfer', 'cash', 'card', 'other')),
  memo text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (student_id, billing_month)
);

drop trigger if exists piano_payments_updated_at on public.piano_payments;
create trigger piano_payments_updated_at
  before update on public.piano_payments
  for each row execute function public.piano_set_updated_at();

create index if not exists idx_piano_payments_billing_month
  on public.piano_payments (billing_month);

-- ----------------------------------------------------------------------------
-- 4. 보안 설정 (RLS 활성화)
-- ----------------------------------------------------------------------------
-- anon/authenticated 클라이언트에서 직접 조회/수정할 수 없도록 RLS를 켭니다.
-- 본 앱은 Vercel 서버리스 API가 비밀번호 쿠키를 검증한 뒤 service_role 키로만
-- 접근하므로, 같은 Supabase 프로젝트를 쓰는 다른 웹앱의 공개 키로도
-- 학생 개인정보나 수익 내역에 절대 접근할 수 없습니다.
alter table public.piano_students enable row level security;
alter table public.piano_lessons enable row level security;
alter table public.piano_payments enable row level security;
