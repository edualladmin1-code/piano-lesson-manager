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
  'status',
  'paid_at',
  'payment_method',
  'memo'
];

function sanitizePayment(raw, isUpsert = false) {
  const data = pickFields(raw, ALLOWED_FIELDS);

  if (isUpsert) {
    if (!isValidUuid(data.student_id)) {
      const err = new Error('유효한 학생을 선택해 주세요.');
      err.status = 400;
      throw err;
    }
    if (!isValidYearMonth(data.billing_month)) {
      const err = new Error('유효한 대상 월(YYYY-MM)을 입력해 주세요.');
      err.status = 400;
      throw err;
    }
  }

  if (data.expected_amount !== undefined) {
    const n = Number(data.expected_amount);
    data.expected_amount = Number.isFinite(n) && n >= 0 ? Math.round(n) : 0;
  }

  if (data.paid_amount !== undefined) {
    const n = Number(data.paid_amount);
    data.paid_amount = Number.isFinite(n) && n >= 0 ? Math.round(n) : 0;
  }

  if (data.status !== undefined && !VALID_STATUSES.includes(data.status)) {
    data.status = 'unpaid';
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
        order: 'billing_month.desc,created_at.asc'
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
      // (student_id, billing_month) 유니크 키 기준 Upsert
      const body = await readJsonBody(req);
      const payload = sanitizePayment(body, true);
      const rows = await supabaseRequest(TABLE, {
        method: 'POST',
        params: { on_conflict: 'student_id,billing_month' },
        body: payload,
        prefer: 'resolution=merge-duplicates,return=representation'
      });
      return res.status(200).json({ payment: rows?.[0] || null });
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
