// Nourish scan worker: POST /scan with meal photos, get back Claude's analysis.
// The Claude API key is a Cloudflare secret (env.ANTHROPIC_API_KEY); the app
// never sees it.
import Anthropic from '@anthropic-ai/sdk';
import { SCAN_SCHEMA, readContext, scanPrompt } from './prompt.js';

const MAX_PHOTOS = 3;
const MAX_PHOTO_BYTES = 1_500_000;      // the app sends ~1280 px JPEGs, usually 150-400 KB
const MAX_BODY_BYTES = 7_000_000;
const MEDIA = { '/9j/': 'image/jpeg', iVBOR: 'image/png', UklGR: 'image/webp' };

function cors(req, env) {
  const origin = req.headers.get('Origin') || '';
  const allowed = String(env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
  if (!allowed.includes(origin)) return null;
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}
const json = (body, status, headers) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });
const oops = (status, code, message, headers) => json({ ok: false, code, message }, status, headers);

function readPhotos(list) {
  if (!Array.isArray(list) || !list.length) return { error: 'Send at least one photo.' };
  if (list.length > MAX_PHOTOS) return { error: `Up to ${MAX_PHOTOS} photos per meal.` };
  const out = [];
  for (const b64 of list) {
    if (typeof b64 !== 'string' || !/^[A-Za-z0-9+/]+=*$/.test(b64)) return { error: 'A photo was not readable.' };
    if (b64.length * 0.75 > MAX_PHOTO_BYTES) return { error: 'A photo is too large. Retake it and try again.' };
    const media = Object.entries(MEDIA).find(([p]) => b64.startsWith(p));
    if (!media) return { error: 'Photos must be JPEG, PNG or WebP.' };
    out.push({ type: 'image', source: { type: 'base64', media_type: media[1], data: b64 } });
  }
  return { images: out };
}

async function askClaude(env, images, prompt, signal) {
  const client = new Anthropic({
    apiKey: env.ANTHROPIC_API_KEY,
    baseURL: env.ANTHROPIC_BASE_URL || undefined,   // only set when testing locally
    maxRetries: 2,
    timeout: 110_000,
  });
  const req = {
    model: env.MODEL || 'claude-opus-5-5',
    max_tokens: 16000,
    messages: [{ role: 'user', content: [...images, { type: 'text', text: prompt }] }],
    // high effort: Claude looks harder at portion sizes; worth it for accuracy
    output_config: { effort: 'high', format: { type: 'json_schema', schema: SCAN_SCHEMA } },
  };
  // If Claude's safety check wrongly declines a food photo, retry on another model.
  try {
    return await client.beta.messages.create(
      { ...req, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }, { signal });
  } catch (e) {
    if (e instanceof Anthropic.BadRequestError) return client.messages.create(req, { signal });
    throw e;
  }
}

function explain(e) {
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError)
    return [502, 'server_key', 'The scanner is not set up correctly. The owner needs to check the API key.'];
  if (e instanceof Anthropic.RateLimitError)
    return [503, 'busy', 'The scanner is busy right now. Please try again in a minute.'];
  if (e instanceof Anthropic.BadRequestError)
    return [400, 'bad_photo', 'Claude could not process this photo. Try another photo.'];
  if (e instanceof Anthropic.APIConnectionTimeoutError)
    return [504, 'timeout', 'The analysis took too long. Please try again.'];
  if (e instanceof Anthropic.APIConnectionError || e instanceof Anthropic.APIError)
    return [503, 'busy', 'Claude is busy right now. Please try again in a moment.'];
  return [500, 'error', 'Something went wrong while analysing. Please try again.'];
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const h = cors(req, env);
    if (req.method === 'GET' && url.pathname === '/') return json({ ok: true, service: 'nourish-scan' }, 200, h || {});
    if (url.pathname !== '/scan') return oops(404, 'not_found', 'Not found.', h || {});
    if (!h) return oops(403, 'origin', 'This app is not allowed to use the scanner.', {});
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
    if (req.method !== 'POST') return oops(405, 'method', 'Use POST.', h);
    if (!env.ANTHROPIC_API_KEY) return oops(503, 'server_key', 'The scanner is not set up yet (no API key on the server).', h);

    if (env.SCAN_LIMIT) {
      const ip = req.headers.get('CF-Connecting-IP') || 'unknown';
      const { success } = await env.SCAN_LIMIT.limit({ key: ip });
      if (!success) return oops(429, 'rate_limited', 'Too many scans just now. Wait a minute and try again.', h);
    }

    if (Number(req.headers.get('Content-Length') || 0) > MAX_BODY_BYTES) return oops(413, 'too_big', 'Those photos are too large.', h);
    let body;
    try { body = await req.json(); } catch { return oops(400, 'bad_request', 'The request was not readable.', h); }
    const { images, error } = readPhotos(body && body.photos);
    if (error) return oops(400, 'bad_photo', error, h);
    const prompt = scanPrompt(readContext(body.context, images.length));

    let r;
    try { r = await askClaude(env, images, prompt, req.signal); }
    catch (e) {
      const [status, code, message] = explain(e);
      console.error('scan failed', e && e.status, e && e.message);
      return oops(status, code, message, h);
    }
    if (r.stop_reason === 'refusal') return oops(422, 'refused', 'Claude declined to analyse this photo.', h);
    if (r.stop_reason === 'max_tokens') return oops(502, 'cut_short', 'The answer was cut short. Please try again.', h);
    const text = r.content.filter(b => b.type === 'text').map(b => b.text).join('');
    let result;
    try { result = JSON.parse(text); } catch { return oops(502, 'invalid_json', 'The answer came back incomplete. Please try again.', h); }
    return json({ ok: true, model: r.model, result }, 200, h);
  },
};
