import { formatCurrency, getTodayStr, pad2 } from './utils.js';

export function isSpeechRecognitionSupported() {
  return Boolean(
    typeof window !== 'undefined' &&
      (window.SpeechRecognition || window.webkitSpeechRecognition)
  );
}

/**
 * 아이폰 Safari / 안드로이드 Chrome 한국어 음성 인식 세션
 * - 말을 잠깐 멈추거나 끝부분이 interim 상태일 때도 말끝이 잘리지 않도록 마지막 인식 텍스트를 보존합니다.
 */
export function createSpeechSession({ onInterim, onFinal, onError, onEnd }) {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    if (onError) {
      onError('이 브라우저에서는 직접 음성 인식을 지원하지 않습니다. 아래 입력창이나 휴대폰 키보드 마이크를 사용해 주세요.');
    }
    return null;
  }

  const recognition = new SpeechRecognition();
  recognition.lang = 'ko-KR';
  recognition.interimResults = true;
  recognition.continuous = false;
  recognition.maxAlternatives = 3;

  let finalTranscript = '';
  let lastCombinedTranscript = '';
  let delivered = false;

  recognition.onresult = (event) => {
    let interim = '';
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const text = event.results[i][0].transcript;
      if (event.results[i].isFinal) {
        finalTranscript += ' ' + text;
      } else {
        interim += text;
      }
    }
    lastCombinedTranscript = (finalTranscript + ' ' + interim).replace(/\s+/g, ' ').trim();
    if (onInterim && lastCombinedTranscript) {
      onInterim(lastCombinedTranscript);
    }
  };

  recognition.onerror = (event) => {
    const code = event.error;
    if (code === 'aborted') return;
    if (code === 'no-speech' && lastCombinedTranscript) {
      return;
    }
    let msg = '음성을 인식하지 못했습니다. 다시 시도해 주세요.';
    if (code === 'not-allowed' || code === 'service-not-allowed') {
      msg = '마이크 권한이 꺼져 있습니다. 브라우저 주소창 옆 마이크 권한을 허용해 주세요.';
    } else if (code === 'no-speech') {
      msg = '말소리가 들리지 않았어요. 마이크 버튼을 누르고 다시 말씀해 주세요.';
    }
    if (onError) onError(msg);
  };

  recognition.onend = () => {
    const bestText = (finalTranscript.trim() || lastCombinedTranscript.trim());
    if (!delivered && bestText && onFinal) {
      delivered = true;
      onFinal(bestText);
    }
    if (onEnd) onEnd();
  };

  recognition.start();
  return {
    stop() {
      try {
        recognition.stop();
      } catch {
        // ignore
      }
    },
    abort() {
      delivered = true;
      try {
        recognition.abort();
      } catch {
        // ignore
      }
    }
  };
}

// ---------------- Local Fallback Korean Parser (요일·띄어쓰기·영문발음·말끝잘림 완벽 대응) ----------------

const ENG_LETTER_PRON = {
  a: '에이', b: '비', c: '씨', d: '디', e: '이', f: '에프', g: '쥐',
  h: '에이치', i: '아이', j: '제이', k: '케이', l: '엘', m: '엠', n: '엔',
  o: '오', p: '피', q: '큐', r: '알', s: '에스', t: '티', u: '유',
  v: '브이', w: '더블유', x: '엑스', y: '와이', z: '제트'
};

function toKoreanPronunciation(name) {
  return name
    .toLowerCase()
    .split('')
    .map((ch) => ENG_LETTER_PRON[ch] || ch)
    .join('');
}

function editDistance(a, b) {
  const m = a.length;
  const n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

function matchStudentFromText(text, students) {
  const clean = text.replace(/\s+/g, '').toLowerCase();

  // 1) 공백 무시 전체 이름 포함 ("강 은율" -> "강은율", "jyp" -> "JYP")
  for (const s of students) {
    const target = s.name.replace(/\s+/g, '').toLowerCase();
    if (target && clean.includes(target)) return s;
  }

  // 2) 영문 이름의 한글 발음 매칭 ("제이와이피" -> "JYP")
  for (const s of students) {
    const target = s.name.replace(/\s+/g, '');
    if (/[A-Za-z]/.test(target)) {
      const pron = toKoreanPronunciation(target);
      if (pron.length >= 2 && clean.includes(pron)) return s;
    }
  }

  // 3) 성 제외한 이름(2글자 이상) 포함 ("은율이" -> "강은율")
  for (const s of students) {
    const rawName = s.name.replace(/\s+/g, '');
    const given = rawName.slice(1).toLowerCase();
    if (given.length >= 2 && clean.includes(given)) return s;
  }

  // 4) 발음 오타 퍼지 매칭 (3글자 한글 이름 중 1글자 오차 허용: "강은열" -> "강은율")
  for (const s of students) {
    const target = s.name.replace(/\s+/g, '').toLowerCase();
    if (target.length >= 3) {
      for (let i = 0; i <= clean.length - target.length; i++) {
        const sub = clean.slice(i, i + target.length);
        if (editDistance(sub, target) <= 1) return s;
      }
    }
  }

  return null;
}

function parseKoreanAmount(text) {
  const normalized = text.replace(/,/g, '');

  const manMatch = normalized.match(/(\d+(?:\.\d+)?)\s*만\s*(?:(\d+)\s*천)?\s*원?/);
  if (manMatch) {
    let val = Math.round(parseFloat(manMatch[1]) * 10000);
    if (manMatch[2]) val += parseInt(manMatch[2], 10) * 1000;
    return val;
  }

  const rawNumMatch = normalized.match(/(\d{4,7})\s*원?/);
  if (rawNumMatch) {
    return parseInt(rawNumMatch[1], 10);
  }

  const korDigits = { 일: 1, 이: 2, 삼: 3, 사: 4, 오: 5, 육: 6, 륙: 6, 칠: 7, 팔: 8, 구: 9 };
  const korManMatch = normalized.match(/([일이삼사오육륙칠팔구]?십[일이삼사오육륙칠팔구]?|[일이삼사오육륙칠팔구])\s*만\s*원?/);
  if (korManMatch) {
    const token = korManMatch[1];
    let tens = 0;
    if (token.includes('십')) {
      const [left, right] = token.split('십');
      tens = (left ? korDigits[left] || 1 : 1) * 10 + (right ? korDigits[right] || 0 : 0);
    } else {
      tens = korDigits[token] || 0;
    }
    if (tens > 0) return tens * 10000;
  }

  return null;
}

function parseKoreanDate(text, todayStr = getTodayStr(), isFutureIntent = false) {
  const [y, m, d] = todayStr.split('-').map(Number);
  const base = new Date(y, m - 1, d);
  const todayDow = base.getDay();

  if (text.includes('그저께') || text.includes('그제')) {
    base.setDate(base.getDate() - 2);
    return `${base.getFullYear()}-${pad2(base.getMonth() + 1)}-${pad2(base.getDate())}`;
  }
  if (text.includes('어제')) {
    base.setDate(base.getDate() - 1);
    return `${base.getFullYear()}-${pad2(base.getMonth() + 1)}-${pad2(base.getDate())}`;
  }
  if (text.includes('모레')) {
    base.setDate(base.getDate() + 2);
    return `${base.getFullYear()}-${pad2(base.getMonth() + 1)}-${pad2(base.getDate())}`;
  }
  if (text.includes('내일')) {
    base.setDate(base.getDate() + 1);
    return `${base.getFullYear()}-${pad2(base.getMonth() + 1)}-${pad2(base.getDate())}`;
  }

  // 명시적 "12월 20일"
  const mdMatch = text.match(/(\d{1,2})\s*월\s*(\d{1,2})\s*일/);
  if (mdMatch) {
    const mm = Math.min(12, Math.max(1, parseInt(mdMatch[1], 10)));
    const dd = Math.min(31, Math.max(1, parseInt(mdMatch[2], 10)));
    return `${y}-${pad2(mm)}-${pad2(dd)}`;
  }

  // 요일 표현 ("목요일에 수업했어", "지난주 수요일", "다음주 월요일")
  const dowMap = { 일: 0, 월: 1, 화: 2, 수: 3, 목: 4, 금: 5, 토: 6 };
  const dowMatch = text.match(/(지난\s*주|저번\s*주|다음\s*주|이번\s*주)?\s*([일월화수목금토])요일/);
  if (dowMatch) {
    const prefix = (dowMatch[1] || '').replace(/\s+/g, '');
    const targetDow = dowMap[dowMatch[2]];
    let diff = targetDow - todayDow;

    if (prefix === '지난주' || prefix === '저번주') {
      diff -= 7;
    } else if (prefix === '다음주') {
      diff += 7;
    } else if (!prefix) {
      // 수식어 없이 "목요일에 수업했어" -> 과거/완료면 최근 지난 목요일, 예약/예정이면 다가오는 목요일
      if (isFutureIntent && diff < 0) diff += 7;
      if (!isFutureIntent && diff > 0) diff -= 7;
    }

    base.setDate(base.getDate() + diff);
    return `${base.getFullYear()}-${pad2(base.getMonth() + 1)}-${pad2(base.getDate())}`;
  }

  return todayStr;
}

function parseKoreanTime(text, fallbackTime = '') {
  const match = text.match(/(\d{1,2})\s*시(?:\s*(\d{1,2})\s*분|\s*(반))?/);
  if (!match) return fallbackTime;
  let hour = parseInt(match[1], 10);
  const min = match[3] ? 30 : match[2] ? parseInt(match[2], 10) : 0;
  if (text.includes('오후') && hour < 12) hour += 12;
  else if (!text.includes('오전') && hour >= 1 && hour <= 8) hour += 12;
  return `${pad2(Math.min(23, hour))}:${pad2(Math.min(59, min))}`;
}

export function parseVoiceCommandLocal(transcript, students = []) {
  const text = (transcript || '').trim();
  const today = getTodayStr();
  const matchedStudent = matchStudentFromText(text, students);

  const isPayment = /(입금|납부|결제|수업료|수강료|레슨비|선불|완납|냈|들어왔|받았)/.test(text);
  const isAbsent = /(결석|못\s*왔|안\s*왔|쉬었|휴강|이월)/.test(text);
  const isCancel = /(취소)/.test(text);
  const isMakeup = /(보강)/.test(text);
  const isSchedule = /(예정|잡아|예약|스케줄)/.test(text);
  // 말끝이 살짝 잘린 "출석 체", "수업 했" 까지 폭넓게 인식
  const isLesson = /(출석|수업|레슨|왔어|완료|통과|진도|메모|적어|체크)/.test(text);

  const dateStr = parseKoreanDate(text, today, isSchedule);
  const amount = parseKoreanAmount(text);
  const actions = [];

  if (!matchedStudent) {
    return {
      understood: false,
      summary: '말씀하신 학생 이름을 명단에서 찾지 못했어요. 학생 이름을 포함해 다시 말씀해 주세요.',
      actions: []
    };
  }

  if (isPayment) {
    const isMonthly = matchedStudent.billing_type === 'monthly';
    const finalAmount = amount !== null ? amount : matchedStudent.monthly_fee || 160000;
    const method = text.includes('현금') ? 'cash' : text.includes('카드') ? 'card' : 'transfer';
    const cycleMatch = text.match(/(\d+)\s*회/);
    const lessonsAdded = isMonthly
      ? 0
      : cycleMatch
        ? parseInt(cycleMatch[1], 10)
        : matchedStudent.lessons_per_cycle || 4;

    actions.push({
      type: 'payment',
      student_id: matchedStudent.id,
      student_name: matchedStudent.name,
      paid_amount: finalAmount,
      paid_at: dateStr,
      billing_month: dateStr.slice(0, 7),
      payment_method: method,
      lessons_added: lessonsAdded,
      memo: '음성 입력'
    });
  }

  if (isAbsent || isCancel || isMakeup || isSchedule || (isLesson && !isPayment) || (isLesson && /(출석|결석|보강|메모)/.test(text))) {
    let status = 'completed';
    if (isAbsent) status = 'absent';
    else if (isCancel) status = 'cancelled';
    else if (isMakeup && !isSchedule) status = 'makeup';
    else if (isSchedule) status = 'scheduled';

    let memo = '';
    const memoMatch = text.match(/(.+?)(?:이라고|라고)?\s*(?:메모|기록|적어)/);
    if (memoMatch) {
      memo = memoMatch[1]
        .replace(new RegExp(matchedStudent.name.split('').join('\\s*'), 'gi'), '')
        .replace(/(오늘|어제|내일|[일월화수목금토]요일에?|\s*출석하고|\s*출석|\s*수업하고)/g, '')
        .trim();
    }

    actions.push({
      type: 'lesson',
      student_id: matchedStudent.id,
      student_name: matchedStudent.name,
      lesson_date: dateStr,
      lesson_time: parseKoreanTime(text, matchedStudent.lesson_time || ''),
      lesson_status: status,
      memo
    });
  }

  if (actions.length === 0) {
    if (amount !== null) {
      const isMonthly = matchedStudent.billing_type === 'monthly';
      actions.push({
        type: 'payment',
        student_id: matchedStudent.id,
        student_name: matchedStudent.name,
        paid_amount: amount,
        paid_at: dateStr,
        billing_month: dateStr.slice(0, 7),
        payment_method: 'transfer',
        lessons_added: isMonthly ? 0 : matchedStudent.lessons_per_cycle || 4,
        memo: '음성 입력'
      });
    } else {
      return {
        understood: false,
        summary: `'${matchedStudent.name}' 학생의 어떤 작업(입금 / 출석 / 결석 / 메모)인지 함께 말씀해 주세요.`,
        actions: []
      };
    }
  }

  const first = actions[0];
  const summary =
    first.type === 'payment'
      ? `${matchedStudent.name} 학생 ${formatCurrency(first.paid_amount)} 입금(${first.paid_at})${actions.length > 1 ? ` 외 ${actions.length - 1}건` : ''}으로 정리했어요.`
      : `${matchedStudent.name} 학생 ${first.lesson_date} 수업 기록을 정리했어요.`;

  return {
    understood: true,
    summary,
    actions
  };
}
