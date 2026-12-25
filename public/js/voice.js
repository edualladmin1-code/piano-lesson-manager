import { formatCurrency, getTodayStr, pad2 } from './utils.js';

export function isSpeechRecognitionSupported() {
  return Boolean(
    typeof window !== 'undefined' &&
      (window.SpeechRecognition || window.webkitSpeechRecognition)
  );
}

export function createSpeechSession({ onInterim, onFinal, onError, onEnd }) {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    if (onError) onError('이 브라우저에서는 직접 음성 인식을 지원하지 않습니다. 아래 입력창이나 키보드 마이크를 사용해 주세요.');
    return null;
  }

  const recognition = new SpeechRecognition();
  recognition.lang = 'ko-KR';
  recognition.interimResults = true;
  recognition.continuous = false;
  recognition.maxAlternatives = 1;

  let finalTranscript = '';

  recognition.onresult = (event) => {
    let interim = '';
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const text = event.results[i][0].transcript;
      if (event.results[i].isFinal) {
        finalTranscript += text;
      } else {
        interim += text;
      }
    }
    if (onInterim) {
      onInterim((finalTranscript + ' ' + interim).trim());
    }
  };

  recognition.onerror = (event) => {
    const code = event.error;
    let msg = '음성을 인식하지 못했습니다. 다시 시도해 주세요.';
    if (code === 'not-allowed' || code === 'service-not-allowed') {
      msg = '마이크 권한이 꺼져 있습니다. 브라우저 주소창 옆 마이크 권한을 허용해 주세요.';
    } else if (code === 'no-speech') {
      msg = '말소리가 들리지 않았어요. 마이크 버튼을 누르고 다시 말씀해 주세요.';
    } else if (code === 'aborted') {
      return;
    }
    if (onError) onError(msg);
  };

  recognition.onend = () => {
    if (finalTranscript.trim() && onFinal) {
      onFinal(finalTranscript.trim());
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
      try {
        recognition.abort();
      } catch {
        // ignore
      }
    }
  };
}

// ---------------- Local Fallback Korean Parser (미리보기 및 키 미설정 시 폴백) ----------------

function parseKoreanAmount(text) {
  const normalized = text.replace(/,/g, '');

  // 1) "18만원", "18만 5천원", "18.5만원"
  const manMatch = normalized.match(/(\d+(?:\.\d+)?)\s*만\s*(?:(\d+)\s*천)?\s*원?/);
  if (manMatch) {
    let val = Math.round(parseFloat(manMatch[1]) * 10000);
    if (manMatch[2]) val += parseInt(manMatch[2], 10) * 1000;
    return val;
  }

  // 2) "180000원" 또는 5자리 이상 숫자
  const rawNumMatch = normalized.match(/(\d{4,7})\s*원?/);
  if (rawNumMatch) {
    return parseInt(rawNumMatch[1], 10);
  }

  // 3) 한글 수사 ("십팔만원", "이십사만원", "십육만원", "십오만원")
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

function parseKoreanDate(text, todayStr = getTodayStr()) {
  const [y, m, d] = todayStr.split('-').map(Number);
  const base = new Date(y, m - 1, d);

  if (text.includes('그저께') || text.includes('그제')) {
    base.setDate(base.getDate() - 2);
  } else if (text.includes('어제')) {
    base.setDate(base.getDate() - 1);
  } else if (text.includes('모레')) {
    base.setDate(base.getDate() + 2);
  } else if (text.includes('내일')) {
    base.setDate(base.getDate() + 1);
  } else {
    const mdMatch = text.match(/(\d{1,2})\s*월\s*(\d{1,2})\s*일/);
    if (mdMatch) {
      const mm = Math.min(12, Math.max(1, parseInt(mdMatch[1], 10)));
      const dd = Math.min(31, Math.max(1, parseInt(mdMatch[2], 10)));
      return `${y}-${pad2(mm)}-${pad2(dd)}`;
    }
  }

  return `${base.getFullYear()}-${pad2(base.getMonth() + 1)}-${pad2(base.getDate())}`;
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

function matchStudentFromText(text, students) {
  const clean = text.replace(/\s+/g, '');
  // 1) 전체 이름 정확 포함
  for (const s of students) {
    if (clean.includes(s.name.replace(/\s+/g, ''))) return s;
  }
  // 2) 성 제외한 이름(2글자 이상) 포함 (예: "서윤이" -> "김서윤")
  for (const s of students) {
    const given = s.name.trim().slice(1);
    if (given.length >= 2 && clean.includes(given)) return s;
  }
  return null;
}

export function parseVoiceCommandLocal(transcript, students = []) {
  const text = (transcript || '').trim();
  const today = getTodayStr();
  const matchedStudent = matchStudentFromText(text, students);
  const dateStr = parseKoreanDate(text, today);
  const amount = parseKoreanAmount(text);

  const isPayment = /(입금|납부|결제|수업료|수강료|레슨비|선불|완납|냈어|들어왔|받았)/.test(text);
  const isAbsent = /(결석|못\s*왔|안\s*왔|쉬었|휴강|이월)/.test(text);
  const isCancel = /(취소)/.test(text);
  const isMakeup = /(보강)/.test(text);
  const isSchedule = /(예정|잡아|예약|스케줄)/.test(text);
  const isLesson = /(출석|수업\s*했|레슨\s*했|왔어|완료|통과|진도|메모|적어)/.test(text);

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
        .replace(matchedStudent.name, '')
        .replace(matchedStudent.name.slice(1), '')
        .replace(/(오늘|어제|내일|출석하고|출석|수업하고)/g, '')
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
    // 금액이 있으면 입금으로, 아니면 출석으로 기본 추론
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
      ? `${matchedStudent.name} 학생 ${formatCurrency(first.paid_amount)} 입금${actions.length > 1 ? ` 외 ${actions.length - 1}건` : ''}으로 정리했어요.`
      : `${matchedStudent.name} 학생 수업 기록을 정리했어요.`;

  return {
    understood: true,
    summary,
    actions
  };
}
