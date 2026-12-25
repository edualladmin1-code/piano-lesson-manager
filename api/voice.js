import { readJsonBody, requireAuth } from './_lib/auth.js';

const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';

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
          // payment fields
          paid_amount: { type: 'INTEGER' },
          paid_at: { type: 'STRING' },
          billing_month: { type: 'STRING' },
          payment_method: {
            type: 'STRING',
            enum: ['transfer', 'cash', 'card', 'other']
          },
          lessons_added: { type: 'INTEGER' },
          // lesson fields
          lesson_date: { type: 'STRING' },
          lesson_time: { type: 'STRING' },
          lesson_status: {
            type: 'STRING',
            enum: ['completed', 'absent', 'makeup', 'scheduled', 'cancelled']
          },
          // create_student fields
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
          // shared
          memo: { type: 'STRING' },
          warning: { type: 'STRING' }
        },
        required: ['type', 'student_name']
      }
    }
  },
  required: ['understood', 'summary', 'actions']
};

function buildSystemInstruction(today, dayOfWeekName, students) {
  const roster = (Array.isArray(students) ? students : []).map((s) => ({
    id: s.id,
    name: s.name,
    billing_type: s.billing_type || 'cycle',
    lessons_per_cycle: s.lessons_per_cycle || 4,
    monthly_fee: s.monthly_fee || 160000,
    payment_day: s.payment_day || 1,
    lesson_time: s.lesson_time || ''
  }));

  return [
    `당신은 피아노 개인 레슨 관리 앱 '꼼지락 피아노'의 AI 음성 비서입니다.`,
    `선생님이 음성(또는 텍스트)으로 말한 문장을 분석하여 실행할 작업(actions) 목록을 JSON으로 반환하세요.`,
    ``,
    `[기준 날짜 정보]`,
    `- 오늘 날짜: ${today} (${dayOfWeekName}요일)`,
    ``,
    `[현재 등록된 학생 명단]`,
    JSON.stringify(roster),
    ``,
    `[분석 규칙]`,
    `1. 학생 매칭: 성을 빼고 이름만 부르거나("서윤이" -> "김서윤"), 음성인식 오타로 발음이 비슷하게 들려도("김서연" -> "김서윤", "박지야" -> "박지아") 등록된 학생 명단에서 가장 일치하는 학생의 id를 student_id에, 정확한 이름을 student_name에 넣으세요. 명단에 없는 학생이면 student_id는 빈 문자열("")로 두고 warning에 "등록되지 않은 학생입니다"라고 적으세요 (단, create_student일 때는 warning 불필요).`,
    `2. 수강료 입금(type="payment"):`,
    `   - "입금", "납부", "결제", "수업료/수강료/레슨비 들어왔어/냈어/받았어" 등의 표현.`,
    `   - 금액("18만원"->180000, "십육만원"->160000)이 언급되면 paid_amount에 정수로 넣고, 금액 언급이 없으면 해당 학생의 monthly_fee를 넣으세요.`,
    `   - 날짜("오늘", "어제", "12월 20일" 등)를 YYYY-MM-DD로 계산해 paid_at에 넣고, billing_month는 기본적으로 paid_at의 YYYY-MM(단, "1월분 수강료"처럼 특정 월이 명시된 월정기 학생이면 해당 YYYY-MM)으로 설정하세요.`,
    `   - 결제수단: "현금"->cash, "카드"->card, 언급 없거나 "이체/입금/계좌"->transfer.`,
    `   - lessons_added: 학생의 billing_type이 "monthly"이면 0, "cycle"이면 언급된 횟수(예: "8회분"->8) 또는 학생의 lessons_per_cycle 값을 넣으세요.`,
    `3. 수업/출석/결석/일정/메모(type="lesson"):`,
    `   - "출석", "수업했어", "왔어", "레슨 완료" -> lesson_status="completed"`,
    `   - "결석", "못 왔어", "쉬었어", "이월" -> lesson_status="absent"`,
    `   - "보강 완료", "보강했어" -> lesson_status="makeup"`,
    `   - "보강 잡아줘", "내일 4시에 수업 예정/추가" -> lesson_status="scheduled"`,
    `   - "수업 취소" -> lesson_status="cancelled"`,
    `   - 진도나 특이사항만 말한 경우(예: "김서윤 오늘 체르니 30번 끝났다고 메모해줘") -> lesson_status="completed" 및 memo에 해당 내용을 정리해 넣으세요.`,
    `   - lesson_date는 YYYY-MM-DD(기본값 오늘), lesson_time은 언급된 시간(예: "4시 반"->"16:30", 피아노 레슨 특성상 1시~8시는 오후 13:00~20:00로 해석) 또는 학생의 기본 lesson_time을 넣으세요.`,
    `4. 새 학생 등록(type="create_student"):`,
    `   - "새 학생 홍길동 등록해줘"처럼 신규 등록이 명확할 때만 사용하세요. 요일(일=0,월=1,화=2,수=3,목=4,금=5,토=6), billing_type("매월 10일"->"monthly", 기본 "cycle"), lessons_per_cycle(기본 4), monthly_fee(기본 160000)를 채우세요.`,
    `5. 한 문장에 여러 요청(예: 입금 + 출석, 또는 여러 학생)이 있으면 actions 배열에 순서대로 모두 담으세요.`,
    `6. summary에는 선생님이 바로 확인할 수 있게 부드럽고 간결한 한국어 한 문장 요약을 적으세요.`
  ].join('\n');
}

export default async function handler(req, res) {
  if (!requireAuth(req, res)) return;

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: '허용되지 않은 메서드입니다.' });
  }

  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    return res.status(503).json({
      code: 'NO_GEMINI_KEY',
      error: 'Vercel 환경변수에 GEMINI_API_KEY가 아직 설정되지 않았습니다.'
    });
  }

  try {
    const body = await readJsonBody(req);
    const transcript = typeof body.transcript === 'string' ? body.transcript.trim() : '';
    if (!transcript) {
      return res.status(400).json({ error: '음성 또는 텍스트 명령을 입력해 주세요.' });
    }

    const today = typeof body.today === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.today)
      ? body.today
      : new Date().toISOString().slice(0, 10);
    const dayOfWeekName = typeof body.dayOfWeekName === 'string' ? body.dayOfWeekName : '';
    const students = Array.isArray(body.students) ? body.students : [];

    const model = (process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL).trim();
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

    const geminiRes = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: buildSystemInstruction(today, dayOfWeekName, students) }]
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

    if (!geminiRes.ok) {
      const msg =
        geminiData?.error?.message ||
        `Gemini AI 요청에 실패했습니다 (${geminiRes.status})`;
      return res.status(502).json({ error: msg });
    }

    const candidateText =
      geminiData?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    if (!candidateText) {
      return res.status(502).json({ error: 'AI 응답을 해석하지 못했습니다. 다시 말씀해 주세요.' });
    }

    const parsed = JSON.parse(candidateText);
    return res.status(200).json({
      engine: 'gemini',
      result: parsed
    });
  } catch (err) {
    return res.status(500).json({
      error: err.message || '음성 명령 분석 중 오류가 발생했습니다.'
    });
  }
}
