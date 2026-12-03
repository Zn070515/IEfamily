import { createHash, randomUUID } from 'node:crypto';
import { mkdir, stat, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { config } from '../../../platform/config';

/**
 * Local file storage for project assets. Files are private by default: the
 * only read path is GET /files/:id, which re-checks project access.
 */
const EXT_MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  zip: 'application/zip',
  txt: 'text/plain',
  md: 'text/markdown',
};

export type UploadFile = {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
};

/** multipart filenames arrive latin1-decoded from busboy; restore UTF-8 names. */
export function decodeFileName(name: string): string {
  if (!/[\u0080-ÿ]/.test(name)) return name;
  const decoded = Buffer.from(name, 'latin1').toString('utf8');
  return decoded.includes('�') ? name : decoded;
}

export function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot >= 0 ? name.slice(dot + 1).toLowerCase() : '';
}

export function allowedMime(name: string): string | null {
  return EXT_MIME[extensionOf(name)] || null;
}

export async function storeUpload(file: UploadFile) {
  const ext = extensionOf(file.originalname);
  // Storage keys stay ASCII; the original name is persisted separately.
  const key = ext ? `${randomUUID()}.${ext}` : randomUUID();
  await mkdir(config.uploadDir, { recursive: true });
  await writeFile(join(config.uploadDir, key), file.buffer, { mode: 0o600 });
  return {
    key,
    sha256: createHash('sha256').update(file.buffer).digest('hex'),
  };
}

export function uploadPath(key: string): string {
  return join(config.uploadDir, key);
}

export async function existsOnDisk(key: string): Promise<boolean> {
  try {
    await stat(uploadPath(key));
    return true;
  } catch {
    return false;
  }
}

export async function removeUpload(key: string) {
  try {
    await unlink(uploadPath(key));
  } catch {
    // best effort: the DB row is the source of truth for versions
  }
}
