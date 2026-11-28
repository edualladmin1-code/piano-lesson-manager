-- ============================================================================
-- 기존 piano_* 테이블을 '선불 회차제'에 맞게 안전하게 업그레이드하는 SQL
-- (기존 바른온 테이블 및 이미 입력한 피아노 데이터는 전혀 손상되지 않습니다)
-- ============================================================================

-- 1. 학생 테이블에 초기 보유(남은) 수업 횟수 컬럼 추가
alter table public.piano_students
  add column if not exists initial_credit_lessons integer not null default 0;

-- 2. 수강료 납부 테이블에 충전 횟수 / 회차 번호 컬럼 추가
alter table public.piano_payments
  add column if not exists lessons_added integer not null default 4;

alter table public.piano_payments
  add column if not exists cycle_number integer not null default 1;

-- 3. 한 달에 같은 학생이 2회 이상 선불 결제할 수 있도록 월별 유니크 제약 해제
alter table public.piano_payments
  drop constraint if exists piano_payments_student_id_billing_month_key;
