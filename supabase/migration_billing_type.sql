-- ============================================================================
-- 학생별 수강료 납부 기준(횟수 기준 / 매월 같은 날) 선택 기능 추가 SQL
-- (기존 바른온 테이블 및 이미 입력한 피아노 데이터는 전혀 손상되지 않습니다)
-- ============================================================================

alter table public.piano_students
  add column if not exists billing_type text not null default 'cycle'
  check (billing_type in ('cycle', 'monthly'));

notify pgrst, 'reload schema';
