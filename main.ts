// Corgi Astronaut Slurping Ramen in Zero Gravity
// Original flat-illustration renderer: Node stdlib only, hand-rolled PNG encoder,
// shapes rasterised at 2x and box-downsampled for anti-aliasing.
import { writeFileSync, mkdirSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { dirname, resolve } from "node:path";

const W = 1024, H = 1024, SS = 2;
const SW = W * SS, SH = H * SS;
const buf = new Float32Array(SW * SH * 3);

// ---------- raster core ----------
let clip = null; // {x,y,r} in output coords
function blend(x, y, c, a = 1) {
  if (x < 0 || y < 0 || x >= SW || y >= SH || a <= 0) return;
  if (clip) {
    const dx = x / SS - clip.x, dy = y / SS - clip.y;
    if (dx * dx + dy * dy > clip.r * clip.r) return;
  }
  const i = (y * SW + x) * 3;
  buf[i] += (c[0] - buf[i]) * a;
  buf[i + 1] += (c[1] - buf[i + 1]) * a;
  buf[i + 2] += (c[2] - buf[i + 2]) * a;
}
function each(x0, y0, x1, y1, fn) {
  const ax = Math.max(0, Math.floor(x0 * SS)), bx = Math.min(SW - 1, Math.ceil(x1 * SS));
  const ay = Math.max(0, Math.floor(y0 * SS)), by = Math.min(SH - 1, Math.ceil(y1 * SS));
  for (let y = ay; y <= by; y++) for (let x = ax; x <= bx; x++) fn(x / SS, y / SS, x, y);
}
const C = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

function rect(x, y, w, h, c, a = 1) { each(x, y, x + w, y + h, (px, py, sx, sy) => blend(sx, sy, c, a)); }
function rrect(x, y, w, h, r, c, a = 1) {
  each(x, y, x + w, y + h, (px, py, sx, sy) => {
    const qx = Math.max(x + r - px, px - (x + w - r), 0);
    const qy = Math.max(y + r - py, py - (y + h - r), 0);
    if (qx * qx + qy * qy <= r * r) blend(sx, sy, c, a);
  });
}
function ellipse(cx, cy, rx, ry, c, a = 1, rot = 0) {
  const R = Math.max(rx, ry), cos = Math.cos(-rot), sin = Math.sin(-rot);
  each(cx - R, cy - R, cx + R, cy + R, (px, py, sx, sy) => {
    const dx = px - cx, dy = py - cy;
    const lx = dx * cos - dy * sin, ly = dx * sin + dy * cos;
    if ((lx * lx) / (rx * rx) + (ly * ly) / (ry * ry) <= 1) blend(sx, sy, c, a);
  });
}
const circle = (cx, cy, r, c, a = 1) => ellipse(cx, cy, r, r, c, a);
function ring(cx, cy, r, wdt, c, a = 1) {
  each(cx - r - wdt, cy - r - wdt, cx + r + wdt, cy + r + wdt, (px, py, sx, sy) => {
    const d = Math.hypot(px - cx, py - cy);
    if (Math.abs(d - r) <= wdt / 2) blend(sx, sy, c, a);
  });
}
function arc(cx, cy, r, wdt, a0, a1, c, a = 1) {
  each(cx - r - wdt, cy - r - wdt, cx + r + wdt, cy + r + wdt, (px, py, sx, sy) => {
    const d = Math.hypot(px - cx, py - cy);
    if (Math.abs(d - r) > wdt / 2) return;
    let ang = Math.atan2(py - cy, px - cx);
    if (ang < a0) ang += Math.PI * 2;
    if (ang >= a0 && ang <= a1) blend(sx, sy, c, a);
  });
}
function capsule(x0, y0, x1, y1, wdt, c, a = 1) {
  const pad = wdt / 2 + 2, dx = x1 - x0, dy = y1 - y0, len2 = dx * dx + dy * dy || 1;
  each(Math.min(x0, x1) - pad, Math.min(y0, y1) - pad, Math.max(x0, x1) + pad, Math.max(y0, y1) + pad,
    (px, py, sx, sy) => {
      let t = ((px - x0) * dx + (py - y0) * dy) / len2;
      t = Math.max(0, Math.min(1, t));
      if (Math.hypot(px - (x0 + dx * t), py - (y0 + dy * t)) <= wdt / 2) blend(sx, sy, c, a);
    });
}
function poly(pts, c, a = 1) {
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  each(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), (px, py, sx, sy) => {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i], [xj, yj] = pts[j];
      if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
    }
    if (inside) blend(sx, sy, c, a);
  });
}
function strokePath(pts, wdt, c, a = 1) {
  for (let i = 0; i < pts.length - 1; i++) capsule(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], wdt, c, a);
}
function bez(p0, p1, p2, p3, wdt, c, a = 1) {
  const pts = [];
  for (let i = 0; i <= 40; i++) {
    const t = i / 40, u = 1 - t;
    pts.push([
      u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
      u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
    ]);
  }
  strokePath(pts, wdt, c, a);
}
function sparkle(cx, cy, r, c, a = 1) {
  poly([[cx, cy - r], [cx + r * 0.22, cy - r * 0.22], [cx + r, cy], [cx + r * 0.22, cy + r * 0.22],
        [cx, cy + r], [cx - r * 0.22, cy + r * 0.22], [cx - r, cy], [cx - r * 0.22, cy - r * 0.22]], c, a);
}

// ---------- palette ----------
const NAVY = C("#0a1f38"), WALL = C("#14324f"), WALL2 = C("#1b4066"), PANEL = C("#20507c");
const STEEL = C("#c7d3de"), STEELD = C("#8fa5b8"), WHITE = C("#f7f9fb"), SUITSH = C("#d7e2ec");
const ORANGE = C("#f2762e"), ORANGED = C("#c8541a"), TAN = C("#e89b4e"), TAND = C("#c97a33");
const CREAM = C("#fff3df"), PINK = C("#f6a8b8"), DARK = C("#26202a"), RED = C("#d93b3b");
const NOODLE = C("#f7c948"), NOODLED = C("#e0a52e"), TEAL = C("#2ec4b6"), YELLOW = C("#ffd166");

// ---------- cabin background ----------
for (let y = 0; y < SH; y++) {
  const t = y / SH, c = mix(WALL2, NAVY, t);
  for (let x = 0; x < SW; x++) { const i = (y * SW + x) * 3; buf[i] = c[0]; buf[i + 1] = c[1]; buf[i + 2] = c[2]; }
}
// soft light pool behind corgi
for (let r = 460; r > 0; r -= 12) circle(400, 520, r, C("#2a5a86"), 0.05);
// wall panels
rrect(36, 40, 250, 170, 18, PANEL, 0.55); rrect(36, 40, 250, 170, 18, WALL, 0.25);
rrect(36, 780, 300, 200, 18, PANEL, 0.5);
rrect(700, 800, 290, 180, 18, PANEL, 0.5);
capsule(36, 730, 988, 730, 5, STEELD, 0.35);
for (const [x, y] of [[60, 64], [262, 64], [60, 186], [262, 186], [60, 804], [312, 804], [724, 824], [966, 824]])
  circle(x, y, 7, STEELD, 0.8);
// little cabin lights + control dots (top-left panel)
circle(90, 100, 16, TEAL); circle(140, 100, 16, YELLOW); circle(190, 100, 16, RED);
rrect(70, 140, 180, 16, 8, STEELD, 0.7); rrect(70, 168, 120, 16, 8, STEELD, 0.5);
// floating cabin sparkles / dust
for (const [x, y, r] of [[120, 330, 14], [180, 640, 11], [880, 680, 13], [940, 150, 10], [90, 520, 9]])
  sparkle(x, y, r, YELLOW, 0.75);

// ---------- round window with Earth ----------
const WX = 715, WY = 315, WR = 232;
circle(WX, WY, WR + 26, STEELD);
circle(WX, WY, WR + 14, STEEL);
circle(WX, WY, WR, C("#04101f"));
clip = { x: WX, y: WY, r: WR };
// stars
let seed = 42;
const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
for (let i = 0; i < 90; i++) {
  const x = WX - WR + rnd() * WR * 2, y = WY - WR + rnd() * WR * 2;
  circle(x, y, 1.5 + rnd() * 2.6, WHITE, 0.45 + rnd() * 0.55);
}
sparkle(WX - 140, WY - 130, 16, WHITE, 0.9);
sparkle(WX + 150, WY - 90, 12, WHITE, 0.8);
// Earth: big sphere low in the window
const EX = WX + 40, EY = WY + 300, ER = 300;
for (let r = ER; r > 0; r -= 10) circle(EX, EY, r, mix(C("#1b6fd1"), C("#54b6f2"), 1 - r / ER), 0.16);
circle(EX, EY, ER, C("#2277cf"), 0.55);
// continents: irregular clusters of overlapping blobs
function land(cx, cy, blobs, c) { for (const [dx, dy, r] of blobs) circle(cx + dx, cy + dy, r, c); }
land(EX - 150, EY - 185, [[0, 0, 52], [-48, 14, 36], [44, -10, 40], [10, 34, 38], [-16, -34, 32], [58, 26, 26]], C("#3fae6a"));
land(EX - 80, EY - 110, [[0, 0, 40], [-30, 30, 28], [26, 22, 30], [4, -30, 26]], C("#35995c"));
land(EX + 135, EY - 205, [[0, 0, 48], [-52, 8, 34], [50, -6, 38], [16, 30, 32], [-24, -28, 28]], C("#45b874"));
land(EX + 195, EY - 115, [[0, 0, 38], [-26, 28, 26], [24, 18, 26], [0, -30, 24]], C("#35995c"));
land(EX + 15, EY - 130, [[0, 0, 34], [-36, 10, 24], [34, 6, 26]], C("#4cc07e"));
// sunlit highlight upper-left of the sphere
ellipse(EX - 130, EY - 240, 150, 60, C("#bfe6ff"), 0.28, -0.25);
// clouds: thin wispy streaks
for (const [x, y, rx, ry, rot] of [[EX - 180, EY - 235, 70, 11, -0.15], [EX + 50, EY - 255, 85, 12, 0.08],
  [EX + 205, EY - 185, 58, 10, 0.25], [EX - 40, EY - 175, 72, 10, -0.08], [EX - 225, EY - 150, 46, 9, 0.15],
  [EX + 110, EY - 150, 60, 9, -0.05]])
  ellipse(x, y, rx, ry, WHITE, 0.75, rot);
// atmosphere rim + terminator shade
arc(EX, EY, ER - 4, 10, Math.PI * 1.05, Math.PI * 1.95, C("#9fdcff"), 0.9);
ellipse(EX + 210, EY - 60, 190, 300, C("#04101f"), 0.28, 0.2);
clip = null;
ring(WX, WY, WR + 2, 10, STEELD);
for (let i = 0; i < 12; i++) {
  const a = (i / 12) * Math.PI * 2;
  circle(WX + Math.cos(a) * (WR + 19), WY + Math.sin(a) * (WR + 19), 7, STEELD);
  circle(WX + Math.cos(a) * (WR + 19) - 2, WY + Math.sin(a) * (WR + 19) - 2, 2.5, WHITE, 0.8);
}
// window glass sheen
arc(WX, WY, WR - 34, 26, Math.PI * 1.08, Math.PI * 1.42, WHITE, 0.16);

// ---------- corgi astronaut ----------
// backpack
rrect(196, 430, 118, 240, 34, STEELD);
rrect(214, 452, 82, 120, 22, STEEL);
circle(255, 610, 24, ORANGE); circle(255, 610, 12, YELLOW);
capsule(300, 470, 352, 540, 20, STEELD); // hose toward chest

// legs (kicked out, floating) + boots
capsule(330, 720, 268, 812, 78, WHITE);
capsule(452, 725, 528, 800, 78, WHITE);
capsule(330, 720, 268, 812, 78, SUITSH, 0.35);
ellipse(252, 832, 58, 36, ORANGE, 1, -0.5);
ellipse(552, 820, 58, 36, ORANGE, 1, 0.45);
ellipse(238, 846, 40, 18, ORANGED, 1, -0.5);
ellipse(566, 834, 40, 18, ORANGED, 1, 0.45);
ring(292, 768, 34, 12, ORANGE); ring(492, 760, 34, 12, ORANGE);

// body suit
ellipse(392, 605, 158, 172, WHITE);
ellipse(392, 605, 158, 172, SUITSH, 0.18);
ellipse(392, 640, 112, 128, C("#eef4f9"));            // belly
arc(392, 605, 150, 8, Math.PI * 0.15, Math.PI * 0.85, SUITSH); // lower shading seam
capsule(392, 470, 392, 520, 10, SUITSH);              // zipper top
// chest control panel
rrect(322, 540, 140, 104, 20, C("#24425f"));
rrect(322, 540, 140, 104, 20, WHITE, 0.06);
circle(352, 572, 15, RED); circle(394, 572, 15, TEAL); circle(436, 572, 15, YELLOW);
rrect(340, 600, 104, 14, 7, STEEL, 0.85);
rrect(340, 622, 70, 12, 6, STEELD, 0.8);
// mission patch
circle(492, 520, 27, C("#1b6fd1")); ring(492, 520, 27, 5, YELLOW);
sparkle(492, 520, 13, WHITE);
// suit stripes
capsule(268, 560, 292, 680, 16, ORANGE, 0.9);

// left arm waving
capsule(268, 545, 168, 452, 70, WHITE);
capsule(268, 545, 168, 452, 70, SUITSH, 0.3);
ring(196, 478, 33, 12, ORANGE);
circle(152, 436, 40, WHITE);                          // glove
ellipse(152, 436, 26, 24, CREAM);                     // paw pad area
circle(140, 428, 8, PINK); circle(162, 424, 8, PINK); circle(152, 448, 10, PINK);

// head inside helmet (drawn before bubble glass)
const HX = 392, HY = 330;
// ears
poly([[HX - 105, HY - 40], [HX - 128, HY - 158], [HX - 28, HY - 105]], TAN);
poly([[HX + 105, HY - 40], [HX + 128, HY - 158], [HX + 28, HY - 105]], TAN);
poly([[HX - 92, HY - 62], [HX - 106, HY - 132], [HX - 48, HY - 98]], PINK);
poly([[HX + 92, HY - 62], [HX + 106, HY - 132], [HX + 48, HY - 98]], PINK);
// face
ellipse(HX, HY, 122, 108, TAN);
ellipse(HX, HY - 62, 46, 58, CREAM);                  // white forehead blaze
ellipse(HX, HY + 48, 78, 58, CREAM);                  // muzzle
ellipse(HX - 88, HY + 30, 34, 44, TAND, 0.55, 0.3);   // cheek shading
ellipse(HX + 88, HY + 30, 34, 44, TAND, 0.55, -0.3);
// happy closed eyes (arcs) looking toward ramen
arc(HX - 52, HY - 18, 20, 9, Math.PI * 1.05, Math.PI * 1.95, DARK);
arc(HX + 52, HY - 18, 20, 9, Math.PI * 1.05, Math.PI * 1.95, DARK);
// brows
capsule(HX - 74, HY - 52, HX - 34, HY - 60, 8, TAND);
capsule(HX + 34, HY - 60, HX + 74, HY - 52, 8, TAND);
// nose + open slurping mouth
ellipse(HX, HY + 26, 24, 16, DARK);
ellipse(HX - 7, HY + 20, 8, 5, WHITE, 0.75);
ellipse(HX + 6, HY + 66, 30, 24, C("#7a2e35"));       // open mouth
ellipse(HX + 6, HY + 78, 20, 12, PINK);               // tongue
// blush
ellipse(HX - 86, HY + 44, 20, 12, PINK, 0.75);
ellipse(HX + 86, HY + 44, 20, 12, PINK, 0.75);

// helmet bubble + collar
circle(HX, HY - 6, 172, C("#bfe6ff"), 0.14);
ring(HX, HY - 6, 172, 13, STEEL);
ring(HX, HY - 6, 160, 4, WHITE, 0.55);
arc(HX, HY - 6, 140, 22, Math.PI * 1.12, Math.PI * 1.45, WHITE, 0.35); // glass highlight
rrect(HX - 92, HY + 138, 184, 42, 20, STEELD);        // collar
rrect(HX - 92, HY + 138, 184, 16, 8, STEEL);
circle(HX - 60, HY + 160, 8, ORANGE); circle(HX + 60, HY + 160, 8, ORANGE);

// ---------- ramen cup, chopsticks, noodles ----------
// right arm reaching to cup
capsule(505, 560, 592, 478, 68, WHITE);
ring(562, 500, 32, 12, ORANGE);
// steam curls above cup
bez([600, 372], [578, 330], [624, 306], [602, 262], 9, WHITE, 0.55);
bez([656, 366], [636, 326], [680, 300], [660, 258], 9, WHITE, 0.45);
// noodle strands: cup -> mouth (wavy, zero-g loops)
function noodle(x0, y0, x1, y1, amp, phase, wdt, c) {
  const pts = [];
  for (let i = 0; i <= 48; i++) {
    const t = i / 48;
    const x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t + Math.sin(t * Math.PI * 3 + phase) * amp * Math.sin(t * Math.PI);
    pts.push([x, y]);
  }
  strokePath(pts, wdt, c);
}
noodle(606, 408, HX + 16, HY + 62, 26, 0.4, 11, NOODLED);
noodle(624, 402, HX + 22, HY + 58, 32, 2.2, 11, NOODLE);
noodle(590, 414, HX + 8, HY + 68, 20, 4.0, 10, NOODLE);
// a free-floating noodle loop + droplets
ring(700, 600, 30, 9, NOODLE); ring(700, 600, 17, 8, NOODLED);
for (const [x, y, r] of [[668, 540, 9], [742, 556, 7], [560, 640, 8], [716, 660, 6], [520, 330, 7]])
  circle(x, y, r, C("#ffd98a"), 0.95);
// cup body (trapezoid) with rim
poly([[548, 420], [700, 420], [678, 566], [570, 566]], RED);
poly([[548, 420], [700, 420], [694, 478], [554, 478]], CREAM);
poly([[556, 512], [692, 512], [688, 544], [560, 544]], ORANGE);
ellipse(624, 420, 78, 24, C("#fff7e8"));              // rim
ellipse(624, 420, 66, 18, C("#e8a13c"));              // broth
// noodles mounded on top
for (const [x, y, rx, ry] of [[588, 408, 34, 15], [626, 400, 38, 17], [660, 410, 30, 14], [624, 416, 44, 14]])
  ellipse(x, y, rx, ry, NOODLE);
for (const [x, y] of [[600, 402], [640, 396], [622, 412]]) ring(x, y, 11, 6, NOODLED);
// toppings: egg + greens
ellipse(664, 404, 20, 14, WHITE); circle(664, 404, 8, ORANGE);
ellipse(584, 414, 14, 8, C("#3fae6a")); ellipse(606, 420, 12, 7, C("#35995c"));
// cup logo (offset right so the gripping paw does not cover it)
circle(652, 496, 24, WHITE); ring(652, 496, 24, 5, RED);
sparkle(652, 496, 13, RED);
// chopsticks from paw into noodles
capsule(600, 452, 706, 330, 10, C("#8a5a2b"));
capsule(618, 466, 736, 356, 10, C("#a06a33"));
// glove gripping chopsticks (over sticks)
circle(600, 460, 38, WHITE);
ellipse(600, 460, 25, 23, CREAM);
circle(588, 452, 8, PINK); circle(610, 450, 8, PINK); circle(600, 472, 10, PINK);
capsule(578, 438, 622, 470, 12, WHITE, 0.9);          // thumb wrap

// extra zero-g floaters: tiny planet toy + star
circle(128, 700, 26, TEAL); ellipse(128, 700, 44, 12, YELLOW, 0.9, -0.35);
sparkle(902, 760, 18, YELLOW, 0.9);
sparkle(150, 250, 13, WHITE, 0.85);

// bottom panel details: vents + indicator lights
for (let i = 0; i < 4; i++) rrect(70, 826 + i * 34, 230, 14, 7, STEELD, 0.45);
for (let i = 0; i < 4; i++) rrect(734, 846 + i * 34, 220, 14, 7, STEELD, 0.45);
circle(742, 820, 9, TEAL, 0.9); circle(774, 820, 9, YELLOW, 0.9); circle(806, 820, 9, RED, 0.9);

// vignette
for (let i = 0; i < 26; i++) {
  const inset = i * 6;
  ring(512, 512, 760 - inset, 7, C("#020a16"), 0.028);
}

// ---------- downsample + PNG encode ----------
const px = Buffer.alloc(W * H * 3);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const o = (y * W + x) * 3;
  for (let ch = 0; ch < 3; ch++) {
    let s = 0;
    for (let dy = 0; dy < SS; dy++) for (let dx = 0; dx < SS; dx++)
      s += buf[((y * SS + dy) * SW + x * SS + dx) * 3 + ch];
    px[o + ch] = Math.max(0, Math.min(255, Math.round(s / (SS * SS))));
  }
}
const crcTable = [];
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  crcTable[n] = c >>> 0;
}
function crc32(b) {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = crcTable[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4);
ihdr[8] = 8; ihdr[9] = 2; // 8-bit RGB
const raw = Buffer.alloc(H * (1 + W * 3));
for (let y = 0; y < H; y++) px.copy(raw, y * (1 + W * 3) + 1, y * W * 3, (y + 1) * W * 3);
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk("IHDR", ihdr),
  chunk("IDAT", deflateSync(raw, { level: 9 })),
  chunk("IEND", Buffer.alloc(0)),
]);

const out = process.env.ENTRY_OUT ? resolve(process.env.ENTRY_OUT) : "/output/entry.png";
try {
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, png);
  console.log("wrote", out, png.length, "bytes");
} catch {
  writeFileSync(resolve("entry.png"), png);
  console.log("wrote", resolve("entry.png"), png.length, "bytes (fallback)");
}
