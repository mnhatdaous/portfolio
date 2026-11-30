import * as THREE from "three";
import type { Page } from "../store";

// A station is a thing in the room that a page flies to. The camera frames it from its bounding box, so moving an
// object re-frames its page with no other change.
export type StationDef = {
  /** the side the camera looks from: camera = target + dir * distance */
  dir: [number, number, number];
  /** padding around the object: 1 fits it exactly */
  fit: number;
  /** the same on a narrow (portrait) screen, where fitting the width alone leaves a lot of floor and ceiling */
  fitNarrow?: number;
  /** how far the visitor may orbit either side, in radians */
  spread: number;
  /** metres to leave out of the measured box at the bottom and the top, such as a shelf's plinth and top board */
  trim?: [number, number];
  /** whether the card opens beside it (and the camera frames the space the card leaves) */
  card: boolean;
};

export const STATIONS: Record<Page, StationDef> = {
  // the middle of the room, free to turn all the way round (see homeFrame in CameraRig)
  home: { dir: [0, 0, 1], fit: 1, spread: Math.PI, card: false },
  // the iMac, close enough to read its terminal, the keyboard just in the picture
  about: { dir: [0, 0.2, 1], fit: 1.08, spread: 0.32, card: true },
  // the phone itself (Phone registers it without its stand), face on and close enough to read. It leans back on its
  // stand, so its box is deeper than its face: under 1 to fill the height
  online: { dir: [-0.2, 0.36, 1], fit: 0.84, spread: 0.32, card: true },
  work: { dir: [1, 0.06, 0.06], fit: 1.04, spread: 0.3, card: true },
  // close in on the books: Bookshelf registers its frame (not the globe and the plant on top), less the plinth and the
  // top board, and the rows run right up to the bars. Seen a little from the front, as you'd walk up to it. On a short
  // screen, such as a phone's above the card, it frames the row with the chosen book instead, side to side.
  stack: { dir: [-1, 0.07, -0.2], fit: 0.88, fitNarrow: 1, trim: [0.055, 0.08], spread: 0.3, card: true },
  // the month on the back wall, close enough to read
  calendar: { dir: [0, 0.04, -1], fit: 1.7, spread: 0.3, card: false },
  // looking out: the camera stands at the glass and turns about a point on it (see windowFrame)
  window: { dir: [0, 0.16, 1], fit: 1, spread: 0.6, card: false },
};

const objects = new Map<Page, THREE.Object3D>();
const parts = new Map<Page, () => THREE.Box3 | null>();

/** stations register their object from a ref; the camera measures it on demand. A tall one may also say which part of
 * it to frame when the screen is too short to show all of it at a size you can read (see closeUp in CameraRig): the
 * bookshelf gives the row with the chosen book. */
export function registerStation(page: Page, obj: THREE.Object3D | null, part?: () => THREE.Box3 | null) {
  if (obj) objects.set(page, obj);
  else objects.delete(page);
  if (obj && part) parts.set(page, part);
  else parts.delete(page);
}

/** the part of a station to frame on a short screen, if it has one */
export function partBox(page: Page): THREE.Box3 | null {
  return parts.get(page)?.() ?? null;
}

export function stationBox(page: Page): THREE.Box3 | null {
  const def = STATIONS[page];
  const o = objects.get(page);
  if (!o) return null;
  o.updateWorldMatrix(true, true);
  const box = new THREE.Box3().setFromObject(o);
  if (box.isEmpty()) return null;
  if (def.trim) {
    box.min.y += def.trim[0];
    box.max.y -= def.trim[1];
  }
  return box;
}
