import { readJsonBody, requireAuth } from './_lib/auth.js';

const CANDIDATE_MODELS = [
  'gemini-2.5-flash',
  'gemini-4-hydrogen',
  'gemini-2.0-flash'
];

/**
 * 사용자가 실수로 코드 스니펫이나 따옴표·줄바꿈과 함께 붙여넣었더라도
 * 순수 Gemini API 키 토큰(AIza... 또는 AQ....)만 안전하게 추출합니다.
 */
function extractCleanApiKey(rawEnv) {
  if (!rawEnv || typeof rawEnv !== 'string') return '';
  const trimmed = rawEnv.trim();

  // 1) Classic Google AI Studio key: AIzaSy...
  const aizaMatch = trimmed.match(/AIza[0-9A-Za-z_-]{25,}/);
  if (aizaMatch) return aizaMatch[0];

  // 2) New Google AI Studio key format: AQ....
  const aqMatch = trimmed.match(/AQ\.[0-9A-Za-z._-]{20,}/);
  if (aqMatch) return aqMatch[0];

  // 3) Fallback: strip whitespace, newlines, quotes, and non-ASCII header-unsafe chars
  const singleToken = trimmed.replace(/[\r\n"'`]/g, '').trim();
  if (/^[\x21-\x7E]+$/.test(singleToken)) {
    return singleToken;
  }
  return '';
}

const DAY_KO = ['일', '월', '화', '수', '목', '금', '토'];

function pad2(n) {
  return String(n).padStart(2, '0');
}

function buildDateReferenceTable(todayStr) {
  const [y, m, d] = todayStr.split('-').map(Number);
  const lines = [];
  for (let offset = -7; offset <= 7; offset++) {
    const dt = new Date(y, m - 1, d + offset);
    const ds = `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`;
    const dow = DAY_KO[dt.getDay()];
    const tag =
      offset === 0
        ? '오늘'
        : offset === -1
          ? '어제'
          : offset === -2
            ? '그저께'
            : offset === 1
              ? '내일'
              : offset === 2
                ? '모레'
                : offset < 0
                  ? `${Math.abs(offset)}일 전 (최근 ${dow}요일)`
                  : `${offset}일 후 (다가오는 ${dow}요일)`;
    lines.push(`- ${ds} (${dow}요일): ${tag}`);
  }
  return lines.join('\n');
}

const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    understood: { type: 'BOOLEAN' },
    summary: { type: 'STRING' },
    actions: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          type: {
            type: 'STRING',
            enum: ['payment', 'lesson', 'create_student']
          },
          student_id: { type: 'STRING' },
          student_name: { type: 'STRING' },
          paid_amount: { type: 'INTEGER' },
          paid_at: { type: 'STRING' },
          billing_month: { type: 'STRING' },
          payment_method: {
            type: 'STRING',
            enum: ['transfer', 'cash', 'card', 'other']
          },
          lessons_added: { type: 'INTEGER' },
          lesson_date: { type: 'STRING' },
          lesson_time: { type: 'STRING' },
          lesson_status: {
            type: 'STRING',
            enum: ['completed', 'absent', 'makeup', 'scheduled', 'cancelled']
          },
          billing_type: {
            type: 'STRING',
            enum: ['cycle', 'monthly']
          },
          lessons_per_cycle: { type: 'INTEGER' },
          monthly_fee: { type: 'INTEGER' },
          payment_day: { type: 'INTEGER' },
          schedule_days: {
            type: 'ARRAY',
            items: { type: 'INTEGER' }
          },
          textbook: { type: 'STRING' },
          memo: { type: 'STRING' },
          warning: { type: 'STRING' }
        },
        required: ['type', 'student_name']
      }
    }
  },
  required: ['understood', 'summary', 'actions']
};

function buildSystemInstruction(today, students) {
  const roster = (Array.isArray(students) ? students : []).map((s) => ({
    id: s.id,
    name: s.name,
    schedule_days: s.schedule_days || [],
    billing_type: s.billing_type || 'cycle',
    lessons_per_cycle: s.lessons_per_cycle || 4,
    monthly_fee: s.monthly_fee || 160000,
    payment_day: s.payment_day || 1,
    lesson_time: s.lesson_time || ''
  }));

  return [
    `당신은 피아노 개인 레슨 관리 앱 '꼼지락 피아노'의 한국어 AI 음성 비서입니다.`,
    `아이폰·안드로이드 음성 인식(STT)으로 변환된 한국어 문장에는 띄어쓰기 오류나 동음이의어 오타가 자주 섞입니다. 문맥과 등록 학생 명단을 대조해 정확하게 해석하세요.`,
    ``,
    `[오늘 기준 전후 7일 달력 (요일 계산 시 반드시 이 표를 그대로 참조)]`,
    buildDateReferenceTable(today),
    ``,
    `[현재 등록된 학생 명단]`,
    JSON.stringify(roster),
    ``,
    `[핵심 분석 규칙]`,
    `1. 학생 이름 정밀 매칭 (매우 중요):`,
    `   - 음성 인식은 성과 이름 사이를 띄어 쓰는 경우가 많습니다(예: "강 은율" -> "강은율"). 공백을 무시하고 매칭하세요.`,
    `   - 성을 빼고 부르거나("은율이", "서윤이"), 영문 이니셜을 한글 발음으로 말하거나("제이와이피" -> "JYP"), 받침/모음이 비슷하게 잘못 인식되어도("강은열"/"강은유" -> "강은율") 명단에서 가장 발음이 가까운 학생의 id와 정확한 name을 넣으세요.`,
    `2. 요일·날짜 계산:`,
    `   - "목요일에 수업했어/출석/입금됐어/결석했어"처럼 이미 일어난 일(과거·완료)이면 위 달력 표에서 오늘 또는 오늘 이전의 가장 가까운 해당 요일 날짜(최근 X요일)를 선택하세요.`,
    `   - "목요일에 보강 잡아줘/수업 예정"처럼 미래 일정이면 오늘 이후 다가오는 해당 요일 날짜를 선택하세요.`,
    `   - 날짜 언급이 전혀 없으면 오늘(${today})을 사용하세요.`,
    `3. 수강료 입금(type="payment"):`,
    `   - "입금", "납부", "결제", "수업료/수강료/레슨비 들어왔어/냈어/받았어" 등의 표현.`,
    `   - 금액("18만원"->180000, "이십만원"->200000)이 없으면 학생의 monthly_fee를 기본값으로 사용하세요.`,
    `   - 결제수단: "현금"->cash, "카드"->card, 기본값->transfer.`,
    `   - lessons_added: 학생 billing_type이 "monthly"이면 0, "cycle"이면 언급된 횟수 또는 학생의 lessons_per_cycle.`,
    `4. 수업/출석/결석/일정/메모(type="lesson"):`,
    `   - "출석", "수업했어", "레슨했어", "왔어", "출석 체크" -> lesson_status="completed"`,
    `   - "결석", "못 왔어", "안 왔어", "쉬었어", "휴강" -> lesson_status="absent"`,
    `   - "보강했어", "보강 완료" -> lesson_status="makeup"`,
    `   - "보강 잡아줘", "수업 예정/예약" -> lesson_status="scheduled"`,
    `   - "취소" -> lesson_status="cancelled"`,
    `   - 말끝이 살짝 잘렸더라도(예: "출석 체", "입금 됐") 앞뒤 문맥으로 의도를 완성해 처리하세요.`,
    `5. 한 문장에 여러 작업이 있으면 actions 배열에 모두 담고, summary에 부드러운 한 줄 요약을 작성하세요.`
  ].join('\n');
}

async function callGeminiWithFallbackModels(apiKey, systemText, transcript) {
  const preferred = (process.env.GEMINI_MODEL || '').trim();
  const models = preferred
    ? [preferred, ...CANDIDATE_MODELS.filter((m) => m !== preferred)]
    : CANDIDATE_MODELS;

  let lastError = 'Gemini AI 호출에 실패했습니다.';

  for (const model of models) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    const geminiRes = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: systemText }]
        },
        contents: [
          {
            role: 'user',
            parts: [{ text: transcript }]
          }
        ],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: 'application/json',
          responseSchema: RESPONSE_SCHEMA
        }
      })
    });

    const rawText = await geminiRes.text();
    let geminiData = null;
    try {
      geminiData = JSON.parse(rawText);
    } catch {
      geminiData = null;
    }

    if (geminiRes.ok) {
      const candidateText = geminiData?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      if (candidateText) {
        return { model, parsed: JSON.parse(candidateText) };
      }
    }

    lastError = geminiData?.error?.message || `Gemini 응답 오류 (${geminiRes.status})`;
    // 404 (model not found) or 400 (unsupported model) -> try next candidate model
    if (geminiRes.status !== 404 && geminiRes.status !== 400) {
      break;
    }
  }

  const err = new Error(lastError);
  err.status = 502;
  throw err;
}

export default async function handler(req, res) {
  if (!requireAuth(req, res)) return;

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: '허용되지 않은 메서드입니다.' });
  }

  const apiKey = extractCleanApiKey(process.env.GEMINI_API_KEY || '');
  if (!apiKey) {
    return res.status(503).json({
      code: 'NO_GEMINI_KEY',
      error: '유효한 GEMINI_API_KEY가 설정되지 않았습니다.'
    });
  }

  try {
    const body = await readJsonBody(req);
    const transcript = typeof body.transcript === 'string' ? body.transcript.trim() : '';
    if (!transcript) {
      return res.status(400).json({ error: '음성 또는 텍스트 명령을 입력해 주세요.' });
    }

    const today =
      typeof body.today === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.today)
        ? body.today
        : new Date().toISOString().slice(0, 10);
    const students = Array.isArray(body.students) ? body.students : [];

    const systemText = buildSystemInstruction(today, students);
    const { model, parsed } = await callGeminiWithFallbackModels(apiKey, systemText, transcript);

    return res.status(200).json({
      engine: 'gemini',
      model,
      result: parsed
    });
  } catch (err) {
    return res.status(err.status || 500).json({
      code: 'GEMINI_ERROR',
      error: err.message || '음성 명령 분석 중 오류가 발생했습니다.'
    });
  }
}
