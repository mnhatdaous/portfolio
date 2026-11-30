"use client";
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { sound } from "../lib/audio";
import { glowK, roomGlow } from "../lib/glow";
import { clickable } from "../lib/interact";
import { music, toggleMusic } from "../lib/music";
import { soft } from "../lib/shapes";
import { canvasTexture, FONT, rng } from "../lib/textures";
import { ROOM } from "./Room";

// A record player on a black steel stand by the back wall, where the guitar stood: a frame of thin square tubes crossed
// on its sides, a smoked glass top, an open wire shelf, and a row of records standing below it, the front one turned to
// show its sleeve. On the glass, a black turntable with its clear lid propped open. A click on any of it plays the
// music or stops it: the arm swings over and sets down, the record turns, and stopping, the arm lifts and goes home.
// Its own coordinates: x across (to the right as you face it), y up, z out of its front.

const W = 0.52, D = 0.38, H = 0.62, T = 0.012;
/** the wire shelf, and the rack the records stand on */
const SHELF = 0.4, FLOOR = 0.03, RACK_TOP = FLOOR + T / 2 + 0.0045;
/** an LP's sleeve */
const LP = 0.314;
const SLEEVES = ["#2b2b2e", "#c9b79c", "#8c2f2a", "#2f4f6f", "#d6cfc2", "#b8892d", "#556b4e", "#1c1c1f", "#a05a3a", "#e6e0d4", "#3d3d5c", "#7a6a58", "#5d2f3f", "#9aa7a0"];

/** the turntable, in its own frame on the glass: the platter left of centre, the arm's pivot back on the right; the arm
 * swings PLAY radians from its rest to the first groove */
const PLATTER = { x: -0.05, r: 0.152 };
const ARM = { x: 0.145, z: -0.08, len: 0.23, y: 0.1353, play: 0.52 };
const DECK_TOP = 0.083;

/** the steel frame, merged into one: legs, three rings of rails, crosses on the sides, and the rods of the shelf and
 * the rack */
function frameGeometry() {
  const parts: THREE.BufferGeometry[] = [];
  const box = (w: number, h: number, d: number, x: number, y: number, z: number) => parts.push(new THREE.BoxGeometry(w, h, d).translate(x, y, z));
  const rod = (a: THREE.Vector3, b: THREE.Vector3, r: number) => {
    const dir = b.clone().sub(a), mid = a.clone().add(b).multiplyScalar(0.5);
    const g = new THREE.CylinderGeometry(r, r, dir.length(), 6, 1);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()));
    parts.push(g.translate(mid.x, mid.y, mid.z));
  };
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const x = W / 2 - T / 2, z = D / 2 - T / 2, top = H - T / 2;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(T, H, T, sx * x, H / 2, sz * z);
  for (const y of [FLOOR, SHELF, top]) {
    for (const sz of [-1, 1]) box(W - 2 * T, T, T, 0, y, sz * z);
    for (const sx of [-1, 1]) box(T, T, D - 2 * T, sx * x, y, 0);
  }
  for (const sx of [-1, 1]) {
    for (const [y0, y1] of [[FLOOR, SHELF], [SHELF, top]]) {
      rod(V(sx * x, y0, -z), V(sx * x, y1, z), 0.0032);
      rod(V(sx * x, y0, z), V(sx * x, y1, -z), 0.0032);
    }
  }
  for (let i = 1; i < 12; i++) rod(V(-x + (i / 12) * 2 * x, SHELF + T / 2 + 0.0025, -z), V(-x + (i / 12) * 2 * x, SHELF + T / 2 + 0.0025, z), 0.0024);
  for (let i = 1; i < 7; i++) rod(V(-x, FLOOR + T / 2 + 0.002, -z + (i / 7) * 2 * z), V(x, FLOOR + T / 2 + 0.002, -z + (i / 7) * 2 * z), 0.0024);
  return mergeGeometries(parts);
}

/** the record from above: fine grooves with darker gaps between the tracks, and a terracotta label */
function recordTexture() {
  return canvasTexture(512, 512, (ctx, w) => {
    const c = w / 2, r = rng(61);
    ctx.fillStyle = "#0c0c0d";
    ctx.fillRect(0, 0, w, w);
    for (let k = c * 0.36; k < c * 0.985; k += 1.3) {
      ctx.strokeStyle = `rgba(255,255,255,${0.025 + 0.035 * r()})`;
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.arc(c, c, k, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.strokeStyle = "rgba(0,0,0,.85)";
    ctx.lineWidth = 2.2;
    for (const k of [0.49, 0.6, 0.71, 0.83]) {
      ctx.beginPath();
      ctx.arc(c, c, c * k, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = "#c0632b";
    ctx.beginPath();
    ctx.arc(c, c, c * 0.33, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#f1e3c8";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(c, c, c * 0.29, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "#f1e3c8";
    ctx.textAlign = "center";
    ctx.font = `700 15px ${FONT.mono()}`;
    ctx.fillText("SIDE A", c, c - 30);
    ctx.font = `400 13px ${FONT.mono()}`;
    ctx.fillText("33⅓", c, c + 38);
    ctx.fillStyle = "#0c0c0d";
    ctx.beginPath();
    ctx.arc(c, c, 5, 0, Math.PI * 2);
    ctx.fill();
  }).texture;
}

/** the sleeve turned to face the room: a cream ground, a low terracotta sun, a dark teal sea and a few thin lines */
function coverTexture() {
  return canvasTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = "#ece3d0";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#d1653a";
    ctx.beginPath();
    ctx.arc(w * 0.38, h * 0.47, w * 0.24, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#1f4a4f";
    ctx.fillRect(0, h * 0.58, w, h * 0.42);
    ctx.strokeStyle = "#ece3d0";
    ctx.lineWidth = 5;
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.moveTo(w * 0.08, h * (0.66 + i * 0.065));
      ctx.lineTo(w * (0.52 + i * 0.08), h * (0.66 + i * 0.065));
      ctx.stroke();
    }
    ctx.strokeStyle = "#1d1d1f";
    ctx.lineWidth = 2;
    ctx.strokeRect(w * 0.06, h * 0.06, w * 0.88, h * 0.88);
  }).texture;
}

export function RecordPlayer() {
  const m = useMemo(() => {
    const env = roomGlow();
    const vinylSide = new THREE.MeshStandardMaterial({ color: "#0b0b0c", roughness: 0.3 });
    const edge = new THREE.MeshStandardMaterial({ color: "#d9cfbd", roughness: 0.8 });
    return {
      steel: new THREE.MeshStandardMaterial({ color: "#151517", roughness: 0.45, metalness: 0.5, envMap: env }),
      glass: new THREE.MeshStandardMaterial({ color: "#5d686d", roughness: 0.05, metalness: 0.2, envMap: env, transparent: true, opacity: 0.5, depthWrite: false }),
      plinth: new THREE.MeshStandardMaterial({ color: "#19191b", roughness: 0.32, metalness: 0.1, envMap: env }),
      base: new THREE.MeshStandardMaterial({ color: "#111113", roughness: 0.55, envMap: env }),
      alu: new THREE.MeshStandardMaterial({ color: "#c6c9cd", roughness: 0.25, metalness: 0.85, envMap: env }),
      black: new THREE.MeshStandardMaterial({ color: "#121214", roughness: 0.4 }),
      felt: new THREE.MeshStandardMaterial({ color: "#1a1a1a", roughness: 0.95 }),
      record: [vinylSide, new THREE.MeshStandardMaterial({ map: recordTexture(), roughness: 0.3, envMap: env }), vinylSide],
      acrylic: new THREE.MeshStandardMaterial({ color: "#e2e8ec", roughness: 0.04, envMap: env, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }),
      hidden: new THREE.MeshBasicMaterial({ visible: false }),
      led: new THREE.MeshBasicMaterial({ color: new THREE.Color("#3a2a24") }),
      sleeves: new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.8 }),
      cover: [edge, edge, edge, edge, new THREE.MeshStandardMaterial({ map: coverTexture(), roughness: 0.7 }), edge],
    };
  }, []);

  const g = useMemo(() => {
    // the records standing in a row from the left, each its own thickness and a hair out of line
    const r = rng(77), sleeves: { x: number; t: number; z: number; tilt: number; color: string }[] = [];
    for (let x = -W / 2 + T + 0.004; x < W / 2 - T - 0.02;) {
      const t = 0.0032 + r() * 0.0026;
      sleeves.push({ x: x + t / 2, t, z: (r() - 0.5) * 0.008, tilt: (r() - 0.5) * 0.012, color: SLEEVES[Math.floor(r() * SLEEVES.length)] });
      x += t + 0.0004;
    }
    return { frame: frameGeometry(), sleeves };
  }, []);
  const rows = useMemo(() => {
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, LP, LP), m.sleeves, g.sleeves.length);
    const o = new THREE.Object3D(), c = new THREE.Color();
    g.sleeves.forEach((s, i) => {
      o.position.set(s.x, RACK_TOP + LP / 2, s.z);
      o.rotation.set(0, 0, s.tilt);
      o.scale.set(s.t, 1, 1);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
      mesh.setColorAt(i, c.set(s.color));
    });
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }, [g, m]);

  const platter = useRef<THREE.Group>(null), arm = useRef<THREE.Group>(null), lift = useRef<THREE.Group>(null);
  const st = useRef({ spin: 0, angle: 0, swing: 0 });
  useFrame((_, dt) => {
    const k = glowK();
    m.steel.envMapIntensity = m.plinth.envMapIntensity = m.base.envMapIntensity = m.alu.envMapIntensity = k;
    m.glass.envMapIntensity = m.acrylic.envMapIntensity = (m.record[1] as THREE.MeshStandardMaterial).envMapIntensity = 1.4 * k;
    const on = music.playing() && music.spinning(), s = st.current;
    // the arm swings over and sets down, and the platter comes up to speed; stopping, the arm lifts and goes home as
    // the platter runs down
    s.swing += ((on ? 1 : 0) - s.swing) * Math.min(1, dt * 3);
    s.spin += ((on ? 1 : 0) - s.spin) * Math.min(1, dt * (on ? 1.8 : 1.1));
    s.angle += s.spin * ((33.333 / 60) * Math.PI * 2) * dt;
    if (platter.current) platter.current.rotation.y = -s.angle;
    if (arm.current) arm.current.rotation.y = -ARM.play * s.swing;
    if (lift.current) lift.current.rotation.x = 0.026 * THREE.MathUtils.smoothstep(s.swing, 0.86, 0.99);
    m.led.color.set(on ? "#bdf5dc" : "#3a2a24");
  });

  const label = () => (music.playing() && music.spinning() ? "RECORD PLAYER · STOP THE MUSIC" : "RECORD PLAYER · PLAY THE MUSIC");
  const act = () => {
    const was = music.playing() && music.spinning();
    toggleMusic();
    sound.needle(!was);
  };

  const shell = 0.0035;
  return (
    // against the back wall, facing into the room, a hand's width out so the open lid clears the wall
    <group position={[0.18, 0, ROOM.z1 - 0.04 - D / 2]} rotation-y={Math.PI} {...clickable(label, act)}>
      <mesh geometry={g.frame} castShadow receiveShadow material={m.steel} />
      <mesh position={[0, H + 0.004, 0]} receiveShadow material={m.glass}><boxGeometry args={[W - 0.006, 0.008, D - 0.006]} /></mesh>
      <primitive object={rows} />
      {/* the front record, turned to show its sleeve, leaning back on the row */}
      <mesh position={[0.085, RACK_TOP + LP / 2 - 0.0004, D / 2 - T - 0.011]} rotation-x={-0.05} castShadow receiveShadow material={m.cover}>
        <boxGeometry args={[LP, LP, 0.004]} />
      </mesh>

      <group position={[0, H + 0.008, 0.02]}>
        {/* feet, the base and the deck */}
        {[[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([sx, sz], i) => (
          <mesh key={i} position={[sx * 0.18, 0.006, sz * 0.13]} material={m.black}><cylinderGeometry args={[0.02, 0.022, 0.012, 20]} /></mesh>
        ))}
        <mesh position={[0, 0.0345, 0]} castShadow receiveShadow material={m.base}><primitive object={soft(0.44, 0.045, 0.34, 0.006)} attach="geometry" /></mesh>
        <mesh position={[0, 0.07, 0]} castShadow receiveShadow material={m.plinth}><primitive object={soft(0.43, 0.026, 0.33, 0.005)} attach="geometry" /></mesh>
        {/* the speed knob and the light on the front */}
        <mesh position={[0.16, 0.0345, 0.176]} rotation-x={Math.PI / 2} material={m.alu}><cylinderGeometry args={[0.013, 0.013, 0.012, 24]} /></mesh>
        <mesh position={[-0.175, 0.0345, 0.1702]} rotation-x={Math.PI / 2} material={m.led}><cylinderGeometry args={[0.0028, 0.0028, 0.002, 12]} /></mesh>

        {/* the platter, its mat, the record and the spindle, turning together */}
        <group ref={platter} position={[PLATTER.x, 0, 0]}>
          <mesh position={[0, DECK_TOP + 0.013, 0]} castShadow material={m.alu}><cylinderGeometry args={[PLATTER.r, PLATTER.r, 0.02, 64]} /></mesh>
          <mesh position={[0, DECK_TOP + 0.0245, 0]} material={m.felt}><cylinderGeometry args={[0.148, 0.148, 0.003, 64]} /></mesh>
          <mesh position={[0, DECK_TOP + 0.0269, 0]} material={m.record}><cylinderGeometry args={[0.1505, 0.1505, 0.0018, 72]} /></mesh>
          <mesh position={[0, DECK_TOP + 0.034, 0]} material={m.alu}><cylinderGeometry args={[0.0036, 0.0036, 0.016, 12]} /></mesh>
        </group>

        {/* the arm: its base and bearing, the rest it lies on, the arm itself with its counterweight and headshell */}
        <mesh position={[ARM.x, DECK_TOP + 0.004, ARM.z]} castShadow material={m.alu}><cylinderGeometry args={[0.026, 0.028, 0.008, 32]} /></mesh>
        <mesh position={[ARM.x, DECK_TOP + 0.0305, ARM.z]} castShadow material={m.alu}><cylinderGeometry args={[0.009, 0.01, 0.045, 16]} /></mesh>
        <mesh position={[ARM.x, (DECK_TOP + ARM.y - shell) / 2, ARM.z + 0.16]} material={m.alu}><cylinderGeometry args={[0.0035, 0.0035, ARM.y - shell - DECK_TOP, 8]} /></mesh>
        <group ref={arm} position={[ARM.x, ARM.y, ARM.z]}>
          <mesh rotation-x={Math.PI / 2} material={m.alu}><torusGeometry args={[0.012, 0.0022, 8, 24]} /></mesh>
          <group ref={lift}>
            <mesh position={[0, 0, ARM.len / 2]} rotation-x={Math.PI / 2} castShadow material={m.alu}><cylinderGeometry args={[shell, shell, ARM.len, 10]} /></mesh>
            <mesh position={[0, 0, -0.035]} rotation-x={Math.PI / 2} material={m.alu}><cylinderGeometry args={[0.005, 0.005, 0.07, 10]} /></mesh>
            <mesh position={[0, 0, -0.058]} rotation-x={Math.PI / 2} castShadow material={m.alu}><cylinderGeometry args={[0.015, 0.015, 0.032, 24]} /></mesh>
            <group position={[0, -0.003, ARM.len]} rotation-y={-0.32}>
              <mesh position={[0, 0, 0.012]} castShadow material={m.black}><boxGeometry args={[0.016, 0.004, 0.034]} /></mesh>
              <mesh position={[0, -0.0085, 0.016]} material={m.black}><boxGeometry args={[0.011, 0.013, 0.018]} /></mesh>
              <mesh position={[0.012, 0.001, 0.02]} rotation-z={Math.PI / 2} material={m.alu}><cylinderGeometry args={[0.0012, 0.0012, 0.016, 6]} /></mesh>
            </group>
          </group>
        </group>

        {/* the lid, clear and propped open on its hinges at the back */}
        {[-0.15, 0.15].map((x) => (
          <mesh key={x} position={[x, DECK_TOP + 0.004, -0.168]} material={m.black}><boxGeometry args={[0.03, 0.012, 0.012]} /></mesh>
        ))}
        <group position={[0, DECK_TOP, -0.165]} rotation-x={-1.1}>
          <mesh position={[0, 0.0425, 0.166]} material={[m.acrylic, m.acrylic, m.acrylic, m.hidden, m.acrylic, m.acrylic]}>
            <boxGeometry args={[0.432, 0.085, 0.332]} />
          </mesh>
        </group>
      </group>
    </group>
  );
}
