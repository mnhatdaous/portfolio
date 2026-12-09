import { FONT, rng } from "../lib/textures";

// The record sleeves and the small prints on the back wall, drawn in code. The bands and the records are made up; the
// designs are new, in the manner of covers and prints from the sixties and seventies.

type Ctx = CanvasRenderingContext2D;
const SERIF = 'Georgia, "Times New Roman", serif';
const TAU = Math.PI * 2;

/** text drawn a letter at a time, `gap` apart, from x (or centred on it) */
function spaced(c: Ctx, text: string, x: number, y: number, gap: number, centre = false) {
  const widths = [...text].map((ch) => c.measureText(ch).width);
  let at = centre ? x - (widths.reduce((a, b) => a + b, 0) + gap * (widths.length - 1)) / 2 : x;
  const align = c.textAlign;
  c.textAlign = "left";
  [...text].forEach((ch, i) => { c.fillText(ch, at, y); at += widths[i] + gap; });
  c.textAlign = align;
}

/** printed on card: a fine grain over everything */
function grain(c: Ctx, w: number, h: number, seed: number, amount = 0.06) {
  const r = rng(seed);
  for (let i = 0; i < (w * h) / 80; i++) {
    const v = r() < 0.5 ? 0 : 255;
    c.fillStyle = `rgba(${v},${v},${v},${(amount * r()).toFixed(3)})`;
    c.fillRect(r() * w, r() * h, 1 + r(), 1 + r());
  }
}

/** a sleeve that's been played: the ring the record inside wears into it, and its edges and corners rubbed pale */
function wear(c: Ctx, w: number, h: number) {
  c.strokeStyle = "rgba(255,255,255,0.07)";
  c.lineWidth = w * 0.025;
  c.beginPath();
  c.arc(w / 2, h / 2, w * 0.46, 0, TAU);
  c.stroke();
  c.strokeStyle = "rgba(255,255,255,0.16)";
  c.lineWidth = 3;
  c.strokeRect(1.5, 1.5, w - 3, h - 3);
  for (const [x, y] of [[0, 0], [w, 0], [0, h], [w, h]]) {
    const g = c.createRadialGradient(x, y, 0, x, y, w * 0.07);
    g.addColorStop(0, "rgba(255,255,255,0.25)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    c.fillStyle = g;
    c.fillRect(x - w * 0.07, y - w * 0.07, w * 0.14, w * 0.14);
  }
}

const ridge = (c: Ctx, w: number, base: number, amp: number, seed: number, f = 1) => {
  const r = rng(seed);
  c.moveTo(0, base);
  for (let x = 0; x <= w; x += w / 64) {
    c.lineTo(x, base - Math.sin(x * 0.011 * f + seed) * amp - Math.sin(x * 0.029 * f + seed * 2) * amp * 0.45 - (r() - 0.5) * amp * 0.25);
  }
};

// ---------------------------------------------------------------- the sleeves (square)
/** Sundown Sessions: a sun half set behind the horizon, its reflection in stripes */
export function sundown(c: Ctx, w: number, h: number) {
  c.fillStyle = "#efe4cf";
  c.fillRect(0, 0, w, h);
  const horizon = h * 0.6;
  c.save();
  c.beginPath();
  c.rect(0, 0, w, horizon);
  c.clip();
  c.fillStyle = "#e8742c";
  c.beginPath();
  c.arc(w * 0.5, horizon, w * 0.27, 0, TAU);
  c.fill();
  c.restore();
  let y = horizon + h * 0.014;
  for (let i = 0; i < 9; i++) {
    const t = Math.max(2, h * (0.03 - i * 0.0026));
    c.fillStyle = "#1f5f63";
    c.fillRect(w * 0.08, y, w * 0.84, t);
    // the sun's glitter on the water, narrowing as it nears
    const half = w * (0.2 - i * 0.019);
    c.fillStyle = "#e8742c";
    c.fillRect(w * 0.5 - half, y, half * 2, t);
    y += t + h * (0.012 + i * 0.0042);
  }
  c.fillStyle = "#1d1d1b";
  c.textBaseline = "top";
  c.font = `800 ${w * 0.115}px ${FONT.display()}`;
  c.fillText("SUNDOWN", w * 0.075, h * 0.065);
  c.font = `500 ${w * 0.04}px ${FONT.mono()}`;
  spaced(c, "SESSIONS", w * 0.08, h * 0.2, w * 0.022);
  c.textAlign = "right";
  c.font = `400 ${w * 0.03}px ${FONT.mono()}`;
  c.fillText("THE LOWLAND FERRY", w * 0.92, h * 0.915);
  c.textAlign = "left";
  grain(c, w, h, 3);
  wear(c, w, h);
}

/** Night Ferry: a ferry crossing a lake under the moon, its path of light on the water */
export function nightFerry(c: Ctx, w: number, h: number) {
  const horizon = h * 0.62;
  const sky = c.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, "#08142a");
  sky.addColorStop(1, "#1f3d63");
  c.fillStyle = sky;
  c.fillRect(0, 0, w, horizon);
  const lake = c.createLinearGradient(0, horizon, 0, h);
  lake.addColorStop(0, "#132b4a");
  lake.addColorStop(1, "#060f1f");
  c.fillStyle = lake;
  c.fillRect(0, horizon, w, h - horizon);
  const r = rng(5);
  for (let i = 0; i < 80; i++) {
    c.fillStyle = `rgba(255,248,225,${(0.25 + r() * 0.65).toFixed(2)})`;
    const s = r() < 0.1 ? 2.2 : 1.3;
    c.fillRect(r() * w, r() * horizon * 0.85, s, s);
  }
  const mx = w * 0.7, my = h * 0.25, mr = w * 0.07;
  const glow = c.createRadialGradient(mx, my, mr * 0.9, mx, my, mr * 3.4);
  glow.addColorStop(0, "rgba(255,240,205,0.32)");
  glow.addColorStop(1, "rgba(255,240,205,0)");
  c.fillStyle = glow;
  c.fillRect(0, 0, w, horizon);
  c.fillStyle = "#f4edd3";
  c.beginPath();
  c.arc(mx, my, mr, 0, TAU);
  c.fill();
  // the far shore, low and dark
  c.fillStyle = "#0b1730";
  c.beginPath();
  ridge(c, w, horizon, h * 0.02, 8, 1.4);
  c.lineTo(w, horizon + 2);
  c.lineTo(0, horizon + 2);
  c.fill();
  for (let i = 0; i < 30; i++) {
    const y = horizon + h * 0.012 + i * h * 0.0118, half = w * (0.008 + i * 0.0032) * (0.5 + r() * 0.9);
    c.fillStyle = `rgba(244,237,211,${(0.8 - i * 0.024).toFixed(2)})`;
    c.fillRect(mx - half + (r() - 0.5) * w * 0.025, y, half * 2, 1.6 + i * 0.05);
  }
  // the ferry, small against the shore, two windows lit
  const fx = w * 0.3, fy = horizon + h * 0.004;
  c.fillStyle = "#040a15";
  c.beginPath();
  c.moveTo(fx - w * 0.075, fy);
  c.lineTo(fx + w * 0.075, fy);
  c.lineTo(fx + w * 0.058, fy + h * 0.02);
  c.lineTo(fx - w * 0.064, fy + h * 0.02);
  c.fill();
  c.fillRect(fx - w * 0.04, fy - h * 0.026, w * 0.058, h * 0.026);
  c.fillRect(fx - w * 0.012, fy - h * 0.046, w * 0.009, h * 0.02);
  c.fillStyle = "#ffd78a";
  c.fillRect(fx - w * 0.032, fy - h * 0.018, w * 0.012, h * 0.009);
  c.fillRect(fx - w * 0.013, fy - h * 0.018, w * 0.012, h * 0.009);
  c.fillStyle = "rgba(255,215,138,0.35)";
  c.fillRect(fx - w * 0.032, fy + h * 0.026, w * 0.03, 1.5);
  c.fillStyle = "#f4edd3";
  c.textBaseline = "alphabetic";
  c.font = `italic 400 ${w * 0.088}px ${SERIF}`;
  c.fillText("Night Ferry", w * 0.075, h * 0.885);
  c.font = `500 ${w * 0.028}px ${FONT.mono()}`;
  spaced(c, "LAKE TRIO", w * 0.08, h * 0.94, w * 0.012);
  grain(c, w, h, 4, 0.05);
  wear(c, w, h);
}

/** Paper Moons: circles, halves and quarters in red, mustard, blue and black, after the Bauhaus */
export function paperMoons(c: Ctx, w: number, h: number) {
  c.fillStyle = "#ece3d1";
  c.fillRect(0, 0, w, h);
  c.fillStyle = "#2f5d8a";
  c.beginPath();
  c.moveTo(w, h);
  c.arc(w, h, w * 0.34, Math.PI, Math.PI * 1.5);
  c.closePath();
  c.fill();
  c.fillStyle = "#c8432f";
  c.beginPath();
  c.arc(w * 0.36, h, w * 0.3, Math.PI, 0);
  c.fill();
  c.fillStyle = "#e2a83b";
  c.beginPath();
  c.arc(w * 0.72, h * 0.4, w * 0.165, 0, TAU);
  c.fill();
  c.fillStyle = "#1b1b1b";
  c.fillRect(w * 0.1, h * 0.27, w * 0.05, h * 0.42);
  c.fillRect(w * 0.1, h * 0.69, w * 0.52, h * 0.008);
  c.beginPath();
  c.arc(w * 0.47, h * 0.5, w * 0.03, 0, TAU);
  c.fill();
  c.strokeStyle = "#1b1b1b";
  c.lineWidth = w * 0.006;
  c.beginPath();
  c.arc(w * 0.72, h * 0.4, w * 0.22, Math.PI * 0.85, Math.PI * 1.55);
  c.stroke();
  c.textBaseline = "top";
  c.font = `800 ${w * 0.078}px ${FONT.display()}`;
  c.fillText("paper moons", w * 0.1, h * 0.075);
  c.font = `400 ${w * 0.034}px ${FONT.display()}`;
  c.fillText("studio north · side a & b", w * 0.102, h * 0.17);
  grain(c, w, h, 6);
  wear(c, w, h);
}

/** Rain: rain over the old quarter, seen from above, one red umbrella crossing */
export function rain(c: Ctx, w: number, h: number) {
  const g = c.createLinearGradient(0, 0, w * 0.3, h);
  g.addColorStop(0, "#2f7189");
  g.addColorStop(1, "#18394b");
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
  const r = rng(9);
  // the street's paving, faint
  c.strokeStyle = "rgba(255,255,255,0.05)";
  c.lineWidth = 1;
  for (let y = h * 0.45; y < h; y += h * 0.045) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y + h * 0.02); c.stroke(); }
  // rings where the drops land
  for (let i = 0; i < 16; i++) {
    c.strokeStyle = `rgba(220,240,250,${(0.12 + r() * 0.2).toFixed(2)})`;
    c.beginPath();
    c.ellipse(r() * w, h * (0.5 + r() * 0.45), w * (0.012 + r() * 0.03), h * (0.004 + r() * 0.008), 0, 0, TAU);
    c.stroke();
  }
  const ux = w * 0.64, uy = h * 0.66, ur = w * 0.12;
  c.fillStyle = "rgba(0,0,0,0.22)";
  c.beginPath();
  c.ellipse(ux + w * 0.03, uy + h * 0.035, ur, ur * 0.9, 0, 0, TAU);
  c.fill();
  // the umbrella: eight panels, scalloped between the ribs
  c.fillStyle = "#d9472b";
  c.beginPath();
  for (let k = 0; k < 8; k++) {
    const a0 = (k / 8) * TAU, a1 = ((k + 1) / 8) * TAU, am = (a0 + a1) / 2;
    if (!k) c.moveTo(ux + Math.cos(a0) * ur, uy + Math.sin(a0) * ur);
    c.quadraticCurveTo(ux + Math.cos(am) * ur * 0.9, uy + Math.sin(am) * ur * 0.9, ux + Math.cos(a1) * ur, uy + Math.sin(a1) * ur);
  }
  c.fill();
  c.strokeStyle = "rgba(110,22,10,0.55)";
  c.lineWidth = 2;
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * TAU;
    c.beginPath();
    c.moveTo(ux, uy);
    c.lineTo(ux + Math.cos(a) * ur, uy + Math.sin(a) * ur);
    c.stroke();
  }
  c.fillStyle = "rgba(255,255,255,0.18)";
  c.beginPath();
  c.moveTo(ux, uy);
  c.arc(ux, uy, ur, Math.PI * 1.1, Math.PI * 1.45);
  c.fill();
  c.fillStyle = "#3a1a12";
  c.beginPath();
  c.arc(ux, uy, ur * 0.07, 0, TAU);
  c.fill();
  // the rain, slanting
  c.lineCap = "round";
  for (let i = 0; i < 190; i++) {
    const x = r() * w * 1.25, y = r() * h, len = h * (0.025 + r() * 0.05);
    c.strokeStyle = `rgba(225,242,250,${(0.18 + r() * 0.3).toFixed(2)})`;
    c.lineWidth = 0.8 + r() * 1.2;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x - len * 0.32, y + len);
    c.stroke();
  }
  c.fillStyle = "#f4f1e8";
  c.textBaseline = "top";
  c.font = `800 ${w * 0.17}px ${FONT.display()}`;
  c.fillText("RAIN", w * 0.075, h * 0.07);
  c.font = `400 ${w * 0.032}px ${FONT.mono()}`;
  c.fillText("songs for a wet afternoon", w * 0.08, h * 0.27);
  c.font = `500 ${w * 0.03}px ${FONT.mono()}`;
  spaced(c, "THE OLD QUARTER", w * 0.08, h * 0.9, w * 0.01);
  grain(c, w, h, 10, 0.05);
  wear(c, w, h);
}

/** Coffee & Cats: a black cat asleep beside a coffee filter dripping into its glass, on mustard */
export function coffeeCats(c: Ctx, w: number, h: number) {
  c.fillStyle = "#e3b23c";
  c.fillRect(0, 0, w, h);
  const v = c.createRadialGradient(w * 0.5, h * 0.55, w * 0.2, w * 0.5, h * 0.55, w * 0.8);
  v.addColorStop(0, "rgba(255,240,200,0.18)");
  v.addColorStop(1, "rgba(120,70,0,0.18)");
  c.fillStyle = v;
  c.fillRect(0, 0, w, h);
  // the cat, curled up
  const cx = w * 0.42, cy = h * 0.66;
  c.fillStyle = "#151413";
  c.beginPath();
  c.ellipse(cx, cy, w * 0.21, h * 0.115, -0.05, 0, TAU);
  c.fill();
  c.beginPath();
  c.ellipse(cx + w * 0.165, cy - h * 0.035, w * 0.085, h * 0.072, 0.25, 0, TAU);
  c.fill();
  c.beginPath();
  c.moveTo(cx + w * 0.105, cy - h * 0.07);
  c.lineTo(cx + w * 0.118, cy - h * 0.15);
  c.lineTo(cx + w * 0.16, cy - h * 0.097);
  c.closePath();
  c.fill();
  c.beginPath();
  c.moveTo(cx + w * 0.185, cy - h * 0.098);
  c.lineTo(cx + w * 0.235, cy - h * 0.148);
  c.lineTo(cx + w * 0.243, cy - h * 0.072);
  c.closePath();
  c.fill();
  c.strokeStyle = "#151413";
  c.lineWidth = w * 0.036;
  c.lineCap = "round";
  c.beginPath();
  c.moveTo(cx - w * 0.19, cy + h * 0.03);
  c.bezierCurveTo(cx - w * 0.25, cy + h * 0.15, cx + w * 0.06, cy + h * 0.16, cx + w * 0.17, cy + h * 0.085);
  c.stroke();
  c.strokeStyle = "#e3b23c";
  c.lineWidth = 2.5;
  c.beginPath();
  c.arc(cx + w * 0.19, cy - h * 0.045, w * 0.017, 0.25, Math.PI - 0.25);
  c.stroke();
  // the coffee filter on its glass, a drop falling
  const kx = w * 0.8, ky = h * 0.77;
  c.fillStyle = "rgba(255,255,255,0.35)";
  c.fillRect(kx - w * 0.045, ky - h * 0.11, w * 0.09, h * 0.11);
  c.fillStyle = "#4a2615";
  c.fillRect(kx - w * 0.04, ky - h * 0.05, w * 0.08, h * 0.05);
  c.fillStyle = "#b9bcc0";
  c.fillRect(kx - w * 0.06, ky - h * 0.118, w * 0.12, h * 0.01);
  c.fillRect(kx - w * 0.035, ky - h * 0.175, w * 0.07, h * 0.058);
  c.fillRect(kx - w * 0.04, ky - h * 0.183, w * 0.08, h * 0.01);
  c.fillStyle = "#4a2615";
  c.beginPath();
  c.ellipse(kx, ky - h * 0.09, w * 0.005, h * 0.009, 0, 0, TAU);
  c.fill();
  c.strokeStyle = "rgba(255,255,255,0.55)";
  c.lineWidth = 2;
  for (const dx of [-0.012, 0.012]) {
    c.beginPath();
    c.moveTo(kx + dx * w, ky - h * 0.2);
    c.bezierCurveTo(kx + dx * w - w * 0.02, ky - h * 0.24, kx + dx * w + w * 0.02, ky - h * 0.27, kx + dx * w, ky - h * 0.31);
    c.stroke();
  }
  c.fillStyle = "#1b1b1b";
  c.textBaseline = "top";
  c.font = `400 ${w * 0.12}px ${FONT.hand()}`;
  c.fillText("coffee & cats", w * 0.075, h * 0.07);
  c.font = `500 ${w * 0.03}px ${FONT.mono()}`;
  spaced(c, "THE SLOW DRIP QUARTET", w * 0.08, h * 0.235, w * 0.008);
  grain(c, w, h, 12);
  wear(c, w, h);
}

/** Hills: ridge after ridge fading into a peach sky, a pale sun */
export function hills(c: Ctx, w: number, h: number) {
  const sky = c.createLinearGradient(0, 0, 0, h * 0.6);
  sky.addColorStop(0, "#f8e1c8");
  sky.addColorStop(1, "#eab3a4");
  c.fillStyle = sky;
  c.fillRect(0, 0, w, h);
  c.fillStyle = "#fff6ea";
  c.beginPath();
  c.arc(w * 0.63, h * 0.33, w * 0.058, 0, TAU);
  c.fill();
  ["#dba5a1", "#bb8797", "#8c789a", "#5f7092", "#2f3b5c"].forEach((col, i) => {
    c.fillStyle = col;
    c.beginPath();
    ridge(c, w, h * (0.44 + i * 0.105), h * (0.03 + i * 0.006), 20 + i * 3, 1 + i * 0.25);
    c.lineTo(w, h);
    c.lineTo(0, h);
    c.closePath();
    c.fill();
  });
  c.fillStyle = "#7a5566";
  c.textBaseline = "top";
  c.font = `500 ${w * 0.07}px ${FONT.display()}`;
  spaced(c, "HILLS", w * 0.5, h * 0.08, w * 0.045, true);
  c.font = `500 ${w * 0.027}px ${FONT.mono()}`;
  spaced(c, "AURORA FIELD", w * 0.5, h * 0.18, w * 0.01, true);
  grain(c, w, h, 14);
  wear(c, w, h);
}

// ---------------------------------------------------------------- the prints
/** a botanical plate: a monstera leaf in olive green, its splits and holes, and its name below */
export function botanical(c: Ctx, w: number, h: number) {
  c.fillStyle = "#f3ede0";
  c.fillRect(0, 0, w, h);
  const cx = w * 0.5, top = h * 0.12, len = h * 0.6, half = w * 0.36;
  const at = (t: number, side: number) => {
    // the leaf's edge: a broad heart, the base up where the stalk joins, the tip down and a little to one side
    const y = top + t * len, wdt = half * Math.pow(Math.sin(Math.PI * Math.min(1, 0.08 + t * 0.95)), 0.8) * (1 - 0.15 * t);
    return [cx + side * wdt + t * t * w * 0.04, y] as const;
  };
  c.fillStyle = "#3f6b45";
  c.beginPath();
  c.moveTo(cx, top + len * 0.05);
  for (let i = 0; i <= 40; i++) { const [x, y] = at(i / 40, 1); c.lineTo(x, y); }
  for (let i = 40; i >= 0; i--) { const [x, y] = at(i / 40, -1); c.lineTo(x, y); }
  c.closePath();
  c.fill();
  // the splits, cut in from the edge toward the midrib, and a row of holes beside it
  c.fillStyle = "#f3ede0";
  for (const side of [1, -1]) {
    for (let k = 0; k < 5; k++) {
      const t = 0.2 + k * 0.14, [ex, ey] = at(t, side), [ex2, ey2] = at(t + 0.035, side);
      const mx = cx + (ex - cx) * 0.35 + t * t * w * 0.04, my = ey + len * 0.05;
      c.beginPath();
      c.moveTo(ex + side * 4, ey);
      c.lineTo(mx, my);
      c.lineTo(ex2 + side * 4, ey2 + len * 0.012);
      c.closePath();
      c.fill();
      if (k < 4) {
        c.beginPath();
        c.ellipse(cx + (ex - cx) * 0.22 + t * t * w * 0.04, ey + len * 0.085, w * 0.012, h * 0.022, side * 0.5, 0, TAU);
        c.fill();
      }
    }
  }
  c.strokeStyle = "#8fae7c";
  c.lineWidth = 2.5;
  c.beginPath();
  c.moveTo(cx, top - h * 0.07);
  c.quadraticCurveTo(cx + w * 0.005, top + len * 0.5, cx + w * 0.04, top + len * 0.98);
  c.stroke();
  c.fillStyle = "#2a2a28";
  c.textAlign = "center";
  c.textBaseline = "alphabetic";
  c.font = `italic 400 ${w * 0.07}px ${SERIF}`;
  c.fillText("Monstera deliciosa", w / 2, h * 0.86);
  c.font = `400 ${w * 0.035}px ${SERIF}`;
  spaced(c, "ARACEAE · PL. XII", w / 2, h * 0.91, w * 0.01, true);
  c.textAlign = "left";
  grain(c, w, h, 16, 0.04);
}

/** arches: bands of terracotta, blush, ochre and olive, a small sun over them */
export function arches(c: Ctx, w: number, h: number) {
  c.fillStyle = "#ecdfca";
  c.fillRect(0, 0, w, h);
  const cx = w * 0.5, base = h * 0.8;
  ["#c0643f", "#ecdfca", "#e3b7a0", "#ecdfca", "#d79b4a", "#ecdfca", "#7b8455"].forEach((col, i) => {
    const R = w * (0.4 - i * 0.052);
    c.fillStyle = col;
    c.beginPath();
    c.moveTo(cx - R, base);
    c.arc(cx, base, R, Math.PI, 0);
    c.closePath();
    c.fill();
  });
  c.fillStyle = "#c0643f";
  c.beginPath();
  c.arc(w * 0.78, h * 0.2, w * 0.055, 0, TAU);
  c.fill();
  c.fillStyle = "#7b8455";
  c.fillRect(w * 0.08, base, w * 0.84, h * 0.008);
  grain(c, w, h, 18, 0.05);
}

/** a linocut: a black cat from behind, sitting, watching a red sun go down; pencilled underneath */
export function catPrint(c: Ctx, w: number, h: number) {
  c.fillStyle = "#f1ece2";
  c.fillRect(0, 0, w, h);
  c.fillStyle = "#cf4b32";
  c.beginPath();
  c.arc(w * 0.5, h * 0.42, w * 0.3, 0, TAU);
  c.fill();
  c.fillStyle = "#1a1a1a";
  c.fillRect(w * 0.1, h * 0.8, w * 0.8, h * 0.012);
  c.beginPath();
  c.moveTo(w * 0.5, h * 0.52);
  c.bezierCurveTo(w * 0.36, h * 0.55, w * 0.3, h * 0.78, w * 0.36, h * 0.8);
  c.lineTo(w * 0.64, h * 0.8);
  c.bezierCurveTo(w * 0.7, h * 0.78, w * 0.64, h * 0.55, w * 0.5, h * 0.52);
  c.fill();
  c.beginPath();
  c.ellipse(w * 0.5, h * 0.5, w * 0.095, h * 0.07, 0, 0, TAU);
  c.fill();
  for (const s of [-1, 1]) {
    c.beginPath();
    c.moveTo(w * (0.5 + s * 0.035), h * 0.45);
    c.lineTo(w * (0.5 + s * 0.085), h * 0.39);
    c.lineTo(w * (0.5 + s * 0.095), h * 0.48);
    c.closePath();
    c.fill();
  }
  c.strokeStyle = "#1a1a1a";
  c.lineWidth = w * 0.035;
  c.lineCap = "round";
  c.beginPath();
  c.moveTo(w * 0.62, h * 0.79);
  c.bezierCurveTo(w * 0.78, h * 0.79, w * 0.82, h * 0.72, w * 0.76, h * 0.66);
  c.stroke();
  // the gouges a lino cutter leaves, pale in the ink
  const r = rng(21);
  c.strokeStyle = "rgba(241,236,226,0.55)";
  c.lineWidth = 1.2;
  for (let i = 0; i < 40; i++) {
    const x = w * (0.36 + r() * 0.28), y = h * (0.56 + r() * 0.22);
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + w * 0.02 * (r() - 0.5), y + h * 0.015);
    c.stroke();
  }
  c.fillStyle = "#77726a";
  c.font = `400 ${w * 0.05}px ${FONT.hand()}`;
  c.textBaseline = "alphabetic";
  c.fillText("3/20", w * 0.1, h * 0.92);
  c.textAlign = "right";
  c.fillText("the evening watch", w * 0.9, h * 0.92);
  c.textAlign = "left";
  grain(c, w, h, 22, 0.05);
}

/** a little gouache of a mountain lake: snow on the peaks, pines on the shore, a red rowing boat */
export function lakePrint(c: Ctx, w: number, h: number) {
  const sky = c.createLinearGradient(0, 0, 0, h * 0.5);
  sky.addColorStop(0, "#9cc3dc");
  sky.addColorStop(1, "#e7eef0");
  c.fillStyle = sky;
  c.fillRect(0, 0, w, h);
  c.fillStyle = "#7d8fa6";
  c.beginPath();
  c.moveTo(0, h * 0.5);
  c.lineTo(w * 0.18, h * 0.3);
  c.lineTo(w * 0.36, h * 0.44);
  c.lineTo(w * 0.58, h * 0.2);
  c.lineTo(w * 0.82, h * 0.42);
  c.lineTo(w, h * 0.34);
  c.lineTo(w, h * 0.5);
  c.closePath();
  c.fill();
  c.fillStyle = "#f6f8fa";
  for (const [x, y, s] of [[0.18, 0.3, 0.06], [0.58, 0.2, 0.09]]) {
    c.beginPath();
    c.moveTo(w * (x - s), h * (y + s * 0.8));
    c.lineTo(w * x, h * y);
    c.lineTo(w * (x + s), h * (y + s * 0.85));
    c.lineTo(w * (x + s * 0.3), h * (y + s * 0.6));
    c.lineTo(w * x, h * (y + s));
    c.closePath();
    c.fill();
  }
  c.fillStyle = "#4f7a95";
  c.fillRect(0, h * 0.5, w, h * 0.5);
  c.fillStyle = "rgba(255,255,255,0.35)";
  for (let i = 0; i < 9; i++) c.fillRect(w * (0.1 + (i % 3) * 0.3), h * (0.56 + i * 0.035), w * 0.18, 1.5);
  c.fillStyle = "#2d4a37";
  for (let i = 0; i < 9; i++) {
    const x = w * (0.02 + i * 0.05), b = h * 0.62, t = h * (0.42 + (i % 3) * 0.04);
    c.beginPath();
    c.moveTo(x, t);
    c.lineTo(x + w * 0.035, b);
    c.lineTo(x - w * 0.035, b);
    c.closePath();
    c.fill();
  }
  c.fillStyle = "#3b5a3f";
  c.fillRect(0, h * 0.62, w * 0.5, h * 0.04);
  c.fillStyle = "#c4432c";
  c.beginPath();
  c.moveTo(w * 0.62, h * 0.74);
  c.lineTo(w * 0.78, h * 0.74);
  c.lineTo(w * 0.75, h * 0.765);
  c.lineTo(w * 0.65, h * 0.765);
  c.closePath();
  c.fill();
  grain(c, w, h, 24, 0.05);
}
