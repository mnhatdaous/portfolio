"use client";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { clickable } from "../lib/interact";
import { canvasTexture, fontsReady, type Draw } from "../lib/textures";
import { arches, botanical, catPrint, coffeeCats, hills, nightFerry, paperMoons, rain, sundown } from "./covers";
import { ROOM } from "./Room";

// The back wall, hung like a gallery: over the record player six record sleeves in thin black frames, two by three;
// beside them, over the plant shelf, The Great Wave; then the Mona Lisa and The Starry Night above the beanbag, with
// small prints over them. The paintings are prints of public-domain scans from Wikimedia Commons, in public/art; the
// sleeves and the small prints are drawn in code (covers.ts). Each hangs a touch crooked until you straighten it.

type Frame = "gold" | "oak" | "black" | "white" | "thin";
type Picture = {
  label: string;
  /** the picture's middle on the wall, and its size without mat or frame */
  x: number; y: number; w: number; h: number;
  frame: Frame; mat: number; tilt: number;
  /** a scan to load, or something to draw (on a canvas `px` pixels across) */
  src?: string; draw?: Draw; px?: number;
};

/** an LP sleeve is 31.4 cm square; framed two across and three up over the record player, 4 cm apart */
const LP = 0.314, LP_GAP = 0.04, LP_STEP = LP + 2 * 0.012 + LP_GAP;
const lp = (col: number, row: number, label: string, draw: Draw, tilt: number): Picture => ({
  label: `RECORD · ${label}`, x: 0.18 + (col - 0.5) * LP_STEP, y: 1.18 + LP / 2 + 0.012 + row * LP_STEP, w: LP, h: LP, frame: "thin", mat: 0, tilt, draw, px: 512,
});

const PICTURES: Picture[] = [
  { src: "./art/starry-night.jpg", label: "THE STARRY NIGHT · VAN GOGH, 1889", x: -2.28, y: 1.68, w: 0.6, h: 0.475, frame: "oak", mat: 0.06, tilt: 0.02 },
  { src: "./art/mona-lisa.jpg", label: "MONA LISA · LEONARDO DA VINCI", x: -1.42, y: 1.6, w: 0.4, h: 0.596, frame: "gold", mat: 0, tilt: -0.014 },
  { src: "./art/great-wave.jpg", label: "THE GREAT WAVE · HOKUSAI, ABOUT 1831", x: -0.67, y: 1.97, w: 0.5, h: 0.336, frame: "black", mat: 0.06, tilt: 0.024 },
  lp(0, 0, "HILLS · AURORA FIELD", hills, 0.006),
  lp(1, 0, "COFFEE & CATS · THE SLOW DRIP QUARTET", coffeeCats, -0.009),
  lp(0, 1, "SUNDOWN SESSIONS · THE LOWLAND FERRY", sundown, -0.005),
  lp(1, 1, "RAIN · THE OLD QUARTER", rain, 0.011),
  lp(0, 2, "NIGHT FERRY · LAKE TRIO", nightFerry, 0.008),
  lp(1, 2, "PAPER MOONS · STUDIO NORTH", paperMoons, -0.007),
  { label: "PRINT · MONSTERA DELICIOSA", x: -2.07, y: 2.33, w: 0.21, h: 0.28, frame: "oak", mat: 0.035, tilt: -0.018, draw: botanical, px: 384 },
  { label: "PRINT · ARCHES", x: -2.5, y: 2.3, w: 0.24, h: 0.3, frame: "thin", mat: 0.03, tilt: 0.015, draw: arches, px: 384 },
  { label: "LINOCUT · THE EVENING WATCH", x: -1.42, y: 2.37, w: 0.2, h: 0.25, frame: "white", mat: 0.035, tilt: 0.02, draw: catPrint, px: 320 },
];
const FRAME: Record<Frame, { b: number; d: number; bevel: number }> = {
  gold: { b: 0.075, d: 0.045, bevel: 0.012 },
  oak: { b: 0.03, d: 0.03, bevel: 0.004 },
  black: { b: 0.022, d: 0.026, bevel: 0.003 },
  white: { b: 0.022, d: 0.026, bevel: 0.003 },
  thin: { b: 0.012, d: 0.022, bevel: 0.002 },
};

/** a picture frame: a rectangle with the opening cut out, its edges rounded over */
export function frameRing(w: number, h: number, b: number, d: number, bevel: number) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2 - b, -h / 2 - b);
  s.lineTo(w / 2 + b, -h / 2 - b);
  s.lineTo(w / 2 + b, h / 2 + b);
  s.lineTo(-w / 2 - b, h / 2 + b);
  s.closePath();
  const hole = new THREE.Path();
  hole.moveTo(-w / 2, -h / 2);
  hole.lineTo(-w / 2, h / 2);
  hole.lineTo(w / 2, h / 2);
  hole.lineTo(w / 2, -h / 2);
  hole.closePath();
  s.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(s, { depth: d - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 1 });
  g.translate(0, 0, -d / 2 + bevel);
  return g;
}

export function Paintings() {
  const { m, drawn } = useMemo(() => {
    const frames: Record<Frame, THREE.Material> & { goldInner: THREE.Material } = {
      gold: new THREE.MeshStandardMaterial({ color: "#c9a24a", metalness: 0.85, roughness: 0.32 }),
      goldInner: new THREE.MeshStandardMaterial({ color: "#8a6a2c", metalness: 0.8, roughness: 0.4 }),
      oak: new THREE.MeshStandardMaterial({ color: "#b98a5a", roughness: 0.6 }),
      black: new THREE.MeshStandardMaterial({ color: "#1d1d1f", roughness: 0.45 }),
      white: new THREE.MeshStandardMaterial({ color: "#f0ede7", roughness: 0.5 }),
      thin: new THREE.MeshStandardMaterial({ color: "#161618", roughness: 0.4, metalness: 0.1 }),
    };
    const loader = new THREE.TextureLoader();
    const drawn: { i: number; c: ReturnType<typeof canvasTexture> }[] = [];
    const art = PICTURES.map((p, i) => {
      let t: THREE.Texture;
      if (p.src) {
        t = loader.load(p.src);
        t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = 8;
      } else {
        const px = p.px ?? 384, c = canvasTexture(px, Math.round((px * p.h) / p.w), p.draw);
        drawn.push({ i, c });
        t = c.texture;
      }
      // a little light of its own, as if each were lit for a gallery; the oil paintings carry some varnish sheen
      const oil = p.frame === "gold" || p.frame === "oak" && !!p.src;
      return new THREE.MeshStandardMaterial({ map: t, roughness: oil ? 0.5 : 0.85, emissive: "#ffffff", emissiveMap: t, emissiveIntensity: p.frame === "gold" ? 0.3 : 0.16 });
    });
    return {
      drawn,
      m: {
        frames,
        art,
        mat: new THREE.MeshStandardMaterial({ color: "#f6f2ea", roughness: 0.95 }),
        backing: new THREE.MeshStandardMaterial({ color: "#3a332c", roughness: 0.9 }),
        brass: new THREE.MeshStandardMaterial({ color: "#b8925a", metalness: 0.85, roughness: 0.3 }),
        glow: new THREE.MeshBasicMaterial({ color: new THREE.Color("#ffe2b0").multiplyScalar(1.6) }),
      },
    };
  }, []);
  // the sleeves' and prints' lettering is drawn again once the site's fonts have loaded
  useEffect(() => {
    let live = true;
    fontsReady().then(() => {
      if (!live) return;
      for (const { i, c } of drawn) {
        c.ctx.clearRect(0, 0, c.canvas.width, c.canvas.height);
        PICTURES[i].draw?.(c.ctx, c.canvas.width, c.canvas.height);
        c.texture.needsUpdate = true;
      }
    });
    return () => { live = false; };
  }, [drawn]);
  const geo = useMemo(() => PICTURES.map((p) => {
    const f = FRAME[p.frame], w = p.w + 2 * p.mat, h = p.h + 2 * p.mat;
    return { ring: frameRing(w, h, f.b, f.d, f.bevel), inner: p.frame === "gold" ? frameRing(w, h, 0.014, f.d * 0.7, 0.003) : null, w, h, f };
  }), []);

  // each hangs a little crooked; a click straightens it, with a swing that settles
  const swing = useRef(PICTURES.map((p) => ({ a: p.tilt, v: 0, to: p.tilt })));
  const groups = useRef<(THREE.Group | null)[]>([]);
  useFrame((_, dt) => {
    const step = Math.min(dt, 1 / 30);
    swing.current.forEach((s, i) => {
      s.v += (-(s.a - s.to) * 60 - s.v * 3.2) * step;
      s.a += s.v * step;
      const g = groups.current[i];
      if (g) g.rotation.z = s.a;
    });
  });

  return (
    <group>
      {PICTURES.map((p, i) => {
        const { ring, inner, w, h, f } = geo[i];
        return (
          // on the back wall, facing into the room; it hangs from a nail above its middle, so it pivots there
          <group key={p.label} position={[p.x, p.y + h / 2 + f.b, ROOM.z1 - f.d / 2 - 0.004]} rotation-y={Math.PI}>
            <group
              ref={(g) => { groups.current[i] = g; }}
              {...clickable(p.label, () => {
                const s = swing.current[i];
                s.to = 0;
                s.v += (s.a > 0 ? -1 : 1) * 0.35;
              })}
            >
              <group position={[0, -h / 2 - f.b, 0]}>
                <mesh geometry={ring} castShadow receiveShadow material={m.frames[p.frame]} />
                {inner && <mesh geometry={inner} position={[0, 0, 0.004]} material={m.frames.goldInner} />}
                <mesh position={[0, 0, -f.d / 2 + 0.003]} material={m.backing}><planeGeometry args={[w + 0.01, h + 0.01]} /></mesh>
                {p.mat > 0 && <mesh position={[0, 0, -0.004]} receiveShadow material={m.mat}><planeGeometry args={[w, h]} /></mesh>}
                <mesh position={[0, 0, -0.002]} receiveShadow material={m.art[i]}><planeGeometry args={[p.w, p.h]} /></mesh>
              </group>
            </group>
            {/* the Mona Lisa has a brass picture light over her */}
            {p.frame === "gold" && (
              <group position={[0, 0.06, 0]}>
                <mesh position={[0, 0, 0.03]} rotation-x={Math.PI / 2} material={m.brass}><cylinderGeometry args={[0.006, 0.006, 0.07, 8]} /></mesh>
                <mesh position={[0, -0.01, 0.07]} rotation-z={Math.PI / 2} castShadow material={m.brass}><cylinderGeometry args={[0.022, 0.022, 0.3, 20]} /></mesh>
                <mesh position={[0, -0.031, 0.07]} material={m.glow}><boxGeometry args={[0.27, 0.003, 0.02]} /></mesh>
              </group>
            )}
          </group>
        );
      })}
    </group>
  );
}
