"use client";
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { clickable } from "../lib/interact";
import { ROOM } from "./Room";

// The art: three famous paintings hung together on the back wall above the beanbag (prints of public-domain scans
// from Wikimedia Commons, in public/art). Each picture hangs a touch crooked until you straighten it.

type Picture = { src: string; label: string; x: number; y: number; w: number; h: number; frame: "gold" | "oak" | "black"; mat: number; tilt: number };
const PICTURES: Picture[] = [
  { src: "./art/starry-night.jpg", label: "THE STARRY NIGHT · VAN GOGH, 1889", x: -2.28, y: 1.68, w: 0.6, h: 0.475, frame: "oak", mat: 0.06, tilt: 0.02 },
  { src: "./art/mona-lisa.jpg", label: "MONA LISA · LEONARDO DA VINCI", x: -1.42, y: 1.6, w: 0.4, h: 0.596, frame: "gold", mat: 0, tilt: -0.014 },
  { src: "./art/great-wave.jpg", label: "THE GREAT WAVE · HOKUSAI, ABOUT 1831", x: -0.58, y: 1.66, w: 0.5, h: 0.336, frame: "black", mat: 0.06, tilt: 0.024 },
];
const FRAME = {
  gold: { b: 0.075, d: 0.045, bevel: 0.012 },
  oak: { b: 0.03, d: 0.03, bevel: 0.004 },
  black: { b: 0.022, d: 0.026, bevel: 0.003 },
};

/** a picture frame: a rectangle with the opening cut out, its edges rounded over */
function frameRing(w: number, h: number, b: number, d: number, bevel: number) {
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
  const m = useMemo(() => {
    const frames = {
      gold: new THREE.MeshStandardMaterial({ color: "#c9a24a", metalness: 0.85, roughness: 0.32 }),
      goldInner: new THREE.MeshStandardMaterial({ color: "#8a6a2c", metalness: 0.8, roughness: 0.4 }),
      oak: new THREE.MeshStandardMaterial({ color: "#b98a5a", roughness: 0.6 }),
      black: new THREE.MeshStandardMaterial({ color: "#1d1d1f", roughness: 0.45 }),
    };
    const loader = new THREE.TextureLoader();
    const art = PICTURES.map((p) => {
      const t = loader.load(p.src);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 8;
      // a little light of its own, as if each were lit for a gallery; the oil paintings carry some varnish sheen
      return new THREE.MeshStandardMaterial({ map: t, roughness: p.frame === "black" ? 0.85 : 0.5, emissive: "#ffffff", emissiveMap: t, emissiveIntensity: p.frame === "gold" ? 0.3 : 0.16 });
    });
    return {
      frames,
      art,
      mat: new THREE.MeshStandardMaterial({ color: "#f6f2ea", roughness: 0.95 }),
      backing: new THREE.MeshStandardMaterial({ color: "#3a332c", roughness: 0.9 }),
      brass: new THREE.MeshStandardMaterial({ color: "#b8925a", metalness: 0.85, roughness: 0.3 }),
      glow: new THREE.MeshBasicMaterial({ color: new THREE.Color("#ffe2b0").multiplyScalar(1.6) }),
    };
  }, []);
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
          <group key={p.src} position={[p.x, p.y + h / 2 + f.b, ROOM.z1 - f.d / 2 - 0.004]} rotation-y={Math.PI}>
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
