// Thin client for the Vaani endpoints.

export async function post(name, body, { audio = false } = {}) {
  let response;
  try {
    response = await fetch(`/api/vaani-${name}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error('Could not reach the server. Check your connection.');
  }
  if (!response.ok) {
    const { error } = await response.json().catch(() => ({}));
    throw new Error(error || `Request failed (${response.status}).`);
  }
  return audio ? response.blob() : response.json();
}

/** Which provider keys the server already has, e.g. { deepseek: true, bodhan: false }. */
export async function serverKeys() {
  try {
    const response = await fetch('/api/vaani-config');
    return response.ok ? await response.json() : {};
  } catch {
    return {};
  }
}
