import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';

/** Largest accepted photo after decoding. The app sends ~512px JPEGs of 40–120 KB. */
export const MAX_PHOTO_BYTES = 700 * 1024;
const MIN_SIDE = 64;
const MAX_SIDE = 2048;

/** Where a photo is served, relative to the API root (`…/api/v1`). */
export function photoPath(photoId: string | null | undefined): string | null {
  return photoId ? `/photos/${photoId}` : null;
}

/** Where an organisation (club) photo is served, relative to the API root. */
export function organisationPhotoPath(photoId: string | null | undefined): string | null {
  return photoId ? `/organisation-photos/${photoId}` : null;
}

/** Where a guild photo is served, relative to the API root. */
export function guildPhotoPath(photoId: string | null | undefined): string | null {
  return photoId ? `/guild-photos/${photoId}` : null;
}

export interface CleanJpeg {
  bytes: Buffer;
  width: number;
  height: number;
}

const invalid = () => new BadRequestException('That file is not a JPEG photo the app can use.');

/**
 * Validates a JPEG and returns a copy without metadata.
 *
 * Photos straight from a phone camera carry EXIF, often with the GPS position
 * where they were taken. Other athletes can see profile photos, so APP1–APP15
 * segments (EXIF, XMP, Photoshop/IPTC…) and comments are removed. APP0 (JFIF)
 * and APP2 (ICC colour profile) are kept, because dropping them changes how the
 * picture looks. Image data is copied untouched; nothing is re-encoded.
 */
export function cleanJpeg(input: Buffer): CleanJpeg {
  if (input.length < 4 || input[0] !== 0xff || input[1] !== 0xd8) throw invalid();
  const out: Buffer[] = [input.subarray(0, 2)];
  let width = 0;
  let height = 0;
  let i = 2;
  while (i < input.length) {
    if (input[i] !== 0xff) throw invalid();
    // Markers may be preceded by any number of 0xFF fill bytes.
    let m = i + 1;
    while (m < input.length && input[m] === 0xff) m++;
    if (m >= input.length) throw invalid();
    const marker = input[m]!;
    const start = m - 1;

    if (marker === 0xda) {
      // Start of scan: the compressed image follows, up to the end of the file.
      if (!width || !height) throw invalid();
      out.push(input.subarray(start));
      return { bytes: Buffer.concat(out), width, height };
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      out.push(input.subarray(start, m + 1));
      i = m + 1;
      continue;
    }
    if (marker === 0xd9 || m + 2 >= input.length) throw invalid();
    const length = input.readUInt16BE(m + 1);
    const end = m + 1 + length;
    if (length < 2 || end > input.length) throw invalid();

    const isSof = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isSof) {
      if (length < 7) throw invalid();
      height = input.readUInt16BE(m + 4);
      width = input.readUInt16BE(m + 6);
      if (Math.min(width, height) < MIN_SIDE || Math.max(width, height) > MAX_SIDE) {
        throw new BadRequestException(`Photos must be between ${MIN_SIDE} and ${MAX_SIDE} pixels on each side.`);
      }
    }
    const metadata = (marker >= 0xe1 && marker <= 0xef && marker !== 0xe2) || marker === 0xfe;
    if (!metadata) out.push(input.subarray(start, end));
    i = end;
  }
  throw invalid();
}

/** Body of a photo upload (profile or guild). */
export const photoUploadSchema = z.object({
  mimeType: z.literal('image/jpeg', { error: 'Send the photo as a JPEG.' }),
  /** Base64 of the JPEG bytes, without a `data:` prefix. */
  data: z.string().min(1).max(Math.ceil((MAX_PHOTO_BYTES * 4) / 3) + 4),
});

/** Decodes an uploaded base64 JPEG and strips its metadata. Throws a 400 for anything unusable. */
export function decodePhoto(data: string) {
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(data)) throw new BadRequestException('The photo data is not valid base64.');
  const raw = Buffer.from(data, 'base64');
  if (raw.length > MAX_PHOTO_BYTES) throw new BadRequestException('That photo is too large. Choose a smaller one.');
  return cleanJpeg(raw);
}
