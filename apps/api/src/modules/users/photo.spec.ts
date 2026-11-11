import { cleanJpeg, photoPath } from './photo.js';
import { fakeJpeg } from '../../../test/fixtures/jpeg.js';

describe('profile photos', () => {
  it('strips EXIF, XMP and comments but keeps JFIF, the colour profile and the image data', () => {
    const input = fakeJpeg({ exif: true, comment: true, icc: true });
    expect(input.includes(Buffer.from('GPSLatitude'))).toBe(true);
    const { bytes, width, height } = cleanJpeg(input);
    expect({ width, height }).toEqual({ width: 512, height: 384 });
    expect(bytes.includes(Buffer.from('GPSLatitude'))).toBe(false);
    expect(bytes.includes(Buffer.from('a secret note'))).toBe(false);
    expect(bytes.includes(Buffer.from('JFIF'))).toBe(true);
    expect(bytes.includes(Buffer.from('ICC_PROFILE'))).toBe(true);
    expect(bytes.subarray(-6).equals(input.subarray(-6))).toBe(true);
  });

  it('rejects files that are not JPEGs, are truncated, or have absurd dimensions', () => {
    expect(() => cleanJpeg(Buffer.from('\x89PNG\r\n\x1a\n0000', 'binary'))).toThrow(/not a JPEG/);
    expect(() => cleanJpeg(fakeJpeg().subarray(0, 30))).toThrow(/not a JPEG/);
    expect(() => cleanJpeg(fakeJpeg({ width: 10, height: 10 }))).toThrow(/between 64 and 2048/);
    expect(() => cleanJpeg(fakeJpeg({ width: 5000, height: 300 }))).toThrow(/between 64 and 2048/);
  });

  it('serves photos under an id-based path', () => {
    expect(photoPath(null)).toBeNull();
    expect(photoPath('abc')).toBe('/photos/abc');
  });
});
