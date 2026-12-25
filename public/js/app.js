import {
  analyzeVoiceCommand,
  checkAuthStatus,
  createLesson,
  createLessonsBulk,
  createPayment,
  createStudent,
  deleteLesson,
  deletePayment,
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
  updatePayment,
  updateStudent
} from './api.js';

import { createSpeechSession, isSpeechRecognitionSupported } from './voice.js';

import {
  DAY_NAMES,
  LESSON_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  STUDENT_COLORS,
  STUDENT_STATUS_LABELS,
  buildBillingMessage,
  computeStudentCredit,
  copyToClipboard,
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
  loadStudioProfile,
  pad2,
  saveStudioProfile,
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
  tab: 'dashboard', // dashboard | students | calendar | payments | messages | revenue
  month: getCurrentMonthStr(),
  selectedDate: getTodayStr(),
  reportYear: Number(getTodayStr().slice(0, 4)),
  studentFilter: 'active', // all | active | paused | ended
  studentSearch: '',
  paymentView: 'credits', // credits | history
  creditFilter: 'all', // all | due | soon | ok
  msgFilter: 'target', // target (납부필요+잔여1회) | all
  msgStudentId: null,
  msgTemplate: 'parent', // parent | adult | soon
  msgIncludeDates: true,
  msgIncludeTextbook: false,
  msgCustomText: null,
  students: [],
  allLessons: [], // 전체 누적 수업 (월 넘김 연속 회차 계산용)
  allPayments: [], // 전체 누적 선불 입금 내역
  loadingData: false
};

// ---------------- Icons (inline SVG) ----------------

const ICONS = {
  piano: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M8 4v9M12 4v9M16 4v9"/><path d="M6.8 4v7.5h2.4V4M14.8 4v7.5h2.4V4" fill="currentColor"/></svg>`,
  home: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 10.5L12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 001 1h12a1 1 0 001-1V9.5"/></svg>`,
  users: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0113 0"/><circle cx="17" cy="9" r="2.5"/><path d="M16.5 14.2a5 5 0 015 5.8"/></svg>`,
  calendar: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="16" rx="2.5"/><path d="M16 3v4M8 3v4M3 10h18"/></svg>`,
  wallet: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2.5" y="5.5" width="19" height="13" rx="2.5"/><path d="M16 12h5.5"/><circle cx="16.5" cy="12" r="1" fill="currentColor"/></svg>`,
  message: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 11.5a8.5 8.5 0 01-12.5 7.5L3 20.5l1.6-4.7A8.5 8.5 0 1121 11.5z"/><path d="M8.5 11.5h.01M12 11.5h.01M15.5 11.5h.01" stroke-linecap="round" stroke-width="2.4"/></svg>`,
  chart: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 20h16"/><rect x="6" y="12" width="3" height="8" rx="1"/><rect x="11" y="7" width="3" height="13" rx="1"/><rect x="16" y="4" width="3" height="16" rx="1"/></svg>`,
  copy: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/></svg>`,
  mic: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="2.5" width="6" height="11" rx="3"/><path d="M5 10.5a7 7 0 0014 0M12 17.5v4M8.5 21.5h7" stroke-linecap="round"/></svg>`,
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
  }, 2800);
}

// ---------------- Data Helpers ----------------

function getStudentById(id) {
  return state.students.find((s) => s.id === id) || null;
}

function getCreditMap() {
  const map = new Map();
  for (const s of state.students) {
    map.set(s.id, computeStudentCredit(s, state.allLessons, state.allPayments));
  }
  return map;
}

function getMonthLessons(ym = state.month) {
  return state.allLessons.filter((l) => (l.lesson_date || '').startsWith(ym));
}

function getMonthPayments(ym = state.month) {
  return state.allPayments
    .filter((p) => {
      const m = p.paid_at ? p.paid_at.slice(0, 7) : p.billing_month;
      return m === ym && p.status !== 'unpaid';
    })
    .sort((a, b) => (b.paid_at || '').localeCompare(a.paid_at || ''));
}

function getDashboardMetrics() {
  const creditMap = getCreditMap();
  const activeStudents = state.students.filter((s) => s.status === 'active');

  const dueRows = [];
  const soonRows = [];
  const allActiveCreditRows = [];

  for (const s of activeStudents) {
    const credit = creditMap.get(s.id);
    const row = { student: s, credit };
    allActiveCreditRows.push(row);
    if (credit.needsPayment) dueRows.push(row);
    else if (credit.soonDue) soonRows.push(row);
  }

  // 정렬: 납부 필요(초과->소진/월미납) -> 곧 납부 -> 여유/완납
  allActiveCreditRows.sort((a, b) => {
    const pDiff = (a.credit.sortPriority ?? 3) - (b.credit.sortPriority ?? 3);
    if (pDiff !== 0) return pDiff;
    const diff = a.credit.remaining - b.credit.remaining;
    if (diff !== 0) return diff;
    return a.student.name.localeCompare(b.student.name, 'ko');
  });
  dueRows.sort((a, b) => {
    const pDiff = (a.credit.sortPriority ?? 1) - (b.credit.sortPriority ?? 1);
    if (pDiff !== 0) return pDiff;
    return a.credit.remaining - b.credit.remaining;
  });

  const monthPayments = getMonthPayments(state.month);
  const monthRevenue = monthPayments.reduce((sum, p) => sum + (Number(p.paid_amount) || 0), 0);
  const expectedDueAmount = dueRows.reduce((sum, r) => sum + (Number(r.student.monthly_fee) || 0), 0);

  const monthLessons = getMonthLessons(state.month);
  const monthCompletedLessons = monthLessons.filter((l) => isLessonCounted(l)).length;
  const monthTotalScheduled = monthLessons.filter((l) => l.status !== 'cancelled').length;

  return {
    creditMap,
    activeStudents,
    allActiveCreditRows,
    dueRows,
    soonRows,
    monthPayments,
    monthRevenue,
    expectedDueAmount,
    monthCompletedLessons,
    monthTotalScheduled
  };
}

// ---------------- Data Loading ----------------

async function loadAllData() {
  state.loadingData = true;
  try {
    const [students, allLessons, allPayments] = await Promise.all([
      getStudents(),
      getLessons(),
      getPayments()
    ]);
    state.students = students;
    state.allLessons = allLessons;
    state.allPayments = allPayments;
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

async function refreshAll() {
  await loadAllData();
  render();
}

// ---------------- Boot ----------------

async function init() {
  const status = await checkAuthStatus();
  state.auth = {
    loading: false,
    ...status
  };

  if (!status.apiAvailable) {
    enableDemoMode();
    state.auth.authenticated = true;
    await loadAllData();
    render();
    return;
  }

  if (status.authenticated) {
    await loadAllData();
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

  const metrics = getDashboardMetrics();
  const navItems = [
    { id: 'dashboard', label: '홈', shortLabel: '홈', icon: ICONS.home },
    { id: 'students', label: '학생 관리', shortLabel: '학생', icon: ICONS.users },
    { id: 'calendar', label: '달력', shortLabel: '달력', icon: ICONS.calendar },
    { id: 'payments', label: '수강료', shortLabel: '수강료', icon: ICONS.wallet, badge: metrics.dueRows.length || 0 },
    { id: 'messages', label: '안내 문자', shortLabel: '문자', icon: ICONS.message, badge: metrics.dueRows.length || 0 },
    { id: 'revenue', label: '수익 리포트', shortLabel: '수익', icon: ICONS.chart }
  ];

  let pageHtml = '';
  if (state.tab === 'dashboard') pageHtml = renderDashboard(metrics);
  else if (state.tab === 'students') pageHtml = renderStudents(metrics);
  else if (state.tab === 'calendar') pageHtml = renderCalendar(metrics);
  else if (state.tab === 'payments') pageHtml = renderPayments(metrics);
  else if (state.tab === 'messages') pageHtml = renderMessages(metrics);
  else if (state.tab === 'revenue') pageHtml = renderRevenue();

  appEl.innerHTML = `
    <div class="shell">
      <aside class="sidebar">
        <div class="brand-row">
          <div class="brand-icon" style="color:#FAF8F5">${ICONS.piano}</div>
          <div class="brand-text">
            <strong>꼼지락 피아노</strong>
            <span>선불 회차제 레슨 노트</span>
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
            ${isDemoMode() ? '로컬 미리보기(선불 회차제)' : 'Supabase DB 연동됨'}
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
            <span><strong>선불 회차제 미리보기:</strong> 월이 바뀌어도 4회·8회 횟수가 이어서 계산됩니다. 확인 후 OK 하시면 바로 배포해 드립니다!</span>
            <button class="btn btn-secondary btn-xs" data-action="reset-demo">샘플 초기화</button>
          </div>
        `
            : ''
        }

        <header class="mobile-topbar">
          <div style="display:flex;align-items:center;gap:9px">
            <div class="brand-icon" style="width:32px;height:32px;border-radius:9px;color:#FAF8F5">${ICONS.piano}</div>
            <strong style="font-size:0.98rem">꼼지락 피아노</strong>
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

      <button type="button" class="voice-fab" data-action="open-voice-modal" title="AI 음성 비서로 말해서 입력하기">
        <span class="voice-fab-dot"></span>
        ${ICONS.mic}
        <span>말로 입력</span>
      </button>

      <nav class="bottom-nav">
        ${navItems
          .map(
            (item) => `
          <button class="bottom-nav-btn ${state.tab === item.id ? 'active' : ''}" data-nav="${item.id}">
            ${item.icon}
            <span>${item.shortLabel || item.label}</span>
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
          <h1>꼼지락 피아노</h1>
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
              <li><code>APP_PASSWORD</code></li>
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
      await loadAllData();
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
        await loadAllData();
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

// ---------------- Shared Period Switcher ----------------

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

// ---------------- Tab 1: Dashboard ----------------

function renderDashboard(metrics) {
  const todayStr = getTodayStr();
  const todayLessons = state.allLessons
    .filter((l) => l.lesson_date === todayStr)
    .sort((a, b) => (a.lesson_time || '').localeCompare(b.lesson_time || ''));

  return `
    <div class="page-header">
      <div class="page-title-group">
        <h2>${formatDateKorean(todayStr)}</h2>
        <p>선불 회차 잔여 현황과 오늘 레슨을 한눈에 확인하세요.</p>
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
          <span class="badge badge-paid">${metrics.monthPayments.length}건</span>
        </div>
        <div class="kpi-value" style="color:var(--success)">${formatCurrency(metrics.monthRevenue)}</div>
        <div class="kpi-sub">실제 선불 입금일 기준</div>
      </div>

      <div class="kpi-card clickable" data-action="goto-due">
        <div class="kpi-label">
          <span>수강료 납부 필요</span>
          ${metrics.dueRows.length > 0 ? `<span class="badge badge-unpaid">${metrics.dueRows.length}명</span>` : `<span class="badge badge-paid">없음</span>`}
        </div>
        <div class="kpi-value" style="color:${metrics.dueRows.length > 0 ? 'var(--danger)' : 'var(--text)'}">
          ${formatCurrency(metrics.expectedDueAmount)}
        </div>
        <div class="kpi-sub">회차 소진 또는 월정기 미납 학생</div>
      </div>

      <div class="kpi-card clickable" data-action="goto-soon">
        <div class="kpi-label">
          <span>곧 납부 예정</span>
          ${metrics.soonRows.length > 0 ? `<span class="badge badge-partial">${metrics.soonRows.length}명</span>` : ''}
        </div>
        <div class="kpi-value" style="color:${metrics.soonRows.length > 0 ? 'var(--warning)' : 'var(--text)'}">
          ${metrics.soonRows.length}명
        </div>
        <div class="kpi-sub">잔여 1회 또는 납부일 임박(3일 이내)</div>
      </div>

      <div class="kpi-card clickable" data-nav="calendar">
        <div class="kpi-label"><span>${formatMonthKorean(state.month)} 완료 수업</span></div>
        <div class="kpi-value">${metrics.monthCompletedLessons}회 <span style="font-size:0.9rem;font-weight:500;color:var(--text-muted)">/ ${metrics.monthTotalScheduled}회</span></div>
        <div class="kpi-sub">재원 학생 ${metrics.activeStudents.length}명</div>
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
            ${todayLessons.map((lesson) => renderLessonRow(lesson, metrics.creditMap)).join('')}
          </div>
        `
        }
      </section>

      <div style="display:flex;flex-direction:column;gap:18px">
        <section class="card">
          <div class="card-header">
            <h3 class="card-title">수강료 납부 필요 (${metrics.dueRows.length}명)</h3>
            <button class="btn btn-ghost btn-xs" data-action="goto-due">전체 보기 →</button>
          </div>
          ${
            metrics.dueRows.length === 0
              ? `<p style="margin:0;color:var(--success);font-size:0.9rem;font-weight:600">지금 당장 납부가 필요한 학생이 없습니다!</p>`
              : `
            <div class="lesson-list">
              ${metrics.dueRows
                .map(
                  ({ student, credit }) => `
                <div class="lesson-row" style="padding:10px 12px">
                  <div>
                    <div style="font-weight:700;font-size:0.92rem;display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                      <span>${escapeHtml(student.name)}</span>
                      <span class="badge ${credit.badgeClass}">${credit.statusText}</span>
                    </div>
                    <div style="font-size:0.79rem;color:var(--text-secondary);margin-top:2px">
                      ${credit.billingType === 'monthly' ? `매월 ${credit.paymentDay}일 정기` : `${student.lessons_per_cycle}회 선불`} · ${formatCurrency(student.monthly_fee)}
                    </div>
                  </div>
                  <div style="display:flex;gap:6px;flex-wrap:wrap">
                    <button class="btn btn-secondary btn-xs" data-action="open-message-modal" data-student-id="${student.id}">청구 문자</button>
                    <button class="btn btn-success btn-xs" data-action="open-charge-modal" data-student-id="${student.id}">
                      ${credit.billingType === 'monthly' ? `${credit.currentMonthNum}월 입금` : `+${student.lessons_per_cycle}회 선불 입금`}
                    </button>
                  </div>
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
            <h3 class="card-title">곧 납부 예정 (${metrics.soonRows.length}명)</h3>
          </div>
          ${
            metrics.soonRows.length === 0
              ? `<p style="margin:0;color:var(--text-muted);font-size:0.88rem">잔여 1회이거나 납부일이 임박한 학생이 없습니다.</p>`
              : `
            <div class="lesson-list">
              ${metrics.soonRows
                .map(
                  ({ student, credit }) => `
                <div class="lesson-row" style="padding:10px 12px">
                  <div>
                    <div style="font-weight:700;font-size:0.92rem">${escapeHtml(student.name)}</div>
                    <div style="font-size:0.79rem;color:var(--text-secondary)">
                      ${
                        credit.billingType === 'monthly'
                          ? `매월 ${credit.paymentDay}일 정기 납부 예정 · ${formatCurrency(student.monthly_fee)}`
                          : `현재 ${credit.inCycleDone}/${credit.cycle}회 진행 · 다음 수업 후 ${formatCurrency(student.monthly_fee)} 선불 예정`
                      }
                    </div>
                  </div>
                  <div style="display:flex;gap:6px;flex-wrap:wrap">
                    <button class="btn btn-secondary btn-xs" data-action="open-message-modal" data-student-id="${student.id}">안내 문자</button>
                    <button class="btn btn-secondary btn-xs" data-action="open-charge-modal" data-student-id="${student.id}">미리 입금</button>
                  </div>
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

function renderLessonRow(lesson, creditMap, showDate = false) {
  const student = getStudentById(lesson.student_id);
  const name = student ? student.name : '(삭제된 학생)';
  const color = student ? student.color : '#8B6B43';
  const credit = student ? creditMap.get(student.id) : null;

  return `
    <div class="lesson-row">
      <div class="lesson-row-left">
        <div class="color-bar" style="background:${escapeHtml(color)}"></div>
        <div style="min-width:0">
          <div class="lesson-info-title">
            <span>${escapeHtml(name)}</span>
            <span class="badge badge-${lesson.status}">${LESSON_STATUS_LABELS[lesson.status] || lesson.status}</span>
            ${credit ? `<span class="badge ${credit.badgeClass}">${credit.statusText}</span>` : ''}
          </div>
          <div class="lesson-info-sub">
            ${showDate ? `${formatDateKorean(lesson.lesson_date)} ` : ''}${escapeHtml(lesson.lesson_time || '시간 미정')}
            ${lesson.memo ? ` · ${escapeHtml(lesson.memo)}` : student?.textbook ? ` · ${escapeHtml(student.textbook)}` : ''}
          </div>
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
  const query = state.studentSearch.trim().toLowerCase();

  const filtered = state.students
    .filter((s) => {
      if (state.studentFilter !== 'all' && s.status !== state.studentFilter) return false;
      if (query) {
        const hay = `${s.name} ${s.textbook} ${s.memo} ${s.phone} ${s.parent_phone}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      const ca = metrics.creditMap.get(a.id);
      const cb = metrics.creditMap.get(b.id);
      if (a.status === 'active' && b.status === 'active' && ca && cb) {
        const pDiff = (ca.sortPriority ?? 3) - (cb.sortPriority ?? 3);
        if (pDiff !== 0) return pDiff;
        const diff = ca.remaining - cb.remaining;
        if (diff !== 0) return diff;
      }
      return a.name.localeCompare(b.name, 'ko');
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
        <p>월이 바뀌어도 이어서 계산되는 선불 회차 잔여 횟수를 바로 확인·체크하세요.</p>
      </div>
      <div class="header-controls">
        <button class="btn btn-primary" data-action="open-student-modal">${ICONS.plus} 새 학생 등록</button>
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
            const credit = metrics.creditMap.get(s.id);
            const isMonthly = credit.billingType === 'monthly';
            const progressTitle = isMonthly ? `${credit.currentMonthNum}월 수업 횟수` : '현재 선불 회차';
            const progressLabel = isMonthly
              ? `${credit.monthCompleted} / ${credit.cycle}회`
              : credit.remaining > 0
                ? `${credit.inCycleDone} / ${credit.cycle}회 진행 · 잔여 ${credit.remaining}회`
                : credit.remaining === 0
                  ? `${credit.cycle} / ${credit.cycle}회 소진 완료`
                  : `${credit.cycle}회 소진 + ${Math.abs(credit.remaining)}회 초과`;

            const fillStyle = isMonthly
              ? `width:${credit.inCyclePct}%;background:${credit.currentMonthPaid ? 'var(--success)' : credit.needsPayment ? 'var(--danger)' : 'var(--accent)'}`
              : credit.needsPayment
                ? `width:100%;background:var(--danger)`
                : credit.soonDue
                  ? `width:${credit.inCyclePct}%;background:var(--warning)`
                  : `width:${credit.inCyclePct}%`;

            const billingSummaryText = isMonthly
              ? `매월 ${credit.paymentDay}일 납부 (월정기) · ${formatCurrency(s.monthly_fee)}`
              : `${s.lessons_per_cycle}회권 (선불) · ${formatCurrency(s.monthly_fee)}`;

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
                <span class="badge ${credit.badgeClass}">${credit.statusText}</span>
              </div>

              <div style="font-size:0.84rem;color:var(--text-secondary)">
                <div><b>교재:</b> ${escapeHtml(s.textbook || '미입력')}</div>
                <div><b>납부 기준:</b> ${billingSummaryText}${credit.lastPayment?.paid_at ? ` · 최근 입금 ${credit.lastPayment.paid_at}` : ''}</div>
              </div>

              <div class="student-progress-box">
                <div class="student-progress-row">
                  <span style="color:var(--text-secondary);font-weight:600">${progressTitle}</span>
                  <strong style="color:${!isMonthly && credit.needsPayment ? 'var(--danger)' : !isMonthly && credit.soonDue ? 'var(--warning)' : 'var(--text)'}">
                    ${progressLabel}
                  </strong>
                </div>
                <div class="progress-track">
                  <div class="progress-fill" style="${fillStyle}"></div>
                </div>
              </div>

              <div class="student-actions">
                <button class="btn btn-success btn-sm" data-action="quick-attend" data-student-id="${s.id}">+1회 출석</button>
                <button class="btn ${credit.needsPayment ? 'btn-primary' : 'btn-secondary'} btn-sm" data-action="open-charge-modal" data-student-id="${s.id}">
                  ${isMonthly ? `${credit.currentMonthNum}월 입금` : `+${s.lessons_per_cycle}회 입금`}
                </button>
                <button class="btn btn-secondary btn-sm" style="flex:0 0 auto" data-action="open-message-modal" data-student-id="${s.id}" title="수강료 안내 문자 복사">문자</button>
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

function renderCalendar(metrics) {
  const cells = getMonthCalendarDays(state.month);
  const todayStr = getTodayStr();

  const lessonsByDate = new Map();
  for (const l of state.allLessons) {
    if (!lessonsByDate.has(l.lesson_date)) lessonsByDate.set(l.lesson_date, []);
    lessonsByDate.get(l.lesson_date).push(l);
  }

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
        <p>날짜를 눌러 출석을 체크하면 학생의 선불 잔여 횟수가 자동으로 1회 차감됩니다.</p>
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
            ${dayLessons.map((l) => renderLessonRow(l, metrics.creditMap)).join('')}
          </div>
        `
        }
      </section>
    </div>
  `;
}

// ---------------- Tab 4: Payments (Prepaid Credits & History) ----------------

function renderPayments(metrics) {
  const dueCount = metrics.dueRows.length;
  const soonCount = metrics.soonRows.length;
  const okCount = metrics.allActiveCreditRows.filter((r) => r.credit.level === 'ok').length;

  const filteredCreditRows = metrics.allActiveCreditRows.filter((r) => {
    if (state.creditFilter === 'due') return r.credit.needsPayment;
    if (state.creditFilter === 'soon') return r.credit.soonDue;
    if (state.creditFilter === 'ok') return r.credit.level === 'ok';
    return true;
  });

  const monthPayments = metrics.monthPayments;

  return `
    <div class="page-header">
      <div class="page-title-group">
        <h2>수강료 관리 (선불 회차제)</h2>
        <p>잔여 수업 횟수가 끝난 학생에게 다음 선불 입금을 충전하고 월별 입금 내역을 관리합니다.</p>
      </div>
      <div class="header-controls">
        ${state.paymentView === 'history' ? renderPeriodSwitcher() : ''}
        <button class="btn btn-primary" data-action="open-charge-modal">${ICONS.plus} 선불 입금 기록</button>
      </div>
    </div>

    <div class="payment-summary-bar">
      <div class="summary-mini">
        <span>선불 납부 필요 (잔여 0회 이하)</span>
        <strong style="color:${dueCount > 0 ? 'var(--danger)' : 'var(--text)'}">${dueCount}명 · ${formatCurrency(metrics.expectedDueAmount)}</strong>
      </div>
      <div class="summary-mini">
        <span>곧 납부 예정 (잔여 1회)</span>
        <strong style="color:${soonCount > 0 ? 'var(--warning)' : 'var(--text)'}">${soonCount}명</strong>
      </div>
      <div class="summary-mini">
        <span>${formatMonthKorean(state.month)} 선불 입금 합계</span>
        <strong style="color:var(--success)">${formatCurrency(metrics.monthRevenue)} (${monthPayments.length}건)</strong>
      </div>
    </div>

    <div class="toolbar">
      <div class="pill-tabs">
        <button class="pill-tab ${state.paymentView === 'credits' ? 'active' : ''}" data-payment-view="credits">
          학생별 선불 잔여 현황
        </button>
        <button class="pill-tab ${state.paymentView === 'history' ? 'active' : ''}" data-payment-view="history">
          ${formatMonthKorean(state.month)} 입금 내역 (${monthPayments.length})
        </button>
      </div>

      ${
        state.paymentView === 'credits'
          ? `
        <div class="pill-tabs">
          <button class="pill-tab ${state.creditFilter === 'all' ? 'active' : ''}" data-credit-filter="all">전체 (${metrics.allActiveCreditRows.length})</button>
          <button class="pill-tab ${state.creditFilter === 'due' ? 'active' : ''}" data-credit-filter="due">납부 필요 (${dueCount})</button>
          <button class="pill-tab ${state.creditFilter === 'soon' ? 'active' : ''}" data-credit-filter="soon">잔여 1회 (${soonCount})</button>
          <button class="pill-tab ${state.creditFilter === 'ok' ? 'active' : ''}" data-credit-filter="ok">여유 있음 (${okCount})</button>
        </div>
      `
          : ''
      }
    </div>

    ${
      state.paymentView === 'credits'
        ? `
      <section class="card" style="padding:8px 14px">
        ${
          filteredCreditRows.length === 0
            ? `<div class="empty-state"><p>해당 조건의 학생이 없습니다.</p></div>`
            : `
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>학생</th>
                  <th>선불 회차 기준</th>
                  <th>현재 상태</th>
                  <th class="text-right">1회차 수강료</th>
                  <th>최근 입금일</th>
                  <th class="text-right">충전 / 관리</th>
                </tr>
              </thead>
              <tbody>
                ${filteredCreditRows
                  .map(
                    ({ student, credit }) => `
                  <tr>
                    <td>
                      <div style="font-weight:700">${escapeHtml(student.name)}</div>
                      <div style="font-size:0.76rem;color:var(--text-muted)">${escapeHtml(formatSchedule(student.schedule_days, student.lesson_time))}</div>
                    </td>
                    <td>
                      ${
                        credit.billingType === 'monthly'
                          ? `매월 ${credit.paymentDay}일 (월정기 · ${credit.currentMonthNum}월 ${credit.monthCompleted}회)`
                          : `${student.lessons_per_cycle}회권 (누적 ${credit.totalCompleted}회 완료)`
                      }
                    </td>
                    <td>
                      <span class="badge ${credit.badgeClass}">${credit.statusText}</span>
                    </td>
                    <td class="text-right" style="font-weight:700">${formatCurrency(student.monthly_fee)}</td>
                    <td style="font-size:0.82rem;color:var(--text-secondary)">
                      ${
                        credit.lastPayment?.paid_at
                          ? credit.billingType === 'monthly'
                            ? `${credit.lastPayment.paid_at} (${formatMonthKorean(credit.lastPayment.billing_month)})`
                            : `${credit.lastPayment.paid_at} (${credit.lastPayment.lessons_added || student.lessons_per_cycle}회)`
                          : '입금 기록 없음'
                      }
                    </td>
                    <td class="text-right" style="white-space:nowrap">
                      <button class="btn btn-secondary btn-xs" data-action="open-message-modal" data-student-id="${student.id}">청구 문자</button>
                      <button class="btn ${credit.needsPayment ? 'btn-primary' : 'btn-success'} btn-xs" data-action="open-charge-modal" data-student-id="${student.id}">
                        ${credit.billingType === 'monthly' ? `${credit.currentMonthNum}월 입금` : `+${student.lessons_per_cycle}회 선불 입금`}
                      </button>
                      <button class="btn btn-ghost btn-xs" data-action="view-student" data-student-id="${student.id}">이력</button>
                    </td>
                  </tr>
                `
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        `
        }
      </section>
    `
        : `
      <section class="card" style="padding:8px 14px">
        ${
          monthPayments.length === 0
            ? `<div class="empty-state"><p>${formatMonthKorean(state.month)}에 등록된 선불 입금 내역이 없습니다.</p></div>`
            : `
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>입금일</th>
                  <th>학생</th>
                  <th>충전 횟수</th>
                  <th class="text-right">입금액</th>
                  <th>수단</th>
                  <th>메모</th>
                  <th class="text-right">편집</th>
                </tr>
              </thead>
              <tbody>
                ${monthPayments
                  .map((p) => {
                    const st = getStudentById(p.student_id);
                    const isMonthlyRec = st?.billing_type === 'monthly' || Number(p.lessons_added) === 0;
                    const monthLabel = p.billing_month ? `${Number(p.billing_month.split('-')[1])}월 정기` : '월정기';
                    return `
                    <tr>
                      <td style="font-weight:600">${escapeHtml(p.paid_at || p.billing_month)}</td>
                      <td style="font-weight:700">${escapeHtml(st?.name || '(삭제된 학생)')}</td>
                      <td>
                        <span class="badge ${isMonthlyRec ? 'badge-makeup' : 'badge-paid'}">
                          ${isMonthlyRec ? monthLabel : `+${p.lessons_added || st?.lessons_per_cycle || 4}회`}
                        </span>
                      </td>
                      <td class="text-right" style="font-weight:700;color:var(--success)">${formatCurrency(p.paid_amount)}</td>
                      <td>${PAYMENT_METHOD_LABELS[p.payment_method] || p.payment_method}</td>
                      <td style="font-size:0.82rem;color:var(--text-secondary)">${escapeHtml(p.memo || '-')}</td>
                      <td class="text-right">
                        <button class="btn btn-secondary btn-xs" data-action="edit-payment-record" data-id="${p.id}">수정</button>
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
    `
    }
  `;
}

// ---------------- Tab 5: Billing Messages ----------------

function getRecommendedTemplate(student, credit) {
  if (credit && credit.soonDue) return 'soon';
  return student?.parent_phone ? 'parent' : 'adult';
}

function renderMessages(metrics) {
  const profile = loadStudioProfile();
  const targetRows = [...metrics.dueRows, ...metrics.soonRows];
  const listRows = state.msgFilter === 'target' ? targetRows : metrics.allActiveCreditRows;

  // 선택된 학생 결정
  let selectedRow =
    listRows.find((r) => r.student.id === state.msgStudentId) ||
    metrics.allActiveCreditRows.find((r) => r.student.id === state.msgStudentId) ||
    listRows[0] ||
    metrics.allActiveCreditRows[0] ||
    null;

  if (selectedRow && state.msgStudentId !== selectedRow.student.id) {
    state.msgStudentId = selectedRow.student.id;
    state.msgTemplate = getRecommendedTemplate(selectedRow.student, selectedRow.credit);
    state.msgCustomText = null;
  }

  const generatedText = selectedRow
    ? buildBillingMessage(selectedRow.student, selectedRow.credit, state.allLessons, {
        profile,
        template: state.msgTemplate,
        includeDates: state.msgIncludeDates,
        includeTextbook: state.msgIncludeTextbook
      })
    : '';

  const messageText = state.msgCustomText !== null ? state.msgCustomText : generatedText;
  const recipientPhone = selectedRow
    ? selectedRow.student.parent_phone || selectedRow.student.phone || ''
    : '';

  return `
    <div class="page-header">
      <div class="page-title-group">
        <h2>수강료 안내 문자</h2>
        <p>회차가 끝난 회원에게 보낼 부드럽고 친절한 안내 문자를 자동으로 만들고 바로 복사하세요.</p>
      </div>
    </div>

    <section class="card" style="margin-bottom:18px">
      <div class="card-header" style="margin-bottom:12px">
        <h3 class="card-title">내 계좌 · 스튜디오 이름 설정 (메시지에 자동 포함)</h3>
        <span style="font-size:0.78rem;color:var(--text-muted)">한 번 저장해 두면 이 기기에서 계속 자동 입력됩니다</span>
      </div>
      <form id="studio-profile-form">
        <div class="profile-grid">
          <div class="form-field">
            <label>스튜디오 / 선생님 이름</label>
            <input name="studioName" value="${escapeHtml(profile.studioName)}" placeholder="예: 꼼지락 피아노" />
          </div>
          <div class="form-field">
            <label>은행명</label>
            <input name="bankName" value="${escapeHtml(profile.bankName)}" placeholder="예: 카카오뱅크" />
          </div>
          <div class="form-field">
            <label>계좌번호</label>
            <input name="accountNumber" value="${escapeHtml(profile.accountNumber)}" placeholder="예: 3333-00-0000000" />
          </div>
          <div class="form-field">
            <label>예금주</label>
            <input name="accountHolder" value="${escapeHtml(profile.accountHolder)}" placeholder="예: 홍길동" />
          </div>
        </div>
        <div style="display:flex;justify-content:flex-end;margin-top:12px">
          <button type="submit" class="btn btn-secondary btn-sm">계좌 정보 저장 & 문구 반영</button>
        </div>
      </form>
    </section>

    <div class="message-layout">
      <section class="card">
        <div class="card-header" style="margin-bottom:12px">
          <h3 class="card-title">보낼 회원 선택</h3>
          <div class="pill-tabs">
            <button class="pill-tab ${state.msgFilter === 'target' ? 'active' : ''}" data-msg-filter="target">납부·임박 (${targetRows.length})</button>
            <button class="pill-tab ${state.msgFilter === 'all' ? 'active' : ''}" data-msg-filter="all">전체 (${metrics.allActiveCreditRows.length})</button>
          </div>
        </div>

        ${
          listRows.length === 0
            ? `
          <div class="empty-state">
            <p>현재 회차가 끝났거나 1회 남은 회원이 없습니다.</p>
            <button class="btn btn-secondary btn-sm" data-msg-filter="all">전체 학생에서 선택하기</button>
          </div>
        `
            : `
          <div class="msg-student-list">
            ${listRows
              .map(({ student, credit }) => {
                const active = selectedRow && selectedRow.student.id === student.id;
                return `
                <button type="button" class="msg-student-item ${active ? 'active' : ''}" data-msg-student="${student.id}">
                  <div>
                    <div style="font-weight:700;font-size:0.94rem">${escapeHtml(student.name)}</div>
                    <div style="font-size:0.78rem;color:var(--text-secondary)">
                      ${credit.billingType === 'monthly' ? `매월 ${credit.paymentDay}일 정기` : `${student.lessons_per_cycle}회권`} · ${formatCurrency(student.monthly_fee)}
                    </div>
                  </div>
                  <span class="badge ${credit.badgeClass}">${credit.statusText}</span>
                </button>
              `;
              })
              .join('')}
          </div>
        `
        }
      </section>

      <section class="card">
        ${
          !selectedRow
            ? `<div class="empty-state"><p>왼쪽에서 안내 문자를 만들 회원을 선택해 주세요.</p></div>`
            : `
          <div class="card-header" style="margin-bottom:12px">
            <div>
              <h3 class="card-title" style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                <span>${escapeHtml(selectedRow.student.name)} 회원 안내 메시지</span>
                <span class="badge ${selectedRow.credit.badgeClass}">${selectedRow.credit.statusText}</span>
              </h3>
              <div style="font-size:0.8rem;color:var(--text-secondary);margin-top:3px">
                ${selectedRow.student.parent_phone ? `학부모 ${escapeHtml(selectedRow.student.parent_phone)}` : selectedRow.student.phone ? `연락처 ${escapeHtml(selectedRow.student.phone)}` : '등록된 연락처 없음'}
              </div>
            </div>
          </div>

          <div class="pill-tabs" style="margin-bottom:4px">
            <button type="button" class="pill-tab ${state.msgTemplate === 'parent' ? 'active' : ''}" data-msg-template="parent">학부모님용 (정중·따뜻)</button>
            <button type="button" class="pill-tab ${state.msgTemplate === 'adult' ? 'active' : ''}" data-msg-template="adult">성인·학생 본인용</button>
            <button type="button" class="pill-tab ${state.msgTemplate === 'soon' ? 'active' : ''}" data-msg-template="soon">잔여 1회 미리 안내</button>
          </div>

          <div class="msg-options-row">
            <label>
              <input type="checkbox" id="msg-opt-dates" ${state.msgIncludeDates ? 'checked' : ''} />
              <span>최근 진행 수업 날짜 포함</span>
            </label>
            <label>
              <input type="checkbox" id="msg-opt-textbook" ${state.msgIncludeTextbook ? 'checked' : ''} />
              <span>현재 교재/진도 칭찬 한 줄 추가</span>
            </label>
          </div>

          <textarea id="msg-editor" class="msg-textarea">${escapeHtml(messageText)}</textarea>

          <div class="msg-copy-actions">
            <button type="button" class="btn btn-primary" id="btn-copy-msg" style="flex:1">${ICONS.copy} 메시지 복사하기 (카톡·문자 붙여넣기)</button>
            ${
              recipientPhone
                ? `<a class="btn btn-secondary" id="btn-open-sms" href="sms:${escapeHtml(recipientPhone.replace(/[^0-9+]/g, ''))}">문자 앱 열기</a>`
                : ''
            }
            <button type="button" class="btn btn-ghost" id="btn-reset-msg">기본 문구로</button>
          </div>
        `
        }
      </section>
    </div>
  `;
}

// ---------------- Tab 6: Revenue Report ----------------

function buildAnnualSummary() {
  const year = state.reportYear;
  const months = [];

  for (let m = 1; m <= 12; m++) {
    const ym = `${year}-${pad2(m)}`;
    const mPayments = state.allPayments.filter((p) => {
      if (p.status === 'unpaid') return false;
      const refMonth = p.paid_at ? p.paid_at.slice(0, 7) : p.billing_month;
      return refMonth === ym;
    });
    const mLessons = state.allLessons.filter((l) => (l.lesson_date || '').startsWith(ym));

    const paid = mPayments.reduce((s, p) => s + (Number(p.paid_amount) || 0), 0);
    const paymentCount = mPayments.length;
    const chargedLessons = mPayments.reduce((s, p) => s + (Number(p.lessons_added) || 0), 0);
    const completedLessons = mLessons.filter((l) => isLessonCounted(l)).length;

    months.push({
      ym,
      monthNum: m,
      paid,
      paymentCount,
      chargedLessons,
      completedLessons
    });
  }

  const totalPaid = months.reduce((s, x) => s + x.paid, 0);
  const totalPaymentsCount = months.reduce((s, x) => s + x.paymentCount, 0);
  const totalLessons = months.reduce((s, x) => s + x.completedLessons, 0);
  const activeMonths = months.filter((x) => x.paid > 0).length;
  const avgMonthly = activeMonths > 0 ? Math.round(totalPaid / activeMonths) : 0;
  const maxMonthValue = Math.max(100000, ...months.map((x) => x.paid));

  return {
    months,
    totalPaid,
    totalPaymentsCount,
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
        <p>${state.reportYear}년 실제 선불 입금일 기준 월별 수입과 완료 수업 추이입니다.</p>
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
        <div class="kpi-sub">실제 입금일 기준 합계</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label"><span>월 평균 실수입</span></div>
        <div class="kpi-value">${formatCurrency(summary.avgMonthly)}</div>
        <div class="kpi-sub">수입 발생 월 기준 평균</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label"><span>연간 선불 입금 건수</span></div>
        <div class="kpi-value">${summary.totalPaymentsCount}건</div>
        <div class="kpi-sub">회차 충전 결제 건수</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label"><span>연간 완료 수업</span></div>
        <div class="kpi-value">${summary.totalLessons}회</div>
        <div class="kpi-sub">출석·보강 완료 기준</div>
      </div>
    </section>

    <section class="card" style="margin-bottom:18px">
      <div class="card-header">
        <h3 class="card-title">월별 수입 추이 (막대를 누르면 해당 월 입금 내역으로 이동)</h3>
      </div>
      <div class="chart-wrap">
        <div class="bar-chart">
          ${summary.months
            .map((m) => {
              const paidH = Math.round((m.paid / summary.maxMonthValue) * 165);
              return `
              <div
                class="bar-col ${m.ym === currentYm ? 'current' : ''}"
                data-goto-month-history="${m.ym}"
                title="${m.ym}: 실수입 ${formatCurrency(m.paid)} (${m.paymentCount}건)"
              >
                <div class="bar-amount-top">${m.paid > 0 ? formatCurrencyShort(m.paid) : ''}</div>
                <div class="bar-stack" style="height:${Math.max(4, paidH)}px">
                  ${paidH > 0 ? `<div class="bar-paid-part" style="height:${paidH}px"></div>` : ''}
                </div>
                <div class="bar-month-label">${m.monthNum}월</div>
              </div>
            `;
            })
            .join('')}
        </div>
        <div class="chart-legend">
          <span><i class="legend-dot" style="background:var(--accent)"></i>월별 실수입</span>
          <span><i class="legend-dot" style="background:var(--success)"></i>이번 달 실수입</span>
        </div>
      </div>
    </section>

    <section class="card" style="padding:8px 14px">
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>월</th>
              <th class="text-right">입금 건수</th>
              <th class="text-right">충전 수업 수</th>
              <th class="text-right">완료 수업 수</th>
              <th class="text-right">월 실수입</th>
            </tr>
          </thead>
          <tbody>
            ${summary.months
              .map(
                (m) => `
              <tr style="cursor:pointer" data-goto-month-history="${m.ym}">
                <td style="font-weight:700">${m.monthNum}월 ${m.ym === currentYm ? '<span class="badge badge-paid" style="margin-left:4px">이번 달</span>' : ''}</td>
                <td class="text-right">${m.paymentCount}건</td>
                <td class="text-right">${m.chargedLessons}회</td>
                <td class="text-right">${m.completedLessons}회</td>
                <td class="text-right" style="font-weight:700;color:var(--success)">${formatCurrency(m.paid)}</td>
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

let activeSpeechSession = null;

function stopActiveSpeech() {
  if (activeSpeechSession) {
    activeSpeechSession.abort();
    activeSpeechSession = null;
  }
}

function closeModal() {
  stopActiveSpeech();
  modalRoot.innerHTML = '';
}

function openVoiceModal() {
  const speechSupported = isSpeechRecognitionSupported();
  const activeStudents = state.students.filter((s) => s.status === 'active');
  const s1 = activeStudents[0]?.name || '김서윤';
  const s1Man = Math.round(((activeStudents[0]?.monthly_fee || 180000) / 10000));
  const s2 = activeStudents[1]?.name || s1;

  const examples = [
    `${s1} 수업료 ${s1Man}만원 입금됐어`,
    `${s1} 오늘 출석하고 체르니 진도 잘 나갔다고 메모해줘`,
    `${s2} 오늘 결석`
  ];

  openModal(`
    <div class="modal-header">
      <div style="display:flex;align-items:center;gap:8px">
        <h3 style="margin:0">AI 음성 비서 (말로 입력)</h3>
        <span class="badge badge-makeup">Gemini AI</span>
      </div>
      <button class="btn btn-ghost btn-xs" data-close-modal>${ICONS.close}</button>
    </div>

    <div class="voice-stage">
      <button type="button" class="voice-mic-btn" id="btn-voice-mic" title="마이크 눌러서 말하기">
        ${ICONS.mic}
      </button>
      <div class="voice-status-text" id="voice-status-text">
        ${speechSupported ? '마이크 버튼을 누르고 편하게 말씀해 주세요' : '아래 입력창에 말씀하실 내용을 적어 주세요'}
      </div>
      <div class="voice-sub-text" id="voice-sub-text">
        예: "${escapeHtml(s1)} 수업료 18만원 입금됐어" · "${escapeHtml(s2)} 오늘 출석했어"
      </div>
    </div>

    <div class="voice-chips" id="voice-example-chips">
      ${examples
        .map(
          (ex) => `<button type="button" class="voice-chip" data-voice-example="${escapeHtml(ex)}">“${escapeHtml(ex)}”</button>`
        )
        .join('')}
    </div>

    <form id="voice-analyze-form" class="voice-input-row">
      <input
        id="voice-transcript-input"
        type="text"
        placeholder="말씀하신 내용이 여기에 표시됩니다 (직접 입력·수정 가능)"
        autocomplete="off"
      />
      <button type="submit" class="btn btn-dark" id="btn-voice-analyze">AI 분석</button>
    </form>

    <div id="voice-result-area"></div>

    <div class="modal-footer">
      <span style="font-size:0.77rem;color:var(--text-muted)">반영 전 항상 확인 카드가 먼저 표시됩니다</span>
      <div class="modal-footer-right">
        <button type="button" class="btn btn-secondary" data-close-modal>닫기</button>
        <button type="button" class="btn btn-primary" id="btn-voice-apply" style="display:none">✓ 확인 후 바로 반영</button>
      </div>
    </div>
  `);

  const micBtn = document.getElementById('btn-voice-mic');
  const statusTextEl = document.getElementById('voice-status-text');
  const subTextEl = document.getElementById('voice-sub-text');
  const transcriptInput = document.getElementById('voice-transcript-input');
  const analyzeBtn = document.getElementById('btn-voice-analyze');
  const resultArea = document.getElementById('voice-result-area');
  const applyBtn = document.getElementById('btn-voice-apply');

  let currentActions = [];
  let isListening = false;

  const setListeningUi = (listening) => {
    isListening = listening;
    if (!micBtn) return;
    if (listening) {
      micBtn.classList.add('listening');
      statusTextEl.textContent = '듣고 있어요... 지금 말씀해 주세요!';
      subTextEl.textContent = '말씀이 끝나면 자동으로 AI가 내용을 분석합니다 (다시 누르면 종료)';
    } else {
      micBtn.classList.remove('listening');
      statusTextEl.textContent = '마이크 버튼을 누르고 편하게 말씀해 주세요';
      subTextEl.textContent = `예: "${s1} 수업료 18만원 입금됐어"`;
    }
  };

  const renderActionCards = (analysisResponse) => {
    const { engine, keyMissing, result } = analysisResponse;
    currentActions = Array.isArray(result?.actions) ? result.actions : [];

    const engineNotice = keyMissing
      ? `<div class="setup-box" style="margin-bottom:10px;padding:10px 12px;font-size:0.8rem">
           💡 아직 Vercel에 <code>GEMINI_API_KEY</code>가 설정되지 않아 <b>기본 한국어 분석 모드</b>로 처리했습니다. 키를 추가하면 복잡한 문장도 Gemini AI가 분석합니다.
         </div>`
      : engine === 'local-preview'
        ? `<div style="font-size:0.76rem;color:var(--warning);margin-bottom:8px">💡 로컬 미리보기에서는 내장 한국어 파서로 체험하며, 실제 배포 시 Gemini AI가 동작합니다.</div>`
        : '';

    if (!result?.understood || currentActions.length === 0) {
      applyBtn.style.display = 'none';
      resultArea.innerHTML = `
        ${engineNotice}
        <div class="setup-box" style="margin:0;color:var(--danger);background:var(--danger-bg);border-color:#f3d2d2">
          ${escapeHtml(result?.summary || '명령을 이해하지 못했어요. 학생 이름과 내용(입금/출석/결석)을 포함해 다시 말씀해 주세요.')}
        </div>
      `;
      return;
    }

    const studentOptionsHtml = (selectedId) =>
      [
        `<option value="">-- 학생 선택 --</option>`,
        ...state.students.map(
          (s) => `<option value="${s.id}" ${s.id === selectedId ? 'selected' : ''}>${escapeHtml(s.name)}</option>`
        )
      ].join('');

    resultArea.innerHTML = `
      ${engineNotice}
      <div style="background:var(--success-bg);color:var(--success);padding:10px 13px;border-radius:10px;font-size:0.86rem;font-weight:600">
        ✨ ${escapeHtml(result.summary || '아래 내용으로 반영할까요?')}
      </div>
      <div class="voice-action-list">
        ${currentActions
          .map((act, idx) => {
            if (act.type === 'payment') {
              const matchedSt = getStudentById(act.student_id);
              const isMonthly = matchedSt?.billing_type === 'monthly';
              const amount = act.paid_amount ?? matchedSt?.monthly_fee ?? 160000;
              const paidAt = act.paid_at || getTodayStr();
              const method = act.payment_method || 'transfer';
              const lessonsAdded = isMonthly ? 0 : act.lessons_added ?? matchedSt?.lessons_per_cycle ?? 4;

              return `
              <div class="voice-action-card" data-act-idx="${idx}">
                <div class="voice-action-head">
                  <label style="display:flex;align-items:center;gap:7px;font-weight:700;font-size:0.9rem;cursor:pointer">
                    <input type="checkbox" class="va-enabled" checked style="width:auto" />
                    <span class="badge badge-paid">수강료 입금</span>
                  </label>
                  ${act.warning ? `<span style="font-size:0.76rem;color:var(--danger)">${escapeHtml(act.warning)}</span>` : ''}
                </div>
                <div class="form-grid" style="gap:9px">
                  <div class="form-field">
                    <label>학생</label>
                    <select class="va-student">${studentOptionsHtml(act.student_id)}</select>
                  </div>
                  <div class="form-field">
                    <label>입금액 (원)</label>
                    <input type="number" class="va-amount" step="1000" value="${Number(amount) || 0}" />
                  </div>
                  <div class="form-field">
                    <label>입금일</label>
                    <input type="date" class="va-date" value="${escapeHtml(paidAt)}" />
                  </div>
                  <div class="form-field">
                    <label>결제 수단 / 충전</label>
                    <div style="display:flex;gap:6px">
                      <select class="va-method" style="flex:1">
                        ${Object.entries(PAYMENT_METHOD_LABELS)
                          .map(([k, v]) => `<option value="${k}" ${method === k ? 'selected' : ''}>${v}</option>`)
                          .join('')}
                      </select>
                      <input type="number" class="va-lessons" min="0" max="50" value="${lessonsAdded}" title="충전 횟수 (월정기는 0)" style="width:74px" />
                    </div>
                  </div>
                </div>
              </div>
            `;
            }

            if (act.type === 'lesson') {
              const lessonDate = act.lesson_date || getTodayStr();
              const lessonStatus = act.lesson_status || 'completed';
              const matchedSt = getStudentById(act.student_id);
              const lessonTime = act.lesson_time || matchedSt?.lesson_time || '';

              return `
              <div class="voice-action-card" data-act-idx="${idx}">
                <div class="voice-action-head">
                  <label style="display:flex;align-items:center;gap:7px;font-weight:700;font-size:0.9rem;cursor:pointer">
                    <input type="checkbox" class="va-enabled" checked style="width:auto" />
                    <span class="badge badge-makeup">출석 · 수업 기록</span>
                  </label>
                  ${act.warning ? `<span style="font-size:0.76rem;color:var(--danger)">${escapeHtml(act.warning)}</span>` : ''}
                </div>
                <div class="form-grid" style="gap:9px">
                  <div class="form-field">
                    <label>학생</label>
                    <select class="va-student">${studentOptionsHtml(act.student_id)}</select>
                  </div>
                  <div class="form-field">
                    <label>출석 상태</label>
                    <select class="va-status">
                      ${Object.entries(LESSON_STATUS_LABELS)
                        .map(([k, v]) => `<option value="${k}" ${lessonStatus === k ? 'selected' : ''}>${v}</option>`)
                        .join('')}
                    </select>
                  </div>
                  <div class="form-field">
                    <label>수업 날짜</label>
                    <input type="date" class="va-date" value="${escapeHtml(lessonDate)}" />
                  </div>
                  <div class="form-field">
                    <label>시간</label>
                    <input type="time" class="va-time" value="${escapeHtml(lessonTime)}" />
                  </div>
                  <div class="form-field full">
                    <label>레슨 메모</label>
                    <input type="text" class="va-memo" value="${escapeHtml(act.memo || '')}" placeholder="진도·메모 (선택)" />
                  </div>
                </div>
              </div>
            `;
            }

            // create_student
            return `
              <div class="voice-action-card" data-act-idx="${idx}">
                <div class="voice-action-head">
                  <label style="display:flex;align-items:center;gap:7px;font-weight:700;font-size:0.9rem;cursor:pointer">
                    <input type="checkbox" class="va-enabled" checked style="width:auto" />
                    <span class="badge badge-scheduled">새 학생 등록</span>
                  </label>
                </div>
                <div class="form-grid" style="gap:9px">
                  <div class="form-field">
                    <label>학생 이름</label>
                    <input type="text" class="va-new-name" value="${escapeHtml(act.student_name || '')}" />
                  </div>
                  <div class="form-field">
                    <label>수강료 (원)</label>
                    <input type="number" class="va-amount" step="1000" value="${Number(act.monthly_fee) || 160000}" />
                  </div>
                </div>
              </div>
            `;
          })
          .join('')}
      </div>
    `;

    applyBtn.style.display = '';
  };

  const runAnalysis = async (rawText) => {
    const text = (rawText || '').trim();
    if (!text) {
      showToast('말씀하시거나 명령을 입력해 주세요.', true);
      return;
    }

    analyzeBtn.disabled = true;
    analyzeBtn.textContent = '분석 중...';
    applyBtn.style.display = 'none';
    resultArea.innerHTML = `<p style="text-align:center;color:var(--text-secondary);font-size:0.88rem;margin:14px 0">AI가 말씀하신 내용을 정리하고 있어요...</p>`;

    try {
      const today = getTodayStr();
      const dowName = DAY_NAMES[new Date().getDay()];
      const response = await analyzeVoiceCommand({
        transcript: text,
        today,
        dayOfWeekName: dowName,
        students: state.students
      });
      renderActionCards(response);
    } catch (err) {
      resultArea.innerHTML = `
        <div class="setup-box" style="margin:0;color:var(--danger);background:var(--danger-bg);border-color:#f3d2d2">
          ${escapeHtml(err.message || '음성 명령 분석에 실패했습니다.')}
        </div>
      `;
    } finally {
      analyzeBtn.disabled = false;
      analyzeBtn.textContent = 'AI 분석';
    }
  };

  micBtn.addEventListener('click', () => {
    if (isListening) {
      if (activeSpeechSession) activeSpeechSession.stop();
      setListeningUi(false);
      return;
    }

    setListeningUi(true);
    activeSpeechSession = createSpeechSession({
      onInterim(text) {
        transcriptInput.value = text;
      },
      onFinal(finalText) {
        transcriptInput.value = finalText;
        runAnalysis(finalText);
      },
      onError(errMsg) {
        setListeningUi(false);
        showToast(errMsg, true);
      },
      onEnd() {
        setListeningUi(false);
        activeSpeechSession = null;
      }
    });

    if (!activeSpeechSession) {
      setListeningUi(false);
      transcriptInput.focus();
    }
  });

  document.getElementById('voice-example-chips').addEventListener('click', (e) => {
    const chip = e.target.closest('[data-voice-example]');
    if (!chip) return;
    transcriptInput.value = chip.dataset.voiceExample;
    runAnalysis(transcriptInput.value);
  });

  document.getElementById('voice-analyze-form').addEventListener('submit', (e) => {
    e.preventDefault();
    if (isListening && activeSpeechSession) {
      activeSpeechSession.stop();
      setListeningUi(false);
    }
    runAnalysis(transcriptInput.value);
  });

  applyBtn.addEventListener('click', async () => {
    const cards = [...resultArea.querySelectorAll('.voice-action-card')];
    const toExecute = [];

    for (const card of cards) {
      const enabled = card.querySelector('.va-enabled')?.checked;
      if (!enabled) continue;
      const idx = Number(card.dataset.actIdx);
      const baseAct = currentActions[idx];
      if (!baseAct) continue;

      if (baseAct.type === 'payment') {
        const studentId = card.querySelector('.va-student')?.value;
        if (!studentId) {
          showToast('입금할 학생을 선택해 주세요.', true);
          return;
        }
        toExecute.push({
          type: 'payment',
          studentId,
          amount: Number(card.querySelector('.va-amount')?.value) || 0,
          paidAt: card.querySelector('.va-date')?.value || getTodayStr(),
          method: card.querySelector('.va-method')?.value || 'transfer',
          lessonsAdded: Number(card.querySelector('.va-lessons')?.value) || 0,
          memo: baseAct.memo || '음성 입력'
        });
      } else if (baseAct.type === 'lesson') {
        const studentId = card.querySelector('.va-student')?.value;
        if (!studentId) {
          showToast('수업을 기록할 학생을 선택해 주세요.', true);
          return;
        }
        toExecute.push({
          type: 'lesson',
          studentId,
          status: card.querySelector('.va-status')?.value || 'completed',
          lessonDate: card.querySelector('.va-date')?.value || getTodayStr(),
          lessonTime: card.querySelector('.va-time')?.value || '',
          memo: (card.querySelector('.va-memo')?.value || '').trim()
        });
      } else if (baseAct.type === 'create_student') {
        const newName = (card.querySelector('.va-new-name')?.value || '').trim();
        if (!newName) {
          showToast('새 학생 이름을 입력해 주세요.', true);
          return;
        }
        toExecute.push({
          type: 'create_student',
          raw: baseAct,
          name: newName,
          monthlyFee: Number(card.querySelector('.va-amount')?.value) || 160000
        });
      }
    }

    if (toExecute.length === 0) {
      showToast('반영할 항목을 하나 이상 체크해 주세요.', true);
      return;
    }

    applyBtn.disabled = true;
    applyBtn.textContent = '저장 중...';

    try {
      for (const item of toExecute) {
        if (item.type === 'payment') {
          const st = getStudentById(item.studentId);
          const isMonthly = st?.billing_type === 'monthly';
          const credit = st ? computeStudentCredit(st, state.allLessons, state.allPayments) : null;
          await createPayment({
            student_id: item.studentId,
            billing_month: item.paidAt.slice(0, 7),
            expected_amount: item.amount,
            paid_amount: item.amount,
            lessons_added: isMonthly ? 0 : item.lessonsAdded,
            cycle_number: credit?.nextCycleNumber || 1,
            status: 'paid',
            paid_at: item.paidAt,
            payment_method: item.method,
            memo: item.memo
          });
        } else if (item.type === 'lesson') {
          // 같은 날짜에 예정(scheduled)된 수업이 이미 있으면 중복 추가 대신 상태 업데이트
          const existingScheduled =
            item.status !== 'scheduled'
              ? state.allLessons.find(
                  (l) =>
                    l.student_id === item.studentId &&
                    l.lesson_date === item.lessonDate &&
                    l.status === 'scheduled'
                )
              : null;

          const counts = item.status === 'completed' || item.status === 'makeup';
          if (existingScheduled) {
            await updateLesson(existingScheduled.id, {
              status: item.status,
              lesson_time: item.lessonTime || existingScheduled.lesson_time,
              counts_toward_cycle: counts,
              memo: item.memo || existingScheduled.memo || ''
            });
          } else {
            await createLesson({
              student_id: item.studentId,
              lesson_date: item.lessonDate,
              lesson_time: item.lessonTime,
              billing_month: item.lessonDate.slice(0, 7),
              status: item.status,
              counts_toward_cycle: counts,
              memo: item.memo
            });
          }
        } else if (item.type === 'create_student') {
          await createStudent({
            name: item.name,
            billing_type: item.raw.billing_type === 'monthly' ? 'monthly' : 'cycle',
            lessons_per_cycle: Number(item.raw.lessons_per_cycle) || 4,
            monthly_fee: item.monthlyFee,
            payment_day: Number(item.raw.payment_day) || 1,
            schedule_days: Array.isArray(item.raw.schedule_days) ? item.raw.schedule_days : [],
            lesson_time: item.raw.lesson_time || '15:00',
            textbook: item.raw.textbook || '',
            memo: item.raw.memo || '',
            color: STUDENT_COLORS[state.students.length % STUDENT_COLORS.length],
            status: 'active',
            started_at: getTodayStr()
          });
        }
      }

      closeModal();
      await refreshAll();
      showToast(`음성 명령 ${toExecute.length}건이 정확하게 반영되었습니다!`);
    } catch (err) {
      showToast(err.message || '저장 중 오류가 발생했습니다.', true);
      applyBtn.disabled = false;
      applyBtn.textContent = '✓ 확인 후 바로 반영';
    }
  });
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

function openMessageModal(studentId) {
  const student = getStudentById(studentId);
  if (!student) return;
  const credit = computeStudentCredit(student, state.allLessons, state.allPayments);
  const profile = loadStudioProfile();

  let tpl = getRecommendedTemplate(student, credit);
  let includeDates = true;
  let includeTextbook = false;

  const makeText = () =>
    buildBillingMessage(student, credit, state.allLessons, {
      profile,
      template: tpl,
      includeDates,
      includeTextbook
    });

  const phone = student.parent_phone || student.phone || '';

  openModal(`
    <div class="modal-header">
      <div>
        <h3 style="margin:0;display:flex;align-items:center;gap:8px;flex-wrap:wrap">
          <span>${escapeHtml(student.name)} 수강료 안내 문자</span>
          <span class="badge ${credit.badgeClass}">${credit.statusText}</span>
        </h3>
      </div>
      <button class="btn btn-ghost btn-xs" data-close-modal>${ICONS.close}</button>
    </div>

    <div class="pill-tabs" id="modal-msg-tabs" style="margin-bottom:6px">
      <button type="button" class="pill-tab ${tpl === 'parent' ? 'active' : ''}" data-tpl="parent">학부모님용</button>
      <button type="button" class="pill-tab ${tpl === 'adult' ? 'active' : ''}" data-tpl="adult">성인·본인용</button>
      <button type="button" class="pill-tab ${tpl === 'soon' ? 'active' : ''}" data-tpl="soon">잔여 1회 안내</button>
    </div>

    <div class="msg-options-row">
      <label>
        <input type="checkbox" id="modal-msg-dates" checked />
        <span>최근 수업 날짜 포함</span>
      </label>
      <label>
        <input type="checkbox" id="modal-msg-textbook" />
        <span>교재/진도 한 줄 추가</span>
      </label>
    </div>

    <textarea id="modal-msg-textarea" class="msg-textarea" style="min-height:240px">${escapeHtml(makeText())}</textarea>

    ${
      !profile.accountNumber
        ? `<p style="font-size:0.78rem;color:var(--warning);margin:8px 0 0">💡 계좌번호가 아직 비어 있어요. <b>안내 문자</b> 메뉴에서 계좌를 한 번 저장하면 자동으로 들어갑니다.</p>`
        : ''
    }

    <div class="modal-footer">
      <button type="button" class="btn btn-ghost btn-sm" id="btn-modal-goto-messages">계좌 설정 / 전체 메뉴</button>
      <div class="modal-footer-right">
        ${
          phone
            ? `<a class="btn btn-secondary btn-sm" href="sms:${escapeHtml(phone.replace(/[^0-9+]/g, ''))}">문자 앱</a>`
            : ''
        }
        <button type="button" class="btn btn-primary" id="btn-modal-copy-msg">${ICONS.copy} 복사하기</button>
      </div>
    </div>
  `);

  const ta = document.getElementById('modal-msg-textarea');
  const refreshText = () => {
    ta.value = makeText();
  };

  document.getElementById('modal-msg-tabs').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-tpl]');
    if (!btn) return;
    tpl = btn.dataset.tpl;
    modalRoot.querySelectorAll('#modal-msg-tabs .pill-tab').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    refreshText();
  });

  document.getElementById('modal-msg-dates').addEventListener('change', (e) => {
    includeDates = e.target.checked;
    refreshText();
  });

  document.getElementById('modal-msg-textbook').addEventListener('change', (e) => {
    includeTextbook = e.target.checked;
    refreshText();
  });

  document.getElementById('btn-modal-copy-msg').addEventListener('click', async () => {
    const ok = await copyToClipboard(ta.value);
    if (ok) {
      showToast('복사되었습니다! 카톡이나 문자에 바로 붙여넣기 하세요.');
    } else {
      ta.select();
      showToast('텍스트를 선택해 두었습니다. 복사(Ctrl+C)해 주세요.', true);
    }
  });

  document.getElementById('btn-modal-goto-messages').addEventListener('click', () => {
    state.msgStudentId = student.id;
    state.msgTemplate = tpl;
    state.msgIncludeDates = includeDates;
    state.msgIncludeTextbook = includeTextbook;
    state.msgCustomText = null;
    state.tab = 'messages';
    closeModal();
    render();
  });
}

function openStudentModal(student = null) {
  const isEdit = Boolean(student);
  const selectedDays = new Set(student?.schedule_days || [1]);
  let selectedColor = student?.color || STUDENT_COLORS[state.students.length % STUDENT_COLORS.length];
  let selectedBillingType = student?.billing_type === 'monthly' ? 'monthly' : 'cycle';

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
            <option value="active" ${!student || student.status === 'active' ? 'selected' : ''}>재원</option>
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

        <div class="form-field full">
          <label>수강료 납부 기준 *</label>
          <div class="billing-type-group" id="billing-type-group">
            <button type="button" class="billing-type-btn ${selectedBillingType === 'cycle' ? 'selected' : ''}" data-btype="cycle">
              <strong>횟수 기준 (선불)</strong>
              <span>4회·8회 소진 후 납부</span>
            </button>
            <button type="button" class="billing-type-btn ${selectedBillingType === 'monthly' ? 'selected' : ''}" data-btype="monthly">
              <strong>매월 같은 날 (월정기)</strong>
              <span>매월 정해진 날짜에 납부</span>
            </button>
          </div>
        </div>

        <div class="form-field" id="field-cycle-count">
          <label id="label-cycle-count">${selectedBillingType === 'monthly' ? '월 참고 수업 횟수 (예: 4회 / 8회)' : '1회차 선불 횟수 (예: 4회 / 8회) *'}</label>
          <input name="lessons_per_cycle" id="st-cycle-input" type="number" min="1" max="30" required value="${student?.lessons_per_cycle || 4}" />
        </div>
        <div class="form-field">
          <label id="label-fee">${selectedBillingType === 'monthly' ? '월 수강료 (원) *' : '1회차 선불 수강료 (원) *'}</label>
          <input name="monthly_fee" type="number" min="0" step="1000" required value="${student?.monthly_fee ?? 160000}" />
        </div>

        <div class="form-field" id="field-payment-day" style="${selectedBillingType === 'monthly' ? '' : 'display:none'}">
          <label>매월 납부일 (1~31일) *</label>
          <input name="payment_day" type="number" min="1" max="31" value="${student?.payment_day || 1}" />
          <span style="font-size:0.74rem;color:var(--text-muted)">예: 매월 10일 납부면 '10' 입력</span>
        </div>

        <div class="form-field" id="field-initial-credit" style="${selectedBillingType === 'cycle' ? '' : 'display:none'}">
          <label>기존 선불 잔여 횟수 (보정)</label>
          <input name="initial_credit_lessons" type="number" min="-20" max="50" value="${student?.initial_credit_lessons ?? 0}" />
          <span style="font-size:0.74rem;color:var(--text-muted)">이미 수업 중인 학생이 2회 남아있다면 '2' 입력</span>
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

  document.getElementById('billing-type-group').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-btype]');
    if (!btn) return;
    selectedBillingType = btn.dataset.btype;
    modalRoot.querySelectorAll('#billing-type-group .billing-type-btn').forEach((b) => b.classList.remove('selected'));
    btn.classList.add('selected');

    const isMonthly = selectedBillingType === 'monthly';
    document.getElementById('field-payment-day').style.display = isMonthly ? '' : 'none';
    document.getElementById('field-initial-credit').style.display = isMonthly ? 'none' : '';
    document.getElementById('label-cycle-count').textContent = isMonthly
      ? '월 참고 수업 횟수 (예: 4회 / 8회)'
      : '1회차 선불 횟수 (예: 4회 / 8회) *';
    document.getElementById('label-fee').textContent = isMonthly
      ? '월 수강료 (원) *'
      : '1회차 선불 수강료 (원) *';
  });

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
    const lessonsPerCycle = Number(fd.get('lessons_per_cycle')) || 4;
    const fee = Number(fd.get('monthly_fee')) || 0;

    const payload = {
      name: String(fd.get('name') || '').trim(),
      status: fd.get('status'),
      phone: String(fd.get('phone') || '').trim(),
      parent_phone: String(fd.get('parent_phone') || '').trim(),
      schedule_days: [...selectedDays].sort((a, b) => a - b),
      lesson_time: String(fd.get('lesson_time') || ''),
      lesson_duration: Number(fd.get('lesson_duration')) || 40,
      billing_type: selectedBillingType,
      payment_day: Math.min(31, Math.max(1, Number(fd.get('payment_day')) || 1)),
      lessons_per_cycle: lessonsPerCycle,
      monthly_fee: fee,
      initial_credit_lessons: selectedBillingType === 'cycle' ? Number(fd.get('initial_credit_lessons')) || 0 : 0,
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

function openStudentDetailModal(studentId) {
  const student = getStudentById(studentId);
  if (!student) return;
  const credit = computeStudentCredit(student, state.allLessons, state.allPayments);

  const studentLessons = state.allLessons
    .filter((l) => l.student_id === student.id)
    .sort((a, b) => `${b.lesson_date} ${b.lesson_time}`.localeCompare(`${a.lesson_date} ${a.lesson_time}`));

  const studentPayments = state.allPayments
    .filter((p) => p.student_id === student.id)
    .sort((a, b) => (b.paid_at || b.billing_month || '').localeCompare(a.paid_at || a.billing_month || ''));

  openModal(`
    <div class="modal-header">
      <div style="display:flex;align-items:center;gap:10px">
        <div class="student-avatar" style="width:36px;height:36px;background:${escapeHtml(student.color)}">${escapeHtml(student.name.slice(0, 1))}</div>
        <div>
          <h3 style="margin:0;display:flex;align-items:center;gap:8px">
            <span>${escapeHtml(student.name)}</span>
            <span class="badge ${credit.badgeClass}">${credit.statusText}</span>
          </h3>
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
        <span>납부 기준</span>
        <strong>
          ${
            credit.billingType === 'monthly'
              ? `매월 ${credit.paymentDay}일 (월정기) · ${formatCurrency(student.monthly_fee)}`
              : `${student.lessons_per_cycle}회권 (선불) · ${formatCurrency(student.monthly_fee)}`
          }
        </strong>
      </div>
      <div>
        <span>${credit.billingType === 'monthly' ? `${credit.currentMonthNum}월 수업 / 누적` : '누적 충전 / 완료 / 잔여'}</span>
        <strong>
          ${
            credit.billingType === 'monthly'
              ? `이번 달 ${credit.monthCompleted}/${credit.cycle}회 · 누적 ${credit.totalCompleted}회`
              : `충전 ${credit.totalCredited}회 · 완료 ${credit.totalCompleted}회 · 잔여 ${credit.remaining}회`
          }
        </strong>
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

    <div class="detail-section">
      <h4>최근 수업 기록 (${studentLessons.length}건)</h4>
      ${
        studentLessons.length === 0
          ? `<p style="font-size:0.84rem;color:var(--text-muted)">등록된 수업 기록이 없습니다.</p>`
          : `
        <div class="lesson-list" style="margin-bottom:16px">
          ${studentLessons
            .slice(0, 8)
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

      <h4>수강료 입금 이력 (${studentPayments.length}건)</h4>
      ${
        studentPayments.length === 0
          ? `<p style="font-size:0.84rem;color:var(--text-muted)">아직 입금 이력이 없습니다.</p>`
          : `
        <div class="lesson-list">
          ${studentPayments
            .slice(0, 8)
            .map((p) => {
              const isMonthlyRec = student.billing_type === 'monthly' || Number(p.lessons_added) === 0;
              const unitText = isMonthlyRec
                ? `${formatMonthKorean(p.billing_month || (p.paid_at || '').slice(0, 7))} 정기`
                : `+${p.lessons_added || student.lessons_per_cycle}회`;
              return `
            <div class="lesson-row" style="padding:8px 11px">
              <div style="font-size:0.86rem">
                <b>${escapeHtml(p.paid_at || p.billing_month)}</b> · ${unitText} · ${formatCurrency(p.paid_amount)}
                ${p.memo ? `<span style="color:var(--text-muted)"> (${escapeHtml(p.memo)})</span>` : ''}
              </div>
              <button class="btn btn-ghost btn-xs" data-detail-edit-pay="${p.id}">수정</button>
            </div>
          `;
            })
            .join('')}
        </div>
      `
      }
    </div>

    <div class="modal-footer">
      <button type="button" class="btn btn-secondary btn-sm" id="btn-detail-edit">정보 수정</button>
      <div class="modal-footer-right">
        <button type="button" class="btn btn-success btn-sm" id="btn-detail-charge">${credit.billingType === 'monthly' ? `${credit.currentMonthNum}월 입금` : `+${student.lessons_per_cycle}회 선불 입금`}</button>
        <button type="button" class="btn btn-primary btn-sm" id="btn-detail-add-lesson">+ 수업 추가</button>
      </div>
    </div>
  `);

  document.getElementById('btn-detail-edit').addEventListener('click', () => openStudentModal(student));
  document.getElementById('btn-detail-charge').addEventListener('click', () => openChargeModal(student.id));
  document.getElementById('btn-detail-add-lesson').addEventListener('click', () =>
    openLessonModal(null, { student_id: student.id, lesson_date: getTodayStr() })
  );

  modalRoot.querySelectorAll('[data-detail-edit-lesson]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = studentLessons.find((x) => x.id === btn.dataset.detailEditLesson);
      if (target) openLessonModal(target);
    });
  });

  modalRoot.querySelectorAll('[data-detail-edit-pay]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = studentPayments.find((x) => x.id === btn.dataset.detailEditPay);
      if (target) openChargeModal(target.student_id, target);
    });
  });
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

        <div class="form-field full">
          <label>출석 상태</label>
          <select name="status">
            ${Object.entries(LESSON_STATUS_LABELS)
              .map(([k, label]) => `<option value="${k}" ${defaultStatus === k ? 'selected' : ''}>${label}</option>`)
              .join('')}
          </select>
        </div>

        <div class="form-field full">
          <label style="display:flex;align-items:center;gap:8px;cursor:pointer">
            <input name="counts_toward_cycle" type="checkbox" style="width:auto" ${defaultCounted ? 'checked' : ''} />
            <span>이 수업을 선불 회차에서 1회 차감하기 (결석 이월·취소 시 자동 미차감)</span>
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
  if (!isEdit && studentSelect && timeInput) {
    studentSelect.addEventListener('change', () => {
      const st = getStudentById(studentSelect.value);
      if (st && st.lesson_time) timeInput.value = st.lesson_time;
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
      billing_month: dateVal.slice(0, 7),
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

function openChargeModal(studentId = null, existingPayment = null) {
  const isEdit = Boolean(existingPayment);
  const activeStudents = state.students.filter((s) => s.status === 'active' || s.id === studentId);
  if (activeStudents.length === 0) {
    showToast('먼저 학생을 등록해 주세요.', true);
    openStudentModal();
    return;
  }

  const selectedId = existingPayment?.student_id || studentId || activeStudents[0].id;
  const student = getStudentById(selectedId) || activeStudents[0];
  const isMonthlyStudent = student.billing_type === 'monthly';
  const credit = computeStudentCredit(student, state.allLessons, state.allPayments);

  const defaultLessonsAdded = isMonthlyStudent ? 0 : existingPayment?.lessons_added ?? student.lessons_per_cycle ?? 4;
  const defaultBillingMonth = existingPayment?.billing_month || getCurrentMonthStr();
  const defaultAmount = existingPayment?.paid_amount ?? student.monthly_fee ?? 160000;
  const defaultPaidAt = existingPayment?.paid_at || getTodayStr();
  const defaultMethod = existingPayment?.payment_method || 'transfer';

  openModal(`
    <div class="modal-header">
      <h3 id="charge-modal-title">${isEdit ? '입금 내역 수정' : isMonthlyStudent ? '월정기 수강료 입금' : '선불 수강료 입금 (회차 충전)'}</h3>
      <button class="btn btn-ghost btn-xs" data-close-modal>${ICONS.close}</button>
    </div>
    <form id="charge-form">
      <div class="form-grid">
        <div class="form-field full">
          <label>학생 *</label>
          <select name="student_id" id="charge-student-select" ${isEdit ? 'disabled' : ''}>
            ${activeStudents
              .map((s) => {
                const desc =
                  s.billing_type === 'monthly'
                    ? `매월 ${s.payment_day || 1}일 · ${formatCurrency(s.monthly_fee)}`
                    : `${s.lessons_per_cycle}회권 · ${formatCurrency(s.monthly_fee)}`;
                return `<option value="${s.id}" ${s.id === selectedId ? 'selected' : ''}>${escapeHtml(s.name)} (${desc})</option>`;
              })
              .join('')}
          </select>
        </div>

        <div class="form-field" id="charge-field-lessons" style="${isMonthlyStudent ? 'display:none' : ''}">
          <label>충전할 수업 횟수 *</label>
          <input name="lessons_added" id="charge-lessons" type="number" min="0" max="50" value="${defaultLessonsAdded}" />
        </div>
        <div class="form-field" id="charge-field-month" style="${isMonthlyStudent ? '' : 'display:none'}">
          <label>적용 대상 월 *</label>
          <input name="billing_month" id="charge-billing-month" type="month" value="${escapeHtml(defaultBillingMonth)}" />
        </div>
        <div class="form-field">
          <label>입금 금액 (원) *</label>
          <input name="paid_amount" id="charge-amount" type="number" min="0" step="1000" required value="${defaultAmount}" />
        </div>

        <div class="form-field">
          <label>실제 입금일 * (수익 리포트 월 기준)</label>
          <input name="paid_at" type="date" required value="${escapeHtml(defaultPaidAt)}" />
        </div>
        <div class="form-field">
          <label>결제 수단</label>
          <select name="payment_method">
            ${Object.entries(PAYMENT_METHOD_LABELS)
              .map(([k, v]) => `<option value="${k}" ${defaultMethod === k ? 'selected' : ''}>${v}</option>`)
              .join('')}
          </select>
        </div>

        <div class="form-field full">
          <label>메모 (입금자명 등)</label>
          <input name="memo" value="${escapeHtml(existingPayment?.memo || '')}" placeholder="예: 어머님 계좌이체" />
        </div>
      </div>

      <div class="modal-footer">
        ${isEdit ? `<button type="button" class="btn btn-danger btn-sm" id="btn-delete-payment">입금 삭제</button>` : ''}
        <div class="modal-footer-right">
          <button type="button" class="btn btn-secondary" data-close-modal>취소</button>
          <button type="submit" class="btn btn-primary">${isEdit ? '수정 저장' : '입금 완료'}</button>
        </div>
      </div>
    </form>
  `);

  const stSelect = document.getElementById('charge-student-select');
  const lessonsInput = document.getElementById('charge-lessons');
  const amountInput = document.getElementById('charge-amount');

  if (!isEdit && stSelect) {
    stSelect.addEventListener('change', () => {
      const nextSt = getStudentById(stSelect.value);
      if (nextSt) {
        const nextMonthly = nextSt.billing_type === 'monthly';
        document.getElementById('charge-field-lessons').style.display = nextMonthly ? 'none' : '';
        document.getElementById('charge-field-month').style.display = nextMonthly ? '' : 'none';
        document.getElementById('charge-modal-title').textContent = nextMonthly
          ? '월정기 수강료 입금'
          : '선불 수강료 입금 (회차 충전)';
        lessonsInput.value = nextMonthly ? 0 : nextSt.lessons_per_cycle || 4;
        amountInput.value = nextSt.monthly_fee || 0;
      }
    });
  }

  if (isEdit) {
    document.getElementById('btn-delete-payment').addEventListener('click', async () => {
      if (!confirm('이 입금 내역을 삭제할까요?')) return;
      try {
        await deletePayment(existingPayment.id);
        closeModal();
        await refreshAll();
        showToast('입금 내역이 삭제되었습니다.');
      } catch (err) {
        showToast(err.message, true);
      }
    });
  }

  document.getElementById('charge-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const targetStudentId = isEdit ? existingPayment.student_id : String(fd.get('student_id'));
    const targetStudent = getStudentById(targetStudentId);
    const targetIsMonthly = targetStudent?.billing_type === 'monthly';
    const targetCredit = targetStudent ? computeStudentCredit(targetStudent, state.allLessons, state.allPayments) : null;

    const paidAt = String(fd.get('paid_at') || getTodayStr());
    const billingMonth = targetIsMonthly
      ? String(fd.get('billing_month') || paidAt.slice(0, 7))
      : paidAt.slice(0, 7);
    const lessonsAdded = targetIsMonthly ? 0 : Number(fd.get('lessons_added')) || targetStudent?.lessons_per_cycle || 4;
    const paidAmount = Number(fd.get('paid_amount')) || 0;

    const payload = {
      student_id: targetStudentId,
      billing_month: billingMonth,
      expected_amount: paidAmount,
      paid_amount: paidAmount,
      lessons_added: lessonsAdded,
      cycle_number: isEdit ? existingPayment.cycle_number || 1 : targetCredit?.nextCycleNumber || 1,
      status: 'paid',
      paid_at: paidAt,
      payment_method: String(fd.get('payment_method') || 'transfer'),
      memo: String(fd.get('memo') || '').trim()
    };

    try {
      if (isEdit) {
        await updatePayment(existingPayment.id, payload);
        showToast('입금 내역이 수정되었습니다.');
      } else {
        await createPayment(payload);
        showToast(
          targetIsMonthly
            ? `${targetStudent?.name || ''} ${formatMonthKorean(billingMonth)} 수강료 입금 완료!`
            : `${targetStudent?.name || ''} +${lessonsAdded}회 선불 충전 완료!`
        );
      }
      closeModal();
      await refreshAll();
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
  try {
    await createLesson({
      student_id: studentId,
      lesson_date: today,
      lesson_time: student.lesson_time || '',
      billing_month: today.slice(0, 7),
      status: 'completed',
      counts_toward_cycle: true,
      memo: ''
    });
    await refreshAll();
    const nextCredit = computeStudentCredit(student, state.allLessons, state.allPayments);
    if (nextCredit.billingType === 'monthly') {
      showToast(`${student.name} 출석 체크 완료 (${nextCredit.currentMonthNum}월 ${nextCredit.monthCompleted}/${nextCredit.cycle}회)`);
    } else if (nextCredit.remaining === 0) {
      showToast(`${student.name} 출석 완료 — ${student.lessons_per_cycle}회 소진! 다음 선불 입금이 필요합니다.`);
    } else if (nextCredit.remaining === 1) {
      showToast(`${student.name} 출석 완료 (잔여 1회 · 다음 수업이 마지막 회차!)`);
    } else if (nextCredit.remaining < 0) {
      showToast(`${student.name} 출석 완료 (선불 ${Math.abs(nextCredit.remaining)}회 초과 진행 중)`);
    } else {
      showToast(`${student.name} 출석 체크 완료 (잔여 ${nextCredit.remaining}회)`);
    }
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

  const existingKeys = new Set(state.allLessons.map((l) => `${l.student_id}_${l.lesson_date}`));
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
  const header = ['월', '입금 건수', '충전 수업(회)', '완료 수업(회)', '월 실수입(원)'];
  const rows = summary.months.map((m) => [
    m.ym,
    m.paymentCount,
    m.chargedLessons,
    m.completedLessons,
    m.paid
  ]);
  rows.push([
    `${state.reportYear}년 합계`,
    summary.totalPaymentsCount,
    summary.months.reduce((s, x) => s + x.chargedLessons, 0),
    summary.totalLessons,
    summary.totalPaid
  ]);

  const csvContent =
    '\uFEFF' + [header, ...rows].map((row) => row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\r\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `피아노레슨_선불수익리포트_${state.reportYear}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  showToast('CSV 파일이 다운로드되었습니다.');
}

// ---------------- Event Binding ----------------

function bindGlobalEvents() {
  appEl.querySelectorAll('[data-nav]').forEach((el) => {
    el.addEventListener('click', () => {
      const nextTab = el.dataset.nav;
      if (state.tab === nextTab) return;
      state.tab = nextTab;
      render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  });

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

  appEl.querySelectorAll('[data-student-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.studentFilter = btn.dataset.studentFilter;
      render();
    });
  });

  appEl.querySelectorAll('[data-payment-view]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.paymentView = btn.dataset.paymentView;
      render();
    });
  });

  appEl.querySelectorAll('[data-credit-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.creditFilter = btn.dataset.creditFilter;
      render();
    });
  });

  // Billing Messages tab bindings
  appEl.querySelectorAll('[data-msg-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.msgFilter = btn.dataset.msgFilter;
      render();
    });
  });

  appEl.querySelectorAll('[data-msg-student]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.msgStudent;
      const st = getStudentById(id);
      const credit = st ? computeStudentCredit(st, state.allLessons, state.allPayments) : null;
      state.msgStudentId = id;
      state.msgTemplate = getRecommendedTemplate(st, credit);
      state.msgCustomText = null;
      render();
    });
  });

  appEl.querySelectorAll('[data-msg-template]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.msgTemplate = btn.dataset.msgTemplate;
      state.msgCustomText = null;
      render();
    });
  });

  const msgOptDates = document.getElementById('msg-opt-dates');
  if (msgOptDates) {
    msgOptDates.addEventListener('change', (e) => {
      state.msgIncludeDates = e.target.checked;
      state.msgCustomText = null;
      render();
    });
  }

  const msgOptTextbook = document.getElementById('msg-opt-textbook');
  if (msgOptTextbook) {
    msgOptTextbook.addEventListener('change', (e) => {
      state.msgIncludeTextbook = e.target.checked;
      state.msgCustomText = null;
      render();
    });
  }

  const msgEditor = document.getElementById('msg-editor');
  if (msgEditor) {
    msgEditor.addEventListener('input', (e) => {
      state.msgCustomText = e.target.value;
    });
  }

  const btnCopyMsg = document.getElementById('btn-copy-msg');
  if (btnCopyMsg && msgEditor) {
    btnCopyMsg.addEventListener('click', async () => {
      const ok = await copyToClipboard(msgEditor.value);
      if (ok) {
        showToast('안내 문자가 복사되었습니다! 카톡이나 문자에 붙여넣기 하세요.');
      } else {
        msgEditor.select();
        showToast('텍스트를 선택해 두었습니다. 복사(Ctrl+C)해 주세요.', true);
      }
    });
  }

  const btnResetMsg = document.getElementById('btn-reset-msg');
  if (btnResetMsg) {
    btnResetMsg.addEventListener('click', () => {
      state.msgCustomText = null;
      render();
      showToast('기본 친절 문구로 되돌렸습니다.');
    });
  }

  const profileForm = document.getElementById('studio-profile-form');
  if (profileForm) {
    profileForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(profileForm);
      saveStudioProfile({
        studioName: String(fd.get('studioName') || '꼼지락 피아노').trim(),
        bankName: String(fd.get('bankName') || '').trim(),
        accountNumber: String(fd.get('accountNumber') || '').trim(),
        accountHolder: String(fd.get('accountHolder') || '').trim()
      });
      state.msgCustomText = null;
      render();
      showToast('계좌 및 스튜디오 정보가 저장되어 문구에 반영되었습니다.');
    });
  }

  appEl.querySelectorAll('[data-cal-date]').forEach((cell) => {
    cell.addEventListener('click', () => {
      const dateStr = cell.dataset.calDate;
      const targetMonth = dateStr.slice(0, 7);
      state.selectedDate = dateStr;
      state.month = targetMonth;
      render();
    });
  });

  appEl.querySelectorAll('[data-goto-month-history]').forEach((el) => {
    el.addEventListener('click', () => {
      state.month = el.dataset.gotoMonthHistory;
      state.tab = 'payments';
      state.paymentView = 'history';
      render();
    });
  });

  appEl.querySelectorAll('[data-action]').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const action = btn.dataset.action;

      if (action === 'prev-month') {
        state.month = shiftMonth(state.month, -1);
        render();
      } else if (action === 'next-month') {
        state.month = shiftMonth(state.month, 1);
        render();
      } else if (action === 'this-month') {
        state.month = getCurrentMonthStr();
        state.selectedDate = getTodayStr();
        render();
      } else if (action === 'prev-year') {
        state.reportYear -= 1;
        render();
      } else if (action === 'next-year') {
        state.reportYear += 1;
        render();
      } else if (action === 'goto-due') {
        state.tab = 'payments';
        state.paymentView = 'credits';
        state.creditFilter = 'due';
        render();
      } else if (action === 'goto-soon') {
        state.tab = 'payments';
        state.paymentView = 'credits';
        state.creditFilter = 'soon';
        render();
      } else if (action === 'open-student-modal') {
        openStudentModal();
      } else if (action === 'view-student') {
        openStudentDetailModal(btn.dataset.studentId);
      } else if (action === 'open-lesson-modal') {
        openLessonModal(null, { lesson_date: btn.dataset.date || getTodayStr() });
      } else if (action === 'edit-lesson') {
        const l = state.allLessons.find((x) => x.id === btn.dataset.id);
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
      } else if (action === 'open-charge-modal') {
        openChargeModal(btn.dataset.studentId || null);
      } else if (action === 'open-message-modal') {
        openMessageModal(btn.dataset.studentId);
      } else if (action === 'open-voice-modal') {
        openVoiceModal();
      } else if (action === 'edit-payment-record') {
        const p = state.allPayments.find((x) => x.id === btn.dataset.id);
        if (p) openChargeModal(p.student_id, p);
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
