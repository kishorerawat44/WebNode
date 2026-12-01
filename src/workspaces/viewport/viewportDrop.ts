/**
 * Bridge between the viewport's HTML drop target (Viewport3D) and the
 * WebGL scene (ViewportCanvas): the canvas registers a probe that turns a
 * screen point into the ground point (y = 0) and the scene object under
 * it. Kept free of three.js so Viewport3D stays light.
 */
import type { Vec3 } from '../../core/document/types';

export interface DropHit {
  /** Where the ray meets the ground plane (y = 0); null when it points away from it. */
  ground: Vec3 | null;
  /** Scene objects under the cursor, nearest first. */
  objectIds: string[];
}

type Probe = (clientX: number, clientY: number) => DropHit;

let probe: Probe | null = null;

export function setDropProbe(p: Probe | null): void {
  probe = p;
}

/** Null when the 3D canvas is not mounted (e.g. no WebGL2). */
export function probeDrop(clientX: number, clientY: number): DropHit | null {
  return probe ? probe(clientX, clientY) : null;
}
