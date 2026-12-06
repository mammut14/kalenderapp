// Erzeugt die App-Icons (PNG) ohne externe Abhängigkeiten: node tools/make-icons.js
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const CRC = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc32 = buf => { let c = -1; for (const b of buf) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size, px) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    px.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

// Vierzackiger Stern (Polygon) in Einheitskoordinaten um (0,0)
function starPoly(r, inner) {
  const pts = [];
  for (let i = 0; i < 8; i++) {
    const a = -Math.PI / 2 + i * Math.PI / 4;
    const rr = i % 2 === 0 ? r : inner;
    pts.push([Math.cos(a) * rr, Math.sin(a) * rr]);
  }
  return pts;
}
function inPoly(x, y, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function draw(size) {
  const px = Buffer.alloc(size * size * 4);
  const big = starPoly(0.56, 0.13);
  const small = starPoly(0.13, 0.035).map(([x, y]) => [x + 0.42, y - 0.42]);
  const S = 4; // Supersampling für glatte Kanten
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let cov = 0;
    for (let sy = 0; sy < S; sy++) for (let sx = 0; sx < S; sx++) {
      const u = ((x + (sx + 0.5) / S) / size) * 2 - 1, v = ((y + (sy + 0.5) / S) / size) * 2 - 1;
      if (inPoly(u, v, big) || inPoly(u, v, small)) cov++;
    }
    const a = cov / (S * S);
    // Farben der App: dunkler Hintergrund (leichter Verlauf #1c1c20 -> #0a0a0b), Stern im Akzent-Gold #e8b85c
    const t = (x + y) / (2 * size);
    const bg = [Math.round(28 - t * 18), Math.round(28 - t * 18), Math.round(32 - t * 21)];
    const fg = [232, 184, 92];
    const i = (y * size + x) * 4;
    px[i] = Math.round(bg[0] * (1 - a) + fg[0] * a);
    px[i + 1] = Math.round(bg[1] * (1 - a) + fg[1] * a);
    px[i + 2] = Math.round(bg[2] * (1 - a) + fg[2] * a);
    px[i + 3] = 255;
  }
  return png(size, px);
}

const out = path.join(__dirname, '..', 'icons');
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'icon-192.png'), draw(192));
fs.writeFileSync(path.join(out, 'icon-512.png'), draw(512));
fs.writeFileSync(path.join(out, 'apple-touch-icon.png'), draw(180));
console.log('Icons geschrieben nach', out);
