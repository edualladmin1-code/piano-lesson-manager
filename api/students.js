import { readJsonBody, requireAuth } from './_lib/auth.js';
import { isValidUuid, pickFields, supabaseRequest } from './_lib/supabase.js';

const TABLE = 'piano_students';
const ALLOWED_FIELDS = [
  'name',
  'phone',
  'parent_phone',
  'schedule_days',
  'lesson_time',
  'lesson_duration',
  'lessons_per_cycle',
  'monthly_fee',
  'billing_type',
  'payment_day',
  'initial_credit_lessons',
  'textbook',
  'memo',
  'color',
  'status',
  'started_at'
];

function sanitizeStudent(raw, isCreate = false) {
  const data = pickFields(raw, ALLOWED_FIELDS);

  if (data.name !== undefined) {
    data.name = String(data.name).trim();
  }
  if (isCreate && !data.name) {
    const err = new Error('학생 이름을 입력해 주세요.');
    err.status = 400;
    throw err;
  }

  if (data.schedule_days !== undefined) {
    const arr = Array.isArray(data.schedule_days) ? data.schedule_days : [];
    data.schedule_days = [...new Set(arr.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort(
      (a, b) => a - b
    );
  }

  if (data.lesson_duration !== undefined) {
    const n = Number(data.lesson_duration);
    data.lesson_duration = Number.isFinite(n) && n > 0 ? Math.round(n) : 40;
  }

  if (data.lessons_per_cycle !== undefined) {
    const n = Number(data.lessons_per_cycle);
    data.lessons_per_cycle = Number.isFinite(n) && n > 0 ? Math.round(n) : 4;
  }

  if (data.monthly_fee !== undefined) {
    const n = Number(data.monthly_fee);
    data.monthly_fee = Number.isFinite(n) && n >= 0 ? Math.round(n) : 0;
  }

  if (data.billing_type !== undefined && !['cycle', 'monthly'].includes(data.billing_type)) {
    data.billing_type = 'cycle';
  }

  if (data.payment_day !== undefined) {
    const n = Number(data.payment_day);
    data.payment_day = Number.isFinite(n) ? Math.min(31, Math.max(1, Math.round(n))) : 1;
  }

  if (data.initial_credit_lessons !== undefined) {
    const n = Number(data.initial_credit_lessons);
    data.initial_credit_lessons = Number.isFinite(n) ? Math.round(n) : 0;
  }

  if (data.status !== undefined && !['active', 'paused', 'ended'].includes(data.status)) {
    data.status = 'active';
  }

  if (data.started_at === '') {
    data.started_at = null;
  }

  return data;
}

export default async function handler(req, res) {
  if (!requireAuth(req, res)) return;

  try {
    if (req.method === 'GET') {
      const students = await supabaseRequest(TABLE, {
        params: {
          select: '*',
          order: 'status.asc,name.asc'
        }
      });
      return res.status(200).json({ students: students || [] });
    }

    if (req.method === 'POST') {
      const body = await readJsonBody(req);
      const payload = sanitizeStudent(body, true);
      const rows = await supabaseRequest(TABLE, {
        method: 'POST',
        body: payload,
        prefer: 'return=representation'
      });
      return res.status(201).json({ student: rows?.[0] || null });
    }

    if (req.method === 'PATCH') {
      const body = await readJsonBody(req);
      const id = body.id || req.query?.id;
      if (!isValidUuid(id)) {
        return res.status(400).json({ error: '유효한 학생 ID가 필요합니다.' });
      }
      const payload = sanitizeStudent(body, false);
      const rows = await supabaseRequest(TABLE, {
        method: 'PATCH',
        params: { id: `eq.${id}` },
        body: payload,
        prefer: 'return=representation'
      });
      return res.status(200).json({ student: rows?.[0] || null });
    }

    if (req.method === 'DELETE') {
      const id = req.query?.id;
      if (!isValidUuid(id)) {
        return res.status(400).json({ error: '유효한 학생 ID가 필요합니다.' });
      }
      await supabaseRequest(TABLE, {
        method: 'DELETE',
        params: { id: `eq.${id}` }
      });
      return res.status(200).json({ ok: true });
    }

    res.setHeader('Allow', 'GET, POST, PATCH, DELETE');
    return res.status(405).json({ error: '허용되지 않은 메서드입니다.' });
  } catch (err) {
    return res.status(err.status || 500).json({ error: err.message || '학생 데이터 처리 중 오류가 발생했습니다.' });
  }
}
