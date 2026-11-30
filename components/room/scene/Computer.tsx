"use client";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { jobs, profile } from "@/content/profile";
import { registerStation } from "../camera/stations";
import { glowK, roomGlow } from "../lib/glow";
import { clickable } from "../lib/interact";
import { roundedRect, slab } from "../lib/shapes";
import { canvasTexture, FONT, fontsReady, rng, roundRect } from "../lib/textures";
import { useRoom } from "../store";
import { DESK_Y } from "./Desk";

// The computer is an iMac in silver, shaped like the 24-inch one but bigger: the screen in its white border behind one
// sheet of glass, the aluminium chin under it, a thin body, on a stand bent from a single plate. In front of it on the
// leather mat, a Magic Keyboard and a Magic Mouse. Away from About the screen is locked; at About a terminal types out
// who I am.

const SW = 1024, SH = 576; // the screen's pixels, 16:9
const TZ = profile.timeZone;
export const saigonTime = (d = new Date()) => new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false }).format(d);
/** "Thứ Hai, 30 tháng 11" */
export const saigonDate = (d = new Date()) => {
  const s = new Intl.DateTimeFormat("vi-VN", { timeZone: TZ, weekday: "long", day: "numeric", month: "long" }).format(d);
  return s.charAt(0).toUpperCase() + s.slice(1);
};
const saigonDay = (d = new Date()) => new Intl.DateTimeFormat("vi-VN", { timeZone: TZ, weekday: "short", day: "numeric", month: "short" }).format(d);

// what the terminal types at About: commands type out, their output appears line by line
const COLS = 62;
const wrapCols = (s: string) => {
  const out: string[] = [];
  let line = "";
  for (const w of s.split(" ")) {
    if ((line + " " + w).trim().length > COLS && line) { out.push(line); line = w; } else line = (line + " " + w).trim();
  }
  out.push(line);
  return out;
};
const SCRIPT: { cmd: string; out: string[] }[] = [
  { cmd: "whoami", out: [`${profile.name} · ${profile.role}`, profile.location] },
  { cmd: "cat about.txt", out: [...wrapCols(profile.about[0]), ...wrapCols(profile.about[1])] },
  { cmd: "ls work/", out: [jobs.map((j) => `${j.id}/`).join("  ")] },
  { cmd: "cat education.txt", out: [profile.education.school, `Bachelor's, Information Technology · ${profile.education.years}`] },
];
const TYPE_CPS = 30, LINE_GAP = 0.07, PAUSE = 0.45;

/** the lines visible `t` seconds into the session, and whether the last one is still being typed */
function termAt(t: number) {
  const lines: { kind: "cmd" | "out"; text: string }[] = [];
  let clock = 0.3;
  for (const step of SCRIPT) {
    const typed = Math.floor((t - clock) * TYPE_CPS);
    if (typed < 0) { lines.push({ kind: "cmd", text: "" }); return { lines, typing: false }; }
    if (typed < step.cmd.length) { lines.push({ kind: "cmd", text: step.cmd.slice(0, typed) }); return { lines, typing: true }; }
    lines.push({ kind: "cmd", text: step.cmd });
    clock += step.cmd.length / TYPE_CPS + 0.25;
    for (const o of step.out) {
      if (t < clock) return { lines, typing: false };
      lines.push({ kind: "out", text: o });
      clock += LINE_GAP;
    }
    lines.push({ kind: "out", text: "" });
    clock += PAUSE;
  }
  lines.push({ kind: "cmd", text: "" });
  return { lines, typing: false };
}

/** the wallpaper: the view from the window, simplified */
function drawWall(ctx: CanvasRenderingContext2D) {
  const horizon = SH * 0.66;
  const g = ctx.createLinearGradient(0, 0, 0, horizon);
  g.addColorStop(0, "#6f9fd2");
  g.addColorStop(1, "#d8e5ef");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, SW, horizon);
  const lake = ctx.createLinearGradient(0, horizon, 0, SH);
  lake.addColorStop(0, "#b5cbdd");
  lake.addColorStop(1, "#7d9fbe");
  ctx.fillStyle = lake;
  ctx.fillRect(0, horizon, SW, SH - horizon);
  // a snowy ridge: rock, then snow wherever it rises above a line
  const r = rng(5), ridge: [number, number][] = [];
  for (let x = 0, y = horizon - 55; x <= SW + 40; x += 28) {
    y = Math.max(horizon - 170, Math.min(horizon - 18, y + (r() - 0.5) * 64));
    ridge.push([x, y]);
  }
  const mountains = () => { ctx.beginPath(); ctx.moveTo(0, horizon); ridge.forEach(([x, y]) => ctx.lineTo(x, y)); ctx.lineTo(SW, horizon); ctx.closePath(); };
  ctx.fillStyle = "#8494b0";
  mountains();
  ctx.fill();
  ctx.save();
  mountains();
  ctx.clip();
  ctx.fillStyle = "#f1f4f8";
  ctx.fillRect(0, 0, SW, horizon - 100);
  ctx.restore();
  ctx.fillStyle = "rgba(60,90,80,.55)";
  ctx.fillRect(0, horizon - 6, SW, 8);
}

/** locked, the way a Mac locks: the date and the time large over the wallpaper, and at the bottom who's signed in */
function drawLock(ctx: CanvasRenderingContext2D) {
  drawWall(ctx);
  ctx.textAlign = "center";
  ctx.shadowColor = "rgba(30,50,80,.35)";
  ctx.shadowBlur = 16;
  ctx.fillStyle = "#ffffff";
  ctx.font = `600 24px ${FONT.display()}`;
  ctx.fillText(saigonDate(), SW / 2, 74);
  ctx.font = `700 132px ${FONT.display()}`;
  ctx.fillText(saigonTime(), SW / 2, 196);
  ctx.shadowBlur = 10;
  ctx.fillStyle = "rgba(255,255,255,.94)";
  ctx.beginPath();
  ctx.arc(SW / 2, 408, 30, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = "#56708f";
  ctx.font = `700 28px ${FONT.display()}`;
  ctx.fillText(profile.short.charAt(0), SW / 2, 418);
  ctx.shadowBlur = 12;
  ctx.fillStyle = "#ffffff";
  ctx.font = `600 20px ${FONT.display()}`;
  ctx.fillText(profile.name, SW / 2, 466);
  ctx.shadowBlur = 0;
  ctx.fillStyle = "rgba(255,255,255,.3)";
  roundRect(ctx, SW / 2 - 118, 484, 236, 32, 16);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,.95)";
  ctx.font = `400 15px ${FONT.mono()}`;
  ctx.fillText("click to open · about", SW / 2, 505);
  ctx.textAlign = "left";
}

/** at About: the menu bar along the top and a Terminal window over the wallpaper */
function drawTerm(ctx: CanvasRenderingContext2D, t: number, blink: boolean) {
  drawWall(ctx);
  ctx.fillStyle = "rgba(20,30,50,.16)";
  ctx.fillRect(0, 0, SW, SH);
  // the menu bar
  ctx.fillStyle = "rgba(246,248,250,.55)";
  ctx.fillRect(0, 0, SW, 26);
  ctx.fillStyle = "#1d1d1f";
  ctx.textBaseline = "middle";
  ctx.font = `700 15px ${FONT.display()}`;
  let x = 20;
  ctx.fillText("Terminal", x, 14);
  x += ctx.measureText("Terminal").width + 22;
  ctx.font = `400 15px ${FONT.display()}`;
  for (const item of ["Shell", "Edit", "View", "Window", "Help"]) {
    ctx.fillText(item, x, 14);
    x += ctx.measureText(item).width + 20;
  }
  ctx.textAlign = "right";
  ctx.fillText(`${saigonDay()}   ${saigonTime()}`, SW - 20, 14);
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";

  // the window, with its shadow
  const wx = 30, wy = 44, ww = SW - 60, wh = SH - wy - 24;
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,.45)";
  ctx.shadowBlur = 34;
  ctx.shadowOffsetY = 12;
  ctx.fillStyle = "#14161c";
  roundRect(ctx, wx, wy, ww, wh, 12);
  ctx.fill();
  ctx.restore();
  ctx.save();
  roundRect(ctx, wx, wy, ww, wh, 12);
  ctx.clip();
  ctx.fillStyle = "#24272f";
  ctx.fillRect(wx, wy, ww, 36);
  ctx.restore();
  for (const [i, c] of ["#ff5f57", "#febc2e", "#28c840"].entries()) {
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.arc(wx + 22 + i * 22, wy + 18, 6.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = "#8d919c";
  ctx.font = `500 15px ${FONT.mono()}`;
  ctx.textAlign = "center";
  ctx.fillText("nhat — zsh — 80×24", SW / 2, wy + 23);
  ctx.textAlign = "left";

  const { lines, typing } = termAt(t);
  const LH = 29, first = wy + 36 + 34, max = Math.floor((wy + wh - 14 - (first - 22)) / LH), from = Math.max(0, lines.length - max);
  ctx.font = `400 23px ${FONT.mono()}`;
  let y = first;
  lines.slice(from).forEach((l, i, arr) => {
    let x = wx + 24;
    if (l.kind === "cmd") {
      ctx.fillStyle = "#7ee787"; ctx.fillText("nhat@saigon", x, y); x += ctx.measureText("nhat@saigon").width;
      ctx.fillStyle = "#79c0ff"; ctx.fillText(" ~ ", x, y); x += ctx.measureText(" ~ ").width;
      ctx.fillStyle = "#e6e1d6"; ctx.fillText("% " + l.text, x, y); x += ctx.measureText("% " + l.text).width;
      if (i === arr.length - 1 && (typing || blink)) { ctx.fillStyle = "#ffb35a"; ctx.fillRect(x + 2, y - 20, 12, 26); }
    } else {
      ctx.fillStyle = "#c9c2b4"; ctx.fillText(l.text, x, y);
    }
    y += LH;
  });
}

/** a Magic Keyboard from above: white keys on the silver deck, the function row half height, Touch ID at its end, and
 * the arrows in an inverted T */
function drawKeys(ctx: CanvasRenderingContext2D, w: number) {
  ctx.fillStyle = "#aeb2b8";
  ctx.fillRect(0, 0, w, ctx.canvas.height);
  const U = 66, GAP = 6, x0 = (w - 14.5 * U) / 2;
  const key = (x: number, y: number, kw: number, kh: number, label: string) => {
    ctx.fillStyle = "rgba(60,64,70,.28)";
    roundRect(ctx, x + 1, y + 2, kw, kh, 7);
    ctx.fill();
    ctx.fillStyle = "#fbfbfa";
    roundRect(ctx, x, y, kw, kh, 7);
    ctx.fill();
    if (label === "id") {
      ctx.strokeStyle = "#b3b7bd";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x + kw / 2, y + kh / 2, kh * 0.3, 0, Math.PI * 2);
      ctx.stroke();
      return;
    }
    if (!label) return;
    ctx.fillStyle = "#71757b";
    if ([...label].length === 1) {
      ctx.font = `500 ${kh < 40 ? 12 : 19}px ${FONT.display()}`;
      ctx.textAlign = "center";
      ctx.fillText(label, x + kw / 2, y + kh / 2 + (kh < 40 ? 4 : 7));
    } else {
      ctx.font = `400 ${kh < 40 ? 10 : 11}px ${FONT.display()}`;
      ctx.textAlign = kh < 40 ? "center" : "left";
      ctx.fillText(label, kh < 40 ? x + kw / 2 : x + 6, kh < 40 ? y + kh / 2 + 4 : y + kh - 7);
    }
    ctx.textAlign = "left";
  };
  const one = (s: string): [number, string][] => [...s].map((c) => [1, c]);
  const rows: [number, string][][] = [
    [[1.5, "esc"], ...Array.from({ length: 12 }, (_, i): [number, string] => [1, `F${i + 1}`]), [1, "id"]],
    [[1, "`"], ...one("1234567890-="), [1.5, "delete"]],
    [[1.5, "tab"], ...one("QWERTYUIOP[]\\")],
    [[1.75, "caps lock"], ...one("ASDFGHJKL;'"), [1.75, "return"]],
    [[2.25, "shift"], ...one("ZXCVBNM,./"), [2.25, "shift"]],
    [[1, "fn"], [1, "control"], [1, "option"], [1.25, "command"], [5, ""], [1.25, "command"], [1, "option"]],
  ];
  let y = 12;
  rows.forEach((row, r) => {
    const rh = r === 0 ? U * 0.55 : U;
    let x = x0;
    for (const [u, label] of row) {
      key(x, y, u * U - GAP, rh - GAP, label);
      x += u * U;
    }
    // the arrows: left and right half height, up over down between them
    if (r === rows.length - 1) {
      const hh = rh / 2;
      key(x, y + hh, U - GAP, hh - GAP, "◀");
      key(x + U, y, U - GAP, hh - GAP, "▲");
      key(x + U, y + hh, U - GAP, hh - GAP, "▼");
      key(x + 2 * U, y + hh, U - GAP, hh - GAP, "▶");
    }
    y += rh;
  });
}

/** the iMac is drawn at the 24-inch one's size and shown 1.4 times as big: a screen of about 33 inches, the size of
 * the monitor it replaced */
const IMAC_SCALE = 1.4;
// the iMac, in metres: the body, its corners and its rim, the chin, the screen, and where it sits on its stand
const IW = 0.547, IH = 0.384, IT = 0.0115, IR = 0.021, EDGE = 0.0028, CHIN = 0.062;
const SCR_W = 0.5215, SCR_H = 0.2933, SCR_Y = CHIN + (IH - EDGE - CHIN) / 2;
/** the bottom of the body above the desk, and where on its back the stand holds it */
const LIFT = 0.077, ATTACH = 0.207;
const STAND = { w: 0.15, t: 0.005, r: 0.016, lean: THREE.MathUtils.degToRad(19), foot: 0.147 };

/** the stand, bent from one aluminium plate: a foot flat on the desk and, from its back edge, an arm leaning forward up
 * to the back of the body. Its side profile in (z, y) with the bend's centre at z = 0, extruded across. Also returns
 * where the arm's front meets the body. */
function standGeometry() {
  const { w, t: T, r: R, lean, foot } = STAND;
  const s = Math.sin(lean), c = Math.cos(lean), cy = T + R, tip = foot - R - T, top = ATTACH + 0.012;
  const sh = new THREE.Shape();
  sh.moveTo(tip - 0.004, 0);
  sh.lineTo(0, 0);
  // round the outside of the bend and up the back of the arm
  sh.absarc(0, cy, R + T, -Math.PI / 2, Math.PI - lean, true);
  const back = new THREE.Vector2(-(R + T) * c, cy + (R + T) * s);
  const up = (top - back.y) / c;
  sh.lineTo(back.x + up * s, top);
  sh.lineTo(back.x + up * s + T * c, top - T * s);
  // down the front of the arm and round the inside of the bend
  const front = new THREE.Vector2(-R * c, cy + R * s);
  sh.lineTo(front.x, front.y);
  sh.absarc(0, cy, R, Math.PI - lean, -Math.PI / 2, false);
  sh.lineTo(tip - 0.004, T);
  sh.quadraticCurveTo(tip, T, tip, T / 2);
  sh.quadraticCurveTo(tip, 0, tip - 0.004, 0);
  const bev = 0.0008;
  const g = new THREE.ExtrudeGeometry(sh, { depth: w - 2 * bev, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 2, curveSegments: 18 });
  g.translate(0, 0, -(w - 2 * bev) / 2);
  g.rotateY(-Math.PI / 2);
  const k = (ATTACH - front.y) / c;
  return { geo: g, backZ: front.x + k * s, foot: [-(R + T), tip] as const };
}

/** the keyboard: a thin wedge, 4 mm at the front and 11 mm at the back, flat underneath */
const KB = { w: 0.279, d: 0.115, front: 0.0041, back: 0.0109, bev: 0.0008 };
const KB_SLOPE = Math.atan((KB.back - KB.front) / KB.d), KB_MID = (KB.front + KB.back) / 2 + KB.bev;
function keyboardGeometry() {
  const { w, d, front: F, back: B, bev } = KB, z0 = d / 2, r = 0.0018;
  const top = (z: number) => F + ((B - F) * (z0 - z)) / d;
  const sh = new THREE.Shape();
  sh.moveTo(z0 - r, 0);
  sh.lineTo(-z0 + r, 0);
  sh.quadraticCurveTo(-z0, 0, -z0, r);
  sh.lineTo(-z0, B - r);
  sh.quadraticCurveTo(-z0, B, -z0 + r, top(-z0 + r));
  sh.lineTo(z0 - r, top(z0 - r));
  sh.quadraticCurveTo(z0, F, z0, F - r);
  sh.lineTo(z0, r);
  sh.quadraticCurveTo(z0, 0, z0 - r, 0);
  const g = new THREE.ExtrudeGeometry(sh, { depth: w - 2 * bev, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 2, curveSegments: 6 });
  g.translate(0, 0, -(w - 2 * bev) / 2);
  g.rotateY(-Math.PI / 2);
  return g;
}

export default function Computer() {
  const ref = useRef<THREE.Group>(null);
  useEffect(() => { registerStation("about", ref.current); return () => registerStation("about", null); }, []);

  const screen = useMemo(() => canvasTexture(SW, SH), []);
  const m = useMemo(() => {
    const keys = canvasTexture(1024, 404, (ctx, w) => drawKeys(ctx, w)).texture;
    const scr = new THREE.MeshBasicMaterial({ map: screen.texture, toneMapped: true });
    scr.color.setScalar(1.05);
    // the window is behind it, so its face would be in shade with nothing to reflect: give it the room to see
    const env = roomGlow();
    return {
      alu: new THREE.MeshStandardMaterial({ color: "#d4d6d9", roughness: 0.3, metalness: 0.55, envMap: env }),
      // the white border round the screen, under the front glass
      bezel: new THREE.MeshPhysicalMaterial({ color: "#f3f3f1", roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.05, envMap: env }),
      black: new THREE.MeshStandardMaterial({ color: "#0d0e10", roughness: 0.2, envMap: env }),
      // a touch under white, so the gaps between the keys and their letters still show in full daylight
      keys: new THREE.MeshStandardMaterial({ map: keys, color: "#e4e4e2", roughness: 0.42, envMap: env }),
      mouse: new THREE.MeshPhysicalMaterial({ color: "#f5f5f3", roughness: 0.25, clearcoat: 0.8, clearcoatRoughness: 0.12, envMap: env }),
      mat: new THREE.MeshPhysicalMaterial({ color: "#7a4528", roughness: 0.55, clearcoat: 0.25, clearcoatRoughness: 0.5 }),
      screen: scr,
    };
  }, [screen]);
  const geo = useMemo(() => {
    const body = slab(IW, IH, IT, IR, EDGE);
    body.translate(0, IH / 2, IT / 2);
    return {
      body,
      glass: new THREE.ShapeGeometry(roundedRect(IW - 2 * EDGE, IH - EDGE - CHIN, IR - EDGE, 0), 10),
      stand: standGeometry(),
      keyboard: keyboardGeometry(),
      mat: new RoundedBoxGeometry(0.9, 0.004, 0.36, 2, 0.0019),
    };
  }, []);

  const st = useRef({ mode: "", key: "", openedAt: 0, ready: false });
  useEffect(() => { fontsReady().then(() => { st.current.ready = true; st.current.key = ""; }); }, []);

  useFrame(({ clock }) => {
    // the aluminium and the glass reflect the room as bright as the room is
    const k = glowK();
    m.alu.envMapIntensity = m.black.envMapIntensity = m.mouse.envMapIntensity = k;
    m.bezel.envMapIntensity = 1.3 * k;
    m.keys.envMapIntensity = 0.6 * k;
    const s = st.current, T = clock.elapsedTime;
    const about = useRoom.getState().page === "about";
    const mode = about ? "term" : "lock";
    if (mode !== s.mode) { s.mode = mode; s.openedAt = T; s.key = ""; }
    // redraw only when something on the screen changed
    let key: string;
    if (mode === "lock") key = saigonTime() + s.ready;
    else {
      const t = T - s.openedAt, blink = Math.floor(T * 1.9) % 2 === 0;
      key = `${termAt(t).lines.reduce((n, l) => n + l.text.length + 1, 0)}|${blink}|${saigonTime()}|${s.ready}`;
      if (key !== s.key) drawTerm(screen.ctx, t, blink);
    }
    if (key === s.key) return;
    if (mode === "lock") drawLock(screen.ctx);
    s.key = key;
    screen.texture.needsUpdate = true;
  });

  const props = clickable("IMAC · ABOUT", () => useRoom.getState().go("about"));
  const [footBack, footFront] = geo.stand.foot;
  return (
    <group>
      {/* the iMac on its stand, its foot centred on the desk: what the About page frames */}
      <group ref={ref} position={[0, DESK_Y, -2.1]} scale={IMAC_SCALE} {...props}>
        <group position={[0, 0, -(footBack + footFront) / 2]}>
          <mesh geometry={geo.stand.geo} castShadow receiveShadow material={m.alu} />
          <group position={[0, ATTACH, geo.stand.backZ]} rotation-x={-0.035}>
            <group position={[0, LIFT - ATTACH, 0]}>
              <mesh geometry={geo.body} castShadow receiveShadow material={m.alu} />
              <mesh geometry={geo.glass} position={[0, CHIN + (IH - EDGE - CHIN) / 2, IT + 0.0002]} material={m.bezel} />
              <mesh position={[0, SCR_Y, IT + 0.0004]} material={m.black}><planeGeometry args={[SCR_W + 0.0026, SCR_H + 0.0026]} /></mesh>
              <mesh position={[0, SCR_Y, IT + 0.0006]} material={m.screen}><planeGeometry args={[SCR_W, SCR_H]} /></mesh>
            </group>
          </group>
        </group>
      </group>
      {/* the leather mat, the keyboard and the mouse */}
      <mesh geometry={geo.mat} position={[0.05, DESK_Y + 0.002, -1.8]} receiveShadow material={m.mat} />
      <group {...props}>
        <group position={[-0.05, DESK_Y + 0.004, -1.79]}>
          <mesh geometry={geo.keyboard} castShadow receiveShadow material={m.alu} />
          <mesh position={[0, KB_MID + 0.0004, 0]} rotation-x={-Math.PI / 2 + KB_SLOPE} material={m.keys}><planeGeometry args={[0.271, 0.107]} /></mesh>
        </group>
        {/* the mouse: a low white shell, all one smooth curve */}
        <mesh position={[0.2, DESK_Y + 0.0043, -1.785]} rotation-y={-0.08} scale={[0.0286, 0.0213, 0.0567]} castShadow material={m.mouse}>
          <sphereGeometry args={[1, 36, 18]} />
        </mesh>
      </group>
    </group>
  );
}
