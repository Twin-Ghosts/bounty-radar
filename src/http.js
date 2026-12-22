export class HttpError extends Error {
  constructor(url, status, statusText) {
    super(`GET ${url} failed with ${status} ${statusText}`.trim());
    this.name = 'HttpError';
    this.url = url;
    this.status = status;
  }
}

export async function fetchJson(url, options = {}) {
  const {
    fetchImpl = fetch,
    headers = {},
    timeoutMs = 20000,
    retries = 1,
    method,
    body,
  } = options;

  let lastError;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetchImpl(url, {
        ...(method ? { method } : {}),
        ...(body !== undefined ? { body } : {}),
        headers: { accept: 'application/json', 'user-agent': 'bounty-radar', ...headers },
        signal: controller.signal,
      });
      if (!res.ok) {
        const err = new HttpError(url, res.status, res.statusText);
        if (res.status >= 500 && attempt < retries) {
          lastError = err;
          continue;
        }
        throw err;
      }
      return await res.json();
    } catch (err) {
      lastError = err;
      if (err?.name === 'AbortError') {
        lastError = new Error(`GET ${url} timed out after ${timeoutMs}ms`);
      }
      if (attempt >= retries || (err instanceof HttpError && err.status < 500)) throw lastError;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError;
}
