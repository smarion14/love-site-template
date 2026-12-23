import { crc32 } from 'node:zlib';

// Phone photos carry hidden data, often the GPS position where they were taken.
// stripMetadata(buffer, ext) returns the same picture without it. Pixels are not re-encoded.
// A photo's rotation is kept, because browsers need it to show the picture upright.
// It returns null when the file is damaged. GIFs pass through: cameras don't make them.
export function stripMetadata(buf, ext) {
  try {
    if (ext === 'jpg') return jpeg(buf);
    if (ext === 'png') return png(buf);
    if (ext === 'webp') return webp(buf);
    return buf;
  } catch {
    return null; // a length field pointed outside the file
  }
}

function slice(buf, from, to) {
  if (to < from || to > buf.length) throw new RangeError('truncated image');
  return buf.subarray(from, to);
}

// the EXIF rotation tag, 1 (upright) when there is none
function orientation(exif) {
  try {
    const t = exif.toString('latin1', 0, 4) === 'Exif' ? exif.subarray(6) : exif;
    const le = t.toString('latin1', 0, 2) === 'II';
    const u16 = (o) => (le ? t.readUInt16LE(o) : t.readUInt16BE(o));
    const ifd = le ? t.readUInt32LE(4) : t.readUInt32BE(4);
    for (let i = 0; i < u16(ifd); i++) {
      const e = ifd + 2 + i * 12;
      if (u16(e) === 0x112) return u16(e + 8);
    }
  } catch { /* unreadable EXIF: treat as upright */ }
  return 1;
}

const isTurned = (value) => value >= 2 && value <= 8;

// a minimal EXIF block that holds the rotation and nothing else
function rotationExif(value) {
  const b = Buffer.alloc(26);
  b.write('MM\0*', 0, 'latin1');
  b.writeUInt32BE(8, 4);
  b.writeUInt16BE(1, 8);
  b.writeUInt16BE(0x112, 10);
  b.writeUInt16BE(3, 12);
  b.writeUInt32BE(1, 14);
  b.writeUInt16BE(value, 18);
  return b;
}

function jpeg(buf) {
  const kept = [];
  let rotate = 1;
  let i = 2;
  for (;;) {
    // skip fill and stray bytes between segments, as browsers do
    while (i < buf.length - 1 && !(buf[i] === 0xff && buf[i + 1] !== 0xff && buf[i + 1] !== 0)) i += 1;
    if (i >= buf.length - 1) throw new RangeError('marker expected');
    const marker = buf[i + 1];
    // stop at the end marker: some phones append a second picture or a video, with its own metadata
    if (marker === 0xd9) break;
    const end = i + 2 + buf.readUInt16BE(i + 2);
    const segment = slice(buf, i, end);
    const body = segment.subarray(4);
    const isExif = marker === 0xe1 && body.toString('latin1', 0, 6) === 'Exif\0\0';
    if (isExif && rotate === 1) rotate = orientation(body);
    const isIcc = marker === 0xe2 && body.toString('latin1', 0, 11) === 'ICC_PROFILE';
    // keep JFIF (e0), the colour profile and Adobe's colour flag (ee); drop other app data and comments (fe)
    const isApp = marker >= 0xe0 && marker <= 0xef;
    if ((!isApp && marker !== 0xfe) || marker === 0xe0 || marker === 0xee || isIcc) kept.push(segment);
    i = end;
    if (marker === 0xda) {
      // compressed picture data runs until the next real marker
      const from = i;
      while (!(buf[i] === 0xff && buf[i + 1] !== 0 && buf[i + 1] !== 0xff && !(buf[i + 1] >= 0xd0 && buf[i + 1] <= 0xd7))) {
        i += 1;
        if (i >= buf.length - 1) { i = buf.length; break; } // cut-off photo: browsers still show it
      }
      kept.push(slice(buf, from, i));
      if (i === buf.length) break;
    }
  }
  // 0xffe1, then the length: 2 for itself + 6 for the "Exif" label + 26
  const turned = isTurned(rotate) ? [Buffer.from([0xff, 0xe1, 0, 34]), Buffer.from('Exif\0\0', 'latin1'), rotationExif(rotate)] : [];
  // JFIF must come first when present
  const jfif = kept[0]?.[1] === 0xe0 ? [kept.shift()] : [];
  return Buffer.concat([buf.subarray(0, 2), ...jfif, ...turned, ...kept, Buffer.from([0xff, 0xd9])]);
}

const PNG_DROP = new Set(['eXIf', 'tEXt', 'zTXt', 'iTXt', 'tIME']);
function png(buf) {
  const kept = [buf.subarray(0, 8)];
  let i = 8;
  for (;;) {
    const chunk = slice(buf, i, i + 12 + buf.readUInt32BE(i));
    const type = chunk.toString('latin1', 4, 8);
    if (!PNG_DROP.has(type)) kept.push(chunk);
    const rotate = type === 'eXIf' ? orientation(chunk.subarray(8, -4)) : 1;
    if (isTurned(rotate)) {
      const c = Buffer.alloc(12 + 26);
      c.writeUInt32BE(26, 0);
      c.write('eXIf', 4, 'latin1');
      rotationExif(rotate).copy(c, 8);
      c.writeUInt32BE(crc32(c.subarray(4, -4)), 34);
      kept.push(c);
    }
    if (type === 'IEND') return Buffer.concat(kept);
    i += chunk.length;
  }
}

function webp(buf) {
  const kept = [];
  const stop = slice(buf, 0, 8 + buf.readUInt32LE(4)).length;
  let info = null;
  let rotate = 1;
  for (let i = 12; i < stop;) {
    const size = buf.readUInt32LE(i + 4);
    const type = buf.toString('latin1', i, i + 4);
    // chunks are padded to an even length; some encoders forget it on the last one
    const end = i + 8 + size === stop ? stop : i + 8 + size + (size % 2);
    if (type !== 'EXIF' && type !== 'XMP ') {
      const chunk = Buffer.from(slice(buf, i, end));
      if (type === 'VP8X') { chunk[8] &= ~0x0c; info = chunk; } // the "has EXIF" and "has XMP" flags
      kept.push(chunk);
    } else if (type === 'EXIF') {
      rotate = orientation(buf.subarray(i + 8, i + 8 + size));
    }
    i = end;
  }
  if (info && isTurned(rotate)) {
    info[8] |= 0x08;
    const h = Buffer.from('EXIF\0\0\0\0', 'latin1');
    h.writeUInt32LE(26, 4);
    kept.push(h, rotationExif(rotate));
  }
  const head = Buffer.from(buf.subarray(0, 12));
  head.writeUInt32LE(4 + kept.reduce((n, c) => n + c.length, 0), 4);
  return Buffer.concat([head, ...kept]);
}
