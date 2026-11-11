/**
 * A structurally valid JPEG for tests: markers and segment lengths are real,
 * the "scan" is filler bytes. Enough for parsing; not meant to be displayed.
 */
export function fakeJpeg(opts: { width?: number; height?: number; exif?: boolean; comment?: boolean; icc?: boolean } = {}): Buffer {
  const seg = (marker: number, payload: Buffer) => {
    const head = Buffer.alloc(4);
    head[0] = 0xff;
    head[1] = marker;
    head.writeUInt16BE(payload.length + 2, 2);
    return Buffer.concat([head, payload]);
  };
  const sof = Buffer.alloc(15);
  sof[0] = 8;
  sof.writeUInt16BE(opts.height ?? 384, 1);
  sof.writeUInt16BE(opts.width ?? 512, 3);
  sof[5] = 3;
  const parts = [
    Buffer.from([0xff, 0xd8]),
    seg(0xe0, Buffer.from('JFIF\0\x01\x01\0\0\x01\0\x01\0\0', 'binary')),
    opts.exif ? seg(0xe1, Buffer.from('Exif\0\0MM\0*GPSLatitude 41.15 N GPSLongitude 8.61 W', 'binary')) : Buffer.alloc(0),
    opts.icc ? seg(0xe2, Buffer.from('ICC_PROFILE\0\x01\x01fakeprofile', 'binary')) : Buffer.alloc(0),
    opts.comment ? seg(0xfe, Buffer.from('a secret note')) : Buffer.alloc(0),
    seg(0xdb, Buffer.alloc(65, 1)),
    seg(0xc0, sof),
    seg(0xda, Buffer.from([1, 1, 0, 0, 0x3f, 0])),
    Buffer.from([0x12, 0x34, 0x56, 0x78, 0xff, 0x00, 0x9a, 0xbc]),
    Buffer.from([0xff, 0xd9]),
  ];
  return Buffer.concat(parts);
}
