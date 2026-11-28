import {
  checkAuthStatus,
  createLesson,
  createLessonsBulk,
  createStudent,
  deleteLesson,
  deleteStudent,
  disableDemoMode,
  enableDemoMode,
  getLessons,
  getPayments,
  getStudents,
  isDemoMode,
  login,
  logout,
  resetDemoData,
  updateLesson,
  updateStudent,
  upsertPayment
} from './api.js';

import {
  DAY_NAMES,
  LESSON_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  STUDENT_COLORS,
  STUDENT_STATUS_LABELS,
  escapeHtml,
  formatCurrency,
  formatCurrencyShort,
  formatDateKorean,
  formatMonthKorean,
  formatSchedule,
  getCurrentMonthStr,
  getDatesForWeekdaysInMonth,
  getMonthCalendarDays,
  getTodayStr,
  isLessonCounted,
  pad2,
  shiftMonth
} from './utils.js';

const appEl = document.getElementById('app');
const modalRoot = document.getElementById('modal-root');
const toastRoot = document.getElementById('toast-root');

const state = {
  auth: {
    loading: true,
    apiAvailable: true,
    configured: false,
    authenticated: false
  },
  tab: 'dashboard', // dashboard | students | calendar | payments | revenue
  month: getCurrentMonthStr(),
  selectedDate: getTodayStr(),
  reportYear: Number(getTodayStr().slice(0, 4)),
  studentFilter: 'active', // all | active | paused | ended
  studentSearch: '',
  paymentFilter: 'all', // all | unpaid | partial | paid
  students: [],
  lessons: [], // loaded for state.month
  payments: [], // loaded for state.month
  yearLessons: [], // loaded for state.reportYear
  yearPayments: [], // loaded for state.reportYear
  loadingData: false
};

// ---------------- Icons (inline SVG) ----------------

const ICONS = {
  piano: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M8 4v9M12 4v9M16 4v9"/><path d="M6.8 4v7.5h2.4V4M14.8 4v7.5h2.4V4" fill="currentColor"/></svg>`,
  home: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 10.5L12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 001 1h12a1 1 0 001-1V9.5"/></svg>`,
  users: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0113 0"/><circle cx="17" cy="9" r="2.5"/><path d="M16.5 14.2a5 5 0 015 5.8"/></svg>`,
  calendar: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="16" rx="2.5"/><path d="M16 3v4M8 3v4M3 10h18"/></svg>`,
  wallet: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2.5" y="5.5" width="19" height="13" rx="2.5"/><path d="M16 12h5.5"/><circle cx="16.5" cy="12" r="1" fill="currentColor"/></svg>`,
  chart: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 20h16"/><rect x="6" y="12" width="3" height="8" rx="1"/><rect x="11" y="7" width="3" height="13" rx="1"/><rect x="16" y="4" width="3" height="16" rx="1"/></svg>`,
  lock: `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 018 0v4"/></svg>`,
  plus: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M12 5v14M5 12h14"/></svg>`,
  close: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M6 6l12 12M18 6L6 18"/></svg>`
};

// ---------------- Toast ----------------

function showToast(message, isError = false) {
  const el = document.createElement('div');
  el.className = `toast ${isError ? 'error' : ''}`;
  el.textContent = message;
  toastRoot.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.2s';
    setTimeout(() => el.remove(), 220);
  }, 2600);
}

// ---------------- Data Helpers ----------------

function getStudentById(id) {
  return state.students.find((s) => s.id === id) || null;
}

function getMonthLessonsForStudent(studentId) {
  return state.lessons.filter((l) => l.student_id === studentId);
}

function getMonthCountedLessons(studentId) {
  return state.lessons.filter((l) => l.student_id === studentId && isLessonCounted(l)).length;
}

function getPaymentRowsForMonth() {
  const map = new Map();
  for (const p of state.payments) {
    map.set(p.student_id, p);
  }

  const rows = [];
  const seen = new Set();

  for (const student of state.students) {
    const existing = map.get(student.id);
    if (student.status === 'active' || existing) {
      seen.add(student.id);
      const expected = existing ? existing.expected_amount : student.monthly_fee;
      const paid = existing ? existing.paid_amount : 0;
      const status = existing ? existing.status : 'unpaid';
      rows.push({
        student,
        payment: existing || null,
        expected_amount: expected,
        paid_amount: paid,
        unpaid_amount: Math.max(0, expected - paid),
        status,
        paid_at: existing?.paid_at || null,
        payment_method: existing?.payment_method || 'transfer',
        memo: existing?.memo || ''
      });
    }
  }

  // Sort: unpaid -> partial -> paid, then name
  const order = { unpaid: 0, partial: 1, paid: 2 };
  rows.sort((a, b) => {
    const diff = (order[a.status] ?? 9) - (order[b.status] ?? 9);
    if (diff !== 0) return diff;
    return a.student.name.localeCompare(b.student.name, 'ko');
  });

  return rows;
}

function getMonthMetrics() {
  const paymentRows = getPaymentRowsForMonth();
  const totalExpected = paymentRows.reduce((sum, r) => sum + r.expected_amount, 0);
  const totalPaid = paymentRows.reduce((sum, r) => sum + r.paid_amount, 0);
  const totalUnpaid = paymentRows.reduce((sum, r) => sum + r.unpaid_amount, 0);
  const unpaidCount = paymentRows.filter((r) => r.status !== 'paid').length;
  const completedLessons = state.lessons.filter((l) => isLessonCounted(l)).length;
  const totalScheduled = state.lessons.filter((l) => l.status !== 'cancelled').length;
  const activeStudents = state.students.filter((s) => s.status === 'active').length;

  return {
    paymentRows,
    totalExpected,
    totalPaid,
    totalUnpaid,
    unpaidCount,
    completedLessons,
    totalScheduled,
    activeStudents,
    collectionRate: totalExpected > 0 ? Math.round((totalPaid / totalExpected) * 100) : 0
  };
}

// ---------------- Data Loading ----------------

async function loadMonthData() {
  state.loadingData = true;
  try {
    const [students, lessons, payments] = await Promise.all([
      getStudents(),
      getLessons({ month: state.month }),
      getPayments({ month: state.month })
    ]);
    state.students = students;
    state.lessons = lessons;
    state.payments = payments;
  } catch (err) {
    if (err.status === 401) {
      state.auth.authenticated = false;
      render();
      return;
    }
    showToast(err.message || '데이터를 불러오지 못했습니다.', true);
  } finally {
    state.loadingData = false;
  }
}

async function loadYearData() {
  try {
    const yearStr = String(state.reportYear);
    const [yearLessons, yearPayments] = await Promise.all([
      getLessons({ year: yearStr }),
      getPayments({ year: yearStr })
    ]);
    state.yearLessons = yearLessons;
    state.yearPayments = yearPayments;
  } catch (err) {
    showToast(err.message || '연간 통계를 불러오지 못했습니다.', true);
  }
}

async function refreshAll() {
  await loadMonthData();
  if (state.tab === 'revenue') {
    await loadYearData();
  }
  render();
}

// ---------------- Boot ----------------

async function init() {
  const status = await checkAuthStatus();
  state.auth = {
    loading: false,
    ...status
  };

  // 로컬 정적 미리보기 환경(Vercel Functions 미구동)에서는 즉시 데모 모드로 체험 가능하도록 자동 전환
  if (!status.apiAvailable) {
    enableDemoMode();
    state.auth.authenticated = true;
    await loadMonthData();
    render();
    return;
  }

  if (status.authenticated) {
    await loadMonthData();
  }
  render();
}

// ---------------- Rendering ----------------

function render() {
  if (state.auth.loading) return;

  if (!state.auth.authenticated && !isDemoMode()) {
    renderLoginScreen();
    return;
  }

  const metrics = getMonthMetrics();
  const navItems = [
    { id: 'dashboard', label: '홈', icon: ICONS.home },
    { id: 'students', label: '학생 관리', icon: ICONS.users },
    { id: 'calendar', label: '달력', icon: ICONS.calendar },
    { id: 'payments', label: '수강료', icon: ICONS.wallet, badge: metrics.unpaidCount || 0 },
    { id: 'revenue', label: '수익 리포트', icon: ICONS.chart }
  ];

  let pageHtml = '';
  if (state.tab === 'dashboard') pageHtml = renderDashboard(metrics);
  else if (state.tab === 'students') pageHtml = renderStudents(metrics);
  else if (state.tab === 'calendar') pageHtml = renderCalendar();
  else if (state.tab === 'payments') pageHtml = renderPayments(metrics);
  else if (state.tab === 'revenue') pageHtml = renderRevenue();

  appEl.innerHTML = `
    <div class="shell">
      <aside class="sidebar">
        <div class="brand-row">
          <div class="brand-icon" style="color:#FAF8F5">${ICONS.piano}</div>
          <div class="brand-text">
            <strong>아뜰리에 피아노</strong>
            <span>개인 레슨 관리 노트</span>
          </div>
        </div>
        <nav class="nav-list">
          ${navItems
            .map(
              (item) => `
            <button class="nav-item ${state.tab === item.id ? 'active' : ''}" data-nav="${item.id}">
              ${item.icon}
              <span>${item.label}</span>
              ${item.badge ? `<span class="nav-badge">${item.badge}</span>` : ''}
            </button>
          `
            )
            .join('')}
        </nav>
        <div class="sidebar-footer">
          <div class="mode-pill ${isDemoMode() ? 'demo' : ''}">
            ${isDemoMode() ? '로컬 미리보기(데모) 모드' : 'Supabase DB 연동됨'}
          </div>
          ${
            isDemoMode()
              ? `<button class="btn btn-secondary btn-sm btn-block" data-action="reset-demo">샘플 데이터 초기화</button>`
              : `<button class="btn btn-ghost btn-sm btn-block" data-action="logout">${ICONS.lock} 잠그기 (로그아웃)</button>`
          }
        </div>
      </aside>

      <div class="main-area">
        ${
          isDemoMode()
            ? `
          <div class="demo-banner">
            <span><strong>미리보기 모드:</strong> 현재 브라우저 임시 저장소로 체험 중입니다. Vercel에 배포하고 환경변수를 넣으면 Supabase DB와 비밀번호 잠금이 자동 활성화됩니다.</span>
            <button class="btn btn-secondary btn-xs" data-action="reset-demo">샘플 초기화</button>
          </div>
        `
            : ''
        }

        <header class="mobile-topbar">
          <div style="display:flex;align-items:center;gap:9px">
            <div class="brand-icon" style="width:32px;height:32px;border-radius:9px;color:#FAF8F5">${ICONS.piano}</div>
            <strong style="font-size:0.98rem">아뜰리에 피아노</strong>
          </div>
          ${
            isDemoMode()
              ? `<span class="badge badge-scheduled">미리보기</span>`
              : `<button class="btn btn-ghost btn-xs" data-action="logout">${ICONS.lock} 잠금</button>`
          }
        </header>

        <main class="content-wrap">
          ${pageHtml}
        </main>
      </div>

      <nav class="bottom-nav">
        ${navItems
          .map(
            (item) => `
          <button class="bottom-nav-btn ${state.tab === item.id ? 'active' : ''}" data-nav="${item.id}">
            ${item.icon}
            <span>${item.label}</span>
            ${item.badge ? `<span class="bottom-nav-dot"></span>` : ''}
          </button>
        `
          )
          .join('')}
      </nav>
    </div>
  `;

  bindGlobalEvents();
}

function renderLoginScreen() {
  const { configured } = state.auth;
  appEl.innerHTML = `
    <div class="login-shell">
      <div class="login-card">
        <div class="login-brand">
          <div class="piano-keys-badge" style="color:#FAF8F5">${ICONS.piano}</div>
          <h1>아뜰리에 피아노</h1>
          <p>선생님 전용 개인 레슨 관리 노트</p>
        </div>

        ${
          !configured
            ? `
          <div class="setup-box">
            <strong>초기 환경변수 설정이 필요합니다</strong>
            <p style="margin:8px 0">Vercel 프로젝트의 <b>Settings → Environment Variables</b>에 아래 3가지를 추가한 뒤 재배포해 주세요.</p>
            <ul style="margin:6px 0 0;padding-left:18px;line-height:1.8">
              <li><code>SUPABASE_URL</code></li>
              <li><code>SUPABASE_SERVICE_ROLE_KEY</code></li>
              <li><code>APP_PASSWORD</code> (접속용 비밀번호)</li>
            </ul>
          </div>
          <button class="btn btn-secondary btn-block" id="btn-enter-demo">먼저 데모 데이터로 화면 둘러보기</button>
        `
            : `
          <form id="login-form">
            <div class="form-field" style="margin-bottom:14px">
              <label for="login-password">비밀번호</label>
              <input id="login-password" type="password" placeholder="선생님 비밀번호를 입력하세요" autocomplete="current-password" required autofocus />
            </div>
            <div id="login-error" style="color:var(--danger);font-size:0.84rem;margin-bottom:12px;display:none"></div>
            <button type="submit" class="btn btn-dark btn-block">레슨 노트 열기</button>
          </form>
          <p style="text-align:center;font-size:0.78rem;color:var(--text-muted);margin:16px 0 0">
            로그인 후 30일간 이 기기에서 유지됩니다.
          </p>
        `
        }
      </div>
    </div>
  `;

  const demoBtn = document.getElementById('btn-enter-demo');
  if (demoBtn) {
    demoBtn.addEventListener('click', async () => {
      enableDemoMode();
      state.auth.authenticated = true;
      await loadMonthData();
      render();
    });
  }

  const form = document.getElementById('login-form');
  if (form) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const pwInput = document.getElementById('login-password');
      const errBox = document.getElementById('login-error');
      const submitBtn = form.querySelector('button[type="submit"]');
      errBox.style.display = 'none';
      submitBtn.disabled = true;
      submitBtn.textContent = '확인 중...';

      try {
        await login(pwInput.value);
        state.auth.authenticated = true;
        await loadMonthData();
        render();
        showToast('환영합니다! 오늘도 좋은 레슨 되세요.');
      } catch (err) {
        errBox.textContent = err.message || '비밀번호가 일치하지 않습니다.';
        errBox.style.display = 'block';
        pwInput.focus();
        pwInput.select();
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = '레슨 노트 열기';
      }
    });
  }
}

// ---------------- Tab 1: Dashboard ----------------

function renderPeriodSwitcher() {
  return `
    <div class="period-switcher">
      <button type="button" data-action="prev-month" title="이전 달">◀</button>
      <span class="period-label">${formatMonthKorean(state.month)}</span>
      <button type="button" data-action="next-month" title="다음 달">▶</button>
      <button type="button" data-action="this-month" style="color:var(--accent)">이번 달</button>
    </div>
  `;
}

function renderDashboard(metrics) {
  const todayStr = getTodayStr();
  const todayLessons = state.lessons
    .filter((l) => l.lesson_date === todayStr)
    .sort((a, b) => (a.lesson_time || '').localeCompare(b.lesson_time || ''));

  const completedCycleStudents = state.students
    .filter((s) => s.status === 'active')
    .map((s) => ({
      student: s,
      count: getMonthCountedLessons(s.id)
    }))
    .filter((x) => x.count >= x.student.lessons_per_cycle);

  const unpaidRows = metrics.paymentRows.filter((r) => r.status !== 'paid');

  return `
    <div class="page-header">
      <div class="page-title-group">
        <h2>${formatDateKorean(todayStr)}</h2>
        <p>${formatMonthKorean(state.month)} 레슨과 수강료 현황을 한눈에 확인하세요.</p>
      </div>
      <div class="header-controls">
        ${renderPeriodSwitcher()}
        <button class="btn btn-primary" data-action="open-lesson-modal">${ICONS.plus} 수업 기록</button>
      </div>
    </div>

    <section class="kpi-grid">
      <div class="kpi-card clickable" data-nav="revenue">
        <div class="kpi-label">
          <span>${formatMonthKorean(state.month)} 실수입</span>
          <span class="badge badge-paid">${metrics.collectionRate}%</span>
        </div>
        <div class="kpi-value" style="color:var(--success)">${formatCurrency(metrics.totalPaid)}</div>
        <div class="progress-track" style="margin-top:4px">
          <div class="progress-fill done" style="width:${Math.min(100, metrics.collectionRate)}%"></div>
        </div>
        <div class="kpi-sub">예상 청구 ${formatCurrency(metrics.totalExpected)}</div>
      </div>

      <div class="kpi-card clickable" data-action="goto-unpaid">
        <div class="kpi-label">
          <span>미납 수강료</span>
          ${metrics.unpaidCount > 0 ? `<span class="badge badge-unpaid">${metrics.unpaidCount}명</span>` : `<span class="badge badge-paid">완료</span>`}
        </div>
        <div class="kpi-value" style="color:${metrics.totalUnpaid > 0 ? 'var(--danger)' : 'var(--text)'}">${formatCurrency(metrics.totalUnpaid)}</div>
        <div class="kpi-sub">${metrics.unpaidCount > 0 ? '눌러서 미납 학생 바로 확인' : '이번 달 수강료 모두 완료!'}</div>
      </div>

      <div class="kpi-card clickable" data-nav="calendar">
        <div class="kpi-label"><span>이번 달 수업</span></div>
        <div class="kpi-value">${metrics.completedLessons}회 <span style="font-size:0.92rem;font-weight:500;color:var(--text-muted)">/ ${metrics.totalScheduled}회</span></div>
        <div class="kpi-sub">출석·보강 완료 기준</div>
      </div>

      <div class="kpi-card clickable" data-nav="students">
        <div class="kpi-label"><span>재원 학생</span></div>
        <div class="kpi-value">${metrics.activeStudents}명</div>
        <div class="kpi-sub">전체 등록 ${state.students.length}명</div>
      </div>
    </section>

    <div class="two-col">
      <section class="card">
        <div class="card-header">
          <h3 class="card-title">오늘의 레슨 (${todayLessons.length}건)</h3>
          <button class="btn btn-secondary btn-sm" data-action="open-lesson-modal" data-date="${todayStr}">+ 오늘 수업 추가</button>
        </div>
        ${
          todayLessons.length === 0
            ? `
          <div class="empty-state">
            <p>오늘 등록된 레슨 일정이 없습니다.</p>
            <button class="btn btn-secondary btn-sm" data-nav="calendar">달력에서 정규 일정 채우기</button>
          </div>
        `
            : `
          <div class="lesson-list">
            ${todayLessons.map((lesson) => renderLessonRow(lesson)).join('')}
          </div>
        `
        }
      </section>

      <div style="display:flex;flex-direction:column;gap:18px">
        <section class="card">
          <div class="card-header">
            <h3 class="card-title">미납 수강료 체크 (${unpaidRows.length}명)</h3>
            <button class="btn btn-ghost btn-xs" data-action="goto-unpaid">전체 보기 →</button>
          </div>
          ${
            unpaidRows.length === 0
              ? `<p style="margin:0;color:var(--success);font-size:0.9rem;font-weight:600">이번 달 수강료가 모두 납부되었습니다.</p>`
              : `
            <div class="lesson-list">
              ${unpaidRows
                .slice(0, 5)
                .map(
                  (r) => `
                <div class="lesson-row" style="padding:10px 12px">
                  <div>
                    <div style="font-weight:700;font-size:0.92rem">${escapeHtml(r.student.name)}</div>
                    <div style="font-size:0.79rem;color:var(--text-secondary)">
                      미납 ${formatCurrency(r.unpaid_amount)} · 납부일 매월 ${r.student.payment_day}일
                    </div>
                  </div>
                  <button class="btn btn-success btn-xs" data-action="quick-pay" data-student-id="${r.student.id}">완납 체크</button>
                </div>
              `
                )
                .join('')}
            </div>
          `
          }
        </section>

        <section class="card">
          <div class="card-header">
            <h3 class="card-title">이번 달 회차 달성 학생 (${completedCycleStudents.length}명)</h3>
          </div>
          ${
            completedCycleStudents.length === 0
              ? `<p style="margin:0;color:var(--text-muted);font-size:0.88rem">아직 목표 수업 횟수를 다 채운 학생이 없습니다.</p>`
              : `
            <div class="lesson-list">
              ${completedCycleStudents
                .map(
                  ({ student, count }) => `
                <div class="lesson-row" style="padding:10px 12px">
                  <div>
                    <div style="font-weight:700;font-size:0.92rem">${escapeHtml(student.name)}</div>
                    <div style="font-size:0.79rem;color:var(--text-secondary)">${escapeHtml(student.textbook || '교재 미등록')}</div>
                  </div>
                  <span class="badge badge-paid">${count} / ${student.lessons_per_cycle}회 완료</span>
                </div>
              `
                )
                .join('')}
            </div>
          `
          }
        </section>
      </div>
    </div>
  `;
}

function renderLessonRow(lesson, showDate = false) {
  const student = getStudentById(lesson.student_id);
  const name = student ? student.name : '(삭제된 학생)';
  const color = student ? student.color : '#8B6B43';
  const count = student ? getMonthCountedLessons(student.id) : 0;
  const target = student ? student.lessons_per_cycle : 4;

  return `
    <div class="lesson-row">
      <div class="lesson-row-left">
        <div class="color-bar" style="background:${escapeHtml(color)}"></div>
        <div style="min-width:0">
          <div class="lesson-info-title">
            <span>${escapeHtml(name)}</span>
            <span class="badge badge-${lesson.status}">${LESSON_STATUS_LABELS[lesson.status] || lesson.status}</span>
            <span style="font-size:0.78rem;color:var(--text-muted);font-weight:500">
              ${showDate ? `${formatDateKorean(lesson.lesson_date)} ` : ''}${escapeHtml(lesson.lesson_time || '시간 미정')} · 이번 달 ${count}/${target}회
            </span>
          </div>
          ${
            lesson.memo
              ? `<div class="lesson-info-sub">${escapeHtml(lesson.memo)}</div>`
              : `<div class="lesson-info-sub" style="color:var(--text-muted)">${escapeHtml(student?.textbook || '레슨 메모 없음')}</div>`
          }
        </div>
      </div>
      <div class="lesson-row-actions">
        ${
          lesson.status !== 'completed'
            ? `<button class="btn btn-success btn-xs" data-action="set-lesson-status" data-id="${lesson.id}" data-status="completed">출석</button>`
            : `<button class="btn btn-secondary btn-xs" data-action="set-lesson-status" data-id="${lesson.id}" data-status="scheduled">예정으로</button>`
        }
        ${
          lesson.status !== 'absent'
            ? `<button class="btn btn-danger btn-xs" data-action="set-lesson-status" data-id="${lesson.id}" data-status="absent">결석</button>`
            : ''
        }
        <button class="btn btn-ghost btn-xs" data-action="edit-lesson" data-id="${lesson.id}">편집</button>
      </div>
    </div>
  `;
}

// ---------------- Tab 2: Students ----------------

function renderStudents(metrics) {
  const paymentByStudent = new Map(metrics.paymentRows.map((r) => [r.student.id, r]));
  const query = state.studentSearch.trim().toLowerCase();

  const filtered = state.students.filter((s) => {
    if (state.studentFilter !== 'all' && s.status !== state.studentFilter) return false;
    if (query) {
      const hay = `${s.name} ${s.textbook} ${s.memo} ${s.phone} ${s.parent_phone}`.toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  });

  const counts = {
    active: state.students.filter((s) => s.status === 'active').length,
    paused: state.students.filter((s) => s.status === 'paused').length,
    ended: state.students.filter((s) => s.status === 'ended').length,
    all: state.students.length
  };

  return `
    <div class="page-header">
      <div class="page-title-group">
        <h2>학생 관리</h2>
        <p>${formatMonthKorean(state.month)} 기준 수업 횟수와 수강료 상태를 바로 체크할 수 있습니다.</p>
      </div>
      <div class="header-controls">
        ${renderPeriodSwitcher()}
        <button class="btn btn-primary" data-action="open-student-modal">${ICONS.plus} 학생 등록</button>
      </div>
    </div>

    <div class="toolbar">
      <div class="pill-tabs">
        <button class="pill-tab ${state.studentFilter === 'active' ? 'active' : ''}" data-student-filter="active">재원 (${counts.active})</button>
        <button class="pill-tab ${state.studentFilter === 'paused' ? 'active' : ''}" data-student-filter="paused">휴원 (${counts.paused})</button>
        <button class="pill-tab ${state.studentFilter === 'ended' ? 'active' : ''}" data-student-filter="ended">종료 (${counts.ended})</button>
        <button class="pill-tab ${state.studentFilter === 'all' ? 'active' : ''}" data-student-filter="all">전체 (${counts.all})</button>
      </div>
      <input
        id="student-search-input"
        class="search-input"
        type="search"
        placeholder="이름, 교재, 메모 검색..."
        value="${escapeHtml(state.studentSearch)}"
      />
    </div>

    ${
      filtered.length === 0
        ? `
      <div class="card empty-state">
        <p>조건에 맞는 학생이 없습니다.</p>
        <button class="btn btn-primary" data-action="open-student-modal">${ICONS.plus} 첫 학생 등록하기</button>
      </div>
    `
        : `
      <div class="student-grid">
        ${filtered
          .map((s) => {
            const doneCount = getMonthCountedLessons(s.id);
            const target = Math.max(1, s.lessons_per_cycle || 4);
            const pct = Math.min(100, Math.round((doneCount / target) * 100));
            const payRow = paymentByStudent.get(s.id);
            const payStatus = payRow ? payRow.status : 'unpaid';

            return `
            <article class="student-card">
              <div class="student-top">
                <div class="student-identity">
                  <div class="student-avatar" style="background:${escapeHtml(s.color || '#8B6B43')}">
                    ${escapeHtml(s.name.slice(0, 1))}
                  </div>
                  <div style="min-width:0">
                    <div class="student-name">
                      <span>${escapeHtml(s.name)}</span>
                      ${s.status !== 'active' ? `<span class="badge badge-${s.status}">${STUDENT_STATUS_LABELS[s.status]}</span>` : ''}
                    </div>
                    <div class="student-meta">${escapeHtml(formatSchedule(s.schedule_days, s.lesson_time))} · ${s.lesson_duration}분</div>
                  </div>
                </div>
                <span class="badge badge-${payStatus}">${PAYMENT_STATUS_LABELS[payStatus]}</span>
              </div>

              <div style="font-size:0.84rem;color:var(--text-secondary)">
                <div><b>교재:</b> ${escapeHtml(s.textbook || '미입력')}</div>
                <div><b>수강료:</b> ${formatCurrency(s.monthly_fee)} (매월 ${s.payment_day}일)</div>
              </div>

              <div class="student-progress-box">
                <div class="student-progress-row">
                  <span style="color:var(--text-secondary);font-weight:600">${formatMonthKorean(state.month)} 수업 횟수</span>
                  <strong style="color:${doneCount >= target ? 'var(--success)' : 'var(--text)'}">
                    ${doneCount} / ${target}회 ${doneCount >= target ? '✓' : ''}
                  </strong>
                </div>
                <div class="progress-track">
                  <div class="progress-fill ${doneCount >= target ? 'done' : ''}" style="width:${pct}%"></div>
                </div>
              </div>

              <div class="student-actions">
                <button class="btn btn-success btn-sm" data-action="quick-attend" data-student-id="${s.id}">+1회 출석</button>
                ${
                  payStatus !== 'paid'
                    ? `<button class="btn btn-secondary btn-sm" data-action="quick-pay" data-student-id="${s.id}">수강료 완납</button>`
                    : `<button class="btn btn-secondary btn-sm" data-action="edit-payment" data-student-id="${s.id}">납부 상세</button>`
                }
                <button class="btn btn-ghost btn-sm" style="flex:0 0 auto" data-action="view-student" data-student-id="${s.id}">상세</button>
              </div>
            </article>
          `;
          })
          .join('')}
      </div>
    `
    }
  `;
}

// ---------------- Tab 3: Calendar ----------------

function renderCalendar() {
  const cells = getMonthCalendarDays(state.month);
  const todayStr = getTodayStr();

  const lessonsByDate = new Map();
  for (const l of state.lessons) {
    if (!lessonsByDate.has(l.lesson_date)) lessonsByDate.set(l.lesson_date, []);
    lessonsByDate.get(l.lesson_date).push(l);
  }

  // Ensure selectedDate stays within viewed month if user switched month
  if (!state.selectedDate.startsWith(state.month)) {
    state.selectedDate = todayStr.startsWith(state.month) ? todayStr : `${state.month}-01`;
  }

  const dayLessons = (lessonsByDate.get(state.selectedDate) || []).sort((a, b) =>
    (a.lesson_time || '').localeCompare(b.lesson_time || '')
  );

  return `
    <div class="page-header">
      <div class="page-title-group">
        <h2>레슨 달력</h2>
        <p>날짜를 눌러 출석을 체크하거나 보강·정규 일정을 관리하세요.</p>
      </div>
      <div class="header-controls">
        ${renderPeriodSwitcher()}
        <button class="btn btn-secondary" data-action="generate-schedule">정규 일정 자동 채우기</button>
        <button class="btn btn-primary" data-action="open-lesson-modal" data-date="${state.selectedDate}">${ICONS.plus} 수업 추가</button>
      </div>
    </div>

    <div class="calendar-layout">
      <section class="card">
        <div class="cal-weekdays">
          ${DAY_NAMES.map((d) => `<span>${d}</span>`).join('')}
        </div>
        <div class="cal-grid">
          ${cells
            .map((cell, idx) => {
              const dow = idx % 7;
              const items = lessonsByDate.get(cell.dateStr) || [];
              const isToday = cell.dateStr === todayStr;
              const isSelected = cell.dateStr === state.selectedDate;
              return `
              <div
                class="cal-cell ${cell.isCurrentMonth ? '' : 'other-month'} ${isToday ? 'today' : ''} ${isSelected ? 'selected' : ''}"
                data-cal-date="${cell.dateStr}"
              >
                <div class="cal-day-num ${dow === 0 ? 'sun' : dow === 6 ? 'sat' : ''}">
                  <span>${cell.day}</span>
                  ${isToday ? '<span class="cal-today-dot"></span>' : ''}
                </div>
                ${items
                  .slice(0, 3)
                  .map((l) => {
                    const st = getStudentById(l.student_id);
                    const prefix = l.status === 'completed' || l.status === 'makeup' ? '✓ ' : '';
                    return `
                    <div
                      class="cal-chip ${l.status}"
                      style="background:${escapeHtml(st?.color || '#8B6B43')}"
                      title="${escapeHtml(`${st?.name || ''} ${l.lesson_time || ''} (${LESSON_STATUS_LABELS[l.status]})`)}"
                    >
                      ${prefix}${escapeHtml(st?.name || '?')} ${escapeHtml(l.lesson_time || '')}
                    </div>
                  `;
                  })
                  .join('')}
                ${items.length > 3 ? `<div class="cal-more">+${items.length - 3}건 더보기</div>` : ''}
              </div>
            `;
            })
            .join('')}
        </div>
      </section>

      <section class="card">
        <div class="card-header">
          <h3 class="card-title">${formatDateKorean(state.selectedDate)}</h3>
          <button class="btn btn-primary btn-sm" data-action="open-lesson-modal" data-date="${state.selectedDate}">${ICONS.plus} 추가</button>
        </div>
        ${
          dayLessons.length === 0
            ? `
          <div class="empty-state">
            <p>선택한 날짜에 등록된 레슨이 없습니다.</p>
            <button class="btn btn-secondary btn-sm" data-action="open-lesson-modal" data-date="${state.selectedDate}">이 날짜에 수업 등록</button>
          </div>
        `
            : `
          <div class="lesson-list">
            ${dayLessons.map((l) => renderLessonRow(l)).join('')}
          </div>
        `
        }
      </section>
    </div>
  `;
}

// ---------------- Tab 4: Payments ----------------

function renderPayments(metrics) {
  const rows = metrics.paymentRows.filter((r) => {
    if (state.paymentFilter === 'all') return true;
    return r.status === state.paymentFilter;
  });

  const unpaidCnt = metrics.paymentRows.filter((r) => r.status === 'unpaid').length;
  const partialCnt = metrics.paymentRows.filter((r) => r.status === 'partial').length;
  const paidCnt = metrics.paymentRows.filter((r) => r.status === 'paid').length;

  return `
    <div class="page-header">
      <div class="page-title-group">
        <h2>수강료 납부 관리</h2>
        <p>${formatMonthKorean(state.month)} 학생별 수강료 입금 여부와 미납 내역을 관리합니다.</p>
      </div>
      <div class="header-controls">
        ${renderPeriodSwitcher()}
      </div>
    </div>

    <div class="payment-summary-bar">
      <div class="summary-mini">
        <span>총 청구 수강료 (${metrics.paymentRows.length}명)</span>
        <strong>${formatCurrency(metrics.totalExpected)}</strong>
      </div>
      <div class="summary-mini">
        <span>입금 완료 (${metrics.collectionRate}%)</span>
        <strong style="color:var(--success)">${formatCurrency(metrics.totalPaid)}</strong>
      </div>
      <div class="summary-mini">
        <span>남은 미납 금액</span>
        <strong style="color:${metrics.totalUnpaid > 0 ? 'var(--danger)' : 'var(--text)'}">${formatCurrency(metrics.totalUnpaid)}</strong>
      </div>
    </div>

    <div class="toolbar">
      <div class="pill-tabs">
        <button class="pill-tab ${state.paymentFilter === 'all' ? 'active' : ''}" data-payment-filter="all">전체 (${metrics.paymentRows.length})</button>
        <button class="pill-tab ${state.paymentFilter === 'unpaid' ? 'active' : ''}" data-payment-filter="unpaid">미납 (${unpaidCnt})</button>
        <button class="pill-tab ${state.paymentFilter === 'partial' ? 'active' : ''}" data-payment-filter="partial">부분 납부 (${partialCnt})</button>
        <button class="pill-tab ${state.paymentFilter === 'paid' ? 'active' : ''}" data-payment-filter="paid">납부 완료 (${paidCnt})</button>
      </div>
    </div>

    <section class="card" style="padding:8px 14px">
      ${
        rows.length === 0
          ? `<div class="empty-state"><p>해당 조건의 수강료 내역이 없습니다.</p></div>`
          : `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>학생</th>
                <th>이번 달 수업</th>
                <th>납부 예정일</th>
                <th class="text-right">청구액</th>
                <th class="text-right">납부액</th>
                <th>상태</th>
                <th>납부일 / 수단</th>
                <th class="text-right">처리</th>
              </tr>
            </thead>
            <tbody>
              ${rows
                .map((r) => {
                  const doneCount = getMonthCountedLessons(r.student.id);
                  return `
                  <tr>
                    <td>
                      <div style="font-weight:700">${escapeHtml(r.student.name)}</div>
                      ${r.memo ? `<div style="font-size:0.76rem;color:var(--text-muted)">${escapeHtml(r.memo)}</div>` : ''}
                    </td>
                    <td>${doneCount} / ${r.student.lessons_per_cycle}회</td>
                    <td>매월 ${r.student.payment_day}일</td>
                    <td class="text-right">${formatCurrency(r.expected_amount)}</td>
                    <td class="text-right" style="font-weight:700;color:${r.status === 'paid' ? 'var(--success)' : 'var(--text)'}">
                      ${formatCurrency(r.paid_amount)}
                    </td>
                    <td><span class="badge badge-${r.status}">${PAYMENT_STATUS_LABELS[r.status]}</span></td>
                    <td style="font-size:0.82rem;color:var(--text-secondary)">
                      ${r.paid_at ? `${r.paid_at} · ${PAYMENT_METHOD_LABELS[r.payment_method] || r.payment_method}` : '-'}
                    </td>
                    <td class="text-right" style="white-space:nowrap">
                      ${
                        r.status !== 'paid'
                          ? `<button class="btn btn-success btn-xs" data-action="quick-pay" data-student-id="${r.student.id}">완납</button>`
                          : `<button class="btn btn-ghost btn-xs" data-action="quick-unpay" data-student-id="${r.student.id}">미납으로</button>`
                      }
                      <button class="btn btn-secondary btn-xs" data-action="edit-payment" data-student-id="${r.student.id}">상세</button>
                    </td>
                  </tr>
                `;
                })
                .join('')}
            </tbody>
          </table>
        </div>
      `
      }
    </section>
  `;
}

// ---------------- Tab 5: Revenue Report ----------------

function buildAnnualSummary() {
  const year = state.reportYear;
  const months = [];

  for (let m = 1; m <= 12; m++) {
    const ym = `${year}-${pad2(m)}`;
    const mPayments = state.yearPayments.filter((p) => p.billing_month === ym);
    const mLessons = state.yearLessons.filter((l) => l.billing_month === ym);

    const expected = mPayments.reduce((s, p) => s + (p.expected_amount || 0), 0);
    const paid = mPayments.reduce((s, p) => s + (p.paid_amount || 0), 0);
    const unpaid = Math.max(0, expected - paid);
    const paidStudents = mPayments.filter((p) => p.paid_amount > 0).length;
    const completedLessons = mLessons.filter((l) => isLessonCounted(l)).length;

    months.push({
      ym,
      monthNum: m,
      expected,
      paid,
      unpaid,
      paidStudents,
      completedLessons,
      rate: expected > 0 ? Math.round((paid / expected) * 100) : 0
    });
  }

  const totalPaid = months.reduce((s, x) => s + x.paid, 0);
  const totalExpected = months.reduce((s, x) => s + x.expected, 0);
  const totalUnpaid = months.reduce((s, x) => s + x.unpaid, 0);
  const totalLessons = months.reduce((s, x) => s + x.completedLessons, 0);
  const activeMonths = months.filter((x) => x.paid > 0).length;
  const avgMonthly = activeMonths > 0 ? Math.round(totalPaid / activeMonths) : 0;
  const maxMonthValue = Math.max(100000, ...months.map((x) => Math.max(x.expected, x.paid)));

  return {
    months,
    totalPaid,
    totalExpected,
    totalUnpaid,
    totalLessons,
    avgMonthly,
    maxMonthValue
  };
}

function renderRevenue() {
  const summary = buildAnnualSummary();
  const currentYm = getCurrentMonthStr();

  return `
    <div class="page-header">
      <div class="page-title-group">
        <h2>월별 수익 리포트</h2>
        <p>${state.reportYear}년 월별 레슨 수입, 미수금, 완료 수업 추이를 확인하고 엑셀(CSV)로 내려받을 수 있습니다.</p>
      </div>
      <div class="header-controls">
        <div class="period-switcher">
          <button type="button" data-action="prev-year">◀</button>
          <span class="period-label">${state.reportYear}년</span>
          <button type="button" data-action="next-year">▶</button>
        </div>
        <button class="btn btn-secondary" data-action="export-csv">CSV 다운로드</button>
      </div>
    </div>

    <section class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label"><span>${state.reportYear}년 누적 실수입</span></div>
        <div class="kpi-value" style="color:var(--success)">${formatCurrency(summary.totalPaid)}</div>
        <div class="kpi-sub">총 청구 ${formatCurrency(summary.totalExpected)}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label"><span>월 평균 실수입</span></div>
        <div class="kpi-value">${formatCurrency(summary.avgMonthly)}</div>
        <div class="kpi-sub">수입 발생 월 기준 평균</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label"><span>${state.reportYear}년 미수금 합계</span></div>
        <div class="kpi-value" style="color:${summary.totalUnpaid > 0 ? 'var(--danger)' : 'var(--text)'}">${formatCurrency(summary.totalUnpaid)}</div>
        <div class="kpi-sub">미납 및 부분 납부 잔액</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label"><span>연간 완료 수업</span></div>
        <div class="kpi-value">${summary.totalLessons}회</div>
        <div class="kpi-sub">출석·보강 완료 기준</div>
      </div>
    </section>

    <section class="card" style="margin-bottom:18px">
      <div class="card-header">
        <h3 class="card-title">월별 수입 추이 (막대를 누르면 해당 월 수강료로 이동)</h3>
      </div>
      <div class="chart-wrap">
        <div class="bar-chart">
          ${summary.months
            .map((m) => {
              const totalH = Math.round(((m.paid + m.unpaid) / summary.maxMonthValue) * 165);
              const paidH = Math.round((m.paid / summary.maxMonthValue) * 165);
              const unpaidH = Math.max(0, totalH - paidH);
              return `
              <div
                class="bar-col ${m.ym === currentYm ? 'current' : ''}"
                data-goto-month="${m.ym}"
                title="${m.ym}: 실수입 ${formatCurrency(m.paid)} / 미납 ${formatCurrency(m.unpaid)}"
              >
                <div class="bar-amount-top">${m.paid > 0 ? formatCurrencyShort(m.paid) : ''}</div>
                <div class="bar-stack" style="height:${Math.max(4, totalH)}px">
                  ${unpaidH > 0 ? `<div class="bar-unpaid-part" style="height:${unpaidH}px"></div>` : ''}
                  ${paidH > 0 ? `<div class="bar-paid-part" style="height:${paidH}px"></div>` : ''}
                </div>
                <div class="bar-month-label">${m.monthNum}월</div>
              </div>
            `;
            })
            .join('')}
        </div>
        <div class="chart-legend">
          <span><i class="legend-dot" style="background:var(--accent)"></i>실수입</span>
          <span><i class="legend-dot" style="background:var(--success)"></i>이번 달 실수입</span>
          <span><i class="legend-dot" style="background:#ebb6b6"></i>미납 잔액</span>
        </div>
      </div>
    </section>

    <section class="card" style="padding:8px 14px">
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>월</th>
              <th class="text-right">납부 인원</th>
              <th class="text-right">완료 수업</th>
              <th class="text-right">청구액</th>
              <th class="text-right">실수입</th>
              <th class="text-right">미수금</th>
              <th class="text-right">수납률</th>
            </tr>
          </thead>
          <tbody>
            ${summary.months
              .map(
                (m) => `
              <tr style="cursor:pointer" data-goto-month="${m.ym}">
                <td style="font-weight:700">${m.monthNum}월 ${m.ym === currentYm ? '<span class="badge badge-paid" style="margin-left:4px">이번 달</span>' : ''}</td>
                <td class="text-right">${m.paidStudents}명</td>
                <td class="text-right">${m.completedLessons}회</td>
                <td class="text-right">${formatCurrency(m.expected)}</td>
                <td class="text-right" style="font-weight:700;color:var(--success)">${formatCurrency(m.paid)}</td>
                <td class="text-right" style="color:${m.unpaid > 0 ? 'var(--danger)' : 'var(--text-muted)'}">${formatCurrency(m.unpaid)}</td>
                <td class="text-right">${m.expected > 0 ? `${m.rate}%` : '-'}</td>
              </tr>
            `
              )
              .join('')}
          </tbody>
        </table>
      </div>
    </section>
  `;
}

// ---------------- Modals ----------------

function closeModal() {
  modalRoot.innerHTML = '';
}

function openModal(html) {
  modalRoot.innerHTML = `
    <div class="modal-backdrop" id="modal-backdrop">
      <div class="modal-panel" role="dialog" aria-modal="true">
        ${html}
      </div>
    </div>
  `;

  document.getElementById('modal-backdrop').addEventListener('click', (e) => {
    if (e.target.id === 'modal-backdrop') closeModal();
  });

  modalRoot.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', closeModal);
  });
}

function openStudentModal(student = null) {
  const isEdit = Boolean(student);
  const selectedDays = new Set(student?.schedule_days || [1]);
  let selectedColor = student?.color || STUDENT_COLORS[state.students.length % STUDENT_COLORS.length];

  openModal(`
    <div class="modal-header">
      <h3>${isEdit ? '학생 정보 수정' : '새 학생 등록'}</h3>
      <button class="btn btn-ghost btn-xs" data-close-modal>${ICONS.close}</button>
    </div>
    <form id="student-form">
      <div class="form-grid">
        <div class="form-field">
          <label>학생 이름 *</label>
          <input name="name" required value="${escapeHtml(student?.name || '')}" placeholder="예: 김서윤" />
        </div>
        <div class="form-field">
          <label>상태</label>
          <select name="status">
            <option value="active" ${(!student || student.status === 'active') ? 'selected' : ''}>재원</option>
            <option value="paused" ${student?.status === 'paused' ? 'selected' : ''}>휴원</option>
            <option value="ended" ${student?.status === 'ended' ? 'selected' : ''}>종료</option>
          </select>
        </div>

        <div class="form-field">
          <label>학생 연락처</label>
          <input name="phone" type="tel" value="${escapeHtml(student?.phone || '')}" placeholder="010-0000-0000" />
        </div>
        <div class="form-field">
          <label>학부모 연락처</label>
          <input name="parent_phone" type="tel" value="${escapeHtml(student?.parent_phone || '')}" placeholder="010-0000-0000" />
        </div>

        <div class="form-field full">
          <label>정규 레슨 요일 (복수 선택 가능)</label>
          <div class="day-chips" id="day-chips">
            ${DAY_NAMES.map(
              (label, idx) => `
              <button type="button" class="day-chip ${selectedDays.has(idx) ? 'selected' : ''}" data-day="${idx}">${label}</button>
            `
            ).join('')}
          </div>
        </div>

        <div class="form-field">
          <label>레슨 시간</label>
          <input name="lesson_time" type="time" value="${escapeHtml(student?.lesson_time || '15:00')}" />
        </div>
        <div class="form-field">
          <label>수업 시간 (분)</label>
          <select name="lesson_duration">
            ${[30, 40, 45, 50, 60]
              .map(
                (min) =>
                  `<option value="${min}" ${(student?.lesson_duration || 40) === min ? 'selected' : ''}>${min}분</option>`
              )
              .join('')}
          </select>
        </div>

        <div class="form-field">
          <label>월(주기) 기준 횟수</label>
          <input name="lessons_per_cycle" type="number" min="1" max="30" required value="${student?.lessons_per_cycle || 4}" />
        </div>
        <div class="form-field">
          <label>월 수강료 (원)</label>
          <input name="monthly_fee" type="number" min="0" step="1000" required value="${student?.monthly_fee ?? 150000}" />
        </div>

        <div class="form-field">
          <label>매월 납부 예정일 (1~28일)</label>
          <input name="payment_day" type="number" min="1" max="28" value="${student?.payment_day || 1}" />
        </div>
        <div class="form-field">
          <label>레슨 시작일</label>
          <input name="started_at" type="date" value="${escapeHtml(student?.started_at || getTodayStr())}" />
        </div>

        <div class="form-field full">
          <label>현재 교재 / 진도</label>
          <input name="textbook" value="${escapeHtml(student?.textbook || '')}" placeholder="예: 체르니 100 / 바이엘 하권" />
        </div>

        <div class="form-field full">
          <label>학생 색상 태그 (달력 표시용)</label>
          <div class="color-swatches" id="color-swatches">
            ${STUDENT_COLORS.map(
              (c) => `
              <button type="button" class="color-swatch ${c === selectedColor ? 'selected' : ''}" style="background:${c}" data-color="${c}"></button>
            `
            ).join('')}
          </div>
        </div>

        <div class="form-field full">
          <label>특이사항 메모</label>
          <textarea name="memo" rows="3" placeholder="성향, 주의사항, 연습 포인트 등">${escapeHtml(student?.memo || '')}</textarea>
        </div>
      </div>

      <div class="modal-footer">
        ${isEdit ? `<button type="button" class="btn btn-danger btn-sm" id="btn-delete-student">학생 삭제</button>` : ''}
        <div class="modal-footer-right">
          <button type="button" class="btn btn-secondary" data-close-modal>취소</button>
          <button type="submit" class="btn btn-primary">${isEdit ? '수정 저장' : '학생 등록'}</button>
        </div>
      </div>
    </form>
  `);

  document.getElementById('day-chips').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-day]');
    if (!btn) return;
    const d = Number(btn.dataset.day);
    if (selectedDays.has(d)) {
      selectedDays.delete(d);
      btn.classList.remove('selected');
    } else {
      selectedDays.add(d);
      btn.classList.add('selected');
    }
  });

  document.getElementById('color-swatches').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-color]');
    if (!btn) return;
    selectedColor = btn.dataset.color;
    modalRoot.querySelectorAll('.color-swatch').forEach((s) => s.classList.remove('selected'));
    btn.classList.add('selected');
  });

  if (isEdit) {
    document.getElementById('btn-delete-student').addEventListener('click', async () => {
      if (!confirm(`'${student.name}' 학생과 관련 수업·수강료 기록을 모두 삭제할까요?`)) return;
      try {
        await deleteStudent(student.id);
        closeModal();
        await refreshAll();
        showToast('학생 정보가 삭제되었습니다.');
      } catch (err) {
        showToast(err.message, true);
      }
    });
  }

  document.getElementById('student-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const payload = {
      name: String(fd.get('name') || '').trim(),
      status: fd.get('status'),
      phone: String(fd.get('phone') || '').trim(),
      parent_phone: String(fd.get('parent_phone') || '').trim(),
      schedule_days: [...selectedDays].sort((a, b) => a - b),
      lesson_time: String(fd.get('lesson_time') || ''),
      lesson_duration: Number(fd.get('lesson_duration')) || 40,
      lessons_per_cycle: Number(fd.get('lessons_per_cycle')) || 4,
      monthly_fee: Number(fd.get('monthly_fee')) || 0,
      payment_day: Number(fd.get('payment_day')) || 1,
      started_at: String(fd.get('started_at') || '') || null,
      textbook: String(fd.get('textbook') || '').trim(),
      memo: String(fd.get('memo') || '').trim(),
      color: selectedColor
    };

    try {
      if (isEdit) {
        await updateStudent(student.id, payload);
        showToast('학생 정보가 수정되었습니다.');
      } else {
        await createStudent(payload);
        showToast('새 학생이 등록되었습니다.');
      }
      closeModal();
      await refreshAll();
    } catch (err) {
      showToast(err.message, true);
    }
  });
}

async function openStudentDetailModal(studentId) {
  const student = getStudentById(studentId);
  if (!student) return;

  openModal(`
    <div class="modal-header">
      <div style="display:flex;align-items:center;gap:10px">
        <div class="student-avatar" style="width:36px;height:36px;background:${escapeHtml(student.color)}">${escapeHtml(student.name.slice(0, 1))}</div>
        <div>
          <h3 style="margin:0">${escapeHtml(student.name)}</h3>
          <span style="font-size:0.8rem;color:var(--text-secondary)">${escapeHtml(formatSchedule(student.schedule_days, student.lesson_time))} · ${student.lesson_duration}분</span>
        </div>
      </div>
      <button class="btn btn-ghost btn-xs" data-close-modal>${ICONS.close}</button>
    </div>

    <div class="info-kv-grid">
      <div>
        <span>학생 연락처</span>
        <strong>${student.phone ? `<a href="tel:${escapeHtml(student.phone)}" style="color:var(--accent)">${escapeHtml(student.phone)}</a>` : '-'}</strong>
      </div>
      <div>
        <span>학부모 연락처</span>
        <strong>${student.parent_phone ? `<a href="tel:${escapeHtml(student.parent_phone)}" style="color:var(--accent)">${escapeHtml(student.parent_phone)}</a>` : '-'}</strong>
      </div>
      <div>
        <span>월 수강료 / 기준 횟수</span>
        <strong>${formatCurrency(student.monthly_fee)} · 월 ${student.lessons_per_cycle}회</strong>
      </div>
      <div>
        <span>납부 예정일 / 시작일</span>
        <strong>매월 ${student.payment_day}일 · ${escapeHtml(student.started_at || '-')}</strong>
      </div>
      <div style="grid-column:1 / -1">
        <span>현재 교재 및 진도</span>
        <strong>${escapeHtml(student.textbook || '미입력')}</strong>
      </div>
      ${
        student.memo
          ? `<div style="grid-column:1 / -1"><span>메모</span><strong>${escapeHtml(student.memo)}</strong></div>`
          : ''
      }
    </div>

    <div class="detail-section" id="student-history-box">
      <p style="font-size:0.85rem;color:var(--text-muted)">최근 수업 및 납부 이력을 불러오는 중...</p>
    </div>

    <div class="modal-footer">
      <button type="button" class="btn btn-secondary btn-sm" id="btn-detail-edit">정보 수정</button>
      <div class="modal-footer-right">
        <button type="button" class="btn btn-primary btn-sm" id="btn-detail-add-lesson">+ 수업 기록 추가</button>
        <button type="button" class="btn btn-ghost btn-sm" data-close-modal>닫기</button>
      </div>
    </div>
  `);

  document.getElementById('btn-detail-edit').addEventListener('click', () => openStudentModal(student));
  document.getElementById('btn-detail-add-lesson').addEventListener('click', () =>
    openLessonModal(null, { student_id: student.id, lesson_date: getTodayStr() })
  );

  try {
    const [allLessons, allPayments] = await Promise.all([
      getLessons({ student_id: student.id }),
      getPayments({ student_id: student.id })
    ]);
    const box = document.getElementById('student-history-box');
    if (!box) return;

    const recentLessons = [...allLessons].reverse().slice(0, 8);
    const recentPayments = [...allPayments].slice(0, 6);

    box.innerHTML = `
      <h4>최근 수업 기록 (${allLessons.length}건)</h4>
      ${
        recentLessons.length === 0
          ? `<p style="font-size:0.84rem;color:var(--text-muted)">등록된 수업 기록이 없습니다.</p>`
          : `
        <div class="lesson-list" style="margin-bottom:16px">
          ${recentLessons
            .map(
              (l) => `
            <div class="lesson-row" style="padding:8px 11px">
              <div>
                <div style="font-size:0.86rem;font-weight:600">
                  ${formatDateKorean(l.lesson_date)} ${escapeHtml(l.lesson_time || '')}
                  <span class="badge badge-${l.status}" style="margin-left:4px">${LESSON_STATUS_LABELS[l.status]}</span>
                </div>
                ${l.memo ? `<div style="font-size:0.78rem;color:var(--text-secondary)">${escapeHtml(l.memo)}</div>` : ''}
              </div>
              <button class="btn btn-ghost btn-xs" data-detail-edit-lesson="${l.id}">편집</button>
            </div>
          `
            )
            .join('')}
        </div>
      `
      }

      <h4>월별 수강료 납부 이력</h4>
      ${
        recentPayments.length === 0
          ? `<p style="font-size:0.84rem;color:var(--text-muted)">납부 이력이 없습니다.</p>`
          : `
        <div class="lesson-list">
          ${recentPayments
            .map(
              (p) => `
            <div class="lesson-row" style="padding:8px 11px">
              <div style="font-size:0.86rem">
                <b>${formatMonthKorean(p.billing_month)}</b> · ${formatCurrency(p.paid_amount)} / ${formatCurrency(p.expected_amount)}
              </div>
              <span class="badge badge-${p.status}">${PAYMENT_STATUS_LABELS[p.status]}</span>
            </div>
          `
            )
            .join('')}
        </div>
      `
      }
    `;

    box.querySelectorAll('[data-detail-edit-lesson]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = allLessons.find((x) => x.id === btn.dataset.detailEditLesson);
        if (target) openLessonModal(target);
      });
    });
  } catch (err) {
    showToast(err.message, true);
  }
}

function openLessonModal(lesson = null, defaults = {}) {
  const isEdit = Boolean(lesson);
  const activeStudents = state.students.filter((s) => s.status === 'active' || s.id === lesson?.student_id);

  if (activeStudents.length === 0) {
    showToast('먼저 학생을 등록해 주세요.', true);
    openStudentModal();
    return;
  }

  const defaultStudentId = lesson?.student_id || defaults.student_id || activeStudents[0].id;
  const defaultStudent = getStudentById(defaultStudentId);
  const defaultDate = lesson?.lesson_date || defaults.lesson_date || getTodayStr();
  const defaultTime = lesson?.lesson_time ?? defaultStudent?.lesson_time ?? '15:00';
  const defaultStatus = lesson?.status || 'completed';
  const defaultCounted = lesson ? lesson.counts_toward_cycle : true;

  openModal(`
    <div class="modal-header">
      <h3>${isEdit ? '수업 기록 수정' : '수업 기록 추가'}</h3>
      <button class="btn btn-ghost btn-xs" data-close-modal>${ICONS.close}</button>
    </div>
    <form id="lesson-form">
      <div class="form-grid">
        <div class="form-field full">
          <label>학생 선택 *</label>
          <select name="student_id" id="lesson-student-select" required>
            ${activeStudents
              .map(
                (s) =>
                  `<option value="${s.id}" ${s.id === defaultStudentId ? 'selected' : ''}>${escapeHtml(s.name)} (${escapeHtml(formatSchedule(s.schedule_days, s.lesson_time))})</option>`
              )
              .join('')}
          </select>
        </div>

        <div class="form-field">
          <label>수업 날짜 *</label>
          <input name="lesson_date" type="date" required value="${escapeHtml(defaultDate)}" />
        </div>
        <div class="form-field">
          <label>수업 시간</label>
          <input name="lesson_time" id="lesson-time-input" type="time" value="${escapeHtml(defaultTime)}" />
        </div>

        <div class="form-field">
          <label>출석 상태</label>
          <select name="status">
            ${Object.entries(LESSON_STATUS_LABELS)
              .map(([k, label]) => `<option value="${k}" ${defaultStatus === k ? 'selected' : ''}>${label}</option>`)
              .join('')}
          </select>
        </div>
        <div class="form-field">
          <label>회차 카운트 기준 월</label>
          <input name="billing_month" type="month" value="${escapeHtml(lesson?.billing_month || defaultDate.slice(0, 7))}" />
        </div>

        <div class="form-field full">
          <label style="display:flex;align-items:center;gap:8px;cursor:pointer">
            <input name="counts_toward_cycle" type="checkbox" style="width:auto" ${defaultCounted ? 'checked' : ''} />
            <span>이 수업을 월 수업 횟수(예: 4회)에 포함하기</span>
          </label>
        </div>

        <div class="form-field full">
          <label>레슨 일지 / 메모</label>
          <textarea name="memo" rows="3" placeholder="오늘 진도, 잘한 점, 다음 주 숙제 등을 적어보세요">${escapeHtml(lesson?.memo || '')}</textarea>
        </div>
      </div>

      <div class="modal-footer">
        ${isEdit ? `<button type="button" class="btn btn-danger btn-sm" id="btn-delete-lesson">삭제</button>` : ''}
        <div class="modal-footer-right">
          <button type="button" class="btn btn-secondary" data-close-modal>취소</button>
          <button type="submit" class="btn btn-primary">${isEdit ? '수정 저장' : '수업 저장'}</button>
        </div>
      </div>
    </form>
  `);

  const studentSelect = document.getElementById('lesson-student-select');
  const timeInput = document.getElementById('lesson-time-input');
  const dateInput = modalRoot.querySelector('input[name="lesson_date"]');
  const billingMonthInput = modalRoot.querySelector('input[name="billing_month"]');

  if (!isEdit && studentSelect && timeInput) {
    studentSelect.addEventListener('change', () => {
      const st = getStudentById(studentSelect.value);
      if (st && st.lesson_time) timeInput.value = st.lesson_time;
    });
  }

  if (dateInput && billingMonthInput) {
    let monthTouched = false;
    billingMonthInput.addEventListener('change', () => {
      monthTouched = true;
    });
    dateInput.addEventListener('change', () => {
      if (!monthTouched && dateInput.value && dateInput.value.length >= 7) {
        billingMonthInput.value = dateInput.value.slice(0, 7);
      }
    });
  }

  if (isEdit) {
    document.getElementById('btn-delete-lesson').addEventListener('click', async () => {
      if (!confirm('이 수업 기록을 삭제할까요?')) return;
      try {
        await deleteLesson(lesson.id);
        closeModal();
        await refreshAll();
        showToast('수업 기록이 삭제되었습니다.');
      } catch (err) {
        showToast(err.message, true);
      }
    });
  }

  document.getElementById('lesson-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const dateVal = String(fd.get('lesson_date'));
    const statusVal = String(fd.get('status'));
    const payload = {
      student_id: String(fd.get('student_id')),
      lesson_date: dateVal,
      lesson_time: String(fd.get('lesson_time') || ''),
      billing_month: String(fd.get('billing_month') || dateVal.slice(0, 7)),
      status: statusVal,
      counts_toward_cycle: fd.get('counts_toward_cycle') === 'on',
      memo: String(fd.get('memo') || '').trim()
    };

    try {
      if (isEdit) {
        await updateLesson(lesson.id, payload);
        showToast('수업 기록이 수정되었습니다.');
      } else {
        await createLesson(payload);
        showToast('수업이 등록되었습니다.');
      }
      closeModal();
      await refreshAll();
    } catch (err) {
      showToast(err.message, true);
    }
  });
}

function openPaymentModal(studentId) {
  const student = getStudentById(studentId);
  if (!student) return;

  const existing = state.payments.find((p) => p.student_id === studentId);
  const expected = existing ? existing.expected_amount : student.monthly_fee;
  const paid = existing ? existing.paid_amount : 0;
  const status = existing ? existing.status : 'unpaid';
  const paidAt = existing?.paid_at || getTodayStr();
  const method = existing?.payment_method || 'transfer';

  openModal(`
    <div class="modal-header">
      <h3>${escapeHtml(student.name)} · ${formatMonthKorean(state.month)} 수강료</h3>
      <button class="btn btn-ghost btn-xs" data-close-modal>${ICONS.close}</button>
    </div>
    <form id="payment-form">
      <div class="form-grid">
        <div class="form-field">
          <label>청구 금액 (원)</label>
          <input name="expected_amount" id="pay-expected" type="number" min="0" step="1000" value="${expected}" required />
        </div>
        <div class="form-field">
          <label>실제 납부 금액 (원)</label>
          <input name="paid_amount" id="pay-paid" type="number" min="0" step="1000" value="${paid}" required />
        </div>

        <div class="form-field">
          <label>납부 상태</label>
          <select name="status" id="pay-status">
            <option value="unpaid" ${status === 'unpaid' ? 'selected' : ''}>미납</option>
            <option value="partial" ${status === 'partial' ? 'selected' : ''}>부분 납부</option>
            <option value="paid" ${status === 'paid' ? 'selected' : ''}>납부 완료</option>
          </select>
        </div>
        <div class="form-field">
          <label>납부 수단</label>
          <select name="payment_method">
            ${Object.entries(PAYMENT_METHOD_LABELS)
              .map(([k, v]) => `<option value="${k}" ${method === k ? 'selected' : ''}>${v}</option>`)
              .join('')}
          </select>
        </div>

        <div class="form-field full">
          <label>납부일</label>
          <input name="paid_at" type="date" value="${status === 'unpaid' ? '' : escapeHtml(paidAt)}" />
        </div>

        <div class="form-field full">
          <label>메모 (입금자명, 할인 사유 등)</label>
          <input name="memo" value="${escapeHtml(existing?.memo || '')}" placeholder="예: 어머님 성함으로 계좌이체" />
        </div>
      </div>

      <div class="modal-footer">
        <button type="button" class="btn btn-success btn-sm" id="btn-fill-full">전액 완납 채우기</button>
        <div class="modal-footer-right">
          <button type="button" class="btn btn-secondary" data-close-modal>취소</button>
          <button type="submit" class="btn btn-primary">저장</button>
        </div>
      </div>
    </form>
  `);

  const expEl = document.getElementById('pay-expected');
  const paidEl = document.getElementById('pay-paid');
  const statusEl = document.getElementById('pay-status');
  const paidAtEl = modalRoot.querySelector('input[name="paid_at"]');

  document.getElementById('btn-fill-full').addEventListener('click', () => {
    paidEl.value = expEl.value;
    statusEl.value = 'paid';
    if (!paidAtEl.value) paidAtEl.value = getTodayStr();
  });

  paidEl.addEventListener('input', () => {
    const eVal = Number(expEl.value) || 0;
    const pVal = Number(paidEl.value) || 0;
    if (pVal <= 0) statusEl.value = 'unpaid';
    else if (pVal >= eVal) statusEl.value = 'paid';
    else statusEl.value = 'partial';
  });

  statusEl.addEventListener('change', () => {
    if (statusEl.value === 'paid') {
      paidEl.value = expEl.value;
      if (!paidAtEl.value) paidAtEl.value = getTodayStr();
    } else if (statusEl.value === 'unpaid') {
      paidEl.value = 0;
      paidAtEl.value = '';
    }
  });

  document.getElementById('payment-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const stVal = String(fd.get('status'));
    const expVal = Number(fd.get('expected_amount')) || 0;
    const paidVal = Number(fd.get('paid_amount')) || 0;

    try {
      await upsertPayment({
        student_id: studentId,
        billing_month: state.month,
        expected_amount: expVal,
        paid_amount: paidVal,
        status: stVal,
        paid_at: stVal === 'unpaid' ? null : String(fd.get('paid_at') || getTodayStr()),
        payment_method: String(fd.get('payment_method') || 'transfer'),
        memo: String(fd.get('memo') || '').trim()
      });
      closeModal();
      await refreshAll();
      showToast(`${student.name} 학생 수강료가 저장되었습니다.`);
    } catch (err) {
      showToast(err.message, true);
    }
  });
}

// ---------------- Quick Actions ----------------

async function handleQuickAttend(studentId) {
  const student = getStudentById(studentId);
  if (!student) return;

  const today = getTodayStr();
  const lessonDate = today.startsWith(state.month) ? today : `${state.month}-01`;

  try {
    await createLesson({
      student_id: studentId,
      lesson_date: lessonDate,
      lesson_time: student.lesson_time || '',
      billing_month: state.month,
      status: 'completed',
      counts_toward_cycle: true,
      memo: ''
    });
    await refreshAll();
    const count = getMonthCountedLessons(studentId);
    showToast(`${student.name} 출석 체크 완료 (${count}/${student.lessons_per_cycle}회)`);
  } catch (err) {
    showToast(err.message, true);
  }
}

async function handleQuickPay(studentId, toPaid = true) {
  const student = getStudentById(studentId);
  if (!student) return;
  const existing = state.payments.find((p) => p.student_id === studentId);
  const expected = existing ? existing.expected_amount : student.monthly_fee;

  try {
    await upsertPayment({
      student_id: studentId,
      billing_month: state.month,
      expected_amount: expected,
      paid_amount: toPaid ? expected : 0,
      status: toPaid ? 'paid' : 'unpaid',
      paid_at: toPaid ? getTodayStr() : null,
      payment_method: existing?.payment_method || 'transfer',
      memo: existing?.memo || ''
    });
    await refreshAll();
    showToast(toPaid ? `${student.name} 수강료 완납 처리되었습니다.` : `${student.name} 수강료를 미납으로 변경했습니다.`);
  } catch (err) {
    showToast(err.message, true);
  }
}

async function handleGenerateMonthSchedule() {
  const activeStudents = state.students.filter(
    (s) => s.status === 'active' && Array.isArray(s.schedule_days) && s.schedule_days.length > 0
  );
  if (activeStudents.length === 0) {
    showToast('정규 요일이 설정된 재원 학생이 없습니다.', true);
    return;
  }

  const existingKeys = new Set(state.lessons.map((l) => `${l.student_id}_${l.lesson_date}`));
  const toCreate = [];

  for (const s of activeStudents) {
    const dates = getDatesForWeekdaysInMonth(state.month, s.schedule_days);
    for (const d of dates) {
      const key = `${s.id}_${d}`;
      if (!existingKeys.has(key)) {
        toCreate.push({
          student_id: s.id,
          lesson_date: d,
          lesson_time: s.lesson_time || '',
          billing_month: state.month,
          status: 'scheduled',
          counts_toward_cycle: true,
          memo: ''
        });
      }
    }
  }

  if (toCreate.length === 0) {
    showToast(`${formatMonthKorean(state.month)} 정규 일정이 이미 모두 채워져 있습니다.`);
    return;
  }

  if (!confirm(`${formatMonthKorean(state.month)}에 정규 레슨 ${toCreate.length}건을 자동으로 채울까요?`)) {
    return;
  }

  try {
    await createLessonsBulk(toCreate);
    await refreshAll();
    showToast(`정규 일정 ${toCreate.length}건이 달력에 추가되었습니다.`);
  } catch (err) {
    showToast(err.message, true);
  }
}

function handleExportCsv() {
  const summary = buildAnnualSummary();
  const header = ['월', '납부 인원', '완료 수업(회)', '청구액(원)', '실수입(원)', '미수금(원)', '수납률(%)'];
  const rows = summary.months.map((m) => [
    m.ym,
    m.paidStudents,
    m.completedLessons,
    m.expected,
    m.paid,
    m.unpaid,
    m.rate
  ]);
  rows.push([
    `${state.reportYear}년 합계`,
    '',
    summary.totalLessons,
    summary.totalExpected,
    summary.totalPaid,
    summary.totalUnpaid,
    summary.totalExpected > 0 ? Math.round((summary.totalPaid / summary.totalExpected) * 100) : 0
  ]);

  const csvContent =
    '\uFEFF' + [header, ...rows].map((row) => row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\r\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `피아노레슨_수익리포트_${state.reportYear}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  showToast('CSV 파일이 다운로드되었습니다.');
}

// ---------------- Event Binding ----------------

function bindGlobalEvents() {
  // Navigation
  appEl.querySelectorAll('[data-nav]').forEach((el) => {
    el.addEventListener('click', async () => {
      const nextTab = el.dataset.nav;
      if (state.tab === nextTab) return;
      state.tab = nextTab;
      if (nextTab === 'revenue') {
        await loadYearData();
      }
      render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  });

  // Search input
  const searchInput = document.getElementById('student-search-input');
  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      state.studentSearch = e.target.value;
      const caret = e.target.selectionStart;
      render();
      const restored = document.getElementById('student-search-input');
      if (restored) {
        restored.focus();
        restored.setSelectionRange(caret, caret);
      }
    });
  }

  // Filter tabs
  appEl.querySelectorAll('[data-student-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.studentFilter = btn.dataset.studentFilter;
      render();
    });
  });

  appEl.querySelectorAll('[data-payment-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.paymentFilter = btn.dataset.paymentFilter;
      render();
    });
  });

  // Calendar day selection
  appEl.querySelectorAll('[data-cal-date]').forEach((cell) => {
    cell.addEventListener('click', () => {
      const dateStr = cell.dataset.calDate;
      const targetMonth = dateStr.slice(0, 7);
      state.selectedDate = dateStr;
      if (targetMonth !== state.month) {
        state.month = targetMonth;
        refreshAll();
      } else {
        render();
      }
    });
  });

  // Revenue month click -> jump to payments tab for that month
  appEl.querySelectorAll('[data-goto-month]').forEach((el) => {
    el.addEventListener('click', async () => {
      state.month = el.dataset.gotoMonth;
      state.tab = 'payments';
      state.paymentFilter = 'all';
      await loadMonthData();
      render();
    });
  });

  // General data-action buttons
  appEl.querySelectorAll('[data-action]').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const action = btn.dataset.action;

      if (action === 'prev-month') {
        state.month = shiftMonth(state.month, -1);
        await refreshAll();
      } else if (action === 'next-month') {
        state.month = shiftMonth(state.month, 1);
        await refreshAll();
      } else if (action === 'this-month') {
        state.month = getCurrentMonthStr();
        state.selectedDate = getTodayStr();
        await refreshAll();
      } else if (action === 'prev-year') {
        state.reportYear -= 1;
        await loadYearData();
        render();
      } else if (action === 'next-year') {
        state.reportYear += 1;
        await loadYearData();
        render();
      } else if (action === 'goto-unpaid') {
        state.tab = 'payments';
        state.paymentFilter = 'unpaid';
        render();
      } else if (action === 'open-student-modal') {
        openStudentModal();
      } else if (action === 'view-student') {
        await openStudentDetailModal(btn.dataset.studentId);
      } else if (action === 'open-lesson-modal') {
        openLessonModal(null, { lesson_date: btn.dataset.date || getTodayStr() });
      } else if (action === 'edit-lesson') {
        const l = state.lessons.find((x) => x.id === btn.dataset.id);
        if (l) openLessonModal(l);
      } else if (action === 'set-lesson-status') {
        const id = btn.dataset.id;
        const nextStatus = btn.dataset.status;
        try {
          await updateLesson(id, {
            status: nextStatus,
            counts_toward_cycle: nextStatus === 'completed' || nextStatus === 'makeup'
          });
          await refreshAll();
          showToast(`수업 상태를 '${LESSON_STATUS_LABELS[nextStatus]}'(으)로 변경했습니다.`);
        } catch (err) {
          showToast(err.message, true);
        }
      } else if (action === 'quick-attend') {
        await handleQuickAttend(btn.dataset.studentId);
      } else if (action === 'quick-pay') {
        await handleQuickPay(btn.dataset.studentId, true);
      } else if (action === 'quick-unpay') {
        await handleQuickPay(btn.dataset.studentId, false);
      } else if (action === 'edit-payment') {
        openPaymentModal(btn.dataset.studentId);
      } else if (action === 'generate-schedule') {
        await handleGenerateMonthSchedule();
      } else if (action === 'export-csv') {
        handleExportCsv();
      } else if (action === 'reset-demo') {
        if (!confirm('샘플 데이터를 초기 상태로 되돌릴까요?')) return;
        resetDemoData();
        await refreshAll();
        showToast('샘플 데이터를 초기화했습니다.');
      } else if (action === 'logout') {
        await logout();
        disableDemoMode();
        state.auth.authenticated = false;
        render();
        showToast('안전하게 잠갔습니다.');
      }
    });
  });
}

init();
