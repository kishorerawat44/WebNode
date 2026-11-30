/**
 * Bounding box of a glTF 2.0 model in its own units (metres by glTF
 * convention), computed from the JSON alone: POSITION accessor min/max of
 * every mesh primitive, transformed through the node hierarchy of the
 * default scene. No geometry is decoded, so it is fast and runs in Node
 * (agent tools) as well as in the app. Skinning and morph targets are not
 * applied, so animated characters can differ slightly.
 */
export type Vec3Tuple = [number, number, number];

export interface ModelBounds {
  min: Vec3Tuple;
  max: Vec3Tuple;
}

interface GltfNode {
  matrix?: number[];
  translation?: number[];
  rotation?: number[];
  scale?: number[];
  mesh?: number;
  children?: number[];
}

export interface GltfBoundsJson {
  scene?: number;
  scenes?: { nodes?: number[] }[];
  nodes?: GltfNode[];
  meshes?: { primitives?: { attributes?: { POSITION?: number } }[] }[];
  accessors?: { min?: number[]; max?: number[] }[];
}

type Mat4 = number[]; // column-major, like glTF

const IDENTITY: Mat4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

function multiply(a: Mat4, b: Mat4): Mat4 {
  const out = new Array<number>(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      out[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
  }
  return out;
}

function localMatrix(n: GltfNode): Mat4 {
  if (Array.isArray(n.matrix) && n.matrix.length === 16) return n.matrix.map(Number);
  const [tx, ty, tz] = n.translation ?? [0, 0, 0];
  const [x, y, z, w] = n.rotation ?? [0, 0, 0, 1];
  const [sx, sy, sz] = n.scale ?? [1, 1, 1];
  const xx = x * x, yy = y * y, zz = z * z, xy = x * y, xz = x * z, yz = y * z, wx = w * x, wy = w * y, wz = w * z;
  return [
    (1 - 2 * (yy + zz)) * sx, 2 * (xy + wz) * sx, 2 * (xz - wy) * sx, 0,
    2 * (xy - wz) * sy, (1 - 2 * (xx + zz)) * sy, 2 * (yz + wx) * sy, 0,
    2 * (xz + wy) * sz, 2 * (yz - wx) * sz, (1 - 2 * (xx + yy)) * sz, 0,
    tx, ty, tz, 1,
  ];
}

function transform(m: Mat4, p: Vec3Tuple): Vec3Tuple {
  return [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];
}

/** Bounds of the default scene, or null when the file has no measurable geometry. */
export function gltfBounds(json: GltfBoundsJson): ModelBounds | null {
  const nodes = json.nodes ?? [];
  const sceneIndex = json.scene ?? 0;
  const roots = json.scenes?.[sceneIndex]?.nodes ?? (json.scenes?.length ? [] : nodes.map((_, i) => i));
  const min: Vec3Tuple = [Infinity, Infinity, Infinity];
  const max: Vec3Tuple = [-Infinity, -Infinity, -Infinity];
  let found = false;
  const visited = new Set<number>();
  const visit = (index: number, parent: Mat4) => {
    const node = nodes[index];
    if (!node || visited.has(index) || visited.size > 10_000) return;
    visited.add(index);
    const world = multiply(parent, localMatrix(node));
    if (typeof node.mesh === 'number') {
      for (const prim of json.meshes?.[node.mesh]?.primitives ?? []) {
        const acc = typeof prim.attributes?.POSITION === 'number' ? json.accessors?.[prim.attributes.POSITION] : undefined;
        if (!acc?.min || !acc.max || acc.min.length < 3 || acc.max.length < 3) continue;
        const [a, b] = [acc.min, acc.max];
        for (let i = 0; i < 8; i++) {
          const p = transform(world, [i & 1 ? b[0] : a[0], i & 2 ? b[1] : a[1], i & 4 ? b[2] : a[2]]);
          for (let k = 0; k < 3; k++) {
            if (!Number.isFinite(p[k])) continue;
            min[k] = Math.min(min[k], p[k]);
            max[k] = Math.max(max[k], p[k]);
            found = true;
          }
        }
      }
    }
    for (const c of node.children ?? []) visit(c, world);
  };
  for (const r of roots) visit(r, IDENTITY);
  if (!found) return null;
  const round = (n: number) => Math.round(n * 1e4) / 1e4;
  return { min: min.map(round) as Vec3Tuple, max: max.map(round) as Vec3Tuple };
}

export function boundsSize(b: ModelBounds): Vec3Tuple {
  return [b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]];
}
