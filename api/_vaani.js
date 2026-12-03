// Shared helpers for the Vaani endpoints. Files starting with "_" in /api are
// helpers, not endpoints. Each endpoint is a Vercel-style (req, res) handler, so
// the same code runs on Vercel and in the local server (server.mjs).

export const LANGUAGES = ['te', 'en'];
const KEY_FORMAT = /^[!-~]{1,512}$/;
const PROVIDER_ERRORS = {
  401: 'rejected the API key. Check it under API keys.',
  402: 'requires API credits.',
  403: 'denied access. Check your key permissions.',
  429: 'reached a limit. Check billing or try again shortly.',
};

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** The key typed in the page wins; otherwise fall back to a server environment variable. */
export function credential(value, envName, label) {
  const key = (typeof value === 'string' ? value.trim() : '') || process.env[envName] || '';
  if (!key) throw new ApiError(400, `Add a ${label} API key under API keys.`);
  if (!KEY_FORMAT.test(key)) throw new ApiError(400, `Check the ${label} API key format.`);
  return key;
}

/** POST to an AI provider and turn its failures into friendly messages. */
export async function callProvider(name, url, key, body) {
  const headers = { Authorization: `Bearer ${key}` };
  if (typeof body === 'string') headers['Content-Type'] = 'application/json';
  let response;
  try {
    response = await fetch(url, {
      method: 'POST', headers, body, redirect: 'error', signal: AbortSignal.timeout(45_000),
    });
  } catch {
    throw new ApiError(502, `${name} could not be reached. Try again.`);
  }
  if (response.ok) return response;
  await response.body?.cancel();
  throw new ApiError(502, `${name} ${PROVIDER_ERRORS[response.status] ?? `returned an error (${response.status}).`}`);
}

function checkOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return;
  let host;
  try { host = new URL(origin).host; } catch { host = ''; }
  if (host !== req.headers.host) throw new ApiError(403, 'Open Vaani from its own address.');
}

/**
 * Wraps an endpoint: checks method, origin and JSON body, then runs `fn(data)`.
 * `fn` returns an object (sent as JSON) or `{ audio: Buffer }` (sent as WAV).
 */
export function endpoint(fn, { method = 'POST' } = {}) {
  return async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    try {
      if (req.method !== method) {
        res.setHeader('Allow', method);
        throw new ApiError(405, `Use ${method}.`);
      }
      let data = {};
      if (method === 'POST') {
        checkOrigin(req);
        if (!String(req.headers['content-type'] || '').startsWith('application/json')) throw new ApiError(415, 'Expected JSON.');
        data = req.body;
        if (!data || typeof data !== 'object') throw new ApiError(400, 'Invalid JSON.');
        if (!LANGUAGES.includes(data.language)) throw new ApiError(400, 'Choose Telugu or English.');
      }
      const result = await fn(data);
      if (Buffer.isBuffer(result?.audio)) {
        res.setHeader('Content-Type', 'audio/wav');
        return res.status(200).send(result.audio);
      }
      return res.status(200).json(result);
    } catch (error) {
      if (!(error instanceof ApiError)) console.error(error);
      return res.status(error.status || 500).json({
        error: error instanceof ApiError ? error.message : 'Unexpected error. Try again.',
      });
    }
  };
}
