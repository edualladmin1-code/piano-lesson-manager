export const DAY_NAMES = ['일', '월', '화', '수', '목', '금', '토'];

export const STUDENT_COLORS = [
  '#8B6B43',
  '#2D7A5E',
  '#4B659A',
  '#B06A4B',
  '#7A5B95',
  '#B07A22',
  '#3A7D8C',
  '#A64D63'
];

export const LESSON_STATUS_LABELS = {
  scheduled: '예정',
  completed: '출석 완료',
  absent: '결석(이월)',
  makeup: '보강 완료',
  cancelled: '취소'
};

export const PAYMENT_STATUS_LABELS = {
  paid: '입금 완료',
  partial: '부분 입금',
  unpaid: '미납'
};

export const PAYMENT_METHOD_LABELS = {
  transfer: '계좌이체',
  cash: '현금',
  card: '카드',
  other: '기타'
};

export const STUDENT_STATUS_LABELS = {
  active: '재원',
  paused: '휴원',
  ended: '종료'
};

export function pad2(n) {
  return String(n).padStart(2, '0');
}

export function getTodayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function getCurrentMonthStr() {
  return getTodayStr().slice(0, 7);
}

export function shiftMonth(ym, delta) {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
}

export function formatMonthKorean(ym) {
  const [y, m] = ym.split('-').map(Number);
  return `${y}년 ${m}월`;
}

export function formatDateKorean(dateStr) {
  if (!dateStr) return '-';
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return `${m}월 ${d}일 (${DAY_NAMES[dt.getDay()]})`;
}

export function formatCurrency(amount) {
  const n = Number(amount) || 0;
  return `${n.toLocaleString('ko-KR')}원`;
}

export function formatCurrencyShort(amount) {
  const n = Number(amount) || 0;
  if (n === 0) return '0';
  if (n >= 10000) {
    const man = n / 10000;
    return `${Number.isInteger(man) ? man : man.toFixed(1)}만`;
  }
  return n.toLocaleString('ko-KR');
}

export function formatSchedule(days = [], time = '') {
  const dayText =
    Array.isArray(days) && days.length > 0
      ? days
          .map((d) => DAY_NAMES[d])
          .filter(Boolean)
          .join('·')
      : '요일 미정';
  return time ? `${dayText} ${time}` : dayText;
}

export function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function getMonthCalendarDays(ym) {
  const [y, m] = ym.split('-').map(Number);
  const firstDay = new Date(y, m - 1, 1);
  const startDow = firstDay.getDay();
  const daysInMonth = new Date(y, m, 0).getDate();
  const prevMonthDays = new Date(y, m - 1, 0).getDate();

  const cells = [];

  for (let i = startDow - 1; i >= 0; i--) {
    const day = prevMonthDays - i;
    const prevYm = shiftMonth(ym, -1);
    cells.push({
      dateStr: `${prevYm}-${pad2(day)}`,
      day,
      isCurrentMonth: false
    });
  }

  for (let day = 1; day <= daysInMonth; day++) {
    cells.push({
      dateStr: `${ym}-${pad2(day)}`,
      day,
      isCurrentMonth: true
    });
  }

  const nextYm = shiftMonth(ym, 1);
  let nextDay = 1;
  while (cells.length % 7 !== 0) {
    cells.push({
      dateStr: `${nextYm}-${pad2(nextDay)}`,
      day: nextDay,
      isCurrentMonth: false
    });
    nextDay++;
  }

  return cells;
}

export function getDatesForWeekdaysInMonth(ym, weekdays = []) {
  if (!Array.isArray(weekdays) || weekdays.length === 0) return [];
  const [y, m] = ym.split('-').map(Number);
  const daysInMonth = new Date(y, m, 0).getDate();
  const set = new Set(weekdays.map(Number));
  const dates = [];
  for (let d = 1; d <= daysInMonth; d++) {
    const dow = new Date(y, m - 1, d).getDay();
    if (set.has(dow)) {
      dates.push(`${ym}-${pad2(d)}`);
    }
  }
  return dates;
}

export function isLessonCounted(lesson) {
  if (!lesson) return false;
  if (!lesson.counts_toward_cycle) return false;
  return lesson.status === 'completed' || lesson.status === 'makeup';
}

/**
 * 선불 회차제 기준 학생의 누적 충전/소진/잔여 횟수를 계산합니다.
 * 월이 바뀌어도 끊기지 않고 이어서 계산됩니다.
 */
export function computeStudentCredit(student, allLessons, allPayments) {
  const cycle = Math.max(1, Number(student.lessons_per_cycle) || 4);
  const initialCredit = Number(student.initial_credit_lessons) || 0;

  const studentPayments = allPayments
    .filter((p) => p.student_id === student.id && p.status !== 'unpaid')
    .sort((a, b) => (b.paid_at || b.billing_month || '').localeCompare(a.paid_at || a.billing_month || ''));

  const paidLessons = studentPayments.reduce((sum, p) => {
    const added = p.lessons_added !== undefined && p.lessons_added !== null ? Number(p.lessons_added) : cycle;
    return sum + (Number.isFinite(added) ? added : cycle);
  }, 0);

  const totalCredited = initialCredit + paidLessons;
  const totalCompleted = allLessons.filter((l) => l.student_id === student.id && isLessonCounted(l)).length;
  const remaining = totalCredited - totalCompleted;

  let level = 'ok';
  let statusText = `잔여 ${remaining}회`;
  let badgeClass = 'badge-paid';

  if (remaining < 0) {
    level = 'overdue';
    statusText = `선불 미납 (${Math.abs(remaining)}회 초과)`;
    badgeClass = 'badge-unpaid';
  } else if (remaining === 0) {
    level = 'due';
    statusText = '소진 완료 · 납부 필요';
    badgeClass = 'badge-unpaid';
  } else if (remaining === 1) {
    level = 'soon';
    statusText = '잔여 1회 · 곧 납부';
    badgeClass = 'badge-partial';
  }

  let inCycleDone = cycle;
  let inCyclePct = 100;
  if (remaining > 0) {
    const inCycleRemaining = ((remaining - 1) % cycle) + 1;
    inCycleDone = cycle - inCycleRemaining;
    inCyclePct = Math.round((inCycleDone / cycle) * 100);
  }

  return {
    cycle,
    totalCredited,
    totalCompleted,
    remaining,
    level,
    statusText,
    badgeClass,
    inCycleDone,
    inCyclePct,
    needsPayment: remaining <= 0,
    soonDue: remaining === 1,
    paymentCount: studentPayments.length,
    nextCycleNumber: studentPayments.length + 1,
    lastPayment: studentPayments[0] || null
  };
}

export function buildDemoSeed() {
  const today = getTodayStr();
  const currentMonth = today.slice(0, 7);
  const prevMonth = shiftMonth(currentMonth, -1);
  const prev2Month = shiftMonth(currentMonth, -2);
  const todayDow = new Date().getDay();

  const students = [
    {
      id: '11111111-1111-4111-8111-111111111111',
      name: '김서윤',
      phone: '010-2345-6789',
      parent_phone: '010-9876-5432',
      schedule_days: [todayDow],
      lesson_time: '15:30',
      lesson_duration: 40,
      lessons_per_cycle: 4,
      monthly_fee: 160000,
      initial_credit_lessons: 0,
      textbook: '체르니 100 · 소나티네 1권',
      memo: '오른손 트릴 연습 집중 중 (잔여 1회 · 곧 다음 선불 안내)',
      color: '#8B6B43',
      status: 'active',
      started_at: `${prev2Month}-02`
    },
    {
      id: '22222222-2222-4222-8222-222222222222',
      name: '이도현',
      phone: '',
      parent_phone: '010-4412-8821',
      schedule_days: [1, 4],
      lesson_time: '16:30',
      lesson_duration: 40,
      lessons_per_cycle: 8,
      monthly_fee: 260000,
      initial_credit_lessons: 0,
      textbook: '바이엘 하권 85번',
      memo: '주 2회 8회권 선불 진행 중',
      color: '#2D7A5E',
      status: 'active',
      started_at: `${prev2Month}-05`
    },
    {
      id: '33333333-3333-4333-8333-333333333333',
      name: '박지아',
      phone: '010-7712-3390',
      parent_phone: '',
      schedule_days: [todayDow],
      lesson_time: '19:00',
      lesson_duration: 50,
      lessons_per_cycle: 4,
      monthly_fee: 200000,
      initial_credit_lessons: 0,
      textbook: '성인 취미 · 이루마 / 지브리 OST',
      memo: '4회 소진 완료 → 오늘 수업 전 다음 4회 선불 입금 예정',
      color: '#4B659A',
      status: 'active',
      started_at: `${prevMonth}-01`
    },
    {
      id: '44444444-4444-4444-8444-444444444444',
      name: '최민준',
      phone: '',
      parent_phone: '010-5591-1204',
      schedule_days: [3],
      lesson_time: '14:30',
      lesson_duration: 40,
      lessons_per_cycle: 4,
      monthly_fee: 150000,
      initial_credit_lessons: 0,
      textbook: '어드벤처 2A',
      memo: '4회 끝나고 1회 먼저 수업함 (선불 입금 대기)',
      color: '#B06A4B',
      status: 'active',
      started_at: `${prev2Month}-10`
    }
  ];

  // 김서윤: 4회 결제 완료, 완료 3회 -> 잔여 1회 (곧 납부)
  // 이도현: 8회 결제 완료, 완료 3회 -> 잔여 5회 (여유)
  // 박지아: 4회 결제 완료, 완료 4회 -> 잔여 0회 (소진 완료 · 납부 필요)
  // 최민준: 4회 결제 완료, 완료 5회 -> 잔여 -1회 (선불 미납 · 1회 초과)
  const lessons = [
    // 김서윤 (전달 1회 + 이번 달 2회 = 3회 완료, 월 넘김 연속 카운트 예시!)
    {
      id: 'a1011111-1111-4111-8111-111111111111',
      student_id: students[0].id,
      lesson_date: `${prevMonth}-26`,
      lesson_time: '15:30',
      billing_month: prevMonth,
      status: 'completed',
      counts_toward_cycle: true,
      memo: '체르니 100 31번 통과'
    },
    {
      id: 'a1111111-1111-4111-8111-111111111111',
      student_id: students[0].id,
      lesson_date: `${currentMonth}-04`,
      lesson_time: '15:30',
      billing_month: currentMonth,
      status: 'completed',
      counts_toward_cycle: true,
      memo: '체르니 100 32번 통과'
    },
    {
      id: 'a2222222-2222-4222-8222-222222222222',
      student_id: students[0].id,
      lesson_date: `${currentMonth}-11`,
      lesson_time: '15:30',
      billing_month: currentMonth,
      status: 'completed',
      counts_toward_cycle: true,
      memo: '소나티네 1악장 양손 맞춤'
    },
    {
      id: 'a3333333-3333-4333-8333-333333333333',
      student_id: students[0].id,
      lesson_date: today,
      lesson_time: '15:30',
      billing_month: currentMonth,
      status: 'scheduled',
      counts_toward_cycle: true,
      memo: '이번 회차 4번째(마지막) 수업 예정'
    },
    // 이도현 (8회 중 3회 완료 -> 잔여 5회)
    {
      id: 'a5111111-5555-4555-8555-555555555555',
      student_id: students[1].id,
      lesson_date: `${currentMonth}-05`,
      lesson_time: '16:30',
      billing_month: currentMonth,
      status: 'completed',
      counts_toward_cycle: true,
      memo: '바이엘 84번 완료'
    },
    {
      id: 'a5222222-5555-4555-8555-555555555555',
      student_id: students[1].id,
      lesson_date: `${currentMonth}-08`,
      lesson_time: '16:30',
      billing_month: currentMonth,
      status: 'completed',
      counts_toward_cycle: true,
      memo: '바이엘 85번 왼손 연습'
    },
    {
      id: 'a5333333-5555-4555-8555-555555555555',
      student_id: students[1].id,
      lesson_date: `${currentMonth}-12`,
      lesson_time: '16:30',
      billing_month: currentMonth,
      status: 'completed',
      counts_toward_cycle: true,
      memo: '바이엘 85번 양손 완성'
    },
    // 박지아 (4회 중 4회 완료 -> 잔여 0회, 오늘 예정 1건)
    {
      id: 'a4011111-4444-4444-8444-444444444444',
      student_id: students[2].id,
      lesson_date: `${prevMonth}-20`,
      lesson_time: '19:00',
      billing_month: prevMonth,
      status: 'completed',
      counts_toward_cycle: true,
      memo: '하울의 움직이는 성 도입부'
    },
    {
      id: 'a4022222-4444-4444-8444-444444444444',
      student_id: students[2].id,
      lesson_date: `${prevMonth}-27`,
      lesson_time: '19:00',
      billing_month: prevMonth,
      status: 'completed',
      counts_toward_cycle: true,
      memo: '중반부 왼손 아르페지오'
    },
    {
      id: 'a4033333-4444-4444-8444-444444444444',
      student_id: students[2].id,
      lesson_date: `${currentMonth}-07`,
      lesson_time: '19:00',
      billing_month: currentMonth,
      status: 'completed',
      counts_toward_cycle: true,
      memo: '페달링 타이밍 교정'
    },
    {
      id: 'a4044444-4444-4444-8444-444444444444',
      student_id: students[2].id,
      lesson_date: `${currentMonth}-14`,
      lesson_time: '19:00',
      billing_month: currentMonth,
      status: 'completed',
      counts_toward_cycle: true,
      memo: '4회 소진 완료!'
    },
    {
      id: 'a4444444-4444-4444-8444-444444444444',
      student_id: students[2].id,
      lesson_date: today,
      lesson_time: '19:00',
      billing_month: currentMonth,
      status: 'scheduled',
      counts_toward_cycle: true,
      memo: '새 회차 시작 예정 (선불 납부 안내)'
    },
    // 최민준 (4회 결제 후 5회 완료 -> 1회 초과 미납!)
    {
      id: 'a6111111-6666-4666-8666-666666666666',
      student_id: students[3].id,
      lesson_date: `${prevMonth}-22`,
      lesson_time: '14:30',
      billing_month: prevMonth,
      status: 'completed',
      counts_toward_cycle: true,
      memo: '어드벤처 2A 20쪽'
    },
    {
      id: 'a6222222-6666-4666-8666-666666666666',
      student_id: students[3].id,
      lesson_date: `${prevMonth}-29`,
      lesson_time: '14:30',
      billing_month: prevMonth,
      status: 'completed',
      counts_toward_cycle: true,
      memo: '어드벤처 2A 24쪽'
    },
    {
      id: 'a6333333-6666-4666-8666-666666666666',
      student_id: students[3].id,
      lesson_date: `${currentMonth}-06`,
      lesson_time: '14:30',
      billing_month: currentMonth,
      status: 'completed',
      counts_toward_cycle: true,
      memo: '어드벤처 2A 28쪽'
    },
    {
      id: 'a6444444-6666-4666-8666-666666666666',
      student_id: students[3].id,
      lesson_date: `${currentMonth}-13`,
      lesson_time: '14:30',
      billing_month: currentMonth,
      status: 'completed',
      counts_toward_cycle: true,
      memo: '4회 소진 완료'
    },
    {
      id: 'a6555555-6666-4666-8666-666666666666',
      student_id: students[3].id,
      lesson_date: `${currentMonth}-20`,
      lesson_time: '14:30',
      billing_month: currentMonth,
      status: 'completed',
      counts_toward_cycle: true,
      memo: '새 회차 1번째 수업 (선불 입금 대기)'
    }
  ];

  const payments = [
    {
      id: 'p1111111-1111-4111-8111-111111111111',
      student_id: students[0].id,
      billing_month: prevMonth,
      expected_amount: 160000,
      paid_amount: 160000,
      lessons_added: 4,
      cycle_number: 1,
      status: 'paid',
      paid_at: `${prevMonth}-24`,
      payment_method: 'transfer',
      memo: '1회차 4회 선불 입금'
    },
    {
      id: 'p2222222-2222-4222-8222-222222222222',
      student_id: students[1].id,
      billing_month: currentMonth,
      expected_amount: 260000,
      paid_amount: 260000,
      lessons_added: 8,
      cycle_number: 1,
      status: 'paid',
      paid_at: `${currentMonth}-03`,
      payment_method: 'transfer',
      memo: '8회권 선불 계좌이체'
    },
    {
      id: 'p3333333-3333-4333-8333-333333333333',
      student_id: students[2].id,
      billing_month: prevMonth,
      expected_amount: 200000,
      paid_amount: 200000,
      lessons_added: 4,
      cycle_number: 1,
      status: 'paid',
      paid_at: `${prevMonth}-18`,
      payment_method: 'transfer',
      memo: '1회차 4회 선불'
    },
    {
      id: 'p4444444-4444-4444-8444-444444444444',
      student_id: students[3].id,
      billing_month: prevMonth,
      expected_amount: 150000,
      paid_amount: 150000,
      lessons_added: 4,
      cycle_number: 1,
      status: 'paid',
      paid_at: `${prevMonth}-20`,
      payment_method: 'cash',
      memo: '1회차 4회 선불'
    }
  ];

  return { students, lessons, payments };
}
