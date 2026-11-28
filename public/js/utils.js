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
  paid: '납부 완료',
  partial: '부분 납부',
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
  const dayText = Array.isArray(days) && days.length > 0
    ? days.map((d) => DAY_NAMES[d]).filter(Boolean).join('·')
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

  // Previous month tail
  for (let i = startDow - 1; i >= 0; i--) {
    const day = prevMonthDays - i;
    const prevYm = shiftMonth(ym, -1);
    cells.push({
      dateStr: `${prevYm}-${pad2(day)}`,
      day,
      isCurrentMonth: false
    });
  }

  // Current month
  for (let day = 1; day <= daysInMonth; day++) {
    cells.push({
      dateStr: `${ym}-${pad2(day)}`,
      day,
      isCurrentMonth: true
    });
  }

  // Next month head to fill complete weeks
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
      payment_day: 1,
      textbook: '체르니 100 · 소나티네 1권',
      memo: '오른손 트릴 연습 집중 중, 콩쿠르 준비 고려',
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
      payment_day: 5,
      textbook: '바이엘 하권 85번',
      memo: '박자감 좋음, 왼손 코드 반주 연습 중',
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
      payment_day: 10,
      textbook: '성인 취미 · 이루마 / 지브리 OST',
      memo: '직장인 취미반, 페달링 연습 진행 중',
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
      payment_day: 1,
      textbook: '어드벤처 2A',
      memo: '수업 집중력 우수',
      color: '#B06A4B',
      status: 'active',
      started_at: `${prev2Month}-10`
    }
  ];

  const lessons = [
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
      memo: '트릴 속도 올리기 체크 예정'
    },
    {
      id: 'a4444444-4444-4444-8444-444444444444',
      student_id: students[2].id,
      lesson_date: today,
      lesson_time: '19:00',
      billing_month: currentMonth,
      status: 'scheduled',
      counts_toward_cycle: true,
      memo: '하울의 움직이는 성 중반부'
    },
    {
      id: 'a5555555-5555-4555-8555-555555555555',
      student_id: students[1].id,
      lesson_date: `${currentMonth}-05`,
      lesson_time: '16:30',
      billing_month: currentMonth,
      status: 'completed',
      counts_toward_cycle: true,
      memo: '바이엘 84번 완료'
    },
    {
      id: 'a6666666-6666-4666-8666-666666666666',
      student_id: students[3].id,
      lesson_date: `${currentMonth}-06`,
      lesson_time: '14:30',
      billing_month: currentMonth,
      status: 'completed',
      counts_toward_cycle: true,
      memo: '어드벤처 2A 24쪽'
    },
    {
      id: 'a7777777-7777-4777-8777-777777777777',
      student_id: students[3].id,
      lesson_date: `${currentMonth}-13`,
      lesson_time: '14:30',
      billing_month: currentMonth,
      status: 'completed',
      counts_toward_cycle: true,
      memo: '어드벤처 2A 28쪽'
    },
    {
      id: 'a8888888-8888-4888-8888-888888888888',
      student_id: students[3].id,
      lesson_date: `${currentMonth}-20`,
      lesson_time: '14:30',
      billing_month: currentMonth,
      status: 'completed',
      counts_toward_cycle: true,
      memo: '어드벤처 2A 31쪽'
    },
    {
      id: 'a9999999-9999-4999-8999-999999999999',
      student_id: students[3].id,
      lesson_date: `${currentMonth}-27`,
      lesson_time: '14:30',
      billing_month: currentMonth,
      status: 'completed',
      counts_toward_cycle: true,
      memo: '4회차 완료! 다음 달 교재 변경 예정'
    }
  ];

  const payments = [
    {
      id: 'p1111111-1111-4111-8111-111111111111',
      student_id: students[0].id,
      billing_month: currentMonth,
      expected_amount: 160000,
      paid_amount: 160000,
      status: 'paid',
      paid_at: `${currentMonth}-02`,
      payment_method: 'transfer',
      memo: '어머니 계좌이체'
    },
    {
      id: 'p2222222-2222-4222-8222-222222222222',
      student_id: students[1].id,
      billing_month: currentMonth,
      expected_amount: 260000,
      paid_amount: 0,
      status: 'unpaid',
      paid_at: null,
      payment_method: 'transfer',
      memo: ''
    },
    {
      id: 'p3333333-3333-4333-8333-333333333333',
      student_id: students[2].id,
      billing_month: currentMonth,
      expected_amount: 200000,
      paid_amount: 200000,
      status: 'paid',
      paid_at: `${currentMonth}-08`,
      payment_method: 'transfer',
      memo: ''
    },
    {
      id: 'p4444444-4444-4444-8444-444444444444',
      student_id: students[3].id,
      billing_month: currentMonth,
      expected_amount: 150000,
      paid_amount: 0,
      status: 'unpaid',
      paid_at: null,
      payment_method: 'transfer',
      memo: ''
    },
    // Previous months for revenue report chart
    {
      id: 'p5555555-5555-4555-8555-555555555555',
      student_id: students[0].id,
      billing_month: prevMonth,
      expected_amount: 160000,
      paid_amount: 160000,
      status: 'paid',
      paid_at: `${prevMonth}-02`,
      payment_method: 'transfer',
      memo: ''
    },
    {
      id: 'p6666666-6666-4666-8666-666666666666',
      student_id: students[1].id,
      billing_month: prevMonth,
      expected_amount: 260000,
      paid_amount: 260000,
      status: 'paid',
      paid_at: `${prevMonth}-05`,
      payment_method: 'transfer',
      memo: ''
    },
    {
      id: 'p7777777-7777-4777-8777-777777777777',
      student_id: students[2].id,
      billing_month: prevMonth,
      expected_amount: 200000,
      paid_amount: 200000,
      status: 'paid',
      paid_at: `${prevMonth}-10`,
      payment_method: 'transfer',
      memo: ''
    },
    {
      id: 'p8888888-8888-4888-8888-888888888888',
      student_id: students[3].id,
      billing_month: prevMonth,
      expected_amount: 150000,
      paid_amount: 150000,
      status: 'paid',
      paid_at: `${prevMonth}-03`,
      payment_method: 'cash',
      memo: ''
    },
    {
      id: 'p9999999-9999-4999-8999-999999999999',
      student_id: students[0].id,
      billing_month: prev2Month,
      expected_amount: 160000,
      paid_amount: 160000,
      status: 'paid',
      paid_at: `${prev2Month}-02`,
      payment_method: 'transfer',
      memo: ''
    },
    {
      id: 'paaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      student_id: students[1].id,
      billing_month: prev2Month,
      expected_amount: 260000,
      paid_amount: 260000,
      status: 'paid',
      paid_at: `${prev2Month}-05`,
      payment_method: 'transfer',
      memo: ''
    },
    {
      id: 'pbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      student_id: students[3].id,
      billing_month: prev2Month,
      expected_amount: 150000,
      paid_amount: 150000,
      status: 'paid',
      paid_at: `${prev2Month}-11`,
      payment_method: 'transfer',
      memo: ''
    }
  ];

  return { students, lessons, payments };
}
