"use client";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { liveLinks, profile } from "@/content/profile";
import { registerStation } from "../camera/stations";
import { glowK, roomGlow } from "../lib/glow";
import { clickable } from "../lib/interact";
import { roundedPanel, roundedRect, slab, soft } from "../lib/shapes";
import { canvasTexture, FONT, fontsReady, roundRect, wrap } from "../lib/textures";
import { useRoom } from "../store";
import { DESK_Y } from "./Desk";
import { saigonDate, saigonTime } from "./Computer";

// The phone is an iPhone Pro in natural titanium, on a folding aluminium stand: flat sides, a black glass front with
// a thin even border and the Dynamic Island, the buttons down its sides and the three cameras on the back. Away from
// Online it shows the lock screen; at Online, a conversation with the links to find me.

const PW = 540, PH = 1170;
type Hit = { x: number; y: number; w: number; h: number; href: string };

/** in metres: the body, its corners and the rounding of its rim; the screen inside the border */
const P = { w: 0.0715, h: 0.1496, t: 0.00825, r: 0.0112, edge: 0.0009 };
const SCREEN = { w: 0.0677, h: 0.1458 };

const ISLAND = { w: 176, h: 52, y: 16 };
const GREY = "#8e8e93";

/** the screen's rounded corners, and the island over everything */
function finish(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = "rgba(255,255,255,.85)";
  roundRect(ctx, PW / 2 - 92, PH - 24, 184, 9, 4.5);
  ctx.fill();
  ctx.fillStyle = "#000";
  roundRect(ctx, PW / 2 - ISLAND.w / 2, ISLAND.y, ISLAND.w, ISLAND.h, ISLAND.h / 2);
  ctx.fill();
  ctx.beginPath();
  ctx.rect(0, 0, PW, PH);
  ctx.roundRect(0, 0, PW, PH, 74);
  ctx.fill("evenodd");
}

/** the time left of the island; signal, Wi-Fi and the battery right of it */
function statusBar(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = "#fff";
  ctx.font = `600 29px ${FONT.display()}`;
  ctx.textAlign = "center";
  ctx.fillText(saigonTime(), 98, 54);
  ctx.textAlign = "left";
  for (let i = 0; i < 4; i++) {
    roundRect(ctx, 372 + i * 9, 54 - (8 + i * 4), 6, 8 + i * 4, 2);
    ctx.fill();
  }
  ctx.strokeStyle = "#fff";
  ctx.lineWidth = 4;
  ctx.lineCap = "round";
  for (const r of [7, 14, 21]) {
    ctx.beginPath();
    ctx.arc(430, 57, r, -Math.PI * 0.76, -Math.PI * 0.24);
    ctx.stroke();
  }
  ctx.strokeStyle = "rgba(255,255,255,.45)";
  ctx.lineWidth = 2;
  roundRect(ctx, 458, 35, 42, 21, 6);
  ctx.stroke();
  roundRect(ctx, 461, 38, 36 * 0.82, 15, 3.5);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,.45)";
  roundRect(ctx, 502, 41, 3, 9, 1.5);
  ctx.fill();
}

/** locked: the wallpaper, the date over the time, a notification at the bottom, the torch and the camera */
function drawLock(ctx: CanvasRenderingContext2D) {
  const g = ctx.createLinearGradient(0, 0, 0, PH);
  g.addColorStop(0, "#1c2748");
  g.addColorStop(0.55, "#363a66");
  g.addColorStop(1, "#0c1828");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, PW, PH);
  const glow = (x: number, y: number, r: number, c: string) => {
    const rg = ctx.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, c);
    rg.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, PW, PH);
  };
  glow(110, 990, 540, "rgba(255,140,90,.42)");
  glow(470, 250, 470, "rgba(90,170,255,.32)");
  statusBar(ctx);

  ctx.textAlign = "center";
  ctx.fillStyle = "rgba(255,255,255,.92)";
  ctx.font = `600 32px ${FONT.display()}`;
  ctx.fillText(saigonDate(), PW / 2, 196);
  ctx.fillStyle = "#fff";
  ctx.font = `700 172px ${FONT.display()}`;
  ctx.fillText(saigonTime(), PW / 2, 372);

  // one notification, low on the screen
  ctx.fillStyle = "rgba(255,255,255,.17)";
  roundRect(ctx, 22, 808, PW - 44, 158, 40);
  ctx.fill();
  ctx.fillStyle = "#45e6d4";
  roundRect(ctx, 44, 836, 78, 78, 19);
  ctx.fill();
  ctx.fillStyle = "#0b0b0d";
  ctx.font = `800 40px ${FONT.display()}`;
  ctx.fillText("N", 83, 890);
  ctx.textAlign = "left";
  ctx.fillStyle = "#fff";
  ctx.font = `700 28px ${FONT.display()}`;
  ctx.fillText(profile.short, 142, 862);
  ctx.textAlign = "right";
  ctx.fillStyle = "rgba(255,255,255,.6)";
  ctx.font = `400 22px ${FONT.display()}`;
  ctx.fillText("now", PW - 46, 862);
  ctx.textAlign = "left";
  ctx.fillStyle = "rgba(255,255,255,.9)";
  ctx.font = `400 26px ${FONT.display()}`;
  wrap(ctx, "Chào bạn! Tap to find me online.", PW - 46 - 142).slice(0, 2).forEach((l, i) => ctx.fillText(l, 142, 900 + i * 34));

  // the torch and the camera
  for (const [x, torch] of [[96, true], [PW - 96, false]] as const) {
    ctx.fillStyle = "rgba(25,25,35,.5)";
    ctx.beginPath();
    ctx.arc(x, 1046, 48, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fff";
    if (torch) {
      roundRect(ctx, x - 10, 1018, 20, 14, 3); ctx.fill();
      roundRect(ctx, x - 7, 1033, 14, 32, 4); ctx.fill();
    } else {
      roundRect(ctx, x - 22, 1033, 44, 31, 7); ctx.fill();
      roundRect(ctx, x - 9, 1027, 18, 8, 3); ctx.fill();
      ctx.fillStyle = "rgba(25,25,35,.95)";
      ctx.beginPath(); ctx.arc(x, 1049, 9, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.textAlign = "center";
  ctx.font = `400 21px ${FONT.mono()}`;
  ctx.fillStyle = "rgba(255,255,255,.6)";
  ctx.fillText("tap to open · online", PW / 2, 1122);
  ctx.textAlign = "left";
  finish(ctx);
}

/** at Online, a conversation in Messages; `shown` messages have arrived so far. Returns where the link cards are. */
function drawChat(ctx: CanvasRenderingContext2D, shown: number, dots: number): Hit[] {
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, PW, PH);
  // the header: back, and who it is with, in the middle
  ctx.fillStyle = "#141416";
  ctx.fillRect(0, 0, PW, 214);
  ctx.fillStyle = "rgba(255,255,255,.1)";
  ctx.fillRect(0, 213, PW, 1);
  statusBar(ctx);
  ctx.fillStyle = "#0a84ff";
  ctx.font = `400 64px ${FONT.display()}`;
  ctx.fillText("‹", 24, 146);
  const ag = ctx.createLinearGradient(0, 84, 0, 164);
  ag.addColorStop(0, "#a3a3aa");
  ag.addColorStop(1, "#6c6c72");
  ctx.fillStyle = ag;
  ctx.beginPath();
  ctx.arc(PW / 2, 124, 40, 0, Math.PI * 2);
  ctx.fill();
  ctx.textAlign = "center";
  ctx.fillStyle = "#fff";
  ctx.font = `600 38px ${FONT.display()}`;
  ctx.fillText(profile.short.charAt(0), PW / 2, 138);
  ctx.font = `500 23px ${FONT.display()}`;
  ctx.fillText(`${profile.short} ›`, PW / 2, 196);
  ctx.fillStyle = GREY;
  ctx.font = `600 20px ${FONT.display()}`;
  ctx.fillText("iMessage", PW / 2, 258);
  ctx.font = `400 20px ${FONT.display()}`;
  ctx.fillText(`Today ${saigonTime()}`, PW / 2, 284);
  ctx.textAlign = "left";

  const links = liveLinks();
  const msgs: ({ text: string } | { label: string; value: string; href: string })[] = [
    { text: "Chào bạn! I'm Nhat." },
    { text: "Where to find me:" },
    ...links.map((l) => ({ label: l.label, value: l.value, href: l.href })),
    { text: `It's ${saigonTime()} here in Saigon (GMT+7).` },
  ];
  const hits: Hit[] = [];
  let y = 314;
  const maxW = PW - 150;
  msgs.slice(0, shown).forEach((msg) => {
    if ("text" in msg) {
      ctx.font = `400 28px ${FONT.display()}`;
      const lines = wrap(ctx, msg.text, maxW - 48);
      const w = Math.min(maxW, Math.max(...lines.map((l) => ctx.measureText(l).width)) + 48), h = lines.length * 38 + 28;
      ctx.fillStyle = "#262629";
      roundRect(ctx, 26, y, w, h, 34);
      ctx.fill();
      ctx.fillStyle = "#fff";
      lines.forEach((l, i) => ctx.fillText(l, 50, y + 46 + i * 38));
      y += h + 12;
    } else {
      // a link, as a card
      const h = 108, w = maxW;
      ctx.fillStyle = "#262629";
      roundRect(ctx, 26, y, w, h, 30);
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.font = `600 27px ${FONT.display()}`;
      ctx.fillText(msg.label, 52, y + 44);
      ctx.fillStyle = GREY;
      ctx.font = `400 23px ${FONT.display()}`;
      let v = msg.value;
      while (ctx.measureText(v).width > w - 96 && v.length > 4) v = v.slice(0, -2);
      ctx.fillText(v === msg.value ? v : v + "…", 52, y + 82);
      ctx.textAlign = "right";
      ctx.font = `500 30px ${FONT.display()}`;
      ctx.fillText("↗", 26 + w - 24, y + 66);
      ctx.textAlign = "left";
      hits.push({ x: 26, y, w, h, href: msg.href });
      y += h + 12;
    }
  });
  // still typing
  if (shown < msgs.length || dots >= 0) {
    ctx.fillStyle = "#262629";
    roundRect(ctx, 26, y, 110, 58, 29);
    ctx.fill();
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = i === dots % 3 ? "#c7c7cc" : "#5a5a5f";
      ctx.beginPath(); ctx.arc(58 + i * 23, y + 29, 7, 0, Math.PI * 2); ctx.fill();
    }
  }
  // the reply bar
  ctx.fillStyle = "#2c2c2e";
  ctx.beginPath();
  ctx.arc(56, PH - 82, 28, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#c7c7cc";
  ctx.fillRect(54, PH - 96, 4, 28);
  ctx.fillRect(42, PH - 84, 28, 4);
  ctx.strokeStyle = "#3a3a3c";
  ctx.lineWidth = 2;
  roundRect(ctx, 100, PH - 112, PW - 128, 60, 30);
  ctx.stroke();
  ctx.fillStyle = GREY;
  ctx.font = `400 26px ${FONT.display()}`;
  ctx.fillText("iMessage", 124, PH - 72);
  finish(ctx);
  return hits;
}

/** the cameras on the back, as you look at it: two down the left, one between them on the right; the flash and the
 * depth sensor on the right */
const LENSES: [number, number][] = [[-0.0093, 0.0093], [-0.0093, -0.0093], [0.0087, 0]];

/** where on the screen the conversation runs, in its pixels: from the first message to the last */
const TALK = { top: 300, bottom: 950 };

export default function Phone() {
  // the Online page frames the phone itself, not its stand, so the screen comes up close enough to read; on a short
  // screen, just the conversation on it
  const ref = useRef<THREE.Group>(null);
  useEffect(() => {
    const part = () => {
      const o = ref.current;
      if (!o) return null;
      o.updateWorldMatrix(true, false);
      const y = (px: number) => SCREEN.h / 2 - (px / PH) * SCREEN.h;
      return new THREE.Box3(new THREE.Vector3(-SCREEN.w / 2, y(TALK.bottom), -P.t / 2), new THREE.Vector3(SCREEN.w / 2, y(TALK.top), P.t / 2)).applyMatrix4(o.matrixWorld);
    };
    registerStation("online", ref.current, part);
    return () => registerStation("online", null);
  }, []);
  const screen = useMemo(() => canvasTexture(PW, PH), []);
  const m = useMemo(() => {
    // the glass lies on the body and the screen on the glass, a fraction of a millimetre apart: from across the room
    // the depth buffer can't tell layers that close apart and they flicker through each other, so each is also drawn
    // a little nearer than it is (the screen most)
    const scr = new THREE.MeshBasicMaterial({ map: screen.texture, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 });
    scr.color.setScalar(1.1);
    const env = roomGlow();
    const layer = { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 };
    return {
      titanium: new THREE.MeshStandardMaterial({ color: "#b8b3aa", roughness: 0.3, metalness: 0.8, envMap: env }),
      back: new THREE.MeshStandardMaterial({ color: "#c3beb5", roughness: 0.62, metalness: 0.15, envMap: env, ...layer }),
      glass: new THREE.MeshPhysicalMaterial({ color: "#050506", roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.03, envMap: env, ...layer }),
      lens: new THREE.MeshPhysicalMaterial({ color: "#0b0d14", roughness: 0.05, clearcoat: 1, envMap: env }),
      flash: new THREE.MeshStandardMaterial({ color: "#efe6cf", roughness: 0.4 }),
      stand: new THREE.MeshStandardMaterial({ color: "#cfd1d4", roughness: 0.35, metalness: 0.6, envMap: env }),
      screen: scr,
    };
  }, [screen]);
  const geo = useMemo(() => ({
    body: slab(P.w, P.h, P.t, P.r, P.edge),
    front: new THREE.ShapeGeometry(roundedRect(P.w - 0.0012, P.h - 0.0012, P.r - 0.0006), 12),
    // the screen's corners follow the body's, inside the border
    screen: roundedPanel(SCREEN.w, SCREEN.h, P.r - (P.w - SCREEN.w) / 2),
    back: new THREE.ShapeGeometry(roundedRect(P.w - 0.0014, P.h - 0.0014, P.r - 0.0007), 12),
    bump: slab(0.0378, 0.0378, 0.0016, 0.0098, 0.0005),
  }), []);
  const st = useRef({ key: "", mode: "", at: 0, hits: [] as Hit[], ready: false });
  useEffect(() => { fontsReady().then(() => { st.current.ready = true; st.current.key = ""; }); }, []);

  useFrame(({ clock }) => {
    const k = glowK();
    m.titanium.envMapIntensity = m.back.envMapIntensity = m.glass.envMapIntensity = m.lens.envMapIntensity = m.stand.envMapIntensity = k;
    const s = st.current, T = clock.elapsedTime;
    const mode = useRoom.getState().page === "online" ? "chat" : "lock";
    if (mode !== s.mode) { s.mode = mode; s.at = T; s.key = ""; }
    const t = T - s.at, total = liveLinks().length + 3;
    const shown = mode === "chat" ? Math.min(total, Math.floor((t - 0.5) / 0.55) + 1) : 0;
    const dots = shown < total ? Math.floor(T * 3) : -1;
    const key = `${mode}|${shown}|${dots}|${saigonTime()}|${s.ready}`;
    if (key === s.key) return;
    s.key = key;
    if (mode === "lock") drawLock(screen.ctx);
    else s.hits = drawChat(screen.ctx, Math.max(0, shown), dots);
    screen.texture.needsUpdate = true;
  });

  // at Online a click on a link card opens it; anywhere else the click falls through to the phone (go to Online)
  const onScreen = (e: ThreeEvent<MouseEvent>) => {
    if (useRoom.getState().page !== "online" || !e.uv || e.delta > 6) return;
    e.stopPropagation();
    const x = e.uv.x * PW, y = (1 - e.uv.y) * PH;
    const hit = st.current.hits.find((h) => x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h);
    if (hit) window.open(hit.href, hit.href.startsWith("mailto:") ? "_self" : "_blank", "noopener");
  };

  const camX = P.w / 2 - 0.0036 - 0.0189, camY = P.h / 2 - 0.0036 - 0.0189;
  return (
    <group position={[0.6, DESK_Y, -2.0]} rotation-y={-0.22} {...clickable("IPHONE · ONLINE", () => useRoom.getState().go("online"))}>
      {/* a folding stand */}
      <mesh position={[0, 0.004, 0.005]} castShadow receiveShadow material={m.stand}><primitive object={soft(0.07, 0.008, 0.08)} attach="geometry" /></mesh>
      <mesh position={[0, 0.045, -0.025]} rotation-x={-0.35} castShadow material={m.stand}><primitive object={soft(0.06, 0.09, 0.006)} attach="geometry" /></mesh>
      <mesh position={[0, 0.014, 0.03]} castShadow material={m.stand}><primitive object={soft(0.07, 0.012, 0.01)} attach="geometry" /></mesh>
      <group ref={ref} position={[0, 0.085, -0.006]} rotation-x={-0.36}>
        <mesh geometry={geo.body} castShadow material={m.titanium} />
        <mesh geometry={geo.front} position={[0, 0, P.t / 2 + 0.0002]} material={m.glass} />
        <mesh geometry={geo.screen} position={[0, 0, P.t / 2 + 0.0004]} material={m.screen} onClick={onScreen} />
        <mesh geometry={geo.back} position={[0, 0, -P.t / 2 - 0.0002]} rotation-y={Math.PI} material={m.back} />
        {/* the buttons: Action and the volume on the left, the side button and Camera Control on the right */}
        {[[-1, 0.043, 0.0068], [-1, 0.026, 0.0105], [-1, 0.012, 0.0105], [1, 0.03, 0.0165], [1, -0.022, 0.0115]].map(([s, y, len], i) => (
          <mesh key={i} position={[s * (P.w / 2 + 0.0002), y, 0]} material={m.titanium}><boxGeometry args={[0.0008, len, 0.0026]} /></mesh>
        ))}
        {/* the cameras, on the back */}
        <group position={[camX, camY, -P.t / 2]}>
          <mesh geometry={geo.bump} position={[0, 0, -0.0008]} material={m.back} />
          {LENSES.map(([bx, by], i) => (
            <group key={i} position={[-bx, by, -0.0022]}>
              <mesh rotation-x={Math.PI / 2} material={m.titanium}><cylinderGeometry args={[0.0071, 0.0071, 0.0022, 28]} /></mesh>
              <mesh position={[0, 0, -0.0012]} rotation-x={Math.PI / 2} material={m.lens}><cylinderGeometry args={[0.0054, 0.0054, 0.0004, 24]} /></mesh>
            </group>
          ))}
          <mesh position={[-0.0105, 0.0118, -0.0017]} rotation-x={Math.PI / 2} material={m.flash}><cylinderGeometry args={[0.0026, 0.0026, 0.0003, 16]} /></mesh>
          <mesh position={[-0.0105, -0.0118, -0.0017]} rotation-x={Math.PI / 2} material={m.lens}><cylinderGeometry args={[0.0026, 0.0026, 0.0003, 16]} /></mesh>
        </group>
      </group>
    </group>
  );
}
