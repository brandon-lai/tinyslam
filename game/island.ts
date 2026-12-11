// The floating club island around the court: rocky underside, fence, bleachers and crowd,
// clubhouse and terrace, conifers, floodlights, umpire chair, ball kids, benches and a bike.
// Render-only (never touches the sim), so it may use Math.sin and friends freely.
// Sim coordinates: x across, y along (net at 0), z up; three.js: (x, z, −y).
import * as THREE from "three";
import { COURT_HALF_L, COURT_HALF_W } from "@/sim/constants";

export type TimeOfDay = "day" | "dusk" | "night";
export type Weather = "dry" | "rain";
export type CrowdMood = "clap" | "groan";

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, z, -y);

export const DOUBLES_HALF_W = COURT_HALF_W + 1.37;
export const FENCE_X = DOUBLES_HALF_W + 3.7; // run-off beside the court
export const FENCE_Y = COURT_HALF_L + 6.7; // run-off behind the baselines
const PATH_W = 1.6;
export const ISLAND_HALF_X = 18.5;
export const ISLAND_HALF_Y = 23;

// Layer 1 holds things that must not draw outlines: translucent fence mesh, rain, rings,
// blob shadows, glows. The normal/depth pass renders layer 0 only.
export const NO_OUTLINE = 1;

function rng(seed: number) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const lambert = (color: number, extra: THREE.MeshLambertMaterialParameters = {}) => new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra });

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.copy(V(x, y, z));
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

// A box sitting on the ground at sim (x, y), base at height z.
function block(w: number, d: number, h: number, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(0, h / 2, 0);
  return mesh(g, mat, x, y, z);
}

function noOutline(o: THREE.Object3D): THREE.Object3D {
  o.traverse((c) => c.layers.set(NO_OUTLINE));
  return o;
}

// Chain-link: one diamond per LINK_M metres, wires 3 of 16 texels wide so each wire lands on
// at least one art pixel at the default zoom (about 9 art px per metre). Alpha-tested, so the
// fence is see-through between wires and the palette pass never sees a blended tint.
const LINK_M = 0.9;
function chainLink(): THREE.Texture {
  const n = 16;
  const data = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const a = (((i - j) % n) + n) % n;
      const b = (i + j + 1) % n;
      const on = a < 3 || b < 3;
      data.set([255, 255, 255, on ? 255 : 0], (j * n + i) * 4);
    }
  const t = new THREE.DataTexture(data, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = t.minFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
}

// Half-width of the ground square the court pool's cookie covers.
const POOL_HALF = 27;
function poolCookie(half: number): THREE.Texture {
  const n = 128;
  const data = new Uint8Array(n * n * 4);
  const ix = DOUBLES_HALF_W + 1.0;
  const iy = COURT_HALF_L + 1.6;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = ((i + 0.5) / n - 0.5) * 2 * half;
      const y = ((j + 0.5) / n - 0.5) * 2 * half;
      const dx = Math.max(0, Math.abs(x) - ix);
      const dy = Math.max(0, Math.abs(y) - iy);
      const d = Math.hypot(dx, dy);
      const v = d < 0.01 ? 1 : d < 1.6 ? 0.62 : d < 3.4 ? 0.36 : d < 5.4 ? 0.14 : 0;
      const c = Math.round(v * 255);
      data.set([c, c, c, 255], (j * n + i) * 4);
    }
  const t = new THREE.DataTexture(data, n, n);
  t.magFilter = t.minFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
}

// A soft round glow for lamp and floodlight heads: two stepped rings, added to what's behind.
let haloTex: THREE.Texture | null = null;
function halo(at: THREE.Vector3, size: number): THREE.Sprite {
  if (!haloTex) {
    const n = 16;
    const data = new Uint8Array(n * n * 4);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const r = Math.hypot(i + 0.5 - n / 2, j + 0.5 - n / 2) / (n / 2);
        const a = r < 0.45 ? 255 : r < 0.85 ? 110 : 0;
        data.set([255, 255, 255, a], (j * n + i) * 4);
      }
    haloTex = new THREE.DataTexture(data, n, n);
    haloTex.magFilter = haloTex.minFilter = THREE.NearestFilter;
    haloTex.needsUpdate = true;
  }
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex, color: 0xffd98a, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  s.position.copy(at);
  s.scale.setScalar(size);
  return s;
}

// Square-cornered outline of the island, sampled along each side so lower rings can jitter.
function rectRing(hx: number, hy: number, perSide: number): [number, number][] {
  const pts: [number, number][] = [];
  const corners: [number, number][] = [
    [hx, -hy],
    [hx, hy],
    [-hx, hy],
    [-hx, -hy],
  ];
  for (let c = 0; c < 4; c++) {
    const [x0, y0] = corners[(c + 3) % 4];
    const [x1, y1] = corners[c];
    for (let i = 0; i < perSide; i++) pts.push([x0 + ((x1 - x0) * i) / perSide, y0 + ((y1 - y0) * i) / perSide]);
  }
  return pts;
}

// Side band between two rings of the island (ring b below ring a).
function band(a: [number, number][], za: number, b: [number, number][], zb: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const n = a.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const A0 = V(a[i][0], a[i][1], za);
    const A1 = V(a[j][0], a[j][1], za);
    const B0 = V(b[i][0], b[i][1], zb);
    const B1 = V(b[j][0], b[j][1], zb);
    pos.push(...A0.toArray(), ...B0.toArray(), ...A1.toArray(), ...A1.toArray(), ...B0.toArray(), ...B1.toArray());
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

function tip(a: [number, number][], za: number, x: number, y: number, z: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const n = a.length;
  const T = V(x, y, z);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    pos.push(...V(a[i][0], a[i][1], za).toArray(), ...T.toArray(), ...V(a[j][0], a[j][1], za).toArray());
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

function shapeOf(pts: [number, number][], holes: [number, number][][] = []): THREE.Shape {
  const s = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  for (const h of holes) s.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y))));
  return s;
}

// A flat shape lying on the ground at height z (sim x/y map onto the shape's x/y).
function flat(shape: THREE.Shape, mat: THREE.Material, z: number): THREE.Mesh {
  const g = new THREE.ShapeGeometry(shape);
  g.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(g, mat);
  m.position.y = z;
  m.receiveShadow = true;
  return m;
}

const rect = (x0: number, y0: number, x1: number, y1: number): [number, number][] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

// A small person: body box and head, for the crowd, ball kids, umpire and benches.
function person(shirt: THREE.Material, skin: THREE.Material, seated: boolean, scale = 1): THREE.Group {
  const g = new THREE.Group();
  const legs = block(0.3 * scale, 0.2 * scale, (seated ? 0.25 : 0.7) * scale, lambert(0x2b2f2b));
  const body = block(0.4 * scale, 0.26 * scale, 0.55 * scale, shirt, 0, 0, (seated ? 0.25 : 0.7) * scale);
  const head = block(0.24 * scale, 0.24 * scale, 0.24 * scale, skin, 0, 0, (seated ? 0.82 : 1.27) * scale);
  g.add(legs, body, head);
  return g;
}

interface Drop {
  x: number;
  y: number;
  z: number;
  v: number;
}

export class Diorama {
  group = new THREE.Group();
  hemi = new THREE.HemisphereLight(0xfff6e0, 0x4a5a40, 1.5);
  sun = new THREE.DirectionalLight(0xfff1d6, 2.2);
  private lamps: THREE.PointLight[] = [];
  private standLight = new THREE.PointLight(0xf2c46a, 0, 7.5, 1);
  private halos = new THREE.Group();
  private pool = new THREE.SpotLight(0xf6f2dc, 0, 0, Math.atan(POOL_HALF / 40), 0, 0);
  private lampHeads: THREE.MeshLambertMaterial;
  private windowMat: THREE.MeshLambertMaterial;
  private floodHeads: THREE.MeshLambertMaterial;
  private crowd: { body: THREE.InstancedMesh; head: THREE.InstancedMesh; umbrella: THREE.InstancedMesh; base: THREE.Matrix4[]; phase: number[]; hasUmbrella: boolean[] };
  private moodKind: CrowdMood | null = null;
  private moodAt = -1e9;
  private rain: THREE.InstancedMesh;
  private drops: Drop[] = [];
  private lastRain = 0;
  private time: TimeOfDay = "day";
  private weather: Weather = "dry";
  private board: { canvas: HTMLCanvasElement; tex: THREE.CanvasTexture } | null = null;
  private puddleMat: THREE.MeshBasicMaterial;
  private puddles = new THREE.Group();

  constructor() {
    const r = rng(20251210);
    const g = this.group;

    // --- island: a square-cornered slab packed to the club's edges -------------------------
    // Grass top, a thin vertical face (soil over grey rock), then a darker underside that
    // tapers to a point. Lower rings lean in at most ~50°, so a camera 30° up still sees them.
    const top = rectRing(ISLAND_HALF_X, ISLAND_HALF_Y, 12);
    g.add(flat(shapeOf(top), lambert(0x7d8152), 0));
    // Below the face, one dark rock mass that narrows ring by ring to a blunt point. Rings
    // jitter only ±3% so the silhouette stays one coherent shape, not loose spikes.
    const rockA = lambert(0x4a4540);
    const rockB = lambert(0x3e3934);
    const rings: { pts: [number, number][]; z: number; mat: THREE.Material }[] = [
      { pts: top, z: -1.0, mat: lambert(0x5a4535) },
      { pts: top, z: -2.8, mat: lambert(0x8a857a) },
    ];
    [
      [0.9, -4.6],
      [0.76, -7.2],
      [0.58, -9.8],
      [0.36, -12.2],
      [0.16, -14.0],
    ].forEach(([k, z], i) => {
      const pts = top.map(([x, y]) => {
        const j = 0.97 + r() * 0.06;
        return [x * k * j, y * k * j] as [number, number];
      });
      rings.push({ pts, z, mat: i % 2 ? rockB : rockA });
    });
    let above = top;
    let za = 0;
    for (const ring of rings) {
      const m = new THREE.Mesh(band(above, za, ring.pts, ring.z), ring.mat);
      m.castShadow = m.receiveShadow = true;
      g.add(m);
      above = ring.pts;
      za = ring.z;
    }
    g.add(new THREE.Mesh(tip(above, za, 0.6, -0.8, -15.2), rockB));

    // --- path ring around the fence, and the end walkways -------------------------------
    const gravel = lambert(0xb3b39c);
    const fx = FENCE_X + 0.3;
    const fy = FENCE_Y + 0.3;
    g.add(flat(shapeOf(rect(-fx - PATH_W, -fy - PATH_W, fx + PATH_W, fy + PATH_W), [rect(-fx, -fy, fx, fy)]), gravel, 0.01));
    g.add(flat(shapeOf(rect(-1.1, -ISLAND_HALF_Y + 0.6, 1.1, -fy - PATH_W)), gravel, 0.01));

    // --- fence: posts, rails, translucent chain-link ------------------------------------
    const post = lambert(0x17222a);
    const fenceH = 2.6;
    const meshMat = new THREE.MeshBasicMaterial({ color: 0x17222a, map: chainLink(), alphaTest: 0.5, side: THREE.DoubleSide });
    const windscreen = lambert(0x1f2b2e);
    const sides: [number, number, number, number][] = [
      [-FENCE_X, -FENCE_Y, FENCE_X, -FENCE_Y],
      [FENCE_X, -FENCE_Y, FENCE_X, FENCE_Y],
      [FENCE_X, FENCE_Y, -FENCE_X, FENCE_Y],
      [-FENCE_X, FENCE_Y, -FENCE_X, -FENCE_Y],
    ];
    for (const [x0, y0, x1, y1] of sides) {
      const len = Math.hypot(x1 - x0, y1 - y0);
      const n = Math.round(len / 3.1);
      for (let i = 0; i < n; i++) {
        const t = i / n;
        g.add(block(0.12, 0.12, fenceH, post, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t));
      }
      const along = x0 === x1;
      const rail = block(along ? 0.08 : len, along ? len : 0.08, 0.08, post, (x0 + x1) / 2, (y0 + y1) / 2, fenceH - 0.08);
      g.add(rail);
      const panelGeo = new THREE.PlaneGeometry(len, fenceH);
      const uv = panelGeo.attributes.uv as THREE.BufferAttribute;
      for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * (len / LINK_M), uv.getY(k) * (fenceH / LINK_M));
      const panel = new THREE.Mesh(panelGeo, meshMat);
      panel.position.copy(V((x0 + x1) / 2, (y0 + y1) / 2, fenceH / 2));
      panel.rotation.y = along ? Math.PI / 2 : 0;
      g.add(noOutline(panel));
      // a solid dark windscreen along the fence base, a metre tall, just outside the mesh
      const hx = along ? x0 + Math.sign(x0) * 0.06 : (x0 + x1) / 2;
      const hy = along ? (y0 + y1) / 2 : y0 + Math.sign(y0) * 0.06;
      g.add(block(along ? 0.05 : len, along ? len : 0.05, 1.0, windscreen, hx, hy));
    }

    // --- floodlight towers at the fence corners ------------------------------------------
    this.floodHeads = lambert(0x3a4046, { emissive: 0x000000 });
    for (const [sx, sy] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      const x = sx * (FENCE_X + 0.9);
      const y = sy * (FENCE_Y - 4);
      g.add(block(0.22, 0.22, 9, post, x, y));
      const head = block(1.3, 0.5, 0.7, this.floodHeads, x - sx * 0.3, y, 9);
      g.add(head);
      this.halos.add(halo(V(x - sx * 0.3, y, 9.35), 1.9));
    }

    // --- bleachers with a roof, along the +x side ----------------------------------------
    const bx0 = FENCE_X + PATH_W + 0.6;
    const wood = lambert(0x8a6040);
    const stone = lambert(0x2f4436);
    const tiers = 4;
    const bl = 17;
    const stoneLight = lambert(0x3c5442);
    for (let k = 0; k < tiers; k++) g.add(block(1.1, bl, 0.5 * (k + 1), k % 2 ? stone : stoneLight, bx0 + 0.55 + k * 1.1, 0));
    g.add(block(0.3, bl, 3.6, lambert(0x3a4046), bx0 + tiers * 1.1 + 0.15, 0));
    // A canopy over the back rows only, so the crowd stays visible from above.
    const roofMat = lambert(0x3d5a45);
    const roof = block(2.6, bl + 0.8, 0.16, roofMat, bx0 + tiers * 1.1 - 1.0, 0, 4.1);
    roof.rotation.z = 0.08;
    g.add(roof);
    for (const y of [-bl / 2 + 0.3, 0, bl / 2 - 0.3]) g.add(block(0.14, 0.14, 3.9, post, bx0 - 0.2, y));
    // wooden stairs up the near end of the stand
    for (let k = 0; k < tiers; k++) g.add(block(1.1, 0.9, 0.5 * (k + 1), wood, bx0 + 0.55 + k * 1.1, -bl / 2 - 0.45));

    // crowd: seated people on each tier, each with a phase for reactions
    const shirts = [0x8f4f40, 0x5a736a, 0xe6d4b0, 0xd8d0b4, 0x6b734b, 0xb07a5a, 0x34474a, 0x6e3c33, 0x7d968c];
    const seats: THREE.Matrix4[] = [];
    const cols: number[] = [];
    for (let k = 0; k < tiers; k++) {
      for (let y = -bl / 2 + 0.6; y <= bl / 2 - 0.6; y += 0.72) {
        if (r() < 0.22) continue;
        const m = new THREE.Matrix4().makeTranslation(V(bx0 + 0.45 + k * 1.1, y + (r() - 0.5) * 0.15, 0.5 * (k + 1)));
        seats.push(m);
        cols.push(shirts[Math.floor(r() * shirts.length)]);
      }
    }
    const bodyGeo = new THREE.BoxGeometry(0.26, 0.55, 0.4);
    bodyGeo.translate(0, 0.28, 0);
    const headGeo = new THREE.BoxGeometry(0.22, 0.22, 0.22);
    headGeo.translate(0, 0.68, 0);
    const umbGeo = new THREE.ConeGeometry(0.5, 0.28, 6);
    umbGeo.translate(0, 1.15, 0);
    const body = new THREE.InstancedMesh(bodyGeo, lambert(0xffffff), seats.length);
    const head = new THREE.InstancedMesh(headGeo, lambert(0xd9a77e), seats.length);
    const umbrella = new THREE.InstancedMesh(umbGeo, lambert(0xffffff), seats.length);
    const hasUmbrella: boolean[] = [];
    const umbCols = [0x455d59, 0x8f4f40, 0xd8d0b4, 0x34442f, 0xe6d4b0];
    seats.forEach((m, i) => {
      body.setMatrixAt(i, m);
      head.setMatrixAt(i, m);
      umbrella.setMatrixAt(i, m);
      body.setColorAt(i, new THREE.Color(cols[i]));
      umbrella.setColorAt(i, new THREE.Color(umbCols[i % umbCols.length]));
      hasUmbrella.push(r() < 0.55);
    });
    body.castShadow = head.castShadow = umbrella.castShadow = true;
    umbrella.visible = false;
    g.add(body, head, umbrella);
    this.crowd = { body, head, umbrella, base: seats, phase: seats.map(() => r() * Math.PI * 2), hasUmbrella };

    // --- clubhouse and terrace on the −x side --------------------------------------------
    const cx0 = -ISLAND_HALF_X + 0.9;
    const cx1 = -FENCE_X - PATH_W - 1.6;
    const cy0 = 3;
    const cy1 = 15;
    const wall = lambert(0xe6d4b0);
    const trim = lambert(0xf4f1e6);
    const ccx = (cx0 + cx1) / 2;
    const ccy = (cy0 + cy1) / 2;
    g.add(block(cx1 - cx0, cy1 - cy0, 3.4, wall, ccx, ccy));
    // A gable roof: a thin chevron extruded along the clubhouse, ridge along y, with eaves
    // overhanging 0.45 m. Its ends are open, so the cream gables show under the overhang.
    const hw = (cx1 - cx0) / 2 + 0.45;
    const rise = 2.2;
    const roofShape = shapeOf([
      [-hw, -0.15],
      [0, rise],
      [hw, -0.15],
      [hw - 0.32, -0.15],
      [0, rise - 0.3],
      [-hw + 0.32, -0.15],
    ]);
    const roofLen = cy1 - cy0 + 0.8;
    const roofM = new THREE.Mesh(new THREE.ExtrudeGeometry(roofShape, { depth: roofLen, bevelEnabled: false }), lambert(0x8f4f40));
    roofM.position.copy(V(ccx, cy1 + 0.4, 3.4));
    roofM.castShadow = true;
    g.add(roofM);
    // Cream gables under the open roof ends, cream eave boards, and a brick chimney.
    const gableShape = shapeOf([
      [cx0 - ccx, 3.4],
      [cx1 - ccx, 3.4],
      [0, 3.4 + (rise - 0.3) * ((hw - 0.45) / hw)],
    ]);
    for (const [y, rot] of [
      [cy0, 0],
      [cy1, Math.PI],
    ]) {
      const gm = new THREE.Mesh(new THREE.ShapeGeometry(gableShape), wall);
      gm.position.copy(V(ccx, y, 0));
      gm.rotation.y = rot;
      g.add(gm);
    }
    for (const x of [cx0 - 0.4, cx1 + 0.4]) g.add(block(0.2, cy1 - cy0 + 0.8, 0.16, trim, x, ccy, 3.3));
    g.add(block(0.75, 0.75, 1.5, lambert(0x6e3c33), ccx + 1.1, cy1 - 3.2, 4.4));
    // Windows in a row on every wall, each in a wood frame, and doors to the terrace, the
    // court and the island path. At night the panes glow warm (setConditions).
    this.windowMat = lambert(0x2e3d4a, { emissive: 0x000000 });
    const frameMat = lambert(0x6b4a33);
    const doorMat = lambert(0x243237);
    // rot is the plane's yaw: its outward normal in sim is (sin rot, −cos rot).
    const onWall = (x: number, y: number, rot: number, w: number, h: number, z: number, mat: THREE.Material, out: number) => {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
      p.position.copy(V(x + Math.sin(rot) * out, y - Math.cos(rot) * out, z));
      p.rotation.y = rot;
      g.add(p);
    };
    const mullion = trim;
    const pane = (x: number, y: number, rot: number) => {
      onWall(x, y, rot, 1.25, 1.35, 2.05, frameMat, 0.02);
      onWall(x, y, rot, 0.95, 1.05, 2.05, this.windowMat, 0.04);
      onWall(x, y, rot, 0.09, 1.05, 2.05, mullion, 0.06);
      onWall(x, y, rot, 0.95, 0.09, 2.05, mullion, 0.06);
    };
    const door = (x: number, y: number, rot: number) => {
      onWall(x, y, rot, 1.35, 2.35, 1.17, frameMat, 0.02);
      onWall(x, y, rot, 1.05, 2.2, 1.1, doorMat, 0.04);
    };
    for (let y = cy0 + 1.3; y < cy1 - 0.6; y += 1.9) {
      const doorHere = Math.abs(y - ccy) < 0.95;
      if (doorHere) {
        door(cx0, y, -Math.PI / 2);
        door(cx1, y, Math.PI / 2);
      } else {
        pane(cx0, y, -Math.PI / 2);
        pane(cx1, y, Math.PI / 2);
      }
    }
    for (const x of [cx0 + 1.3, ccx, cx1 - 1.3]) {
      if (x === ccx) door(x, cy0, 0);
      else pane(x, cy0, 0);
      pane(x, cy1, Math.PI);
    }
    // a dark green sign band over the terrace door
    onWall(ccx, cy0, 0, 3.4, 0.5, 2.95, lambert(0x2f4436), 0.05);
    // terrace: a plank deck, cream umbrellas over white tables, dark chairs, planters
    const ty0 = -6;
    const ty1 = cy0 - 0.4;
    const planks = [wood, lambert(0xa07050)];
    const nPlank = 10;
    for (let k = 0; k < nPlank; k++) {
      const w = (cx1 - cx0) / nPlank;
      g.add(block(w, ty1 - ty0, 0.15, planks[k % 2], cx0 + w * (k + 0.5), (ty0 + ty1) / 2));
    }
    const chairMat = lambert(0x243237);
    const planter = lambert(0x5a3f2e);
    const leaves = lambert(0x4c5744);
    for (const [x, y] of [
      [cx0 + 0.45, ty0 + 0.45],
      [cx1 - 0.45, ty0 + 0.45],
    ]) {
      g.add(block(0.7, 0.7, 0.5, planter, x, y, 0.15));
      g.add(block(0.6, 0.6, 0.45, leaves, x, y, 0.65));
    }
    const umbMats = [lambert(0xd8d0b4), lambert(0xe6d4b0)];
    [
      [cx0 + 2, ty0 + 2],
      [cx1 - 2, ty0 + 2.4],
      [ccx, ty1 - 2],
    ].forEach(([x, y], i) => {
      g.add(mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.08, 10).translate(0, 0.71, 0), lambert(0xf4f1e6), x, y, 0.15));
      g.add(block(0.1, 0.1, 0.7, post, x, y, 0.15));
      g.add(block(0.06, 0.06, 2.2, post, x, y, 0.15));
      const u = new THREE.Mesh(new THREE.ConeGeometry(1.4, 0.55, 8), umbMats[i % 2]);
      u.position.copy(V(x, y, 2.5));
      u.castShadow = true;
      g.add(u);
      for (const [dx, dy] of [
        [-0.9, 0],
        [0.9, 0],
      ])
        g.add(block(0.4, 0.4, 0.45, chairMat, x + dx, y + dy, 0.15));
    });
    const skin = lambert(0xd9a77e);
    const sitter = person(lambert(0x3d6f9e), skin, true);
    sitter.position.copy(V(cx0 + 2 + 0.9, ty0 + 2, 0.6));
    sitter.rotation.y = Math.PI / 2;
    g.add(sitter);

    // --- voxel trees: a trunk under stacked tiers, sage with dark bands --------------------
    // Sparse along the long sides and in the corners, never across the ends, where they'd
    // hide a player. None on the clubhouse side's middle: after a turn it faces the camera.
    const trunkM = lambert(0x5a3f2e);
    const dark = lambert(0x34442f);
    const sage = [lambert(0x6b734b), lambert(0x7d8152)];
    const tree = (x: number, y: number, s: number, light: THREE.Material) => {
      const t = new THREE.Group();
      const tiers: [number, number, THREE.Material][] = [
        [1.5, 0.35, dark],
        [2.0, 1.0, light],
        [1.6, 0.35, dark],
        [1.35, 0.8, light],
        [0.85, 0.6, light],
      ];
      t.add(block(0.32, 0.32, 1.7, trunkM));
      let z = 1.7;
      for (const [w, h, m] of tiers) {
        t.add(block(w, w, h, m, 0, 0, z));
        z += h;
      }
      t.position.copy(V(x, y, 0));
      t.scale.setScalar(s);
      t.rotation.y = r() < 0.5 ? 0 : Math.PI / 4;
      t.traverse((o) => ((o as THREE.Mesh).castShadow = true));
      g.add(t);
    };
    const spots: [number, number][] = [];
    for (let y = -ISLAND_HALF_Y + 2.2; y <= ISLAND_HALF_Y - 2; y += 4.2 + r() * 1.4) spots.push([ISLAND_HALF_X - 1.4 - r() * 0.8, y]);
    for (const sy of [-1, 1]) {
      spots.push([-ISLAND_HALF_X + 2, sy * (ISLAND_HALF_Y - 2.2)]);
      spots.push([-ISLAND_HALF_X + 5.2, sy * (ISLAND_HALF_Y - 1.8)]);
      spots.push([ISLAND_HALF_X - 5, sy * (ISLAND_HALF_Y - 2)]);
    }
    spots.push([-ISLAND_HALF_X + 1.6, -9.5], [-ISLAND_HALF_X + 1.6, 18.5]);
    for (const [x, y] of spots) tree(x, y, 0.85 + r() * 0.35, sage[r() < 0.5 ? 0 : 1]);
    // low box shrubs at the ends
    const shrubGeo = new THREE.BoxGeometry(1.1, 0.8, 1.1);
    const shrubMat = lambert(0x4c5744);
    for (const sy of [-1, 1]) {
      for (let x = -ISLAND_HALF_X + 7.5; x < ISLAND_HALF_X - 7; x += 3.2 + r() * 1.8) {
        if (Math.abs(x) < 2.4) continue;
        const s = new THREE.Mesh(shrubGeo, shrubMat);
        s.position.copy(V(x, sy * (ISLAND_HALF_Y - 1.4 - r() * 0.8), 0.45));
        s.scale.setScalar(0.7 + r() * 0.5);
        s.castShadow = true;
        g.add(s);
      }
    }

    // --- umpire high chair, player benches, ball kids --------------------------------------
    const ux = -(DOUBLES_HALF_W + 1.1);
    g.add(block(0.9, 0.9, 1.8, post, ux, 0));
    g.add(block(0.9, 0.9, 0.12, wood, ux, 0, 1.8));
    const ump = person(lambert(0x245333), skin, true, 1);
    ump.position.copy(V(ux, 0, 1.9));
    ump.rotation.y = -Math.PI / 2;
    g.add(ump);
    for (const sy of [-1.8, 1.8]) {
      g.add(block(0.6, 1.8, 0.45, wood, ux - 0.6, sy));
      g.add(block(0.12, 1.8, 0.5, wood, ux - 0.95, sy, 0.45));
    }
    const kidShirt = lambert(0x5f704a);
    for (const [x, y] of [
      [DOUBLES_HALF_W + 0.9, 0.4],
      [-COURT_HALF_W - 0.6, FENCE_Y - 1.2],
    ]) {
      const kid = person(kidShirt, skin, false, 0.95);
      kid.position.copy(V(x, y, 0));
      kid.rotation.y = x > 0 ? Math.PI / 2 : Math.PI;
      g.add(kid);
    }

    // --- LED scoreboards on both end fences, facing the court ------------------------------
    if (typeof document !== "undefined") {
      const canvas = document.createElement("canvas");
      canvas.width = 64;
      canvas.height = 20;
      const tex = new THREE.CanvasTexture(canvas);
      tex.magFilter = THREE.NearestFilter;
      tex.minFilter = THREE.NearestFilter;
      tex.colorSpace = THREE.SRGBColorSpace;
      this.board = { canvas, tex };
      this.setBoard("0 0", "0 0");
      // One board, beside the court between the clubhouse and the fence, with a face toward
      // each end. A board on an end fence would sit across the near court after a changeover.
      const sbx = -(FENCE_X + PATH_W + 2.2);
      g.add(block(0.2, 3.6, 1.6, lambert(0x102419), sbx, 0, 2.2));
      for (const sx of [-1, 1]) {
        const face = new THREE.Mesh(new THREE.PlaneGeometry(3.3, 1.3), new THREE.MeshBasicMaterial({ map: tex }));
        face.position.copy(V(sbx + sx * 0.11, 0, 3.0));
        face.rotation.y = sx > 0 ? Math.PI / 2 : -Math.PI / 2;
        g.add(face);
      }
      for (const py of [-1.4, 1.4]) g.add(block(0.12, 0.12, 2.2, post, sbx, py));
    }

    // --- a painted name on the island's near face -----------------------------------------
    if (typeof document !== "undefined") {
      const c = document.createElement("canvas");
      c.width = 128;
      c.height = 16;
      const x = c.getContext("2d");
      if (x) {
        x.fillStyle = "#8a857a";
        x.fillRect(0, 0, c.width, c.height);
        x.fillStyle = "#f4f1e6";
        x.font = "bold 13px monospace";
        x.textAlign = "center";
        x.textBaseline = "middle";
        x.fillText("TINYSLAM LTC", c.width / 2, c.height / 2 + 1);
      }
      const tex = new THREE.CanvasTexture(c);
      tex.magFilter = tex.minFilter = THREE.NearestFilter;
      tex.colorSpace = THREE.SRGBColorSpace;
      for (const face of [0, 1]) {
        const plane = new THREE.Mesh(new THREE.PlaneGeometry(14, 1.75), new THREE.MeshLambertMaterial({ map: tex }));
        if (face === 0) plane.position.copy(V(0, -ISLAND_HALF_Y - 0.03, -1.9));
        else {
          plane.position.copy(V(ISLAND_HALF_X + 0.03, 0, -1.9));
          plane.rotation.y = Math.PI / 2;
        }
        g.add(plane);
      }
    }

    // --- benches, a sitter, a bike, path lamps ---------------------------------------------
    const by = -(FENCE_Y + PATH_W + 1.6);
    const sitterShirts = [0xcf8358, 0x3d6f9e, 0xf2ede0, 0xb5523b];
    [-7, 6.5].forEach((x, k) => {
      g.add(block(2.4, 0.6, 0.5, wood, x, by));
      g.add(block(2.4, 0.12, 0.6, wood, x, by - 0.36, 0.5));
      for (const dx of [-0.55, 0.55]) {
        const sitter = person(lambert(sitterShirts[(k * 2 + (dx > 0 ? 1 : 0)) % 4]), skin, true, 1.05);
        sitter.position.copy(V(x + dx, by, 0.5));
        sitter.rotation.y = 0;
        g.add(sitter);
      }
    });
    // a rack of three bikes, scaled up a little so they read at pixel size 3
    const tyre = lambert(0x152318);
    [0xb5523b, 0x3d6f9e, 0xf2c46a].forEach((col, k) => {
      const bike = new THREE.Group();
      for (const dx of [-0.55, 0.55]) {
        const w = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.08, 4, 10), tyre);
        w.position.set(dx, 0.35, 0);
        bike.add(w);
      }
      const frame = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.1, 0.1), lambert(col));
      frame.position.set(0, 0.62, 0);
      bike.add(frame);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.35, 0.1), lambert(col));
      bar.position.set(0.45, 0.8, 0);
      bike.add(bar);
      bike.scale.setScalar(1.3);
      bike.position.copy(V(2.4 + k * 0.75, by + 0.1, 0));
      bike.rotation.y = Math.PI / 2;
      bike.traverse((c) => ((c as THREE.Mesh).castShadow = true));
      g.add(bike);
    });
    this.lampHeads = lambert(0xe9e2cf, { emissive: 0x000000 });
    const lampAt: [number, number][] = [];
    for (const x of [-FENCE_X - PATH_W - 0.5, FENCE_X + PATH_W + 0.5]) for (const y of [-FENCE_Y, -FENCE_Y / 2, FENCE_Y / 2, FENCE_Y]) if (!(x > 0 && Math.abs(y) < 9)) lampAt.push([x, y]);
    for (const x of [-12, -3, 3, 12]) lampAt.push([x, -(FENCE_Y + PATH_W + 0.5)], [x, FENCE_Y + PATH_W + 0.5]);
    for (const [x, y] of lampAt) {
      g.add(block(0.1, 0.1, 2.2, post, x, y));
      g.add(block(0.26, 0.26, 0.26, this.lampHeads, x, y, 2.2));
      this.halos.add(halo(V(x, y, 2.33), 0.75));
      // Each lamp is a real warm light, so its pool tints grass yellow-green and gravel
      // amber instead of laying a tan disc over both.
      const lamp = new THREE.PointLight(0xffcf7a, 0, 4.2, 1);
      lamp.position.copy(V(x, y, 2.0));
      this.lamps.push(lamp);
      g.add(lamp);
    }
    this.halos.visible = false;
    g.add(noOutline(this.halos));

    // rain puddles (shown in rain on the path and surrounds)
    this.puddleMat = new THREE.MeshBasicMaterial({ color: 0xa9bccb, transparent: true, opacity: 0.35, depthWrite: false });
    for (let i = 0; i < 14; i++) {
      const p = new THREE.Mesh(new THREE.CircleGeometry(0.4 + r() * 0.6, 8), this.puddleMat);
      p.rotation.x = -Math.PI / 2;
      const onX = r() < 0.5;
      p.position.copy(V(onX ? (r() < 0.5 ? -1 : 1) * (FENCE_X + 1.1) : (r() - 0.5) * 2 * FENCE_X, onX ? (r() - 0.5) * 2 * FENCE_Y : (r() < 0.5 ? -1 : 1) * (FENCE_Y + 1.1), 0.02));
      p.scale.set(1, 0.6, 1);
      this.puddles.add(p);
    }
    this.puddles.visible = false;
    g.add(noOutline(this.puddles));

    // --- rain: falling streaks around the island -------------------------------------------
    // Streaks at least one art pixel wide (about 0.11 m at the default zoom), or the low-res
    // target samples them as scattered dots.
    const dropGeo = new THREE.BoxGeometry(0.12, 1.5, 0.12);
    dropGeo.rotateZ(0.22);
    this.rain = new THREE.InstancedMesh(dropGeo, new THREE.MeshBasicMaterial({ color: 0xdfe7ee, transparent: true, opacity: 0.6, depthWrite: false }), 700);
    this.rain.frustumCulled = false;
    for (let i = 0; i < 700; i++) this.drops.push({ x: (r() - 0.5) * 2 * (ISLAND_HALF_X + 4), y: (r() - 0.5) * 2 * (ISLAND_HALF_Y + 4), z: r() * 22, v: 16 + r() * 6 });
    this.rain.visible = false;
    g.add(noOutline(this.rain));

    // --- lights ----------------------------------------------------------------------------
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -34;
    sc.right = 34;
    sc.top = 34;
    sc.bottom = -34;
    sc.near = 1;
    sc.far = 120;
    this.sun.shadow.bias = -0.0008;
    this.sun.shadow.normalBias = 0.04;
    g.add(this.sun, this.sun.target);
    this.pool.position.copy(V(0, 0, 40));
    this.pool.target.position.set(0, 0, 0);
    // The pool's cookie: full light on the court and a strip around it, then stepped
    // plateaus out to the fence and dark beyond. Steps, not a ramp, so the palette pass draws
    // clean bands instead of a dithered gradient. The spot's frame looks straight down with
    // sim +y up, so the cookie's rows run along the court.
    this.pool.map = poolCookie(POOL_HALF);
    this.pool.shadow.camera.up.set(0, 0, -1);
    // deep in the stand, so its reach (7.5 m) stops short of the court
    this.standLight.position.copy(V(bx0 + 3.0, 0, 3.6));
    g.add(this.pool, this.pool.target, this.standLight);
    g.add(this.pool, this.pool.target);
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && m.layers.mask === 1) m.receiveShadow = true;
    });
    this.setConditions("day", "dry");
  }

  setConditions(time: TimeOfDay, weather: Weather): void {
    this.time = time;
    this.weather = weather;
    const wet = weather === "rain";
    const lit = time !== "day";
    // Each time of day gets its own light, checked against the references: day bright and
    // saturated, dusk warm, night dark away from the court with real light sources.
    if (time === "day") {
      this.hemi.color.setHex(wet ? 0xe4eaee : 0xfff8ea);
      this.hemi.groundColor.setHex(wet ? 0x4a5a48 : 0x5a6a48);
      this.hemi.intensity = wet ? 1.75 : 1.9;
      this.sun.color.setHex(wet ? 0xe8eef2 : 0xfff4dc);
      this.sun.intensity = wet ? 1.2 : 2.6;
      this.sun.position.copy(V(-17, -12, 24));
    } else if (time === "dusk") {
      this.hemi.color.setHex(0xf2dcc8);
      this.hemi.groundColor.setHex(0x4a4048);
      this.hemi.intensity = wet ? 1.2 : 1.35;
      this.sun.color.setHex(0xffcf98);
      this.sun.intensity = wet ? 1.3 : 2.3;
      // low and warm, but high enough that the clubhouse shadow stops short of the court
      this.sun.position.copy(V(-30, 8, 22));
    } else {
      this.hemi.color.setHex(0x2a3a60);
      this.hemi.groundColor.setHex(0x0a120c);
      this.hemi.intensity = wet ? 0.5 : 0.42;
      this.sun.color.setHex(0x8fa6d8);
      // moonlight from the camera's side, so roofs and walls keep a faint silhouette
      this.sun.intensity = 0.5;
      this.sun.position.copy(V(-18, -14, 30));
    }
    this.sun.target.position.set(0, 0, 0);
    // The floodlights are one overhead pool (see the cookie). Four corner point lights fell
    // off between the towers, and the palette drew that falloff as a dithered dark band
    // across the net.
    this.pool.intensity = time === "night" ? 2.8 : time === "dusk" ? 0.5 : 0;
    for (const l of this.lamps) l.intensity = time === "night" ? 3.2 : time === "dusk" ? 1.2 : 0;
    this.standLight.intensity = time === "night" ? 7 : 0;
    this.halos.visible = lit;
    this.floodHeads.emissive.setHex(time === "day" ? 0x000000 : 0xfff3d0);
    this.windowMat.emissive.setHex(lit ? 0xf2c46a : 0x000000);
    this.windowMat.color.setHex(lit ? 0xf2c46a : 0x2e3d4a);
    this.lampHeads.emissive.setHex(lit ? 0xf2c46a : 0x000000);
    this.rain.visible = wet;
    this.puddles.visible = wet;
    this.crowd.umbrella.visible = wet;
    this.crowd.umbrella.count = this.crowd.base.length;
  }

  get conditions(): { time: TimeOfDay; weather: Weather } {
    return { time: this.time, weather: this.weather };
  }

  react(kind: CrowdMood, now: number): void {
    this.moodKind = kind;
    this.moodAt = now;
  }

  private boardText = "";

  setBoard(top: string, bottom: string): void {
    if (!this.board || this.boardText === top + "|" + bottom) return;
    this.boardText = top + "|" + bottom;
    const { canvas, tex } = this.board;
    const c = canvas.getContext("2d");
    if (!c) return;
    c.fillStyle = "#102419";
    c.fillRect(0, 0, canvas.width, canvas.height);
    c.fillStyle = "#dee54c";
    c.font = "bold 9px monospace";
    c.textBaseline = "top";
    c.fillText(top, 4, 1);
    c.fillText(bottom, 4, 10);
    tex.needsUpdate = true;
  }

  update(now: number): void {
    // crowd: hop on winners, slump on errors, still otherwise
    const t = (now - this.moodAt) / 1000;
    const active = this.moodKind && t < 1.8;
    const { body, head, umbrella, base, phase, hasUmbrella } = this.crowd;
    if (active || this.crowdDirty) {
      const m = new THREE.Matrix4();
      const off = new THREE.Matrix4();
      const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
      base.forEach((b, i) => {
        let dy = 0;
        let lean = 0;
        if (active && this.moodKind === "clap") dy = Math.abs(Math.sin(t * 11 + phase[i])) * 0.16 * (1 - t / 1.8);
        if (active && this.moodKind === "groan") {
          dy = -0.06 * (1 - t / 1.8);
          lean = 0.25 * (1 - t / 1.8);
        }
        off.makeRotationZ(lean).setPosition(0, dy, 0);
        m.multiplyMatrices(b, off);
        body.setMatrixAt(i, m);
        head.setMatrixAt(i, m);
        umbrella.setMatrixAt(i, hasUmbrella[i] ? m : hidden);
      });
      body.instanceMatrix.needsUpdate = head.instanceMatrix.needsUpdate = umbrella.instanceMatrix.needsUpdate = true;
      this.crowdDirty = !!active;
    }
    if (this.weather === "rain") {
      const dt = Math.min(0.05, Math.max(0, (now - this.lastRain) / 1000));
      this.lastRain = now;
      const m = new THREE.Matrix4();
      this.drops.forEach((d, i) => {
        d.z -= d.v * dt;
        if (d.z < 0) d.z += 22;
        // wind: the streaks lean 0.22 rad, so they drift the same way as they fall
        m.makeTranslation(V(d.x + (22 - d.z) * 0.22, d.y, d.z));
        this.rain.setMatrixAt(i, m);
      });
      this.rain.instanceMatrix.needsUpdate = true;
    }
  }

  private crowdDirty = true;
}
