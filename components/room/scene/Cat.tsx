"use client";
import { useFrame } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { sound } from "../lib/audio";
import { clickable } from "../lib/interact";
import { smin, surfaceNets, type SDF } from "../lib/sdf";
import { canvasTexture } from "../lib/textures";
import { DESK_Y } from "./Desk";

// A black cat asleep on the desk, curled round in the sun: the haunch and a hind foot tucked up, the front paws out
// under the chin, the tail wrapped round them. Its body and head are each one soft shape (signed distances, meshed by
// lib/sdf), with short fur on them in shells; the ears are thin cups, pinkish inside; whiskers fan from the muzzle. A pat
// wakes it for a moment: the head comes up and turns to you, the eyes open (amber, slit against the light), the ears
// come up, it purrs and the tail's end flicks; then it settles back. Each pat gets the same, with a meow now and then.
// Local coordinates: the head toward +x, the tail wrapped round the front (+z), y up from the desk. Metres.

/** how long a pat keeps it up: long enough to lift its head, purr a little and settle again, not to purr on and on */
const AWAKE_FOR = 3.5;
const TAIL_SEG = 34, TAIL_RAD = 12;
/** the neck, where the head turns */
const NECK = new THREE.Vector3(0.118, 0.084, 0.004);

// ---------------------------------------------------------------- the shapes, as signed distances
const smax = (a: number, b: number, k: number) => -smin(-a, -b, k);
/** an ellipsoid round (cx, cy, cz) with radii (rx, ry, rz), turned `yaw` about the vertical; a bound, near enough */
function ell(x: number, y: number, z: number, cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, yaw = 0) {
  let dx = x - cx, dz = z - cz;
  if (yaw) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    [dx, dz] = [dx * c - dz * s, dx * s + dz * c];
  }
  const px = dx / rx, py = (y - cy) / ry, pz = dz / rz;
  const k0 = Math.hypot(px, py, pz), k1 = Math.hypot(px / rx, py / ry, pz / rz);
  return k1 < 1e-9 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1;
}
/** a capsule from a to b, r thick */
function cap(x: number, y: number, z: number, a: readonly number[], b: readonly number[], r: number) {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], px = x - a[0], py = y - a[1], pz = z - a[2];
  const t = Math.min(1, Math.max(0, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz)));
  return Math.hypot(px - bx * t, py - by * t, pz - bz * t) - r;
}

/** the body, curled: ribs and back along the far side, the hips swinging round, the haunch over a folded hind leg, the
 * front legs lying out under where the chin goes, resting flat on the desk */
const body: SDF = (x, y, z) => {
  // the ribs along the far side, the hips swinging round toward the front
  let d = ell(x, y, z, 0.035, 0.072, -0.045, 0.098, 0.072, 0.07, -0.3);
  d = smin(d, ell(x, y, z, -0.07, 0.066, -0.02, 0.08, 0.066, 0.076, 0.6), 0.045);
  // the belly, low between the legs
  d = smin(d, ell(x, y, z, 0.005, 0.038, 0.03, 0.1, 0.036, 0.058), 0.035);
  // the haunch, round over the folded hind leg, and the leg itself lying forward along the belly
  d = smin(d, ell(x, y, z, -0.062, 0.088, 0.03, 0.072, 0.058, 0.062, 0.35), 0.02);
  d = smin(d, cap(x, y, z, [-0.1, 0.03, 0.05], [-0.01, 0.022, 0.098], 0.021), 0.015);
  d = smin(d, ell(x, y, z, 0.006, 0.016, 0.104, 0.026, 0.015, 0.018, -0.45), 0.01);
  // the shoulder blade and the neck
  d = smin(d, ell(x, y, z, 0.08, 0.094, -0.05, 0.042, 0.034, 0.038), 0.02);
  d = smin(d, cap(x, y, z, [0.08, 0.076, -0.03], [0.12, 0.074, 0.008], 0.037), 0.028);
  // the front legs lying out toward the room, their paws turned in a little
  d = smin(d, cap(x, y, z, [0.07, 0.034, 0.02], [0.15, 0.02, 0.066], 0.0175), 0.018);
  d = smin(d, cap(x, y, z, [0.055, 0.032, 0.06], [0.12, 0.019, 0.112], 0.017), 0.018);
  d = smin(d, ell(x, y, z, 0.162, 0.017, 0.072, 0.024, 0.016, 0.02, -0.7), 0.01);
  d = smin(d, ell(x, y, z, 0.13, 0.016, 0.12, 0.023, 0.015, 0.019, -0.8), 0.01);
  return smax(d, -y, 0.01);
};
const BODY_BOX = [-0.2, -0.005, -0.14, 0.215, 0.185, 0.145];

/** the eyes, in the head's frame: their middles and size */
const EYE = { x: 0.082, y: 0.007, z: 0.0207, r: 0.0108 };
/** the head, in its own frame (the nose along +x, from the neck): a round skull, full cheeks, a short muzzle with its
 * whisker pads, a small chin, brows, and sockets the eyes sit in */
const head: SDF = (x, y, z) => {
  let d = ell(x, y, z, 0.044, 0.012, 0, 0.048, 0.043, 0.046);
  for (const s of [-1, 1]) d = smin(d, ell(x, y, z, 0.062, -0.008, s * 0.025, 0.038, 0.031, 0.029), 0.02);
  d = smin(d, ell(x, y, z, 0.092, -0.013, 0, 0.022, 0.019, 0.026), 0.018);
  for (const s of [-1, 1]) d = smin(d, ell(x, y, z, 0.1, -0.018, s * 0.011, 0.0125, 0.011, 0.0125), 0.008);
  d = smin(d, ell(x, y, z, 0.084, -0.033, 0, 0.017, 0.011, 0.015), 0.012);
  d = smin(d, cap(x, y, z, [0.07, 0.015, 0], [0.104, -0.001, 0], 0.012), 0.015);
  for (const s of [-1, 1]) {
    d = smin(d, ell(x, y, z, 0.073, 0.021, s * 0.019, 0.017, 0.009, 0.013), 0.01);
    d = smax(d, -(Math.hypot(x - EYE.x, y - EYE.y, z - s * EYE.z) - (EYE.r + 0.0014)), 0.004);
  }
  return d;
};
const HEAD_BOX = [-0.012, -0.058, -0.07, 0.125, 0.068, 0.07];

/** an ear: a thin cup, a cone cut in half, open toward +x, a little wider than deep; its base at the origin */
const EAR_H = 0.04, EAR_R = 0.025;
const ear: SDF = (x, y, z) => {
  const q = Math.hypot(x * 2.2, z), rc = EAR_R * (1 - y / EAR_H) + 0.002;
  const slope = Math.cos(Math.atan(EAR_R / EAR_H));
  let d = Math.abs((q - rc) * slope) - 0.0013;
  d = Math.max(d, -y - 0.002, y - EAR_H);
  return smax(d, x - 0.003, 0.002);
};
const EAR_BOX = [-0.03, -0.004, -0.028, 0.008, 0.05, 0.028];

// ---------------------------------------------------------------- materials
const FUR = "#0d0e11";
/** black fur: a deep sheen, blue-grey where the light catches it */
function furMaterial() {
  return new THREE.MeshPhysicalMaterial({ color: FUR, roughness: 0.8, sheen: 0.75, sheenColor: new THREE.Color("#4b5472"), sheenRoughness: 0.55 });
}
/** the fur's outer shells: each instance one step further out along the normal, showing only the hairs long enough to
 * reach it (a hair to each cell of a grid under a millimetre, its length random), thinning toward their tips. Each is
 * drawn whole or not at all: partly covered pixels come out pale once the frame's effects have been through them */
function shellMaterial(length: number, shells: number) {
  const m = furMaterial();
  m.sheen = 0.55;
  m.onBeforeCompile = (s) => {
    s.uniforms.uFur = { value: new THREE.Vector3(length, 1 / 0.0009, shells) };
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nuniform vec3 uFur;\nvarying float vShell;\nvarying vec3 vFurP;")
      .replace("#include <begin_vertex>", /* glsl */ `#include <begin_vertex>
        float shell = float(gl_InstanceID + 1) / uFur.z;
        transformed += normalize(objectNormal) * shell * uFur.x;
        transformed.y -= shell * shell * uFur.x * .3;
        vShell = shell;
        vFurP = position * uFur.y;`);
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", /* glsl */ `#include <common>
        uniform vec3 uFur;
        varying float vShell;
        varying vec3 vFurP;
        float furHash(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }`)
      .replace("#include <color_fragment>", /* glsl */ `#include <color_fragment>
        float hairLen = .3 + .7 * furHash(floor(vFurP));
        float hairR = .55 * (1. - vShell / hairLen);
        float cover = step(vShell, hairLen) * smoothstep(hairR, hairR - .15, length(fract(vFurP) - .5));
        if (cover < .5) discard;
        diffuseColor.rgb *= mix(.9, 1., vShell);`);
  };
  m.customProgramCacheKey = () => `fur-${length}-${shells}`;
  return m;
}
const SHELLS = 7;
/** a part of the cat: the skin, and its fur as shells (instances of the same mesh, so they move with it) */
function Furred({ geometry, length, castShadow = true }: { geometry: THREE.BufferGeometry; length: number; castShadow?: boolean }) {
  const { skin, fur } = useMemo(() => {
    const fur = new THREE.InstancedMesh(geometry, shellMaterial(length, SHELLS), SHELLS);
    fur.frustumCulled = false;
    fur.receiveShadow = true;
    return { skin: furMaterial(), fur };
  }, [geometry, length]);
  return (
    <>
      <mesh geometry={geometry} castShadow={castShadow} receiveShadow material={skin} />
      <primitive object={fur} />
    </>
  );
}

/** an eye seen from the front: an amber iris with darker flecks round a slit pupil, a dark rim, a catchlight */
function irisTexture() {
  return canvasTexture(128, 128, (c, w, h) => {
    c.fillStyle = "#14110a";
    c.fillRect(0, 0, w, h);
    const cx = w / 2, cy = h / 2, R = w * 0.44;
    const g = c.createRadialGradient(cx, cy, R * 0.15, cx, cy, R);
    g.addColorStop(0, "#9c6a17");
    g.addColorStop(0.45, "#d9a331");
    g.addColorStop(0.85, "#b9a03a");
    g.addColorStop(1, "#5d5a1c");
    c.fillStyle = g;
    c.beginPath();
    c.arc(cx, cy, R, 0, Math.PI * 2);
    c.fill();
    for (let i = 0; i < 70; i++) {
      const a = (i / 70) * Math.PI * 2;
      c.strokeStyle = i % 2 ? "rgba(90,55,10,0.35)" : "rgba(255,220,120,0.25)";
      c.lineWidth = 1;
      c.beginPath();
      c.moveTo(cx + Math.cos(a) * R * 0.25, cy + Math.sin(a) * R * 0.25);
      c.lineTo(cx + Math.cos(a) * R * 0.95, cy + Math.sin(a) * R * 0.95);
      c.stroke();
    }
    c.strokeStyle = "rgba(20,16,6,0.8)";
    c.lineWidth = 3;
    c.beginPath();
    c.arc(cx, cy, R - 1.5, 0, Math.PI * 2);
    c.stroke();
    c.fillStyle = "#050404";
    c.beginPath();
    c.ellipse(cx, cy, R * 0.12, R * 0.78, 0, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = "rgba(255,255,255,0.85)";
    c.beginPath();
    c.ellipse(cx - R * 0.35, cy - R * 0.38, R * 0.12, R * 0.09, -0.5, 0, Math.PI * 2);
    c.fill();
  }).texture;
}
/** an eyeball whose front (+x) carries the iris: a sphere with its texture laid straight on from the front */
function eyeGeometry() {
  const g = new THREE.SphereGeometry(EYE.r, 24, 18);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, 0.5 - (p.getZ(i) / EYE.r) * 0.5, 0.5 + (p.getY(i) / EYE.r) * 0.5);
  return g;
}

/** the whiskers: fans of long fine hairs from each whisker pad, and a few over each eye */
function whiskerGeometry() {
  const parts: THREE.BufferGeometry[] = [];
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const hair = (a: THREE.Vector3, dir: THREE.Vector3, len: number, droop: number) => {
    const b = a.clone().addScaledVector(dir, len).add(V(0, -droop, 0));
    const mid = a.clone().addScaledVector(dir, len * 0.55).add(V(0, droop * 0.2, 0));
    parts.push(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, mid, b), 8, 0.00028, 3, false));
  };
  for (const s of [-1, 1]) {
    for (let row = 0; row < 3; row++) for (let k = 0; k < 3; k++) {
      const a = V(0.104 - k * 0.004, -0.014 - row * 0.0045, s * (0.016 + k * 0.002));
      const dir = V(0.15 - k * 0.25, 0.08 - row * 0.12, s * 1).normalize();
      hair(a, dir, 0.06 + (2 - row) * 0.008 + k * 0.004, 0.006 + row * 0.004);
    }
    for (let k = 0; k < 3; k++) hair(V(0.084, 0.024, s * (0.02 + k * 0.004)), V(-0.1 - k * 0.2, 0.75, s * 0.65).normalize(), 0.03 + k * 0.004, 0.004);
  }
  return mergeGeometries(parts)!;
}

// ---------------------------------------------------------------- the tail
/** the tail's path round the front of the body; `flick` lifts and swings the end, `sway` is a sleeping drift */
function tailPath(flick: number, sway: number) {
  return new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.145, 0.055, -0.045),
    new THREE.Vector3(-0.185, 0.035, 0.05),
    new THREE.Vector3(-0.125, 0.025, 0.14),
    new THREE.Vector3(0.0, 0.022, 0.165),
    new THREE.Vector3(0.11, 0.026, 0.148),
    new THREE.Vector3(0.18 + flick * 0.015, 0.034 + flick * 0.08, 0.11 + flick * 0.05 + sway * 0.012),
  ]);
}
const P = new THREE.Vector3(), R = new THREE.Vector3();
/** rebuilds the tail along a new path, a little thinner toward the tip and rounded off there */
function bendTail(geo: THREE.BufferGeometry, curve: THREE.CatmullRomCurve3) {
  const frames = curve.computeFrenetFrames(TAIL_SEG, false);
  const pos = geo.attributes.position as THREE.BufferAttribute, nor = geo.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i <= TAIL_SEG; i++) {
    const u = i / TAIL_SEG, N = frames.normals[i], B = frames.binormals[i];
    const r = 0.0185 * (1 - 0.35 * u) * (u > 0.94 ? Math.sqrt(Math.max(0, 1 - ((u - 0.94) / 0.06) ** 2)) * 0.9 + 0.1 : 1);
    curve.getPointAt(u, P);
    for (let j = 0; j <= TAIL_RAD; j++) {
      const a = (j / TAIL_RAD) * Math.PI * 2, s = Math.sin(a), c = -Math.cos(a);
      R.set(c * N.x + s * B.x, c * N.y + s * B.y, c * N.z + s * B.z);
      const k = i * (TAIL_RAD + 1) + j;
      nor.setXYZ(k, R.x, R.y, R.z);
      pos.setXYZ(k, P.x + R.x * r, P.y + R.y * r, P.z + R.z * r);
    }
  }
  pos.needsUpdate = true;
  nor.needsUpdate = true;
  geo.computeBoundingSphere();
}

export default function Cat() {
  const st = useRef({ now: 0, awakeUntil: -1, wake: 0, purring: false, spokeAt: -10, twitchAt: 4, twitch: 0, blinkAt: 2 });
  const breath = useRef<THREE.Group>(null);
  const yaw = useRef<THREE.Group>(null), pitch = useRef<THREE.Group>(null);
  const lids = useRef<(THREE.Mesh | null)[]>([]);
  const ears = useRef<(THREE.Group | null)[]>([]);

  // meshing the body, the head and an ear takes a few tens of milliseconds, once
  const g = useMemo(() => ({
    body: surfaceNets(body, BODY_BOX, 0.005),
    head: surfaceNets(head, HEAD_BOX, 0.0032),
    ear: (() => {
      const e = surfaceNets(ear, EAR_BOX, 0.0011);
      // pinkish grey skin inside the cup, fur outside
      const n = e.attributes.normal, col = new Float32Array(n.count * 3), fur = new THREE.Color(FUR), skin = new THREE.Color("#5a4347");
      for (let i = 0; i < n.count; i++) {
        const k = THREE.MathUtils.smoothstep(n.getX(i), -0.1, 0.4);
        const c = fur.clone().lerp(skin, k);
        col.set([c.r, c.g, c.b], i * 3);
      }
      e.setAttribute("color", new THREE.BufferAttribute(col, 3));
      return e;
    })(),
    eye: eyeGeometry(),
    lidUp: new THREE.SphereGeometry(EYE.r + 0.0011, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2),
    lidDown: new THREE.SphereGeometry(EYE.r + 0.001, 24, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
    whiskers: whiskerGeometry(),
    tail: new THREE.TubeGeometry(tailPath(0, 0), TAIL_SEG, 0.02, TAIL_RAD, false),
  }), []);
  const m = useMemo(() => ({
    lid: furMaterial(),
    ear: new THREE.MeshPhysicalMaterial({ color: "#ffffff", vertexColors: true, roughness: 0.7, sheen: 0.8, sheenColor: new THREE.Color("#5a6080"), sheenRoughness: 0.5, side: THREE.DoubleSide }),
    eye: new THREE.MeshPhysicalMaterial({ map: irisTexture(), roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.04 }),
    nose: new THREE.MeshStandardMaterial({ color: "#2a2326", roughness: 0.38 }),
    whisker: new THREE.MeshStandardMaterial({ color: "#d9d5cd", roughness: 0.45 }),
  }), []);
  useLayoutEffect(() => bendTail(g.tail, tailPath(0, 0)), [g.tail]);

  useFrame(({ clock }, dt) => {
    const T = clock.elapsedTime, s = st.current;
    s.now = T;
    const awake = T < s.awakeUntil;
    s.wake += ((awake ? 1 : 0) - s.wake) * Math.min(1, dt * (awake ? 4 : 1.4));
    const w = s.wake;
    if (awake !== s.purring) {
      s.purring = awake;
      sound.purr(awake);
    }
    // breathing: slow asleep, a little quicker awake
    const br = Math.sin(T * (awake ? 2.6 : 1.7));
    breath.current?.scale.set(1, 1 + br * 0.022, 1 + br * 0.01);
    // the head: down on the paws asleep, turned a little toward the room; awake, up and looking at you
    if (yaw.current && pitch.current) {
      yaw.current.rotation.y = -0.28 - 0.55 * w + Math.sin(T * 0.9) * 0.04 * w;
      pitch.current.rotation.set(0.1 * (1 - w) - 0.04 * w, 0, -0.2 * (1 - w) + 0.16 * w + br * 0.008);
      yaw.current.position.y = NECK.y + 0.022 * w;
    }
    // the eyes: shut asleep; awake, open, blinking now and then
    if (T > s.blinkAt) s.blinkAt = T + 2.5 + Math.random() * 3;
    const open = w * (s.blinkAt - T < 0.12 ? 0.15 : 1);
    lids.current.forEach((l, i) => { if (l) l.rotation.z = (i % 2 ? -0.45 : 1.3) * open; });
    // an ear twitches now and then in its sleep; awake, both come up and forward
    if (!awake && T > s.twitchAt) {
      s.twitch = 1;
      s.twitchAt = T + 5 + Math.random() * 7;
    }
    s.twitch = Math.max(0, s.twitch - dt * 4);
    ears.current.forEach((e, i) => {
      if (!e) return;
      const side = i ? -1 : 1;
      e.rotation.set(side * (0.36 - 0.12 * w), side * (0.42 - 0.25 * w) + (i ? Math.sin(T * 38) * 0.25 * s.twitch : 0), 0.12 - 0.14 * w);
    });
    bendTail(g.tail, tailPath(w * (0.5 + 0.5 * Math.sin(T * 3.1)), Math.sin(T * 0.45)));
  });

  const pet = () => {
    const s = st.current, wasAwake = s.now < s.awakeUntil;
    s.awakeUntil = s.now + AWAKE_FOR;
    // waking, a little trill; after that it mostly just purrs on while you keep petting, with a meow now and then
    if (!wasAwake) {
      sound.mrrp();
      s.spokeAt = s.now;
    } else if (s.now - s.spokeAt > 5 && Math.random() < 0.4) {
      sound.meow();
      s.spokeAt = s.now;
    }
  };
  const label = () => (st.current.now < st.current.awakeUntil ? "CAT · PURRING · PET AGAIN" : "CAT · PET");

  return (
    <group position={[-0.72, DESK_Y, -2.02]} rotation-y={0.15} {...clickable(label, pet)}>
      <group ref={breath}>
        <Furred geometry={g.body} length={0.0065} />
      </group>
      <Furred geometry={g.tail} length={0.0055} />

      <group ref={yaw} position={NECK}>
        <group ref={pitch}>
          <Furred geometry={g.head} length={0.0042} />
          {[-1, 1].map((side, i) => (
            <group key={side} ref={(e) => { ears.current[i] = e; }} position={[0.03, 0.041, side * 0.03]}>
              <mesh geometry={g.ear} castShadow material={m.ear} />
            </group>
          ))}
          {[-1, 1].map((side, i) => (
            <group key={side} position={[EYE.x, EYE.y, side * EYE.z]} rotation={[0, -side * 0.32, 0.06]}>
              <mesh geometry={g.eye} material={m.eye} />
              <mesh ref={(l) => { lids.current[i * 2] = l; }} geometry={g.lidUp} material={m.lid} />
              <mesh ref={(l) => { lids.current[i * 2 + 1] = l; }} geometry={g.lidDown} material={m.lid} />
            </group>
          ))}
          <mesh position={[0.1115, -0.004, 0]} scale={[0.0055, 0.0042, 0.0075]} material={m.nose}><sphereGeometry args={[1, 16, 12]} /></mesh>
          <mesh geometry={g.whiskers} material={m.whisker} />
        </group>
      </group>
    </group>
  );
}
