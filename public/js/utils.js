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

const STUDIO_PROFILE_KEY = 'kkomjirak_studio_profile_v1';

export function loadStudioProfile() {
  const defaults = {
    studioName: '꼼지락 피아노',
    bankName: '',
    accountNumber: '',
    accountHolder: ''
  };
  try {
    const raw = localStorage.getItem(STUDIO_PROFILE_KEY);
    if (!raw) return defaults;
    return { ...defaults, ...JSON.parse(raw) };
  } catch {
    return defaults;
  }
}

export function saveStudioProfile(profile) {
  localStorage.setItem(STUDIO_PROFILE_KEY, JSON.stringify(profile));
}

export async function copyToClipboard(text) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // fallback below
    }
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.top = '-9999px';
  ta.style.left = '-9999px';
  document.body.appendChild(ta);
  ta.select();
  ta.setSelectionRange(0, text.length);
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  ta.remove();
  return ok;
}

export function buildBillingMessage(student, credit, allLessons, options = {}) {
  const profile = options.profile || loadStudioProfile();
  const studioName = (profile.studioName || '꼼지락 피아노').trim();
  const cycle = Math.max(1, Number(student.lessons_per_cycle) || 4);
  const feeText = formatCurrency(student.monthly_fee);
  const template = options.template || (student.parent_phone ? 'parent' : 'adult');
  const includeDates = options.includeDates !== false;
  const includeTextbook = Boolean(options.includeTextbook);

  const accountParts = [profile.bankName, profile.accountNumber].map((x) => (x || '').trim()).filter(Boolean);
  let accountLine = '';
  if (accountParts.length > 0) {
    const holder = (profile.accountHolder || '').trim();
    accountLine = `• 입금 계좌: ${accountParts.join(' ')}${holder ? ` (${holder})` : ''}`;
  }

  let datesLine = '';
  if (includeDates && Array.isArray(allLessons)) {
    const completedDates = allLessons
      .filter((l) => l.student_id === student.id && isLessonCounted(l))
      .sort((a, b) => (a.lesson_date || '').localeCompare(b.lesson_date || ''))
      .slice(-cycle)
      .map((l) => {
        const [, m, d] = (l.lesson_date || '').split('-').map(Number);
        return m && d ? `${m}/${d}` : '';
      })
      .filter(Boolean);

    if (completedDates.length > 0) {
      datesLine = `• 최근 진행 수업: ${completedDates.join(', ')}`;
    }
  }

  const isMonthly = student.billing_type === 'monthly';
  const payDay = Math.min(31, Math.max(1, Number(student.payment_day) || 1));
  const currentMonthNum = Number(getCurrentMonthStr().split('-')[1]);

  const textbookLine =
    includeTextbook && student.textbook
      ? `\n현재 「${student.textbook}」 과정도 차근차근 정말 잘 따라오고 있어요 ✨\n`
      : '';

  if (isMonthly) {
    const monthlyInfoLines = [
      `• 수업 안내: ${currentMonthNum}월 정기 레슨 (매월 ${payDay}일 납부)`,
      `• 월 수강료: ${feeText}`,
      datesLine,
      accountLine
    ].filter(Boolean);

    if (template === 'soon') {
      const isParent = Boolean(student.parent_phone);
      const greeting = isParent ? '안녕하세요, 어머님!' : `안녕하세요, ${student.name}님!`;
      const subject = isParent ? `${student.name} 학생` : `${student.name}님`;
      return [
        `${greeting} ${studioName}입니다 🎹`,
        `곧 ${currentMonthNum}월 정기 수강료 납부일(매월 ${payDay}일)이 다가와 미리 안내드려요 😊`,
        textbookLine.trim(),
        `${subject}의 ${currentMonthNum}월 레슨 수강료는 아래 내용 참고하시어 편하신 시간에 입금 부탁드립니다.`,
        monthlyInfoLines.join('\n'),
        isParent
          ? '궁금하신 점 있으시면 언제든 편하게 말씀해 주세요. 늘 감사드립니다! 💛'
          : '궁금한 점 있으시면 언제든 편하게 연락 주세요. 이번 달도 즐겁게 연주해요! 💛'
      ]
        .filter(Boolean)
        .join('\n\n');
    }

    if (template === 'adult') {
      return [
        `안녕하세요, ${student.name}님! ${studioName}입니다 🎹`,
        `늘 즐겁고 성실하게 레슨에 함께해 주셔서 감사드려요 😊`,
        textbookLine.trim(),
        `매월 ${payDay}일 정기 납부일에 맞춰 ${currentMonthNum}월 레슨 수강료 안내드립니다.`,
        monthlyInfoLines.join('\n'),
        '편하실 때 입금해 주시면 확인 후 바로 말씀드릴게요.\n이번 달에도 즐겁게 연주해요! 🎶'
      ]
        .filter(Boolean)
        .join('\n\n');
    }

    return [
      `안녕하세요, 어머님! ${studioName}입니다 🎹`,
      `늘 즐겁고 성실하게 레슨에 참여해 주는 ${student.name} 학생 덕분에 매 시간 정말 기쁘고 고마워요 😊`,
      textbookLine.trim(),
      `매월 ${payDay}일 정기 납부일에 맞춰 ${currentMonthNum}월 정규 레슨 수강료 안내드립니다.`,
      monthlyInfoLines.join('\n'),
      '편하신 시간에 입금해 주시면 확인 후 말씀드릴게요.\n늘 믿고 맡겨 주셔서 진심으로 감사드리며, 이번 달도 즐겁게 레슨하겠습니다! 💛'
    ]
      .filter(Boolean)
      .join('\n\n');
  }

  const infoLines = [
    `• 수업 안내: 정규 ${cycle}회 (선불)`,
    `• 수강료: ${feeText}`,
    datesLine,
    accountLine
  ].filter(Boolean);

  if (template === 'soon') {
    const isParent = Boolean(student.parent_phone);
    const greeting = isParent ? '안녕하세요, 어머님!' : `안녕하세요, ${student.name}님!`;
    const subject = isParent ? `${student.name} 학생의` : `${student.name}님의`;
    return [
      `${greeting} ${studioName}입니다 🎹`,
      `${subject} 이번 ${cycle}회 정규 레슨 중 이제 마지막 1회 수업만 남아 미리 안내드려요 😊`,
      textbookLine.trim(),
      `다음 ${cycle}회 정규 레슨 시작 전 편하신 시간에 수강료 입금 부탁드립니다.`,
      infoLines.join('\n'),
      isParent
        ? '궁금하신 점 있으시면 언제든 편하게 말씀해 주세요. 늘 감사드립니다! 💛'
        : '궁금한 점 있으시면 언제든 편하게 연락 주세요. 다음 시간에도 즐겁게 만나요! 💛'
    ]
      .filter(Boolean)
      .join('\n\n');
  }

  if (template === 'adult') {
    const extraNotice =
      credit && credit.remaining < 0
        ? `이번 ${cycle}회 정규 레슨이 마무리되어 새 회차(${Math.abs(credit.remaining)}회 진행)가 시작되었어요 😊`
        : `이번 ${cycle}회 정규 레슨을 모두 알차게 마무리하셨어요! 그동안 정말 수고 많으셨습니다 😊`;

    return [
      `안녕하세요, ${student.name}님! ${studioName}입니다 🎹`,
      extraNotice,
      textbookLine.trim(),
      `다가오는 다음 ${cycle}회 레슨 수강료 안내드려요.`,
      infoLines.join('\n'),
      '편하실 때 입금해 주시면 확인 후 바로 말씀드릴게요.\n다음 레슨에서도 즐겁게 연주해요! 🎶'
    ]
      .filter(Boolean)
      .join('\n\n');
  }

  // Default: 'parent' (학부모님용 정중·따뜻한 말투)
  const parentOpening =
    credit && credit.remaining < 0
      ? `${student.name} 학생과 함께한 ${cycle}회 정규 레슨이 잘 마무리되어 새 회차 수업이 시작되었습니다.\n매번 성실하게 참여해 주어서 정말 기특하고 고마워요 😊`
      : `${student.name} 학생과 함께한 이번 ${cycle}회 정규 레슨이 모두 잘 마무리되었습니다.\n매번 즐겁고 성실하게 참여해 주어서 정말 기특하고 고마워요 😊`;

  return [
    `안녕하세요, 어머님! ${studioName}입니다 🎹`,
    parentOpening,
    textbookLine.trim(),
    `다가오는 다음 ${cycle}회 정규 레슨 수강료 안내드립니다.`,
    infoLines.join('\n'),
    '편하신 시간에 입금해 주시면 확인 후 말씀드릴게요.\n늘 믿고 맡겨 주셔서 진심으로 감사드리며, 다음 레슨에서도 즐겁게 만나요! 💛'
  ]
    .filter(Boolean)
    .join('\n\n');
}

/**
 * 학생의 납부 기준(횟수 기준 선불 / 매월 같은 날 납부)에 따라
 * 현재 잔여 횟수 또는 당월 납부 상태를 통합 계산합니다.
 */
export function computeStudentCredit(student, allLessons, allPayments) {
  const billingType = student.billing_type === 'monthly' ? 'monthly' : 'cycle';
  const cycle = Math.max(1, Number(student.lessons_per_cycle) || 4);
  const paymentDay = Math.min(31, Math.max(1, Number(student.payment_day) || 1));

  const studentPayments = allPayments
    .filter((p) => p.student_id === student.id && p.status !== 'unpaid')
    .sort((a, b) => (b.paid_at || b.billing_month || '').localeCompare(a.paid_at || a.billing_month || ''));

  const totalCompleted = allLessons.filter((l) => l.student_id === student.id && isLessonCounted(l)).length;

  // --- 유형 1: 매월 같은 날 납부 (월정기) ---
  if (billingType === 'monthly') {
    const todayStr = getTodayStr();
    const currentMonth = todayStr.slice(0, 7);
    const [y, m, d] = todayStr.split('-').map(Number);
    const daysInMonth = new Date(y, m, 0).getDate();
    const effectiveDueDay = Math.min(paymentDay, daysInMonth);

    const monthCompleted = allLessons.filter(
      (l) => l.student_id === student.id && (l.lesson_date || '').startsWith(currentMonth) && isLessonCounted(l)
    ).length;

    const currentMonthPayment = studentPayments.find(
      (p) => p.billing_month === currentMonth || (p.paid_at || '').startsWith(currentMonth)
    );

    const currentMonthPaid = Boolean(currentMonthPayment);
    const daysUntilDue = effectiveDueDay - d;

    let level = 'ok';
    let statusText = `${m}월 납부 완료`;
    let badgeClass = 'badge-paid';
    let needsPayment = false;
    let soonDue = false;
    let sortPriority = 3;

    if (!currentMonthPaid) {
      if (daysUntilDue <= 0) {
        level = 'due';
        statusText = `${m}월 미납 (매월 ${paymentDay}일)`;
        badgeClass = 'badge-unpaid';
        needsPayment = true;
        sortPriority = 1;
      } else if (daysUntilDue <= 3) {
        level = 'soon';
        statusText = `매월 ${paymentDay}일 납부 (D-${daysUntilDue})`;
        badgeClass = 'badge-partial';
        soonDue = true;
        sortPriority = 2;
      } else {
        level = 'ok';
        statusText = `매월 ${paymentDay}일 납부 예정`;
        badgeClass = 'badge-scheduled';
        sortPriority = 3;
      }
    }

    return {
      billingType: 'monthly',
      paymentDay,
      currentMonth,
      currentMonthNum: m,
      currentMonthPaid,
      monthCompleted,
      cycle,
      totalCredited: 0,
      totalCompleted,
      remaining: currentMonthPaid ? 99 : needsPayment ? 0 : 1,
      level,
      statusText,
      badgeClass,
      inCycleDone: monthCompleted,
      inCyclePct: Math.min(100, Math.round((monthCompleted / cycle) * 100)),
      needsPayment,
      soonDue,
      sortPriority,
      paymentCount: studentPayments.length,
      nextCycleNumber: studentPayments.length + 1,
      lastPayment: studentPayments[0] || null
    };
  }

  // --- 유형 2: 횟수 기준 선불 회차제 (4회/8회 등) ---
  const initialCredit = Number(student.initial_credit_lessons) || 0;
  const paidLessons = studentPayments.reduce((sum, p) => {
    const added = p.lessons_added !== undefined && p.lessons_added !== null ? Number(p.lessons_added) : cycle;
    return sum + (Number.isFinite(added) ? added : cycle);
  }, 0);

  const totalCredited = initialCredit + paidLessons;
  const remaining = totalCredited - totalCompleted;

  let level = 'ok';
  let statusText = `잔여 ${remaining}회`;
  let badgeClass = 'badge-paid';
  let sortPriority = 3;

  if (remaining < 0) {
    level = 'overdue';
    statusText = `선불 미납 (${Math.abs(remaining)}회 초과)`;
    badgeClass = 'badge-unpaid';
    sortPriority = 0;
  } else if (remaining === 0) {
    level = 'due';
    statusText = '소진 완료 · 납부 필요';
    badgeClass = 'badge-unpaid';
    sortPriority = 1;
  } else if (remaining === 1) {
    level = 'soon';
    statusText = '잔여 1회 · 곧 납부';
    badgeClass = 'badge-partial';
    sortPriority = 2;
  }

  let inCycleDone = cycle;
  let inCyclePct = 100;
  if (remaining > 0) {
    const inCycleRemaining = ((remaining - 1) % cycle) + 1;
    inCycleDone = cycle - inCycleRemaining;
    inCyclePct = Math.round((inCycleDone / cycle) * 100);
  }

  return {
    billingType: 'cycle',
    paymentDay,
    currentMonth: getCurrentMonthStr(),
    currentMonthNum: Number(getCurrentMonthStr().split('-')[1]),
    currentMonthPaid: false,
    monthCompleted: 0,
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
    sortPriority,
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
      billing_type: 'cycle',
      payment_day: 1,
      initial_credit_lessons: 0,
      textbook: '어드벤처 2A',
      memo: '4회 끝나고 1회 먼저 수업함 (선불 입금 대기)',
      color: '#B06A4B',
      status: 'active',
      started_at: `${prev2Month}-10`
    },
    {
      id: '55555555-5555-4555-8555-555555555555',
      name: '정하은',
      phone: '',
      parent_phone: '010-3321-7790',
      schedule_days: [2, 5],
      lesson_time: '17:00',
      lesson_duration: 40,
      lessons_per_cycle: 8,
      monthly_fee: 240000,
      billing_type: 'monthly',
      payment_day: 10,
      initial_credit_lessons: 0,
      textbook: '체르니 30 · 부르크뮐러',
      memo: '매월 10일 정기 납부 회원 (예시)',
      color: '#7A5B95',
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
