import { readJsonBody, requireAuth } from './_lib/auth.js';
import {
  isValidDate,
  isValidUuid,
  isValidYearMonth,
  pickFields,
  supabaseRequest
} from './_lib/supabase.js';

const TABLE = 'piano_payments';
const VALID_STATUSES = ['unpaid', 'partial', 'paid'];
const VALID_METHODS = ['transfer', 'cash', 'card', 'other'];
const ALLOWED_FIELDS = [
  'student_id',
  'billing_month',
  'expected_amount',
  'paid_amount',
  'lessons_added',
  'cycle_number',
  'status',
  'paid_at',
  'payment_method',
  'memo'
];

function sanitizePayment(raw, isCreate = false) {
  const data = pickFields(raw, ALLOWED_FIELDS);

  if (isCreate) {
    if (!isValidUuid(data.student_id)) {
      const err = new Error('유효한 학생을 선택해 주세요.');
      err.status = 400;
      throw err;
    }
    if (!data.billing_month || !isValidYearMonth(data.billing_month)) {
      const refDate = isValidDate(data.paid_at) ? data.paid_at : new Date().toISOString().slice(0, 10);
      data.billing_month = refDate.slice(0, 7);
    }
  } else if (data.billing_month !== undefined && !isValidYearMonth(data.billing_month)) {
    delete data.billing_month;
  }

  if (data.expected_amount !== undefined) {
    const n = Number(data.expected_amount);
    data.expected_amount = Number.isFinite(n) && n >= 0 ? Math.round(n) : 0;
  }

  if (data.paid_amount !== undefined) {
    const n = Number(data.paid_amount);
    data.paid_amount = Number.isFinite(n) && n >= 0 ? Math.round(n) : 0;
  }

  if (data.lessons_added !== undefined) {
    const n = Number(data.lessons_added);
    data.lessons_added = Number.isFinite(n) && n >= 0 ? Math.round(n) : 0;
  }

  if (data.cycle_number !== undefined) {
    const n = Number(data.cycle_number);
    data.cycle_number = Number.isFinite(n) && n >= 1 ? Math.round(n) : 1;
  }

  if (data.status !== undefined && !VALID_STATUSES.includes(data.status)) {
    data.status = 'paid';
  }

  if (data.payment_method !== undefined && !VALID_METHODS.includes(data.payment_method)) {
    data.payment_method = 'transfer';
  }

  if (data.paid_at === '' || data.paid_at === null) {
    data.paid_at = null;
  } else if (data.paid_at !== undefined && !isValidDate(data.paid_at)) {
    data.paid_at = null;
  }

  return data;
}

export default async function handler(req, res) {
  if (!requireAuth(req, res)) return;

  try {
    if (req.method === 'GET') {
      const { month, year, student_id } = req.query || {};
      const params = {
        select: '*',
        order: 'paid_at.desc.nullslast,created_at.desc'
      };

      if (month && isValidYearMonth(month)) {
        params.billing_month = `eq.${month}`;
      } else if (year && /^\d{4}$/.test(year)) {
        params.billing_month = `like.${year}-*`;
      }

      if (student_id && isValidUuid(student_id)) {
        params.student_id = `eq.${student_id}`;
      }

      const payments = await supabaseRequest(TABLE, { params });
      return res.status(200).json({ payments: payments || [] });
    }

    if (req.method === 'POST') {
      const body = await readJsonBody(req);
      const payload = sanitizePayment(body, true);
      const rows = await supabaseRequest(TABLE, {
        method: 'POST',
        body: payload,
        prefer: 'return=representation'
      });
      return res.status(201).json({ payment: rows?.[0] || null });
    }

    if (req.method === 'PATCH') {
      const body = await readJsonBody(req);
      const id = body.id || req.query?.id;
      if (!isValidUuid(id)) {
        return res.status(400).json({ error: '유효한 납부 ID가 필요합니다.' });
      }
      const payload = sanitizePayment(body, false);
      const rows = await supabaseRequest(TABLE, {
        method: 'PATCH',
        params: { id: `eq.${id}` },
        body: payload,
        prefer: 'return=representation'
      });
      return res.status(200).json({ payment: rows?.[0] || null });
    }

    if (req.method === 'DELETE') {
      const id = req.query?.id;
      if (!isValidUuid(id)) {
        return res.status(400).json({ error: '유효한 납부 ID가 필요합니다.' });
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
    return res.status(err.status || 500).json({ error: err.message || '수강료 데이터 처리 중 오류가 발생했습니다.' });
  }
}
