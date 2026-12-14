import { open } from 'node:fs/promises';
import { AppError } from './AppError.js';

/**
 * Magic-byte content sniffing for uploads. The client-declared MIME type is
 * attacker-controlled, so the actual file signature decides what is stored.
 * SVG/HTML polyglots fail closed (they match none of the binary signatures).
 */

export type DetectedImage = 'jpeg' | 'png' | 'webp' | 'heic';
export type DetectedVideo = 'webm' | 'mp4';

export function detectImageType(buffer: Buffer): DetectedImage | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'jpeg';
  }
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47 &&
    buffer[4] === 0x0d && buffer[5] === 0x0a && buffer[6] === 0x1a && buffer[7] === 0x0a
  ) {
    return 'png';
  }
  if (
    buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'webp';
  }
  // HEIC/HEIF (iPhone photos): ISO-BMFF with an HEIF major brand.
  if (buffer.length >= 12 && buffer.toString('ascii', 4, 8) === 'ftyp') {
    const brand = buffer.toString('ascii', 8, 12);
    if (['heic', 'heix', 'heim', 'heis', 'mif1', 'mif2', 'msf1'].includes(brand)) {
      return 'heic';
    }
  }
  return null;
}

export function detectVideoType(buffer: Buffer): DetectedVideo | null {
  // WebM/Matroska EBML header.
  if (
    buffer.length >= 4 &&
    buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3
  ) {
    return 'webm';
  }
  // ISO BMFF (MP4/MOV): box size + 'ftyp' + major brand.
  if (buffer.length >= 12 && buffer.toString('ascii', 4, 8) === 'ftyp') {
    return 'mp4';
  }
  return null;
}

export function detectPdf(buffer: Buffer): boolean {
  return buffer.length >= 5 && buffer.toString('ascii', 0, 5) === '%PDF-';
}

export function assertImageBuffer(buffer: Buffer, message: string): DetectedImage {
  const detected = detectImageType(buffer);
  if (!detected) throw AppError.validation(message);
  return detected;
}

export function assertVideoBuffer(buffer: Buffer, message: string): DetectedVideo {
  const detected = detectVideoType(buffer);
  if (!detected) throw AppError.validation(message);
  return detected;
}

/** Reads just the header bytes of a temp upload file for sniffing. */
export async function readFileHead(filePath: string, bytes = 64): Promise<Buffer> {
  const handle = await open(filePath, 'r');
  try {
    const buffer = Buffer.alloc(bytes);
    const { bytesRead } = await handle.read(buffer, 0, bytes, 0);
    return buffer.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}

export async function assertVideoFile(filePath: string, message: string): Promise<DetectedVideo> {
  const head = await readFileHead(filePath);
  return assertVideoBuffer(head, message);
}
