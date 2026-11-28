import {
  clearSessionCookie,
  createSessionToken,
  isAuthenticated,
  isServerConfigured,
  readJsonBody,
  setSessionCookie,
  verifyPassword
} from './_lib/auth.js';

export default async function handler(req, res) {
  try {
    if (req.method === 'GET') {
      const configured = isServerConfigured();
      return res.status(200).json({
        configured,
        authenticated: configured ? isAuthenticated(req) : false
      });
    }

    if (req.method === 'POST') {
      if (!isServerConfigured()) {
        return res.status(503).json({
          error: 'Vercel 환경변수(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, APP_PASSWORD)가 설정되지 않았습니다.'
        });
      }

      const body = await readJsonBody(req);
      const password = typeof body.password === 'string' ? body.password : '';

      if (!verifyPassword(password)) {
        return res.status(401).json({ error: '비밀번호가 일치하지 않습니다.' });
      }

      const token = createSessionToken();
      setSessionCookie(req, res, token);
      return res.status(200).json({ ok: true, authenticated: true });
    }

    if (req.method === 'DELETE') {
      clearSessionCookie(req, res);
      return res.status(200).json({ ok: true, authenticated: false });
    }

    res.setHeader('Allow', 'GET, POST, DELETE');
    return res.status(405).json({ error: '허용되지 않은 메서드입니다.' });
  } catch (err) {
    return res.status(500).json({ error: err.message || '인증 처리 중 오류가 발생했습니다.' });
  }
}
