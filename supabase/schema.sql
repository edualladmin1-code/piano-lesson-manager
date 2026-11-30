-- ============================================================================
-- 피아노 개인 레슨 관리 웹앱 - Supabase 데이터베이스 스키마 (선불 회차제)
-- ============================================================================
-- 모든 테이블/인덱스/함수 이름에 `piano_` 접두사를 사용하여
-- 기존 Supabase 프로젝트의 다른 웹앱과 충돌하지 않습니다.
-- ============================================================================

create extension if not exists pgcrypto;

create or replace function public.piano_set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 1. 학생 테이블 (piano_students)
create table if not exists public.piano_students (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text not null default '',
  parent_phone text not null default '',
  schedule_days integer[] not null default '{}',        -- 0:일 ~ 6:토
  lesson_time text not null default '',                 -- 예: '15:30'
  lesson_duration integer not null default 40,          -- 수업 시간(분)
  lessons_per_cycle integer not null default 4,         -- 1회차 기준 수업 횟수 (4회, 8회 등)
  monthly_fee integer not null default 160000,          -- 1회차 또는 월 수강료 (원)
  billing_type text not null default 'cycle'
    check (billing_type in ('cycle', 'monthly')),       -- 'cycle': 횟수 기준, 'monthly': 매월 같은 날
  payment_day integer not null default 1,               -- 매월 납부일 (1~31, monthly일 때 사용)
  initial_credit_lessons integer not null default 0,    -- 등록 시점 이미 선불로 남아있는 수업 횟수
  textbook text not null default '',
  memo text not null default '',
  color text not null default '#8b6f47',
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

-- 2. 수업(출석/일정) 테이블 (piano_lessons)
create table if not exists public.piano_lessons (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.piano_students(id) on delete cascade,
  lesson_date date not null,
  lesson_time text not null default '',
  billing_month text not null,
  status text not null default 'scheduled'
    check (status in ('scheduled', 'completed', 'absent', 'makeup', 'cancelled')),
  counts_toward_cycle boolean not null default true,
  memo text not null default '',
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

-- 3. 선불 수강료 납부 테이블 (piano_payments)
create table if not exists public.piano_payments (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.piano_students(id) on delete cascade,
  billing_month text not null,                          -- 실제 입금 월 'YYYY-MM' (수익 집계 기준)
  expected_amount integer not null default 0,           -- 1회차 청구 금액
  paid_amount integer not null default 0,               -- 실제 입금액
  lessons_added integer not null default 4,             -- 이번 입금으로 충전된 수업 횟수
  cycle_number integer not null default 1,              -- 회차 번호 (1회차, 2회차...)
  status text not null default 'paid'
    check (status in ('unpaid', 'partial', 'paid')),
  paid_at date,                                         -- 실제 입금일
  payment_method text not null default 'transfer'
    check (payment_method in ('transfer', 'cash', 'card', 'other')),
  memo text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists piano_payments_updated_at on public.piano_payments;
create trigger piano_payments_updated_at
  before update on public.piano_payments
  for each row execute function public.piano_set_updated_at();

create index if not exists idx_piano_payments_billing_month
  on public.piano_payments (billing_month);
create index if not exists idx_piano_payments_student
  on public.piano_payments (student_id);

-- 4. RLS 보안 잠금
alter table public.piano_students enable row level security;
alter table public.piano_lessons enable row level security;
alter table public.piano_payments enable row level security;
