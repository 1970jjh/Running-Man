// Gemini 서버 프록시 (Vercel Serverless Function)
//
// API 키는 서버 환경변수 GEMINI_API_KEY 에만 존재합니다.
// 브라우저 번들에는 키가 들어가지 않으며, 브라우저는 이 엔드포인트만 호출합니다.
//
// 악용을 줄이기 위한 제한:
//   - POST + 같은 사이트(Origin/Referer)에서 온 요청만 허용
//   - 모델은 서버에서 고정 (GEMINI_MODEL 환경변수로만 변경 가능)
//   - 텍스트 길이 / 이미지 크기 / 출력 토큰 상한
//   - IP 별 호출 횟수 제한 (인스턴스 메모리 기준, 보조 수단)
//
// 필요한 Vercel 환경변수:
//   GEMINI_API_KEY  (필수, "VITE_" 접두사를 붙이지 마세요)
//   GEMINI_MODEL    (선택, 기본값 gemini-2.0-flash)

const DEFAULT_MODEL = 'gemini-2.0-flash';
const MODEL_PATTERN = /^[\w.\-]+$/;

const MAX_PARTS = 2;
const MAX_TEXT_CHARS = 30000;
const MAX_IMAGE_BASE64_CHARS = 4000000; // 약 3MB 이미지
const MAX_OUTPUT_TOKENS = 2048;
const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX_REQUESTS = 300; // 같은 강의장(같은 공인 IP)에서 여러 팀을 분석해도 충분한 수치
const rateBuckets = new Map();

function isRateLimited(ip) {
  const now = Date.now();
  const bucket = rateBuckets.get(ip);
  if (!bucket || now > bucket.resetAt) {
    if (rateBuckets.size > 5000) rateBuckets.clear();
    rateBuckets.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return false;
  }
  bucket.count += 1;
  return bucket.count > RATE_MAX_REQUESTS;
}

function isSameSite(req) {
  const source = req.headers.origin || req.headers.referer;
  if (!source) return false;
  try {
    return new URL(source).host === req.headers.host;
  } catch {
    return false;
  }
}

// 허용된 형태의 parts 만 골라 새로 조립합니다. 그 외 필드는 모두 버립니다.
function sanitizeParts(parts) {
  if (!Array.isArray(parts) || parts.length === 0 || parts.length > MAX_PARTS) return null;
  const clean = [];
  let imageCount = 0;
  for (const part of parts) {
    if (part && typeof part.text === 'string') {
      if (part.text.length === 0 || part.text.length > MAX_TEXT_CHARS) return null;
      clean.push({ text: part.text });
    } else if (part && part.inlineData && typeof part.inlineData.data === 'string') {
      const { mimeType, data } = part.inlineData;
      if (!ALLOWED_IMAGE_TYPES.includes(mimeType)) return null;
      if (data.length === 0 || data.length > MAX_IMAGE_BASE64_CHARS) return null;
      imageCount += 1;
      if (imageCount > 1) return null;
      clean.push({ inlineData: { mimeType, data } });
    } else {
      return null;
    }
  }
  return clean;
}

function sanitizeGenerationConfig(config) {
  const source = config && typeof config === 'object' ? config : {};
  const temperature = Number(source.temperature);
  const maxOutputTokens = Number(source.maxOutputTokens);
  return {
    temperature: Number.isFinite(temperature) ? Math.min(Math.max(temperature, 0), 1) : 0.7,
    maxOutputTokens: Number.isFinite(maxOutputTokens)
      ? Math.min(Math.max(Math.floor(maxOutputTokens), 1), MAX_OUTPUT_TOKENS)
      : MAX_OUTPUT_TOKENS,
  };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'POST only' });
  }
  if (!isSameSite(req)) {
    return res.status(403).json({ error: 'cross-site requests are not allowed' });
  }

  const forwarded = String(req.headers['x-forwarded-for'] || '');
  const ip = forwarded.split(',')[0].trim() || 'unknown';
  if (isRateLimited(ip)) {
    return res.status(429).json({ error: 'too many requests' });
  }

  const key = process.env.GEMINI_API_KEY;
  if (!key) {
    return res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server' });
  }

  let body = req.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      return res.status(400).json({ error: 'invalid JSON body' });
    }
  }

  const parts = sanitizeParts(body && body.parts);
  if (!parts) {
    return res.status(400).json({ error: 'invalid parts' });
  }

  const configuredModel = process.env.GEMINI_MODEL;
  const model = configuredModel && MODEL_PATTERN.test(configuredModel) ? configuredModel : DEFAULT_MODEL;

  try {
    const upstream = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: sanitizeGenerationConfig(body.generationConfig),
        }),
      }
    );

    if (!upstream.ok) {
      // 상위 오류 본문에는 프로젝트 정보가 섞일 수 있어 그대로 내보내지 않습니다.
      console.error('Gemini upstream error:', upstream.status, await upstream.text());
      return res.status(502).json({ error: 'Gemini upstream request failed', upstreamStatus: upstream.status });
    }

    const data = await upstream.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    return res.status(200).json({ text });
  } catch (error) {
    console.error('Gemini proxy failed:', error);
    return res.status(502).json({ error: 'Gemini upstream request failed' });
  }
}
