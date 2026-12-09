"use client";
import { useFrame } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { sound } from "../lib/audio";
import { clickable } from "../lib/interact";
import { sdTrapezoid, smin, surfaceNets, type SDF } from "../lib/sdf";
import { SKY } from "../lib/sky";
import { canvasTexture } from "../lib/textures";
import { isPhone } from "../store";
import { DESK_Y } from "./Desk";

// A white cat with long fluffy fur, sitting up on the desk in the sun and gazing up at the window, its plume of a tail
// lying round beside it. Its body and head are each one soft shape (signed distances, meshed by lib/sdf); the fur
// stands off them in shells, long and soft, lying back and down a little, and glows at its edges when the light is
// behind it. Pale blue-green eyes, a pink nose, pink inside the ears, long white whiskers. Now and then it blinks, an
// ear twitches, its head follows something out there. A pat and it turns to look at you, eyes half shut, purring, the
// end of its tail flicking; then back to the window. Local coordinates: it faces +x, its right side toward +z, y up
// from the desk. Metres.

/** how long a pat keeps its attention */
const AWAKE_FOR = 3.5;
const TAIL_SEG = 34, TAIL_RAD = 12;
/** the top of the neck, where the head turns */
const NECK = new THREE.Vector3(0.042, 0.245, 0);

// ---------------------------------------------------------------- the shapes, as signed distances
const smax = (a: number, b: number, k: number) => -smin(-a, -b, k);
/** an ellipsoid round (cx, cy, cz) with radii (rx, ry, rz), tipped `pitch` about z; a bound, near enough */
function ell(x: number, y: number, z: number, cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, pitch = 0) {
  let dx = x - cx, dy = y - cy;
  if (pitch) {
    const c = Math.cos(pitch), s = Math.sin(pitch);
    [dx, dy] = [dx * c + dy * s, -dx * s + dy * c];
  }
  const px = dx / rx, py = dy / ry, pz = (z - cz) / rz;
  const k0 = Math.hypot(px, py, pz), k1 = Math.hypot(px / rx, py / ry, pz / rz);
  return k1 < 1e-9 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1;
}
/** a capsule from a to b, r thick */
function cap(x: number, y: number, z: number, a: readonly number[], b: readonly number[], r: number) {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], px = x - a[0], py = y - a[1], pz = z - a[2];
  const t = Math.min(1, Math.max(0, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz)));
  return Math.hypot(px - bx * t, py - by * t, pz - bz * t) - r;
}

/** sitting up: the haunches round and wide on the desk, the hind legs folded at their sides with the feet forward,
 * the body rising to the chest, the front legs straight down from it to neat paws, the neck */
const body: SDF = (x, y, z) => {
  let d = ell(x, y, z, -0.03, 0.074, 0, 0.082, 0.074, 0.075);
  for (const s of [-1, 1]) {
    d = smin(d, ell(x, y, z, -0.016, 0.06, s * 0.05, 0.066, 0.054, 0.036, 0.25), 0.03);
    d = smin(d, ell(x, y, z, 0.04, 0.012, s * 0.05, 0.034, 0.012, 0.017), 0.02);
  }
  d = smin(d, ell(x, y, z, 0.002, 0.14, 0, 0.064, 0.088, 0.064, -0.3), 0.05);
  d = smin(d, ell(x, y, z, 0.036, 0.18, 0, 0.052, 0.06, 0.056), 0.04);
  // the ruff: a deep frill of fur round the front of the neck and down the chest
  d = smin(d, ell(x, y, z, 0.05, 0.2, 0, 0.046, 0.06, 0.062), 0.03);
  d = smin(d, cap(x, y, z, [0.026, 0.2, 0], [0.042, 0.245, 0], 0.034), 0.03);
  for (const s of [-1, 1]) {
    d = smin(d, cap(x, y, z, [0.05, 0.15, s * 0.02], [0.06, 0.022, s * 0.022], 0.016), 0.025);
    d = smin(d, ell(x, y, z, 0.066, 0.013, s * 0.023, 0.023, 0.013, 0.017), 0.012);
  }
  return smax(d, -y, 0.008);
};
const BODY_BOX = [-0.135, -0.005, -0.11, 0.12, 0.29, 0.11];

/** the eyes, in the head's frame: their middles and size */
const EYE = { x: 0.027, y: 0.008, z: 0.0185, r: 0.0115 };
/** a cat's head, in its own frame (its middle at the origin, the nose along +x): a round skull wider than it is long,
 * full cheeks low and wide, a short muzzle with round whisker pads, a small chin, brows, and big eyes set forward */
const head: SDF = (x, y, z) => {
  let d = ell(x, y, z, -0.004, 0.012, 0, 0.042, 0.04, 0.045);
  for (const s of [-1, 1]) d = smin(d, ell(x, y, z, 0.014, -0.012, s * 0.026, 0.032, 0.028, 0.03), 0.02);
  d = smin(d, ell(x, y, z, 0.034, -0.016, 0, 0.016, 0.014, 0.021), 0.014);
  for (const s of [-1, 1]) d = smin(d, ell(x, y, z, 0.042, -0.02, s * 0.0095, 0.011, 0.0105, 0.0115), 0.007);
  d = smin(d, ell(x, y, z, 0.032, -0.031, 0, 0.012, 0.008, 0.011), 0.01);
  d = smin(d, cap(x, y, z, [0.026, 0.016, 0], [0.045, -0.004, 0], 0.009), 0.012);
  for (const s of [-1, 1]) {
    d = smin(d, ell(x, y, z, 0.022, 0.021, s * 0.019, 0.013, 0.007, 0.012), 0.008);
    d = smax(d, -(Math.hypot(x - EYE.x, y - EYE.y, z - s * EYE.z) - (EYE.r + 0.0012)), 0.003);
  }
  return d;
};
const HEAD_BOX = [-0.05, -0.05, -0.065, 0.065, 0.06, 0.065];
/** where the head's middle sits from the top of the neck */
const HEAD_OFF = new THREE.Vector3(0.03, 0.03, 0);

/** an ear: a tall triangle with its tip rounded, a thin sheet cupped toward the front (+x), deepest at its base; its
 * base along the origin, across z */
const EAR_H = 0.044, EAR_W = 0.021;
const ear: SDF = (x, y, z) => {
  const tri = sdTrapezoid(z, y - EAR_H / 2, EAR_W, 0.0018, EAR_H / 2) - 0.0015;
  const k = Math.max(0, 1 - y / EAR_H), hw = Math.max(0.002, EAR_W * k);
  const cup = -0.011 * k * (1 - Math.min(1, (z / hw) ** 2));
  return Math.max(Math.abs(x - cup) - 0.0012 * (0.6 + k), tri);
};
const EAR_BOX = [-0.02, -0.003, -0.026, 0.006, 0.048, 0.026];

// ---------------------------------------------------------------- the fur
const FUR = "#f3efe9";
/** where the light is, how strong and what colour, for the glow through the fur's edges */
const GLOW = { dir: { value: SKY.light }, color: { value: new THREE.Color() } };
/** white fur takes on the colour of whatever lights it from below (the room's warm floor light under its chin): most of
 * that tint is taken out, so its shadows go grey as white fur's do */
const NEUTRAL = "outgoingLight = mix(outgoingLight, vec3(dot(outgoingLight, vec3(.299, .587, .114))), .45);\n#include <opaque_fragment>";
function furMaterial(color = FUR) {
  const m = new THREE.MeshPhysicalMaterial({ color, roughness: 0.85, sheen: 0.6, sheenColor: new THREE.Color("#fff6ee"), sheenRoughness: 0.6 });
  m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace("#include <opaque_fragment>", NEUTRAL); };
  m.customProgramCacheKey = () => "white-fur";
  return m;
}
/** the fur's shells: each instance a step further out along the normal (and back and down, the way long fur lies),
 * showing only the hairs long enough to reach it. A hair to each cell of a grid under a millimetre, set off-centre
 * at random, its length random and longer or shorter in tufts; thinning to its tip; shaded deeper toward the skin.
 * Where the light is behind it the fur's edge glows. Each is drawn whole or not at all. */
function shellMaterial(length: number, shells: number, flow: THREE.Vector3, bare: THREE.Vector4[]) {
  const m = furMaterial();
  const spots = [...bare, ...Array.from({ length: 3 - bare.length }, () => new THREE.Vector4(0, 0, 0, -1))];
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uFur: { value: new THREE.Vector3(length, 1 / 0.0009, shells) }, uFlow: { value: flow }, uGlowDir: GLOW.dir, uGlowColor: GLOW.color, uBare: { value: spots } });
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nuniform vec3 uFur, uFlow;\nvarying float vShell;\nvarying vec3 vFurP, vObjP;")
      .replace("#include <begin_vertex>", /* glsl */ `#include <begin_vertex>
        float shell = float(gl_InstanceID + 1) / uFur.z;
        transformed += normalize(objectNormal) * shell * uFur.x + uFlow * shell * shell * uFur.x * .7;
        vShell = shell;
        vFurP = position * uFur.y;
        vObjP = position;`);
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", /* glsl */ `#include <common>
        uniform vec3 uFur, uGlowDir, uGlowColor;
        uniform vec4 uBare[3];
        varying float vShell;
        varying vec3 vFurP, vObjP;
        float furHash(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float tufts(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
          return mix(mix(mix(furHash(i), furHash(i + vec3(1,0,0)), f.x), mix(furHash(i + vec3(0,1,0)), furHash(i + vec3(1,1,0)), f.x), f.y),
                     mix(mix(furHash(i + vec3(0,0,1)), furHash(i + vec3(1,0,1)), f.x), mix(furHash(i + vec3(0,1,1)), furHash(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace("#include <color_fragment>", /* glsl */ `#include <color_fragment>
        // no fur over the eyes and the nose
        for (int i = 0; i < 3; i++) if (length(vObjP - uBare[i].xyz) < uBare[i].w) discard;
        vec3 cell = floor(vFurP), off = vec3(furHash(cell + 3.), furHash(cell + 17.), furHash(cell + 29.)) - .5;
        float hairLen = (.35 + .65 * furHash(cell)) * (.7 + .6 * tufts(vFurP * .09));
        float hairR = .5 * (1. - vShell / hairLen);
        if (vShell > hairLen || length(fract(vFurP) - .5 - off * .45) > hairR) discard;
        diffuseColor.rgb *= mix(.84, 1.03, vShell);`)
      .replace("#include <opaque_fragment>", /* glsl */ `
        // light through the hairs at the fur's edge, when the light is behind them
        vec3 toEye = normalize(vViewPosition);
        float edge = pow(1. - abs(dot(normal, toEye)), 4.);
        float behind = max(dot(normalize((viewMatrix * vec4(uGlowDir, 0.)).xyz), -toEye), 0.);
        outgoingLight += mix(uGlowColor, vec3(length(uGlowColor) * .58), .5) * edge * (.1 + behind * behind) * vShell * vShell * .45;
        ${NEUTRAL}`);
  };
  m.customProgramCacheKey = () => `long-fur-${length}-${shells}`;
  return m;
}
/** a part of the cat: the skin, and its fur as shells (instances of the same mesh, so they move with it) */
function Furred({ geometry, length, flow, bare = NO_BARE, skinColor = "#ece6e0", castShadow = true }: { geometry: THREE.BufferGeometry; length: number; flow: THREE.Vector3; bare?: THREE.Vector4[]; skinColor?: string; castShadow?: boolean }) {
  const { skin, fur } = useMemo(() => {
    const shells = isPhone() ? 8 : 15;
    const fur = new THREE.InstancedMesh(geometry, shellMaterial(length, shells, flow, bare), shells);
    fur.frustumCulled = false;
    fur.receiveShadow = true;
    return { skin: furMaterial(skinColor), fur };
  }, [geometry, length, flow, bare, skinColor]);
  return (
    <>
      <mesh geometry={geometry} castShadow={castShadow} receiveShadow material={skin} />
      <primitive object={fur} />
    </>
  );
}

/** an eye seen from the front: pale blue-green, lighter round the pupil, a darker rim, a slit pupil, a catchlight */
function irisTexture() {
  return canvasTexture(128, 128, (c, w, h) => {
    c.fillStyle = "#cfe0da";
    c.fillRect(0, 0, w, h);
    const cx = w / 2, cy = h / 2, R = w * 0.44;
    const g = c.createRadialGradient(cx, cy, R * 0.12, cx, cy, R);
    g.addColorStop(0, "#d8eadf");
    g.addColorStop(0.45, "#a9d3ca");
    g.addColorStop(0.85, "#8cc0bb");
    g.addColorStop(1, "#5d8f8f");
    c.fillStyle = g;
    c.beginPath();
    c.arc(cx, cy, R, 0, Math.PI * 2);
    c.fill();
    for (let i = 0; i < 70; i++) {
      const a = (i / 70) * Math.PI * 2;
      c.strokeStyle = i % 2 ? "rgba(70,120,115,0.28)" : "rgba(235,250,240,0.3)";
      c.lineWidth = 1;
      c.beginPath();
      c.moveTo(cx + Math.cos(a) * R * 0.22, cy + Math.sin(a) * R * 0.22);
      c.lineTo(cx + Math.cos(a) * R * 0.95, cy + Math.sin(a) * R * 0.95);
      c.stroke();
    }
    c.strokeStyle = "rgba(50,80,80,0.6)";
    c.lineWidth = 3;
    c.beginPath();
    c.arc(cx, cy, R - 1.5, 0, Math.PI * 2);
    c.stroke();
    c.fillStyle = "#070808";
    c.beginPath();
    c.ellipse(cx, cy, R * 0.16, R * 0.74, 0, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = "rgba(255,255,255,0.9)";
    c.beginPath();
    c.ellipse(cx - R * 0.33, cy - R * 0.36, R * 0.13, R * 0.1, -0.5, 0, Math.PI * 2);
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

/** the whiskers: long fans of fine white hairs from each whisker pad, and a few over each eye */
function whiskerGeometry() {
  const parts: THREE.BufferGeometry[] = [];
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const hair = (a: THREE.Vector3, dir: THREE.Vector3, len: number, droop: number) => {
    const b = a.clone().addScaledVector(dir, len).add(V(0, -droop, 0));
    const mid = a.clone().addScaledVector(dir, len * 0.55).add(V(0, droop * 0.2, 0));
    parts.push(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, mid, b), 8, 0.0003, 3, false));
  };
  for (const s of [-1, 1]) {
    for (let row = 0; row < 4; row++) for (let k = 0; k < 3; k++) {
      const a = V(0.046 - k * 0.003, -0.016 - row * 0.0035, s * (0.012 + k * 0.002));
      const dir = V(0.25 - k * 0.25, 0.12 - row * 0.1, s * 1).normalize();
      hair(a, dir, 0.08 + (3 - row) * 0.008 + k * 0.004, 0.008 + row * 0.004);
    }
    for (let k = 0; k < 4; k++) hair(V(0.03, 0.026, s * (0.018 + k * 0.004)), V(-0.05 - k * 0.15, 0.8, s * 0.6).normalize(), 0.035 + k * 0.004, 0.004);
  }
  return mergeGeometries(parts)!;
}

// ---------------------------------------------------------------- the tail
/** the tail's path, from under the haunch round its right side and in front of its paws, as a sitting cat wraps it;
 * `flick` lifts and swings the end, `sway` is its slow drift */
function tailPath(flick: number, sway: number) {
  return new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.095, 0.03, 0.0),
    new THREE.Vector3(-0.122, 0.026, 0.066),
    new THREE.Vector3(-0.06, 0.024, 0.114),
    new THREE.Vector3(0.03, 0.024, 0.112 + sway * 0.004),
    new THREE.Vector3(0.088 + flick * 0.01, 0.03 + flick * 0.06, 0.07 + flick * 0.03 + sway * 0.008),
  ]);
}
const P = new THREE.Vector3(), R = new THREE.Vector3();
/** rebuilds the tail along a new path, a little thinner toward the tip and rounded off there */
function bendTail(geo: THREE.BufferGeometry, curve: THREE.CatmullRomCurve3) {
  const frames = curve.computeFrenetFrames(TAIL_SEG, false);
  const pos = geo.attributes.position as THREE.BufferAttribute, nor = geo.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i <= TAIL_SEG; i++) {
    const u = i / TAIL_SEG, N = frames.normals[i], B = frames.binormals[i];
    const r = 0.021 * (1 - 0.22 * u) * (u > 0.94 ? Math.sqrt(Math.max(0, 1 - ((u - 0.94) / 0.06) ** 2)) * 0.9 + 0.1 : 1);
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

const NO_BARE: THREE.Vector4[] = [];
/** where the face shows through its fur: the eyes and the nose */
const FACE: THREE.Vector4[] = [new THREE.Vector4(EYE.x, EYE.y, EYE.z, 0.0145), new THREE.Vector4(EYE.x, EYE.y, -EYE.z, 0.0145), new THREE.Vector4(0.05, -0.006, 0, 0.0075)];
/** which way the fur lies: down and back along the body, back over the head, down along the tail */
const FLOW = { body: new THREE.Vector3(-0.5, -1, 0).normalize(), head: new THREE.Vector3(-1, -0.3, 0).normalize(), tail: new THREE.Vector3(0, -1, 0) };

export default function Cat() {
  const st = useRef({ now: 0, awakeUntil: -1, wake: 0, purring: false, spokeAt: -10, twitchAt: 4, twitch: 0, blinkAt: 2, lookAt: 6, look: [0, 0] as [number, number], want: [0, 0] as [number, number] });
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
      // pink inside the cup, white fur outside
      const n = e.attributes.normal, col = new Float32Array(n.count * 3), fur = new THREE.Color(FUR), skin = new THREE.Color("#f0b7ae");
      for (let i = 0; i < n.count; i++) {
        const c = fur.clone().lerp(skin, THREE.MathUtils.smoothstep(n.getX(i), -0.1, 0.4));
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
    ear: new THREE.MeshPhysicalMaterial({ color: "#ffffff", vertexColors: true, roughness: 0.75, sheen: 0.5, sheenColor: new THREE.Color("#ffffff"), side: THREE.DoubleSide }),
    eye: new THREE.MeshPhysicalMaterial({ map: irisTexture(), roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.04 }),
    nose: new THREE.MeshStandardMaterial({ color: "#e49c98", roughness: 0.45 }),
    whisker: new THREE.MeshStandardMaterial({ color: "#f4f2ee", roughness: 0.4 }),
  }), []);
  useLayoutEffect(() => bendTail(g.tail, tailPath(0, 0)), [g.tail]);

  useFrame(({ clock }, dt) => {
    const T = clock.elapsedTime, s = st.current;
    s.now = T;
    GLOW.color.value.copy(SKY.lightColor).multiplyScalar(Math.min(1.6, SKY.lightK * 0.32));
    const awake = T < s.awakeUntil;
    s.wake += ((awake ? 1 : 0) - s.wake) * Math.min(1, dt * (awake ? 3.5 : 1.2));
    const w = s.wake;
    if (awake !== s.purring) {
      s.purring = awake;
      sound.purr(awake);
    }
    const br = Math.sin(T * (awake ? 2.6 : 1.9));
    breath.current?.scale.set(1, 1 + br * 0.012, 1 + br * 0.018);
    // gazing up at the window, the head drifting now and then to something else out there; a pat and it looks at you
    if (T > s.lookAt) {
      s.want = [(Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.25];
      s.lookAt = T + 3 + Math.random() * 5;
    }
    s.look[0] += (s.want[0] - s.look[0]) * Math.min(1, dt * 1.5);
    s.look[1] += (s.want[1] - s.look[1]) * Math.min(1, dt * 1.5);
    if (yaw.current && pitch.current) {
      yaw.current.rotation.y = (0.5 + s.look[0]) * (1 - w) - 0.85 * w;
      pitch.current.rotation.set(0.08 * (1 - w) + 0.12 * w, 0, (0.62 + s.look[1]) * (1 - w) + 0.05 * w);
    }
    // eyes open; slow blinks now and then, half shut and content while it's being petted
    if (T > s.blinkAt) s.blinkAt = T + 2.5 + Math.random() * 4;
    const blink = s.blinkAt - T < 0.14 ? 0.1 : 1;
    const open = Math.min(blink, 1 - 0.55 * w);
    lids.current.forEach((l, i) => { if (l) l.rotation.z = (i % 2 ? -0.45 : 1.3) * open; });
    // an ear twitches now and then; both turn toward you when you pet it
    if (T > s.twitchAt) {
      s.twitch = 1;
      s.twitchAt = T + 4 + Math.random() * 6;
    }
    s.twitch = Math.max(0, s.twitch - dt * 4);
    ears.current.forEach((e, i) => {
      if (!e) return;
      const side = i ? -1 : 1;
      e.rotation.set(side * 0.3, side * (0.28 - 0.1 * w) + (i ? Math.sin(T * 38) * 0.25 * s.twitch : 0), 0.12);
    });
    bendTail(g.tail, tailPath(w * (0.5 + 0.5 * Math.sin(T * 3.1)) + 0.25 * Math.max(0, Math.sin(T * 0.7)), Math.sin(T * 0.45)));
  });

  const pet = () => {
    const s = st.current, wasAwake = s.now < s.awakeUntil;
    s.awakeUntil = s.now + AWAKE_FOR;
    // a little trill the first time; after that it mostly just purrs on while you keep petting, with a meow now and then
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
    <group position={[-0.74, DESK_Y, -2.0]} rotation-y={-0.4} {...clickable(label, pet)}>
      <group ref={breath}>
        <Furred geometry={g.body} length={0.034} flow={FLOW.body} />
      </group>
      <Furred geometry={g.tail} length={0.058} flow={FLOW.tail} />

      <group ref={yaw} position={NECK}>
        <group ref={pitch}>
          <group position={HEAD_OFF}>
            <Furred geometry={g.head} length={0.014} flow={FLOW.head} bare={FACE} skinColor={FUR} />
            {[-1, 1].map((side, i) => (
              <group key={side} ref={(e) => { ears.current[i] = e; }} position={[-0.006, 0.036, side * 0.024]}>
                <mesh geometry={g.ear} castShadow material={m.ear} />
              </group>
            ))}
            {[-1, 1].map((side, i) => (
              <group key={side} position={[EYE.x, EYE.y, side * EYE.z]} rotation={[0, -side * 0.2, 0.04]}>
                <mesh geometry={g.eye} material={m.eye} />
                <mesh ref={(l) => { lids.current[i * 2] = l; }} geometry={g.lidUp} material={m.lid} />
                <mesh ref={(l) => { lids.current[i * 2 + 1] = l; }} geometry={g.lidDown} material={m.lid} />
              </group>
            ))}
            <mesh position={[0.0505, -0.006, 0]} scale={[0.0042, 0.0034, 0.0058]} material={m.nose}><sphereGeometry args={[1, 16, 12]} /></mesh>
            <mesh geometry={g.whiskers} material={m.whisker} />
          </group>
        </group>
      </group>
    </group>
  );
}
