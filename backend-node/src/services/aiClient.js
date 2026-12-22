import { config } from '../config.js';
import { AppError } from '../utils/errors.js';

export async function callAiService(path, body, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(`${config.AI_SERVICE_URL}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Internal-Key': config.INTERNAL_API_KEY,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      throw new AppError(data.detail || 'AI service returned an error', res.status >= 500 ? 502 : res.status);
    }

    return data;
  } catch (err) {
    if (err instanceof AppError) throw err;
    if (err.name === 'AbortError') {
      throw new AppError('AI service timed out, please try again', 504);
    }
    throw new AppError('AI service is currently unavailable', 503);
  } finally {
    clearTimeout(timer);
  }
}
