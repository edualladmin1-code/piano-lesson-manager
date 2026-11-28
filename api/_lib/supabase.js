const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(value) {
  return typeof value === 'string' && UUID_RE.test(value);
}

export function isValidYearMonth(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}$/.test(value);
}

export function isValidDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

export function pickFields(source, allowedKeys) {
  const out = {};
  if (!source || typeof source !== 'object') return out;
  for (const key of allowedKeys) {
    if (Object.prototype.hasOwnProperty.call(source, key) && source[key] !== undefined) {
      out[key] = source[key];
    }
  }
  return out;
}

export async function supabaseRequest(table, options = {}) {
  const baseUrl = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

  if (!baseUrl || !serviceKey) {
    const err = new Error('Supabase 환경변수가 설정되지 않았습니다.');
    err.status = 503;
    throw err;
  }

  const { method = 'GET', params = {}, body, prefer } = options;
  const search = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') {
      search.set(k, String(v));
    }
  }

  const queryString = search.toString();
  const url = `${baseUrl}/rest/v1/${table}${queryString ? `?${queryString}` : ''}`;

  const headers = {
    apikey: serviceKey,
    Accept: 'application/json'
  };

  // Legacy JWT keys (eyJ...) require Authorization: Bearer, while new sb_secret_ keys use apikey only.
  if (!serviceKey.startsWith('sb_secret_') && !serviceKey.startsWith('sb_publishable_')) {
    headers.Authorization = `Bearer ${serviceKey}`;
  }

  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (prefer) {
    headers.Prefer = prefer;
  }

  const response = await fetch(url, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });

  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { message: text };
    }
  }

  if (!response.ok) {
    const message =
      (data && (data.message || data.error_description || data.hint || data.details)) ||
      `Supabase 요청 실패 (${response.status})`;
    const err = new Error(message);
    err.status = response.status;
    err.details = data;
    throw err;
  }

  return data;
}
