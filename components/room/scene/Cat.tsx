"use client";
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { sound } from "../lib/audio";
import { clickable } from "../lib/interact";
import { sdTrapezoid, smin, surfaceNets, type SDF } from "../lib/sdf";
import { SKY } from "../lib/sky";
import { canvasTexture, rng } from "../lib/textures";
import { isPhone } from "../store";
import { DESK_Y } from "./Desk";

// A white cat with long fluffy fur, asleep on the desk curled up nose to tail: its back round behind, the haunch on
// top, a hind foot tucked up by its face, its chin on its front paws and its tail wrapped round in front of them. Eyes
// shut, ears relaxed. It breathes slow and deep; now and then an ear flicks or the end of its tail stirs. A pat and it
// half wakes: lifts its head to you, opens its eyes a little, purrs, then settles back down to sleep.
//
// The body and the head are each one soft shape (signed distances, meshed by lib/sdf). The fur stands off them in
// shells, see-through toward its tips, lying the way a cat's fur lies: round the curl toward the tail, along the tail,
// back from the nose over the head. Its hairs are each their own length, longer in locks, and it's shaded deeper toward
// the skin and in the creases (worked out once from the shapes). The fur is short round the eyes and the nose, so the
// closed lids and the nose lie level with it. Local coordinates: seen from above, the face is at six o'clock (+z), y up
// from the desk; metres.

/** how long a pat keeps it awake */
const AWAKE_FOR = 4.5;
const TAU = Math.PI * 2;
const TAIL_SEG = 40, TAIL_RAD = 14;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// ---------------------------------------------------------------- the shapes, as signed distances
const smax = (a: number, b: number, k: number) => -smin(-a, -b, k);
// (these run millions of times as the cat is meshed and shaded, so: square roots, not Math.hypot, and no trigonometry)
/** an ellipsoid round the origin with radii (rx, ry, rz); a bound, near enough */
function ell(px: number, py: number, pz: number, rx: number, ry: number, rz: number) {
  const qx = px / rx, qy = py / ry, qz = pz / rz, sx = qx / rx, sy = qy / ry, sz = qz / rz;
  const k0 = Math.sqrt(qx * qx + qy * qy + qz * qz), k1 = Math.sqrt(sx * sx + sy * sy + sz * sz);
  return k1 < 1e-9 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1;
}
/** a capsule from a to b, r thick */
function cap(x: number, y: number, z: number, a: readonly number[], b: readonly number[], r: number) {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], px = x - a[0], py = y - a[1], pz = z - a[2];
  const t = Math.min(1, Math.max(0, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz)));
  const dx = px - bx * t, dy = py - by * t, dz = pz - bz * t;
  return Math.sqrt(dx * dx + dy * dy + dz * dz) - r;
}
/** a point round the curl: `c` o'clock seen from above (the face at six), `r` out from its middle, `y` up */
function at(c: number, r: number, y: number): [number, number, number] {
  const a = (c / 12) * TAU;
  return [r * Math.sin(a), y, -r * Math.cos(a)];
}
/** an ellipsoid round the curl at `c` o'clock, `r` out and `y` up: `a` long along the curl, `b` high, `w` wide */
function seg(c: number, r: number, y: number, a: number, b: number, w: number) {
  const al = (c / 12) * TAU;
  return { s: Math.sin(al), co: Math.cos(al), r, y, a, b, w };
}
type Seg = ReturnType<typeof seg>;
function segD(x: number, y: number, z: number, e: Seg) {
  const dx = x - e.r * e.s, dz = z + e.r * e.co;
  return ell(dx * e.co + dz * e.s, y - e.y, dx * e.s - dz * e.co, e.a, e.b, e.w);
}

const HIND_KNEE = at(8.7, 0.078, 0.05), HIND_FOOT = at(7.55, 0.118, 0.019);
const ELBOWS = [at(4.85, 0.07, 0.028), at(5.75, 0.068, 0.028)], PAWS = [at(5.15, 0.128, 0.016), at(5.95, 0.126, 0.016)];
const NECK_A = at(4.45, 0.068, 0.075), NECK_B = at(5.25, 0.094, 0.07);
/** the torso round the curl, each part melding into the next: the shoulders, the ribs, the back, the loin, the hips,
 * the rump */
const TORSO = [seg(4.5, 0.068, 0.066, 0.05, 0.06, 0.052), seg(3.2, 0.072, 0.072, 0.062, 0.07, 0.062), seg(1.8, 0.072, 0.073, 0.062, 0.071, 0.063), seg(0.4, 0.07, 0.068, 0.056, 0.066, 0.058), seg(11.0, 0.072, 0.07, 0.056, 0.07, 0.062), seg(9.9, 0.074, 0.06, 0.045, 0.056, 0.05)];
const HAUNCH = seg(10.0, 0.062, 0.094, 0.062, 0.048, 0.055), FOOT = seg(7.5, 0.12, 0.018, 0.03, 0.015, 0.02), CHEST = seg(5.2, 0.082, 0.046, 0.05, 0.046, 0.048);
const PAW_TOES = [seg(5.15, 0.132, 0.015, 0.018, 0.014, 0.026), seg(5.95, 0.13, 0.015, 0.018, 0.014, 0.026)];
/** curled round: the shoulders behind the head, the ribs and the back round to the hips, the haunch on top over the
 * folded hind leg and its foot tucked forward, the chest and its ruff under the chin, the front paws peeping out */
const body: SDF = (x, y, z) => {
  let d = segD(x, y, z, TORSO[0]);
  for (let i = 1; i < TORSO.length; i++) d = smin(d, segD(x, y, z, TORSO[i]), i === 5 ? 0.04 : 0.05);
  d = smin(d, segD(x, y, z, HAUNCH), 0.035);
  d = smin(d, cap(x, y, z, HIND_KNEE, HIND_FOOT, 0.017), 0.03);
  d = smin(d, segD(x, y, z, FOOT), 0.012);
  d = smin(d, segD(x, y, z, CHEST), 0.035);
  d = smin(d, cap(x, y, z, NECK_A, NECK_B, 0.036), 0.03);
  for (let i = 0; i < 2; i++) {
    d = smin(d, cap(x, y, z, ELBOWS[i], PAWS[i], 0.015), 0.02);
    d = smin(d, segD(x, y, z, PAW_TOES[i]), 0.01);
  }
  return smax(d, -y, 0.012);
};
const BODY_BOX = [-0.165, -0.006, -0.165, 0.165, 0.16, 0.17];

/** the eyes, in the head's frame: their middles and size */
const EYE = { x: 0.027, y: 0.008, z: 0.0185, r: 0.0115 };
/** a cat's head, in its own frame (its middle at the origin, the nose along +x): a round skull wider than it is long,
 * full cheeks low and wide, a short muzzle with round whisker pads, a small chin, brows, and eyes set forward */
const head: SDF = (x, y, z) => {
  let d = ell(x + 0.004, y - 0.012, z, 0.042, 0.04, 0.045);
  for (const s of [-1, 1]) d = smin(d, ell(x - 0.012, y + 0.011, z - s * 0.027, 0.033, 0.029, 0.031), 0.02);
  d = smin(d, ell(x - 0.034, y + 0.016, z, 0.016, 0.014, 0.021), 0.014);
  for (const s of [-1, 1]) d = smin(d, ell(x - 0.042, y + 0.02, z - s * 0.0095, 0.011, 0.0105, 0.0115), 0.007);
  d = smin(d, ell(x - 0.032, y + 0.031, z, 0.012, 0.008, 0.011), 0.01);
  d = smin(d, cap(x, y, z, [0.026, 0.016, 0], [0.045, -0.004, 0], 0.009), 0.012);
  for (const s of [-1, 1]) {
    d = smin(d, ell(x - 0.022, y - 0.021, z - s * 0.019, 0.013, 0.007, 0.012), 0.008);
    const ex = x - EYE.x, ey = y - EYE.y, ez = z - s * EYE.z;
    d = smax(d, -(Math.sqrt(ex * ex + ey * ey + ez * ez) - (EYE.r + 0.0012)), 0.003);
  }
  return d;
};
const HEAD_BOX = [-0.052, -0.052, -0.068, 0.066, 0.062, 0.068];

/** an ear: a tall triangle with its tip rounded, a thin sheet cupped toward the front (+x), deepest at its base; its
 * base along the origin, across z */
const EAR_H = 0.042, EAR_W = 0.021;
const ear: SDF = (x, y, z) => {
  const tri = sdTrapezoid(z, y - EAR_H / 2, EAR_W, 0.0018, EAR_H / 2) - 0.0015;
  const k = Math.max(0, 1 - y / EAR_H), hw = Math.max(0.002, EAR_W * k);
  const cup = -0.011 * k * (1 - Math.min(1, (z / hw) ** 2));
  return Math.max(Math.abs(x - cup) - 0.0012 * (0.6 + k), tri);
};
const EAR_BOX = [-0.02, -0.003, -0.026, 0.006, 0.046, 0.026];

// ---------------------------------------------------------------- the pose
/** where the neck bends (the head lifts and turns about it), and the head's middle from there */
const NECK = V(...at(5.0, 0.084, 0.078));
const HEAD_AT = V(...at(5.62, 0.128, 0.07)).sub(NECK);
/** asleep, the head lies chin on paws, the nose a little down and toward you, tipped onto one cheek */
const HEAD_Q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.2, -Math.PI / 2 + 0.22, -0.16, "YZX"));
/** the head's frame in the cat's (at rest), and back */
const HEAD_M = new THREE.Matrix4().compose(NECK.clone().add(HEAD_AT), HEAD_Q, V(1, 1, 1));
const HEAD_INV = HEAD_M.clone().invert();

/** the tail round the outside of the hind leg and across the front, under the chin, its end curled up by the cheek:
 * [o'clock, out, up]; `stir` lifts and curls the end */
const TAIL = [[9.8, 0.098, 0.05], [8.8, 0.145, 0.032], [7.7, 0.17, 0.024], [6.6, 0.183, 0.023], [5.6, 0.18, 0.025], [4.75, 0.16, 0.034], [4.2, 0.128, 0.046]];
function tailPath(stir: number) {
  return new THREE.CatmullRomCurve3(TAIL.map(([c, r, y], i) => {
    const k = Math.max(0, i - 4) / 2;
    return V(...at(c - k * stir * 0.35, r + k * stir * 0.012, y + k * k * stir * 0.03));
  }));
}

// ---------------------------------------------------------------- the coat: which way the fur lies, how long it is, its pattern
/** how a part's fur stands: `length` of its longest hairs; `lift` how far they stand out from the skin and `comb` how
 * far they lie along it (shares of their length); `gravity`; how much shade there is `deep` in it, at the roots (short
 * fur has less). Its pattern is a grid with a hair rooted in each cell, `period` cells round the part (a whole number,
 * so it meets itself), and locks of hairs `clump` times as fine each way (period × clump[0] a whole number too) */
type Coat = { length: number; lift: number; comb: number; gravity: number; deep: number; period: number; clump: [number, number] };
const COAT: Record<"body" | "head" | "tail", Coat> = {
  body: { length: 0.036, lift: 0.55, comb: 0.8, gravity: 0.15, deep: 0.74, period: 256, clump: [0.25, 0.125] },
  head: { length: 0.017, lift: 0.5, comb: 0.75, gravity: 0, deep: 0.9, period: 560, clump: [0.125, 0.25] },
  tail: { length: 0.046, lift: 0.6, comb: 0.6, gravity: 0.12, deep: 0.76, period: 248, clump: [0.125, 0.2] },
};
/** a hair is about this thick */
const STRAND = 0.0005;
/** the middle of the body's round, seen end on, as it curls: how far out from the curl's middle, and how high */
const TUBE = { r: 0.07, y: 0.062, R: 0.065 };

/** how far out along the normal to look for what's round a point on the skin, and how much each counts */
const REACH = [[0.007, 0.55], [0.018, 0.38], [0.042, 0.2]];
/** how much of the sky a point on the skin sees, from how near the shapes round it come along its normal (1: all of it) */
function openness(f: SDF, x: number, y: number, z: number, nx: number, ny: number, nz: number) {
  let occ = 0;
  for (const [d, w] of REACH) occ += (w * Math.max(0, d - f(x + nx * d, y + ny * d, z + nz * d))) / d;
  return Math.max(0, 1 - occ * 1.1);
}

/** the tail as a chain of capsules, near enough for the shading round it */
function tailSDF() {
  const pts = tailPath(0).getSpacedPoints(12).map((p) => p.toArray());
  return (x: number, y: number, z: number) => {
    let d = 1;
    for (let i = 0; i < pts.length - 1; i++) d = Math.min(d, cap(x, y, z, pts[i], pts[i + 1], 0.02 - i * 0.0006));
    return d;
  };
}
const P = V(), Q = V();
/** the head's middle in the cat's frame; it all lies within this of there */
const HEAD_MID = NECK.clone().add(HEAD_AT), HEAD_R = 0.07;
/** the head's shape with its eyes in their sockets, from where it lies in the cat's frame (only roughly, well away) */
function headInCat(x: number, y: number, z: number) {
  const far = Math.sqrt((x - HEAD_MID.x) ** 2 + (y - HEAD_MID.y) ** 2 + (z - HEAD_MID.z) ** 2) - HEAD_R;
  if (far > 0.05) return far;
  P.set(x, y, z).applyMatrix4(HEAD_INV);
  const ex = P.x - EYE.x, ey = P.y - EYE.y, ez = Math.abs(P.z) - EYE.z;
  return Math.min(head(P.x, P.y, P.z), Math.sqrt(ex * ex + ey * ey + ez * ez) - EYE.r - 0.0015);
}

/** sets a mesh's coat: aFur (which way its fur lies, along the skin, and its length here as a share) and aFP (where
 * each point is in the fur's pattern, in strands, and how open it is to the light) */
function setCoat(geo: THREE.BufferGeometry, each: (p: THREE.Vector3, n: THREE.Vector3, flow: THREE.Vector3, fp: number[]) => number, near: SDF, toCat?: THREE.Matrix4) {
  const pos = geo.attributes.position, nor = geo.attributes.normal, n = pos.count;
  const fur = new Float32Array(n * 4), fp = new Float32Array(n * 4);
  const p = V(), nn = V(), f = V(), c = V(), cn = V(), t = [0, 0, 0];
  const nm = toCat ? new THREE.Matrix3().setFromMatrix4(toCat) : null;
  for (let i = 0; i < n; i++) {
    p.fromBufferAttribute(pos, i);
    nn.fromBufferAttribute(nor, i);
    const len = each(p, nn, f, t);
    // the flow, laid along the skin
    f.addScaledVector(nn, -f.dot(nn));
    if (f.lengthSq() < 1e-8) f.set(nn.y, -nn.x, 0);
    f.normalize();
    fur.set([f.x, f.y, f.z, len], i * 4);
    c.copy(p);
    cn.copy(nn);
    if (toCat && nm) { c.applyMatrix4(toCat); cn.applyMatrix3(nm).normalize(); }
    fp.set([t[0], t[1], t[2], openness(near, c.x, c.y, c.z, cn.x, cn.y, cn.z)], i * 4);
  }
  geo.setAttribute("aFur", new THREE.BufferAttribute(fur, 4));
  geo.setAttribute("aFP", new THREE.BufferAttribute(fp, 4));
}

// ---------------------------------------------------------------- the fur
const FUR = "#f4f0ea";
/** where the light is and its colour, for the glow through the fur's edges when it's behind them */
const GLOW = { dir: { value: SKY.light }, color: { value: new THREE.Color() } };
/** white fur takes on the colour of whatever lights it from below (the room's warm floor light under its chin): most of
 * that tint is taken out, so its shadows go grey as white fur's do */
const NEUTRAL = "outgoingLight = mix(outgoingLight, vec3(dot(outgoingLight, vec3(.299, .587, .114))), .45);\n#include <opaque_fragment>";
const NOISE = /* glsl */ `
  float furHash(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  // value noise, wrapping round every per cells along x
  float furNoise(vec2 p, float per) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3. - 2. * f);
    float a = mod(i.x, per), b = mod(i.x + 1., per);
    return mix(mix(furHash(vec3(a, i.y, 4.)), furHash(vec3(b, i.y, 4.)), f.x), mix(furHash(vec3(a, i.y + 1., 4.)), furHash(vec3(b, i.y + 1., 4.)), f.x), f.y);
  }`;

/** the skin under the fur: the fur's colour in its own shade, deeper in the creases */
function skinMaterial(shade: number) {
  const m = new THREE.MeshStandardMaterial({ color: FUR, roughness: 0.9 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec4 aFP;\nvarying float vOpen;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvOpen = aFP.w;");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vOpen;")
      .replace("#include <color_fragment>", `#include <color_fragment>\ndiffuseColor.rgb *= ${shade.toFixed(2)} * mix(.45, 1., vOpen);`)
      .replace("#include <opaque_fragment>", NEUTRAL);
  };
  m.customProgramCacheKey = () => `cat-skin-${shade}`;
  return m;
}

/** the fur's shells: each instance a step further out along the normal and along the way the fur lies, showing the
 * hairs long enough to reach it, drawn see-through over the ones below. Each hair is its own length, longer in the
 * locks; thinner and more see-through toward its tip; shaded deeper toward the skin and in the creases. Too fine to
 * see one by one, the hairs even out to a soft haze rather than sparkle. Where the light is behind them the fur's
 * edges glow. */
function shellMaterial(coat: Coat, shells: number, bare: THREE.Vector4[]) {
  const m = new THREE.MeshStandardMaterial({ color: FUR, roughness: 0.88, transparent: true, depthWrite: false });
  const spots = [...bare, ...Array.from({ length: 3 - bare.length }, () => new THREE.Vector4(0, 0, 0, -1))];
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, {
      uFur: { value: new THREE.Vector4(coat.length, shells, coat.lift, coat.comb) },
      uGrav: { value: coat.gravity },
      uPeriod: { value: coat.period },
      uDeep: { value: coat.deep },
      uClump: { value: new THREE.Vector2(...coat.clump) },
      uGlowDir: GLOW.dir,
      uGlowColor: GLOW.color,
      uBare: { value: spots },
    });
    s.vertexShader = s.vertexShader
      .replace("#include <common>", /* glsl */ `#include <common>
        uniform vec4 uFur;
        uniform float uGrav;
        attribute vec4 aFur, aFP;
        varying float vShell, vOpen;
        varying vec3 vFP, vObjP;`)
      .replace("#include <begin_vertex>", /* glsl */ `#include <begin_vertex>
        // closer together toward the tips, where the fur's edge is; deep in, they hide each other
        float shell = pow(float(gl_InstanceID + 1) / uFur.y, .8), len = uFur.x * aFur.w;
        transformed += normalize(objectNormal) * shell * len * uFur.z + aFur.xyz * pow(shell, 1.3) * len * uFur.w;
        transformed.y -= shell * shell * len * uGrav;
        vShell = shell;
        vFP = aFP.xyz;
        vOpen = aFP.w;
        vObjP = position;`);
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", /* glsl */ `#include <common>
        uniform float uPeriod, uDeep;
        uniform vec2 uClump;
        uniform vec3 uGlowDir, uGlowColor;
        uniform vec4 uBare[3];
        varying float vShell, vOpen;
        varying vec3 vFP, vObjP;
        ${NOISE}`)
      .replace("#include <color_fragment>", /* glsl */ `#include <color_fragment>
        // no fur over the eyes and the nose
        for (int i = 0; i < 3; i++) if (length(vObjP - uBare[i].xyz) < uBare[i].w) discard;
        // the hairs: one rooted in each cell of the pattern's grid, a hair thick and a few long the way the fur lies, off
        // the cell's middle at random; each its own length, longer in the locks, and thinning to its tip. A pixel
        // shows the nearest few. Too fine to see one by one from here, they're drawn as their average.
        vec2 q = vFP.xy;
        float fw = length(fwidth(q)), far = smoothstep(.35, 1., fw), aa = max(.03, fw * .6);
        float lock = furNoise(q * uClump + vec2(3.7, 5.1), uPeriod * uClump.x);
        float reach = .32 + .55 * lock;
        float near = 0., tone = 1.;
        for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) {
          // each row of the grid slid along by its own amount, so the hairs don't line up in columns
          float row = floor(q.y - .5) + float(j), slide = furHash(vec3(row, 2.3, 9.1));
          vec2 c = vec2(floor(q.x - slide - .5) + float(i) + slide, row);
          vec3 k = vec3(mod(floor(c.x), uPeriod), c.y, 0.);
          float h1 = furHash(k + .13), h2 = furHash(k + 7.9), h3 = furHash(k + 15.1);
          float len = clamp(reach + (h1 - .5) * .7, .12, 1.);
          float r = (.36 + .14 * h2) * sqrt(max(0., 1. - vShell / len));
          float cv = 1. - smoothstep(r - aa, r + aa, length(q - c - .5 - (vec2(h2, h3) - .5) * .9));
          if (cv > near) { near = cv; tone = .93 + .13 * h1; }
        }
        float cover = mix(near, smoothstep(reach + .3, reach - .3, vShell) * .7, far) * (1. - .25 * vShell);
        if (cover < .02) discard;
        diffuseColor.a = cover;
        diffuseColor.rgb *= mix(uDeep, 1.03, vShell) * mix(.5, 1., mix(vOpen, 1., vShell * .5)) * mix(tone, 1., far);`)
      .replace("#include <opaque_fragment>", /* glsl */ `
        // light through the hairs at the fur's edge, when the light is behind them
        vec3 toEye = normalize(vViewPosition);
        float edge = pow(1. - abs(dot(normal, toEye)), 3.);
        float behind = max(dot(normalize((viewMatrix * vec4(uGlowDir, 0.)).xyz), -toEye), 0.);
        outgoingLight += mix(uGlowColor, vec3(length(uGlowColor) * .58), .5) * edge * (.12 + behind * behind) * vShell * .4;
        ${NEUTRAL}`);
  };
  m.customProgramCacheKey = () => `cat-fur-${coat.length}-${shells}`;
  return m;
}

const NO_BARE: THREE.Vector4[] = [];
/** a part of the cat: the skin, and its fur as shells (instances of the same mesh, so they move with it). Only the
 * skin is hit by the pointer, and only it casts a shadow. */
function Furred({ geometry, coat, bare = NO_BARE, shade = 0.74 }: { geometry: THREE.BufferGeometry; coat: Coat; bare?: THREE.Vector4[]; shade?: number }) {
  const { inner, fur } = useMemo(() => {
    const shells = isPhone() ? 7 : 12;
    const fur = new THREE.InstancedMesh(geometry, shellMaterial(coat, shells, bare), shells);
    fur.frustumCulled = false;
    fur.receiveShadow = true;
    fur.raycast = () => {};
    return { inner: skinMaterial(shade), fur };
  }, [geometry, coat, bare, shade]);
  return (
    <>
      <mesh geometry={geometry} castShadow receiveShadow material={inner} />
      <primitive object={fur} />
    </>
  );
}

// ---------------------------------------------------------------- the face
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
    c.arc(cx, cy, R, 0, TAU);
    c.fill();
    c.strokeStyle = "rgba(50,80,80,0.6)";
    c.lineWidth = 3;
    c.beginPath();
    c.arc(cx, cy, R - 1.5, 0, TAU);
    c.stroke();
    c.fillStyle = "#070808";
    c.beginPath();
    c.ellipse(cx, cy, R * 0.2, R * 0.72, 0, 0, TAU);
    c.fill();
    c.fillStyle = "rgba(255,255,255,0.9)";
    c.beginPath();
    c.ellipse(cx - R * 0.33, cy - R * 0.36, R * 0.13, R * 0.1, -0.5, 0, TAU);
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
/** an eyelid: half a sphere over the eye, its edge (uv y 0) a fine dark line with a little pink inside it, the rest
 * the face's short white fur in its own shade. Shut, the two edges meet in the line across the eye. */
function lidTexture() {
  return canvasTexture(4, 512, (c, w, h) => {
    const g = c.createLinearGradient(0, h, 0, 0);
    g.addColorStop(0, "#4a3a38");
    g.addColorStop(0.012, "#5e4a48");
    g.addColorStop(0.028, "#b79c96");
    g.addColorStop(0.055, "#cdc5bf");
    g.addColorStop(1, "#d2cbc5");
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
  }).texture;
}
function lidGeometry(upper: boolean) {
  const g = upper
    ? new THREE.SphereGeometry(EYE.r + 0.0017, 24, 12, 0, TAU, 0, Math.PI / 2)
    : new THREE.SphereGeometry(EYE.r + 0.0016, 24, 12, 0, TAU, Math.PI / 2, Math.PI / 2);
  // both lids' edges at uv y 0
  if (!upper) {
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
  }
  return g;
}

/** how far forward the face comes at (y, z), in the head's frame */
function faceX(y: number, z: number) {
  let a = 0, b = 0.08;
  for (let i = 0; i < 28; i++) {
    const m = (a + b) / 2;
    if (head(m, y, z) < 0) a = m;
    else b = m;
  }
  return (a + b) / 2;
}
/** the whiskers: long fans of fine white hairs from each whisker pad, lying back a little in its sleep, and a few over
 * each eye */
function whiskerGeometry() {
  const parts: THREE.BufferGeometry[] = [];
  const hair = (a: THREE.Vector3, dir: THREE.Vector3, len: number, droop: number) => {
    const b = a.clone().addScaledVector(dir, len).add(V(0, -droop, 0));
    const mid = a.clone().addScaledVector(dir, len * 0.55).add(V(0, droop * 0.2, 0));
    parts.push(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, mid, b), 8, 0.0003, 3, false));
  };
  for (const s of [-1, 1]) {
    for (let row = 0; row < 4; row++) for (let k = 0; k < 3; k++) {
      const y = -0.016 - row * 0.0035, z = s * (0.012 + k * 0.002);
      const a = V(faceX(y, z) - 0.001, y, z);
      const dir = V(0.05 - k * 0.25, 0.05 - row * 0.1, s * 1).normalize();
      hair(a, dir, 0.075 + (3 - row) * 0.008 + k * 0.004, 0.01 + row * 0.004);
    }
    for (let k = 0; k < 4; k++) hair(V(0.03, 0.026, s * (0.018 + k * 0.004)), V(-0.05 - k * 0.15, 0.8, s * 0.6).normalize(), 0.032 + k * 0.004, 0.004);
  }
  return mergeGeometries(parts)!;
}
/** the long white hairs that fill an ear, in its frame: up from deep in the cup and out over its rim */
function tuftGeometry() {
  const r = rng(7), parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 18; i++) {
    const z = (r() - 0.5) * 0.02, len = 0.014 + r() * 0.018;
    const a = V(-0.007 + r() * 0.003, 0.002 + r() * 0.012, z);
    const b = a.clone().add(V(0.005 + r() * 0.007, len, z * 0.5 + (r() - 0.5) * 0.008));
    parts.push(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, a.clone().lerp(b, 0.5).add(V(0.004, 0, 0)), b), 6, 0.00022, 3, false));
  }
  return mergeGeometries(parts)!;
}

/** the nose, on the end of the muzzle */
const NOSE = V(faceX(-0.006, 0) - 0.0014, -0.006, 0);

// ---------------------------------------------------------------- the tail
const TT = V();
/** rebuilds the tail along its path: thick and round, a little thinner toward the end and rounded off there; its fur
 * lies along it toward the tip */
function bendTail(geo: THREE.BufferGeometry, curve: THREE.CatmullRomCurve3) {
  const frames = curve.computeFrenetFrames(TAIL_SEG, false);
  const pos = geo.attributes.position as THREE.BufferAttribute, nor = geo.attributes.normal as THREE.BufferAttribute;
  const fur = geo.attributes.aFur as THREE.BufferAttribute | undefined;
  for (let i = 0; i <= TAIL_SEG; i++) {
    const u = i / TAIL_SEG, N = frames.normals[i], B = frames.binormals[i];
    const r = 0.021 * (1 - 0.3 * u) * (u > 0.93 ? Math.sqrt(Math.max(0, 1 - ((u - 0.93) / 0.07) ** 2)) * 0.9 + 0.1 : 1);
    curve.getPointAt(u, P);
    TT.copy(frames.tangents[i]);
    for (let j = 0; j <= TAIL_RAD; j++) {
      const a = (j / TAIL_RAD) * TAU, s = Math.sin(a), c = -Math.cos(a);
      Q.set(c * N.x + s * B.x, c * N.y + s * B.y, c * N.z + s * B.z);
      const k = i * (TAIL_RAD + 1) + j;
      nor.setXYZ(k, Q.x, Q.y, Q.z);
      pos.setXYZ(k, P.x + Q.x * r, P.y + Q.y * r, P.z + Q.z * r);
      if (fur) fur.setXYZ(k, TT.x, TT.y, TT.z);
    }
  }
  pos.needsUpdate = true;
  nor.needsUpdate = true;
  if (fur) fur.needsUpdate = true;
  geo.computeBoundingSphere();
}

/** where the face shows through its fur: the eyes (their radius set by how open they are) and the nose */
const FACE: THREE.Vector4[] = [new THREE.Vector4(EYE.x, EYE.y, EYE.z, 0.01), new THREE.Vector4(EYE.x, EYE.y, -EYE.z, 0.01), new THREE.Vector4(NOSE.x, NOSE.y, NOSE.z, 0.0056)];

/** the cat's shapes, meshed and coated: a few tens of milliseconds, once */
function build() {
  const tail = tailSDF();
  const g = {
    body: surfaceNets(body, BODY_BOX, 0.0045),
    head: surfaceNets(head, HEAD_BOX, 0.003),
    tail: new THREE.TubeGeometry(tailPath(0), TAIL_SEG, 0.02, TAIL_RAD, false),
  };
  // the body: the fur lies round the curl toward the tail, and down the sides; on the paws it's short and lies toward
  // the toes. Its pattern runs round the curl.
  const nearBody: SDF = (x, y, z) => Math.min(body(x, y, z), headInCat(x, y, z) - 0.01, tail(x, y, z) - 0.02, y + 0.002);
  setCoat(g.body, (p, _n, f, t) => {
    const a = Math.atan2(p.x, -p.z), r = Math.hypot(p.x, p.z);
    f.set(-Math.cos(a), -0.3, -Math.sin(a));
    let len = 1;
    for (const w of PAWS) {
      const d = Math.hypot(p.x - w[0], p.y - w[1], p.z - w[2]);
      const k = 1 - THREE.MathUtils.smoothstep(d, 0.025, 0.05);
      len -= 0.65 * k;
      f.lerp(V(Math.sin(a), -0.2, -Math.cos(a)), k);
    }
    len -= 0.5 * (1 - THREE.MathUtils.smoothstep(Math.hypot(p.x - HIND_FOOT[0], p.y - HIND_FOOT[1], p.z - HIND_FOOT[2]), 0.02, 0.045));
    t[0] = ((a / TAU + 1) % 1) * COAT.body.period;
    t[1] = (Math.atan2(p.y - TUBE.y, r - TUBE.r) * TUBE.R) / STRAND;
    t[2] = 0;
    return Math.max(0.25, len);
  }, nearBody);
  // the head: short on the face, longer over the crown and longest at the cheeks' ruff; it lies back from the nose.
  // Its pattern runs out from the nose.
  const nearHead: SDF = (x, y, z) => Math.min(body(x, y, z) - 0.008, headInCat(x, y, z), tail(x, y, z) - 0.02, y + 0.002);
  setCoat(g.head, (p, _n, f, t) => {
    const x = p.x + 0.004, y = p.y - 0.008, z = p.z, l = Math.hypot(x, y, z) || 1;
    const phi = Math.acos(THREE.MathUtils.clamp(x / l, -1, 1)), beta = Math.atan2(z, y);
    f.set(-1, -0.25, 0);
    t[0] = (beta / TAU + 0.5) * COAT.head.period;
    t[1] = (phi * 0.045) / 0.0022;
    t[2] = 0;
    const cheek = THREE.MathUtils.smoothstep(Math.abs(z), 0.025, 0.045) * THREE.MathUtils.smoothstep(-y, -0.01, 0.02);
    // very short round the eyes and the nose, so the lids and the nose lie level with it
    const eye = Math.hypot(p.x - EYE.x, p.y - EYE.y, Math.abs(p.z) - EYE.z), nose = p.distanceTo(NOSE);
    const bare = Math.min(THREE.MathUtils.smoothstep(eye, 0.0125, 0.024), THREE.MathUtils.smoothstep(nose, 0.005, 0.016));
    return (0.28 + 0.72 * THREE.MathUtils.smoothstep(phi, 0.45, 1.5) + 0.35 * cheek) * (0.12 + 0.88 * bare);
  }, nearHead, HEAD_M);
  // the tail: long all round, lying toward its tip (bendTail sets which way). Its pattern runs round it and along it,
  // a hair round and a few millimetres along to each cell.
  const nearTail: SDF = (x, y, z) => Math.min(body(x, y, z) - 0.015, headInCat(x, y, z) - 0.008, y + 0.002);
  setCoat(g.tail, () => 1, nearTail);
  const tuv = g.tail.attributes.uv, tfp = g.tail.attributes.aFP as THREE.BufferAttribute, along = tailPath(0).getLength() / 0.003;
  for (let i = 0; i < tfp.count; i++) tfp.setXYZ(i, tuv.getY(i) * COAT.tail.period, tuv.getX(i) * along, 0);
  bendTail(g.tail, tailPath(0));
  return g;
}

export default function Cat() {
  const st = useRef({ now: 0, awakeUntil: -1, wake: 0, purring: false, spokeAt: -10, flickAt: 5, flick: 0, flickEar: 0, blinkAt: 2, stirAt: 9, stirT0: -9, stir: 0, sighAt: 14, sighT0: -9 });
  const breath = useRef<THREE.Group>(null), neck = useRef<THREE.Group>(null);
  const lids = useRef<(THREE.Mesh | null)[]>([]);
  const ears = useRef<(THREE.Group | null)[]>([]);

  const g = useMemo(() => ({
    ...build(),
    ear: (() => {
      const e = surfaceNets(ear, EAR_BOX, 0.0011);
      // pink inside the cup, white fur outside
      const n = e.attributes.normal, col = new Float32Array(n.count * 3), fur = new THREE.Color(FUR), skin = new THREE.Color("#f2c3bb");
      for (let i = 0; i < n.count; i++) {
        const c = fur.clone().lerp(skin, THREE.MathUtils.smoothstep(n.getX(i), -0.1, 0.4));
        col.set([c.r, c.g, c.b], i * 3);
      }
      e.setAttribute("color", new THREE.BufferAttribute(col, 3));
      return e;
    })(),
    eye: eyeGeometry(),
    lidUp: lidGeometry(true),
    lidDown: lidGeometry(false),
    whiskers: whiskerGeometry(),
    tufts: tuftGeometry(),
  }), []);
  const m = useMemo(() => {
    const lid = new THREE.MeshStandardMaterial({ map: lidTexture(), roughness: 0.85 });
    lid.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace("#include <opaque_fragment>", NEUTRAL); };
    // an ear is thin: the light comes through it pink, most when the light is behind it
    const ear = new THREE.MeshStandardMaterial({ color: "#ffffff", vertexColors: true, roughness: 0.75, side: THREE.DoubleSide });
    ear.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uGlowDir: GLOW.dir, uGlowColor: GLOW.color });
      s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nuniform vec3 uGlowDir, uGlowColor;").replace("#include <opaque_fragment>", /* glsl */ `
        float behind = max(dot(normalize((viewMatrix * vec4(uGlowDir, 0.)).xyz), -normalize(vViewPosition)), 0.);
        outgoingLight += diffuseColor.rgb * vec3(1., .72, .7) * length(uGlowColor) * (.05 + .28 * behind * behind);
        #include <opaque_fragment>`);
    };
    ear.customProgramCacheKey = () => "cat-ear";
    return {
      lid,
      ear,
      eye: new THREE.MeshPhysicalMaterial({ map: irisTexture(), roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.04 }),
      nose: new THREE.MeshStandardMaterial({ color: "#dd9692", roughness: 0.45 }),
      whisker: new THREE.MeshStandardMaterial({ color: "#f4f2ee", roughness: 0.4 }),
    };
  }, []);

  useFrame(({ clock }, dt) => {
    const T = clock.elapsedTime, s = st.current;
    s.now = T;
    GLOW.color.value.copy(SKY.lightColor).multiplyScalar(Math.min(1.6, SKY.lightK * 0.32));
    const awake = T < s.awakeUntil;
    s.wake += ((awake ? 1 : 0) - s.wake) * Math.min(1, dt * (awake ? 2.2 : 0.7));
    const w = s.wake;
    if (awake !== s.purring) {
      s.purring = awake;
      sound.purr(awake);
    }
    // breathing: slow and deep asleep, about twenty breaths a minute, with a long sigh now and then
    if (T > s.sighAt) {
      s.sighT0 = T;
      s.sighAt = T + 18 + Math.random() * 20;
    }
    const sigh = T - s.sighT0 < 3.2 ? Math.sin((Math.PI * (T - s.sighT0)) / 3.2) : 0;
    const br = Math.sin(T * (awake ? 2.8 : 2.1)) * (1 + sigh * 1.4);
    breath.current?.scale.set(1 + br * 0.006, 1 + br * 0.013, 1 + br * 0.006);
    // the head: chin on paws, rising and falling with the breath; awake, it lifts and turns to you
    if (neck.current) {
      neck.current.position.y = NECK.y * (1 + br * 0.011) + 0.012 * w;
      neck.current.rotation.set(-0.42 * w, 0.25 * w + Math.sin(T * 0.8) * 0.03 * w, 0.08 * w);
    }
    // the eyes: shut asleep; awake, half open and blinking slowly, content
    if (T > s.blinkAt) s.blinkAt = T + 2 + Math.random() * 3;
    const open = w * (s.blinkAt - T < 0.25 ? 0.1 : 0.55);
    lids.current.forEach((l, i) => { if (l) l.rotation.z = (i % 2 ? -0.45 : 1.25) * open; });
    FACE[0].w = FACE[1].w = 0.0105 + 0.008 * open;
    // an ear flicks now and then in its sleep; awake, both come up and forward
    if (T > s.flickAt) {
      s.flick = 1;
      s.flickEar = Math.random() < 0.5 ? 0 : 1;
      s.flickAt = T + 6 + Math.random() * 9;
    }
    s.flick = Math.max(0, s.flick - dt * 3);
    ears.current.forEach((e, i) => {
      if (!e) return;
      const side = i ? -1 : 1, f = i === s.flickEar ? Math.sin(T * 34) * 0.3 * s.flick : 0;
      e.rotation.set(side * (0.34 - 0.08 * w), side * (0.36 - 0.12 * w) + f, 0.14 - 0.06 * w);
    });
    // the end of the tail stirs now and then, and flicks while it's awake
    if (T > s.stirAt) {
      s.stirT0 = T;
      s.stirAt = T + 7 + Math.random() * 10;
    }
    const stir = T - s.stirT0 < 2.4 ? Math.sin((Math.PI * (T - s.stirT0)) / 2.4) : 0;
    s.stir += (Math.max(stir * 0.6, w * (0.6 + 0.4 * Math.sin(T * 3.2))) - s.stir) * Math.min(1, dt * 4);
    if (Math.abs(s.stir) > 0.002 || w > 0.002) bendTail(g.tail, tailPath(s.stir));
  });

  const pet = () => {
    const s = st.current, wasAwake = s.now < s.awakeUntil;
    s.awakeUntil = s.now + AWAKE_FOR;
    // a sleepy trill when it wakes; after that it mostly just purrs on while you keep petting, with a meow now and then
    if (!wasAwake) {
      sound.mrrp();
      s.spokeAt = s.now;
    } else if (s.now - s.spokeAt > 5 && Math.random() < 0.4) {
      sound.meow();
      s.spokeAt = s.now;
    }
  };
  const label = () => (st.current.now < st.current.awakeUntil ? "CAT · PURRING · PET AGAIN" : "CAT · ASLEEP · PET");

  return (
    <group position={[-0.77, DESK_Y, -2.05]} rotation-y={0.3} {...clickable(label, pet)}>
      <group ref={breath}>
        <Furred geometry={g.body} coat={COAT.body} />
      </group>
      <Furred geometry={g.tail} coat={COAT.tail} />

      <group ref={neck} position={NECK}>
        <group position={HEAD_AT} quaternion={HEAD_Q}>
          <Furred geometry={g.head} coat={COAT.head} bare={FACE} shade={0.92} />
          {[-1, 1].map((side, i) => (
            <group key={side} ref={(e) => { ears.current[i] = e; }} position={[-0.006, 0.035, side * 0.024]}>
              <mesh geometry={g.ear} castShadow material={m.ear} />
              <mesh geometry={g.tufts} material={m.whisker} />
            </group>
          ))}
          {[-1, 1].map((side, i) => (
            <group key={side} position={[EYE.x, EYE.y, side * EYE.z]} rotation={[-side * 0.12, -side * 0.2, 0.04]}>
              <mesh geometry={g.eye} material={m.eye} />
              <mesh ref={(l) => { lids.current[i * 2] = l; }} geometry={g.lidUp} material={m.lid} />
              <mesh ref={(l) => { lids.current[i * 2 + 1] = l; }} geometry={g.lidDown} material={m.lid} />
            </group>
          ))}
          <mesh position={NOSE} scale={[0.0042, 0.0034, 0.0058]} material={m.nose}><sphereGeometry args={[1, 16, 12]} /></mesh>
          <mesh geometry={g.whiskers} material={m.whisker} />
        </group>
      </group>
    </group>
  );
}
