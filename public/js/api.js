import { buildDemoSeed } from './utils.js';
import { parseVoiceCommandLocal } from './voice.js';

const DEMO_STORAGE_KEY = 'atelier_piano_demo_db_v3';

let demoMode = false;

export function isDemoMode() {
  return demoMode;
}

export function enableDemoMode() {
  demoMode = true;
  ensureDemoDb();
}

export function disableDemoMode() {
  demoMode = false;
}

export function resetDemoData() {
  const seed = buildDemoSeed();
  localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(seed));
  return seed;
}

function makeUuid() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function ensureDemoDb() {
  try {
    const raw = localStorage.getItem(DEMO_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.students)) return parsed;
    }
  } catch {
    // ignore
  }
  return resetDemoData();
}

function saveDemoDb(db) {
  localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(db));
}

async function fetchJson(url, options = {}) {
  const res = await fetch(url, {
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    },
    ...options
  });

  const text = await res.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!res.ok) {
    const err = new Error((data && data.error) || `요청에 실패했습니다 (${res.status})`);
    err.status = res.status;
    throw err;
  }

  return data;
}

export async function checkAuthStatus() {
  try {
    const res = await fetch('/api/auth', { credentials: 'same-origin' });
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return { apiAvailable: false, configured: false, authenticated: false };
    }
    const data = await res.json();
    return {
      apiAvailable: true,
      configured: Boolean(data.configured),
      authenticated: Boolean(data.authenticated)
    };
  } catch {
    return { apiAvailable: false, configured: false, authenticated: false };
  }
}

export async function login(password) {
  return fetchJson('/api/auth', {
    method: 'POST',
    body: JSON.stringify({ password })
  });
}

export async function logout() {
  if (demoMode) {
    demoMode = false;
    return { ok: true };
  }
  return fetchJson('/api/auth', { method: 'DELETE' });
}

// ---------------- Students ----------------

export async function getStudents() {
  if (demoMode) {
    const db = ensureDemoDb();
    return [...db.students].sort((a, b) => a.name.localeCompare(b.name, 'ko'));
  }
  const data = await fetchJson('/api/students');
  return data.students || [];
}

export async function createStudent(payload) {
  if (demoMode) {
    const db = ensureDemoDb();
    const student = {
      id: makeUuid(),
      phone: '',
      parent_phone: '',
      schedule_days: [],
      lesson_time: '',
      lesson_duration: 40,
      lessons_per_cycle: 4,
      monthly_fee: 160000,
      billing_type: 'cycle',
      payment_day: 1,
      initial_credit_lessons: 0,
      textbook: '',
      memo: '',
      color: '#8B6B43',
      status: 'active',
      started_at: new Date().toISOString().slice(0, 10),
      ...payload
    };
    db.students.push(student);
    saveDemoDb(db);
    return student;
  }
  const data = await fetchJson('/api/students', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
  return data.student;
}

export async function updateStudent(id, payload) {
  if (demoMode) {
    const db = ensureDemoDb();
    const idx = db.students.findIndex((s) => s.id === id);
    if (idx === -1) throw new Error('학생을 찾을 수 없습니다.');
    db.students[idx] = { ...db.students[idx], ...payload };
    saveDemoDb(db);
    return db.students[idx];
  }
  const data = await fetchJson('/api/students', {
    method: 'PATCH',
    body: JSON.stringify({ id, ...payload })
  });
  return data.student;
}

export async function deleteStudent(id) {
  if (demoMode) {
    const db = ensureDemoDb();
    db.students = db.students.filter((s) => s.id !== id);
    db.lessons = db.lessons.filter((l) => l.student_id !== id);
    db.payments = db.payments.filter((p) => p.student_id !== id);
    saveDemoDb(db);
    return true;
  }
  await fetchJson(`/api/students?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
  return true;
}

// ---------------- Lessons ----------------

export async function getLessons(params = {}) {
  if (demoMode) {
    const db = ensureDemoDb();
    return db.lessons
      .filter((l) => {
        if (params.month && l.billing_month !== params.month) return false;
        if (params.year && !l.billing_month.startsWith(`${params.year}-`)) return false;
        if (params.student_id && l.student_id !== params.student_id) return false;
        return true;
      })
      .sort((a, b) => `${a.lesson_date} ${a.lesson_time}`.localeCompare(`${b.lesson_date} ${b.lesson_time}`));
  }
  const qs = new URLSearchParams();
  if (params.month) qs.set('month', params.month);
  if (params.year) qs.set('year', params.year);
  if (params.student_id) qs.set('student_id', params.student_id);
  const query = qs.toString();
  const data = await fetchJson(`/api/lessons${query ? `?${query}` : ''}`);
  return data.lessons || [];
}

export async function createLesson(payload) {
  if (demoMode) {
    const db = ensureDemoDb();
    const lesson = {
      id: makeUuid(),
      lesson_time: '',
      billing_month: payload.lesson_date.slice(0, 7),
      status: 'scheduled',
      counts_toward_cycle: true,
      memo: '',
      ...payload
    };
    db.lessons.push(lesson);
    saveDemoDb(db);
    return lesson;
  }
  const data = await fetchJson('/api/lessons', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
  return data.lesson;
}

export async function createLessonsBulk(lessons) {
  if (demoMode) {
    const db = ensureDemoDb();
    const created = lessons.map((payload) => ({
      id: makeUuid(),
      lesson_time: '',
      billing_month: payload.lesson_date.slice(0, 7),
      status: 'scheduled',
      counts_toward_cycle: true,
      memo: '',
      ...payload
    }));
    db.lessons.push(...created);
    saveDemoDb(db);
    return created;
  }
  const data = await fetchJson('/api/lessons', {
    method: 'POST',
    body: JSON.stringify({ lessons })
  });
  return data.lessons || [];
}

export async function updateLesson(id, payload) {
  if (demoMode) {
    const db = ensureDemoDb();
    const idx = db.lessons.findIndex((l) => l.id === id);
    if (idx === -1) throw new Error('수업 기록을 찾을 수 없습니다.');
    db.lessons[idx] = { ...db.lessons[idx], ...payload };
    saveDemoDb(db);
    return db.lessons[idx];
  }
  const data = await fetchJson('/api/lessons', {
    method: 'PATCH',
    body: JSON.stringify({ id, ...payload })
  });
  return data.lesson;
}

export async function deleteLesson(id) {
  if (demoMode) {
    const db = ensureDemoDb();
    db.lessons = db.lessons.filter((l) => l.id !== id);
    saveDemoDb(db);
    return true;
  }
  await fetchJson(`/api/lessons?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
  return true;
}

// ---------------- Payments (Prepaid Cycles) ----------------

export async function getPayments(params = {}) {
  if (demoMode) {
    const db = ensureDemoDb();
    return db.payments
      .filter((p) => {
        if (params.month && p.billing_month !== params.month) return false;
        if (params.year && !p.billing_month.startsWith(`${params.year}-`)) return false;
        if (params.student_id && p.student_id !== params.student_id) return false;
        return true;
      })
      .sort((a, b) => (b.paid_at || b.billing_month || '').localeCompare(a.paid_at || a.billing_month || ''));
  }
  const qs = new URLSearchParams();
  if (params.month) qs.set('month', params.month);
  if (params.year) qs.set('year', params.year);
  if (params.student_id) qs.set('student_id', params.student_id);
  const query = qs.toString();
  const data = await fetchJson(`/api/payments${query ? `?${query}` : ''}`);
  return data.payments || [];
}

export async function createPayment(payload) {
  if (demoMode) {
    const db = ensureDemoDb();
    const created = {
      id: makeUuid(),
      expected_amount: 0,
      paid_amount: 0,
      lessons_added: 4,
      cycle_number: 1,
      status: 'paid',
      paid_at: new Date().toISOString().slice(0, 10),
      payment_method: 'transfer',
      memo: '',
      ...payload
    };
    db.payments.push(created);
    saveDemoDb(db);
    return created;
  }
  const data = await fetchJson('/api/payments', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
  return data.payment;
}

export async function updatePayment(id, payload) {
  if (demoMode) {
    const db = ensureDemoDb();
    const idx = db.payments.findIndex((p) => p.id === id);
    if (idx === -1) throw new Error('입금 기록을 찾을 수 없습니다.');
    db.payments[idx] = { ...db.payments[idx], ...payload };
    saveDemoDb(db);
    return db.payments[idx];
  }
  const data = await fetchJson('/api/payments', {
    method: 'PATCH',
    body: JSON.stringify({ id, ...payload })
  });
  return data.payment;
}

export async function deletePayment(id) {
  if (demoMode) {
    const db = ensureDemoDb();
    db.payments = db.payments.filter((p) => p.id !== id);
    saveDemoDb(db);
    return true;
  }
  await fetchJson(`/api/payments?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
  return true;
}

// ---------------- AI Voice Command ----------------

export async function analyzeVoiceCommand({ transcript, today, dayOfWeekName, students }) {
  if (demoMode) {
    return {
      engine: 'local-preview',
      keyMissing: false,
      result: parseVoiceCommandLocal(transcript, students)
    };
  }

  const res = await fetch('/api/voice', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ transcript, today, dayOfWeekName, students })
  });

  const text = await res.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if ((res.status === 503 && data?.code === 'NO_GEMINI_KEY') || data?.code === 'GEMINI_ERROR' || !res.ok) {
    const localResult = parseVoiceCommandLocal(transcript, students);
    if (localResult.understood || res.status === 503) {
      return {
        engine: 'local-fallback',
        keyMissing: res.status === 503,
        fallbackReason: data?.error || '',
        result: localResult
      };
    }
    const err = new Error((data && data.error) || `AI 음성 분석 실패 (${res.status})`);
    err.status = res.status;
    throw err;
  }

  return {
    engine: data?.engine || 'gemini',
    keyMissing: false,
    result: data?.result
  };
}
