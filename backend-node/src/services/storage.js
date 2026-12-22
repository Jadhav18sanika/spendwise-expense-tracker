import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { UnauthorizedError } from '../utils/errors.js';

export const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');

const MIME_TO_EXT = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'application/pdf': '.pdf',
};

export async function saveReceipt(userId, file) {
  const ext = MIME_TO_EXT[file.mimetype] || '.bin';
  const filename = `${crypto.randomUUID()}${ext}`;
  const relativeKey = `${userId}/${filename}`;
  const fullPath = resolveReceiptPath(relativeKey);

  await fs.mkdir(path.dirname(fullPath), { recursive: true });
  await fs.writeFile(fullPath, file.buffer);
  return relativeKey;
}

export async function deleteReceipt(receiptKey) {
  if (!receiptKey) return;
  try {
    const fullPath = resolveReceiptPath(receiptKey);
    await fs.unlink(fullPath);
  } catch {
    // Ignore missing files on cleanup
  }
}

export function resolveReceiptPath(receiptKey) {
  const normalized = path.normalize(receiptKey).replace(/^(\.\.(\/|\\|$))+/, '');
  const resolved = path.resolve(UPLOADS_DIR, normalized);
  if (!resolved.startsWith(UPLOADS_DIR)) {
    throw new Error('Invalid receipt key path');
  }
  return resolved;
}

export function createPresignedReceiptUrl(baseUrl, expenseId, receiptKey, expiresIn = '5m') {
  const sig = jwt.sign(
    { expenseId, receiptKey, purpose: 'receipt' },
    config.JWT_SECRET,
    { expiresIn }
  );
  return `${baseUrl}/api/v1/expenses/${expenseId}/receipt-file?sig=${encodeURIComponent(sig)}`;
}

export function verifyReceiptSignature(sig, expenseId) {
  try {
    const payload = jwt.verify(sig, config.JWT_SECRET);
    if (payload.purpose !== 'receipt' || payload.expenseId !== expenseId || !payload.receiptKey) {
      throw new UnauthorizedError('Invalid receipt link');
    }
    return payload.receiptKey;
  } catch {
    throw new UnauthorizedError('Expired or invalid receipt link');
  }
}
