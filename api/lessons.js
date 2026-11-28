import { readJsonBody, requireAuth } from './_lib/auth.js';
import {
  isValidDate,
  isValidUuid,
  isValidYearMonth,
  pickFields,
  supabaseRequest
} from './_lib/supabase.js';

const TABLE = 'piano_lessons';
const VALID_STATUSES = ['scheduled', 'completed', 'absent', 'makeup', 'cancelled'];
const ALLOWED_FIELDS = [
  'student_id',
  'lesson_date',
  'lesson_time',
  'billing_month',
  'status',
  'counts_toward_cycle',
  'memo'
];

function sanitizeLesson(raw, isCreate = false) {
  const data = pickFields(raw, ALLOWED_FIELDS);

  if (isCreate) {
    if (!isValidUuid(data.student_id)) {
      const err = new Error('유효한 학생을 선택해 주세요.');
      err.status = 400;
      throw err;
    }
    if (!isValidDate(data.lesson_date)) {
      const err = new Error('유효한 수업 날짜(YYYY-MM-DD)를 입력해 주세요.');
      err.status = 400;
      throw err;
    }
    if (!data.billing_month || !isValidYearMonth(data.billing_month)) {
      data.billing_month = data.lesson_date.slice(0, 7);
    }
  } else {
    if (data.student_id !== undefined && !isValidUuid(data.student_id)) {
      delete data.student_id;
    }
    if (data.lesson_date !== undefined && !isValidDate(data.lesson_date)) {
      const err = new Error('유효한 수업 날짜(YYYY-MM-DD)를 입력해 주세요.');
      err.status = 400;
      throw err;
    }
    if (data.billing_month !== undefined && !isValidYearMonth(data.billing_month)) {
      delete data.billing_month;
    }
  }

  if (data.status !== undefined && !VALID_STATUSES.includes(data.status)) {
    data.status = 'scheduled';
  }

  if (data.counts_toward_cycle !== undefined) {
    data.counts_toward_cycle = Boolean(data.counts_toward_cycle);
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
        order: 'lesson_date.asc,lesson_time.asc,created_at.asc'
      };

      if (month && isValidYearMonth(month)) {
        params.billing_month = `eq.${month}`;
      } else if (year && /^\d{4}$/.test(year)) {
        params.billing_month = `like.${year}-*`;
      }

      if (student_id && isValidUuid(student_id)) {
        params.student_id = `eq.${student_id}`;
      }

      const lessons = await supabaseRequest(TABLE, { params });
      return res.status(200).json({ lessons: lessons || [] });
    }

    if (req.method === 'POST') {
      const body = await readJsonBody(req);

      // 다건 일괄 생성 지원 (월 정규 일정 자동 채우기용)
      if (Array.isArray(body.lessons)) {
        if (body.lessons.length === 0) {
          return res.status(200).json({ lessons: [] });
        }
        const items = body.lessons.map((item) => sanitizeLesson(item, true));
        const rows = await supabaseRequest(TABLE, {
          method: 'POST',
          body: items,
          prefer: 'return=representation'
        });
        return res.status(201).json({ lessons: rows || [] });
      }

      const payload = sanitizeLesson(body, true);
      const rows = await supabaseRequest(TABLE, {
        method: 'POST',
        body: payload,
        prefer: 'return=representation'
      });
      return res.status(201).json({ lesson: rows?.[0] || null });
    }

    if (req.method === 'PATCH') {
      const body = await readJsonBody(req);
      const id = body.id || req.query?.id;
      if (!isValidUuid(id)) {
        return res.status(400).json({ error: '유효한 수업 ID가 필요합니다.' });
      }
      const payload = sanitizeLesson(body, false);
      const rows = await supabaseRequest(TABLE, {
        method: 'PATCH',
        params: { id: `eq.${id}` },
        body: payload,
        prefer: 'return=representation'
      });
      return res.status(200).json({ lesson: rows?.[0] || null });
    }

    if (req.method === 'DELETE') {
      const id = req.query?.id;
      if (!isValidUuid(id)) {
        return res.status(400).json({ error: '유효한 수업 ID가 필요합니다.' });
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
    return res.status(err.status || 500).json({ error: err.message || '수업 데이터 처리 중 오류가 발생했습니다.' });
  }
}
