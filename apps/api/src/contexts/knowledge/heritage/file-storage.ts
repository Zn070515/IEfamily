import { createHash, randomUUID } from 'node:crypto';
import { mkdir, rename, stat, statfs, unlink, writeFile } from 'node:fs/promises';
import { createConnection } from 'node:net';
import { join } from 'node:path';
import { BadRequestException, HttpException } from '@nestjs/common';
import { config } from '../../../platform/config';

/**
 * Local file storage for project assets. Files are private by default: the
 * only read path is GET /files/:id, which re-checks project access.
 *
 * Defence layers in this module: extension allowlist plus magic-byte proof,
 * sanitised names, atomic temp-file writes, private permissions, free-space
 * floor, optional ClamAV streaming scan and opaque UUID storage keys.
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

type Family = 'png' | 'jpeg' | 'gif' | 'webp' | 'pdf' | 'zip' | 'cfb' | 'text';
const EXT_FAMILY: Record<string, Family> = {
  png: 'png',
  jpg: 'jpeg',
  jpeg: 'jpeg',
  gif: 'gif',
  webp: 'webp',
  pdf: 'pdf',
  doc: 'cfb',
  xls: 'cfb',
  ppt: 'cfb',
  docx: 'zip',
  xlsx: 'zip',
  pptx: 'zip',
  zip: 'zip',
  txt: 'text',
  md: 'text',
};

const STORAGE_KEY = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(\.[a-z0-9]{1,10})?$/;
const utf8 = new TextDecoder('utf-8', { fatal: true });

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

/** Keeps a display name only: no paths, control characters or huge tails. */
export function sanitizeFileName(raw: string): string {
  const cleaned = raw
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[\\/]+/g, '_')
    .replace(/\s+/g, ' ')
    .trim();
  const name = cleaned || 'file';
  if (name.length <= 120) return name;
  const dot = name.lastIndexOf('.');
  const ext = dot > 0 && name.length - dot <= 10 ? name.slice(dot) : '';
  return name.slice(0, 120 - ext.length) + ext;
}

export function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.');
  if (dot < 0) return '';
  return name.slice(dot + 1).toLowerCase().slice(0, 10);
}

export function allowedMime(name: string): string | null {
  return EXT_MIME[extensionOf(name)] || null;
}

function startsWith(buffer: Buffer, bytes: number[], offset = 0): boolean {
  if (buffer.length < offset + bytes.length) return false;
  return bytes.every((b, i) => buffer[offset + i] === b);
}

/**
 * Content must match the claimed extension. This blocks renamed scripts,
 * HTML and other payloads that the extension allowlist alone would let in.
 */
export function verifyContent(name: string, buffer: Buffer): void {
  const family = EXT_FAMILY[extensionOf(name)];
  if (!family) throw new BadRequestException('unsupported file type');
  if (buffer.length === 0) throw new BadRequestException('file is empty');

  let ok = false;
  switch (family) {
    case 'png':
      ok = startsWith(buffer, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      break;
    case 'jpeg':
      ok = startsWith(buffer, [0xff, 0xd8, 0xff]);
      break;
    case 'gif':
      ok =
        buffer.subarray(0, 6).toString('ascii') === 'GIF87a' ||
        buffer.subarray(0, 6).toString('ascii') === 'GIF89a';
      break;
    case 'webp':
      ok =
        buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
        buffer.subarray(8, 12).toString('ascii') === 'WEBP';
      break;
    case 'pdf':
      ok = buffer.subarray(0, 1024).toString('latin1').includes('%PDF-');
      break;
    case 'zip':
      ok =
        buffer.length >= 4 &&
        buffer[0] === 0x50 &&
        buffer[1] === 0x4b &&
        [0x03, 0x05, 0x07].includes(buffer[2]) &&
        [0x04, 0x06, 0x08].includes(buffer[3]);
      break;
    case 'cfb':
      ok = startsWith(buffer, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
      break;
    case 'text': {
      if (buffer.includes(0)) break;
      let text: string;
      try {
        text = utf8.decode(buffer);
      } catch {
        break;
      }
      ok = !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(text);
      break;
    }
  }
  if (!ok) throw new BadRequestException('file content does not match its extension');
}

function clamScan(buffer: Buffer): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const socket = createConnection({ host: config.clamavHost, port: config.clamavPort });
    const chunks: Buffer[] = [];
    let settled = false;
    const finish = (err: Error | null, infected?: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.destroy();
      if (err) reject(err);
      else resolve(Boolean(infected));
    };
    const timer = setTimeout(() => finish(new Error('scan timeout')), 20_000);

    socket.on('connect', () => {
      socket.write('zINSTREAM\0');
      const chunkSize = 64 * 1024;
      for (let i = 0; i < buffer.length; i += chunkSize) {
        const part = buffer.subarray(i, i + chunkSize);
        const len = Buffer.alloc(4);
        len.writeUInt32BE(part.length);
        socket.write(len);
        socket.write(part);
      }
      socket.write(Buffer.from([0, 0, 0, 0]));
    });
    socket.on('data', (d) => chunks.push(d));
    socket.on('end', () => {
      const reply = Buffer.concat(chunks).toString('utf8');
      if (reply.includes('FOUND')) finish(null, true);
      else if (reply.includes('OK')) finish(null, false);
      else finish(new Error(`unexpected scan reply: ${reply.slice(0, 60)}`));
    });
    socket.on('error', (err) => finish(err));
  });
}

export async function scanBuffer(buffer: Buffer): Promise<void> {
  if (!config.clamavHost) return;
  let infected = false;
  try {
    infected = await clamScan(buffer);
  } catch (err) {
    if (config.clamavRequired) {
      throw new HttpException('file scan is unavailable', 503);
    }
    return;
  }
  if (infected) throw new BadRequestException('file failed malware scan');
}

export async function storeUpload(file: UploadFile) {
  const dir = config.uploadDir;
  await mkdir(dir, { recursive: true, mode: 0o700 });

  const fsStat = await statfs(dir);
  const free = Number(fsStat.bavail) * Number(fsStat.bsize);
  if (free < config.minFreeBytes + file.size) {
    throw new HttpException('insufficient storage', 507);
  }

  const ext = extensionOf(file.originalname);
  const key = ext ? `${randomUUID()}.${ext}` : randomUUID();
  const target = join(dir, key);
  const temp = join(dir, `.tmp-${randomUUID()}`);
  await writeFile(temp, file.buffer, { mode: 0o600, flag: 'wx' });
  try {
    await rename(temp, target);
  } catch (err) {
    await unlink(temp).catch(() => {});
    throw err;
  }
  return {
    key,
    sha256: createHash('sha256').update(file.buffer).digest('hex'),
  };
}

export function uploadPath(key: string): string {
  if (!STORAGE_KEY.test(key)) throw new Error('invalid storage key');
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
  if (!STORAGE_KEY.test(key)) return;
  try {
    await unlink(uploadPath(key));
  } catch {
    // best effort: the DB row is the source of truth for versions
  }
}
