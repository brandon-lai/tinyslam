// three.js view of the match: the court and players on the floating club island, drawn
// through the pixel pipeline (or straight, in Raw 3D). Sim coordinates: x across, y along
// (net at 0), z up. three.js: x = x, y = z, z = −y.
import * as THREE from "three";
import { COURT_HALF_L, COURT_HALF_W, NET_HALF_SPAN, NET_H_CENTRE, NET_H_POST, SERVICE_LINE, type Surface } from "@/sim/constants";
import { Diorama, FENCE_X, FENCE_Y, NO_OUTLINE, type CrowdMood, type TimeOfDay, type Weather } from "./island";
import { PixelPipeline, type PixelOptions } from "./pixel";

export interface ViewOptions extends PixelOptions {
  mode: "pixel" | "raw";
  pixelSize: number;
  classic: boolean; // which view the framing is computed for
}

export interface PlayerView {
  x: number;
  y: number;
  side: number; // which end they play from (faces the net)
  hand: number;
  swing: number; // −1 idle, else 0..1 through the swing
  fh: boolean; // forehand side for the current/next swing
  charge: number; // 0..1 while holding a shot key
  serving: boolean;
  tossZ: number; // the toss height while serving
  you: boolean;
  shirt: number;
  moving: number; // 0..1 run cycle weight
  runPhase: number;
  machine?: boolean; // rally practice: draw a ball machine instead of a player
}

export interface FrameView {
  players: [PlayerView, PlayerView];
  ball: { x: number; y: number; z: number; visible: boolean };
  landing: { x: number; y: number; show: boolean };
  contact: { x: number; y: number; z: number; show: boolean };
  target: { x: number; y: number; t: number }; // t: 0..1 of the 0.3 s flash, <0 = none
  marks: { x: number; y: number; age: number }[];
  surface: Surface;
  turn: number; // world rotation (radians) — 0 or π, animated at changeovers
  yaw: number; // camera yaw (radians) around the court
  zoom: number;
  focus: { x: number; y: number } | null; // camera centre in sim metres (replay), null = court
  replay: boolean;
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, z, -y);

export const SURFACE_COLORS: Record<Surface, { court: number; out: number }> = {
  clay: { court: 0xb06a4c, out: 0x985a44 },
  hard: { court: 0x5f7a70, out: 0x48625d },
  grass: { court: 0x6c7e46, out: 0x687a45 },
};

function box(w: number, h: number, d: number, color: number): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color, flatShading: true }));
  m.castShadow = true;
  return m;
}

// Each view has its own pitch and framing box (sim metres; the camera scale fits the box
// into the free screen). Classic looks down at 30°, which draws ground lines on the diagonal
// as clean 2:1 pixel steps, as in the reference. The court view looks down at 42°: at 30°
// the 23.8 m court foreshortened to about its own width and read as a square, so the
// steeper pitch gives it back its length (about 1.45:1 on screen). Both boxes are set so a
// 1080p screen shows players about 17 art pixels tall (the PRD's 14–18), and both crop the
// island at the edges, as the reference frames it.
// Width of one mowing stripe on grass, metres (eight across the court's length).
const MOW_M = 23.77 / 8;

const VIEWS = {
  court: { elev: (42 * Math.PI) / 180, hx: 16, hy: 19 },
  classic: { elev: (30 * Math.PI) / 180, hx: 14, hy: 21.5 },
} as const;
// The changeover turn steps in 15° increments in pixel mode, so the pixel grid never
// swims through a half-turned frame (the PRD's shimmer risk: rotate only in steps).
const TURN_STEP = Math.PI / 12;
// Player height in art pixels at the default pixel size (3). The art pixel scales with the
// framing rather than staying a fixed 3 screen px, so a laptop screen shows the same picture
// as a 1080p one (fixed 3 px put players at 12 art px at 1440×900, under the PRD's 14–18).
// The slider still sets chunkiness: pixel size p gives players PLAYER_ART_PX × 3 / p tall.
const PLAYER_ART_PX = 16;
const PLAYER_M = 1.98;
const PLAYER_MAX_ART_PX = 17.9;

class PlayerModel {
  root = new THREE.Group();
  body = new THREE.Group();
  racketPivot = new THREE.Group();
  legs: THREE.Mesh[] = [];
  shirtMat: THREE.MeshLambertMaterial;
  marker: THREE.Mesh;
  ring: THREE.Mesh;
  meter: THREE.Mesh;
  meterBg: THREE.Mesh;
  machine = new THREE.Group();

  constructor(shirt: number) {
    const skin = 0xd9a77e;
    // Tennis whites for both players, so they read against any court; the accent colour
    // (cap and wristbands) tells them apart along with the chevron and ring.
    this.shirtMat = new THREE.MeshLambertMaterial({ color: shirt });
    const whites = new THREE.MeshLambertMaterial({ color: 0xf4f1e6 });
    const shorts = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.3, 0.28), whites);
    shorts.position.y = 0.88;
    for (const sx of [-0.11, 0.11]) {
      const leg = box(0.14, 0.78, 0.16, skin);
      leg.geometry.translate(0, -0.39, 0);
      leg.position.set(sx, 0.82, 0);
      this.legs.push(leg);
      this.body.add(leg);
    }
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.6, 0.3), whites);
    torso.position.y = 1.3;
    const head = box(0.26, 0.28, 0.26, skin);
    head.position.y = 1.76;
    const hair = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.12, 0.34), this.shirtMat);
    hair.position.set(0, 1.92, 0.03);
    shorts.castShadow = torso.castShadow = hair.castShadow = true;
    this.body.add(shorts, torso, head, hair);
    // racket: pivot at the shoulder of the hitting arm
    const arm = box(0.1, 0.55, 0.1, skin);
    arm.position.y = -0.27;
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.1, 0.13), this.shirtMat);
    band.position.y = -0.48;
    this.racketPivot.add(band);
    const handle = box(0.04, 0.32, 0.04, 0x2b2b2b);
    handle.position.y = -0.7;
    const frame = box(0.3, 0.36, 0.04, 0x1f3b2c);
    frame.position.y = -1.02;
    this.racketPivot.add(arm, handle, frame);
    this.racketPivot.position.set(0.3, 1.52, 0);
    this.body.add(this.racketPivot);
    this.root.add(this.body);
    // "You": a chevron above the head and a ring at the feet, so it is never hue alone.
    const chev = new THREE.ConeGeometry(0.22, 0.32, 3);
    chev.rotateX(Math.PI);
    this.marker = new THREE.Mesh(chev, new THREE.MeshBasicMaterial({ color: 0x1f3b2c }));
    this.marker.position.y = 2.45;
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.52, 24), new THREE.MeshBasicMaterial({ color: 0xf3efe2, transparent: true, opacity: 0.9 }));
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.y = 0.045;
    this.ring.layers.set(NO_OUTLINE);
    this.root.add(this.marker, this.ring);
    // charge meter: a bar beside the player that faces the camera
    this.meterBg = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 1.0), new THREE.MeshBasicMaterial({ color: 0x1b241e, depthTest: false }));
    this.meter = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.96), new THREE.MeshBasicMaterial({ color: 0xe8d35a, depthTest: false }));
    this.meter.geometry.translate(0, 0.48, 0);
    this.meterBg.renderOrder = 10;
    this.meter.renderOrder = 11;
    this.meterBg.layers.set(NO_OUTLINE);
    this.meter.layers.set(NO_OUTLINE);
    this.root.add(this.meterBg, this.meter);
    // Ball machine for rally practice: a squat green box on legs, a hopper of balls on top,
    // and the launch chute facing the net.
    const base = box(0.7, 0.5, 0.6, 0x2f4f35);
    base.position.y = 0.45;
    const chute = box(0.16, 0.16, 0.36, 0x1b241e);
    chute.position.set(0, 0.62, -0.42);
    const hopper = box(0.82, 0.3, 0.72, 0xc9c6b6);
    hopper.position.y = 0.86;
    const fill = box(0.7, 0.06, 0.6, 0xd8e05a);
    fill.position.y = 1.02;
    for (const [lx, lz] of [[-0.28, -0.22], [0.28, -0.22], [-0.28, 0.22], [0.28, 0.22]]) {
      const leg = box(0.06, 0.22, 0.06, 0x1b241e);
      leg.position.set(lx, 0.11, lz);
      this.machine.add(leg);
    }
    base.castShadow = hopper.castShadow = true;
    this.machine.add(base, chute, hopper, fill);
    this.machine.visible = false;
    this.root.add(this.machine);
  }

  update(p: PlayerView, camQuat: THREE.Quaternion, worldTurn: number): void {
    this.root.position.copy(V(p.x, p.y, 0));
    // face the net: near player (side −1) looks toward +y (three −z)
    this.body.rotation.y = p.side < 0 ? 0 : Math.PI;
    this.machine.rotation.y = this.body.rotation.y;
    this.machine.visible = !!p.machine;
    this.body.visible = !p.machine;
    this.shirtMat.color.setHex(p.shirt);
    const hand = p.hand;
    this.racketPivot.position.x = 0.3 * hand;
    // Pose: idle, charging (racket back), swinging (through), serving (racket up).
    let yaw = 0;
    let pitch = 0.15;
    if (p.serving) {
      pitch = p.charge > 0 ? Math.PI * 0.95 : 0.3;
    } else if (p.swing >= 0) {
      const t = p.swing;
      const dir = p.fh ? 1 : -1;
      yaw = dir * hand * (1.6 - t * 3.2);
      pitch = 1.35;
    } else if (p.charge > 0) {
      const dir = p.fh ? 1 : -1;
      yaw = dir * hand * (0.6 + 1.0 * Math.min(1, p.charge * 1.5));
      pitch = 1.3;
    }
    this.racketPivot.rotation.set(0, 0, 0);
    this.racketPivot.rotateY(yaw);
    this.racketPivot.rotateX(pitch);
    const swing = Math.sin(p.runPhase) * 0.5 * p.moving;
    this.legs[0].rotation.x = swing;
    this.legs[1].rotation.x = -swing;
    this.marker.visible = p.you;
    this.ring.visible = p.you;
    this.marker.position.y = 2.45 + Math.sin(performance.now() / 300) * 0.04;
    const showMeter = p.charge > 0 && p.you;
    this.meter.visible = this.meterBg.visible = showMeter;
    if (showMeter) {
      const off = new THREE.Vector3(0.75, 1.3, 0);
      off.applyAxisAngle(new THREE.Vector3(0, 1, 0), -worldTurn);
      this.meterBg.position.copy(off);
      this.meter.position.copy(off).add(new THREE.Vector3(0, -0.48, 0));
      this.meter.scale.y = Math.max(0.02, p.charge);
      const inv = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -worldTurn);
      this.meterBg.quaternion.copy(inv).multiply(camQuat);
      this.meter.quaternion.copy(this.meterBg.quaternion);
      (this.meter.material as THREE.MeshBasicMaterial).color.setHex(p.charge >= 1 ? 0xf0f0d8 : 0xe8d35a);
    }
  }
}

export class CourtRenderer {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera: THREE.OrthographicCamera;
  world = new THREE.Group();
  island: Diorama;
  private pixel = new PixelPipeline();
  private courtMat = new THREE.MeshPhongMaterial({ color: SURFACE_COLORS.hard.court, flatShading: true, shininess: 0, specular: 0x000000 });
  private outMat = new THREE.MeshPhongMaterial({ color: SURFACE_COLORS.hard.out, flatShading: true, shininess: 0, specular: 0x000000 });
  private players: [PlayerModel, PlayerModel];
  private ball: THREE.Mesh;
  private shadow: THREE.Mesh;
  private landing: THREE.Mesh;
  private contact: THREE.Group;
  private target: THREE.Mesh;
  private marks: THREE.InstancedMesh;
  private lineMeshes: { m: THREE.Mesh; alongX: boolean; len: number }[] = [];
  private surface: Surface = "hard";
  private speckle!: THREE.Texture;
  private mowCourt!: THREE.Texture;
  private mowOut!: THREE.Texture;
  private width = 1;
  private height = 1;
  private dpr = 1;
  // CSS size the frustum covers: the canvas rounded up to whole art pixels.
  private extW = 1;
  private extH = 1;
  private view: ViewOptions = { mode: "pixel", pixelSize: 3, palette: true, dither: false, outlines: true, classic: false };
  // Screen space the HUD covers, in CSS px: a strip along the top (scoreboard) and a
  // box in the bottom-left corner (key hints). The court is framed around both.
  private reserved = { top: 0, cornerW: 0, cornerH: 0 };
  // Last framing scale (CSS px per metre at zoom 1), for measurement.
  scale = 1;
  // Device pixels per art pixel, chosen each frame from the framing (see PLAYER_ART_PX).
  private curArtPx = 3;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance", preserveDrawingBuffer: false });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.BasicShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.camera = new THREE.OrthographicCamera(-10, 10, 10, -10, 1, 140);
    this.camera.layers.enable(NO_OUTLINE);
    this.scene.add(this.world);
    this.island = new Diorama();
    this.scene.add(this.island.hemi);
    this.world.add(this.island.group);

    // run-off inside the fence, court, lines, net
    const apron = new THREE.Mesh(new THREE.PlaneGeometry(FENCE_X * 2, FENCE_Y * 2), this.outMat);
    apron.rotation.x = -Math.PI / 2;
    apron.position.y = 0.01;
    apron.receiveShadow = true;
    // Coplanar layers: 1 cm apart plus polygon offset, or the far half flickers in the
    // pixel pass's depth buffer.
    this.courtMat.polygonOffset = true;
    this.courtMat.polygonOffsetFactor = -1;
    this.courtMat.polygonOffsetUnits = -2;
    // A fine speckle, as painted courts have: about one texel per art pixel, fixed seed.
    const sp = new Uint8Array(64 * 64 * 4);
    let seed = 7;
    for (let i = 0; i < 64 * 64; i++) {
      seed = (seed * 1103515245 + 12345) >>> 0;
      const v = (seed >>> 16) % 100 < 18 ? 232 : (seed >>> 16) % 100 > 90 ? 253 : 243;
      sp.set([v, v, v, 255], i * 4);
    }
    const speckle = new THREE.DataTexture(sp, 64, 64);
    speckle.wrapS = speckle.wrapT = THREE.RepeatWrapping;
    speckle.magFilter = speckle.minFilter = THREE.NearestFilter;
    speckle.repeat.set((COURT_HALF_W * 2 + 2.74) / 7.5, (COURT_HALF_L * 2) / 7.5);
    speckle.needsUpdate = true;
    this.speckle = speckle;
    this.courtMat.map = speckle;
    // Grass gets mowing stripes about 3 m wide across the court. Court and run-off are
    // separate planes, so each texture is offset to keep the bands on one world grid.
    const stripes = (len: number) => {
      const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255, 212, 212, 212, 255]), 1, 2);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.magFilter = t.minFilter = THREE.NearestFilter;
      t.repeat.set(1, len / (2 * MOW_M));
      t.offset.set(0, (((-len / (4 * MOW_M)) % 1) + 1) % 1);
      t.needsUpdate = true;
      return t;
    };
    this.mowCourt = stripes(COURT_HALF_L * 2);
    this.mowOut = stripes(FENCE_Y * 2);
    const court = new THREE.Mesh(new THREE.PlaneGeometry(COURT_HALF_W * 2 + 2.74, COURT_HALF_L * 2), this.courtMat);
    court.rotation.x = -Math.PI / 2;
    court.position.y = 0.02;
    court.receiveShadow = true;
    this.world.add(apron, court);
    this.world.add(this.lines());
    this.world.add(this.net());

    this.players = [new PlayerModel(0xf2ede0), new PlayerModel(0xa8493a)];
    for (const p of this.players) p.body.traverse((o) => ((o as THREE.Mesh).castShadow = true));
    this.world.add(this.players[0].root, this.players[1].root);

    // The ball draws 0.14 m in radius (four times life size) so it stays two to three art
    // pixels across, and it has no outline, which would eat it.
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), new THREE.MeshBasicMaterial({ color: 0xe5ec4c }));
    this.ball.layers.set(NO_OUTLINE);
    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(0.16, 16), new THREE.MeshBasicMaterial({ color: 0x10180f, transparent: true, opacity: 0.6, depthWrite: false }));
    this.shadow.rotation.x = -Math.PI / 2;
    this.landing = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.42, 28), new THREE.MeshBasicMaterial({ color: 0xf6e86a, transparent: true, opacity: 0.95, depthWrite: false }));
    this.landing.rotation.x = -Math.PI / 2;
    this.target = new THREE.Mesh(new THREE.RingGeometry(0.34, 0.5, 28), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false }));
    this.target.rotation.x = -Math.PI / 2;
    this.contact = new THREE.Group();
    const cdot = new THREE.Mesh(new THREE.RingGeometry(0.1, 0.18, 16), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false }));
    cdot.rotation.x = -Math.PI / 2;
    const stem = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1, 0.04), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5 }));
    stem.geometry.translate(0, 0.5, 0);
    stem.name = "stem";
    this.contact.add(cdot, stem);
    const markGeo = new THREE.CircleGeometry(0.12, 10);
    markGeo.rotateX(-Math.PI / 2);
    this.marks = new THREE.InstancedMesh(markGeo, new THREE.MeshBasicMaterial({ color: 0x8e4a2e, transparent: true, opacity: 0.75, depthWrite: false }), 24);
    this.marks.count = 0;
    for (const o of [this.shadow, this.landing, this.target, this.contact, this.marks]) o.traverse((c) => c.layers.set(NO_OUTLINE));
    this.world.add(this.ball, this.shadow, this.landing, this.target, this.contact, this.marks);
  }

  private lines(): THREE.Group {
    const g = new THREE.Group();
    // Unlit: painted lines read as the brightest thing on the court in every light, as in
    // the reference; lit, they fell into the palette's tans under rain and floodlight.
    const mat = new THREE.MeshBasicMaterial({ color: 0xf4f1e6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    const geo = new THREE.PlaneGeometry(1, 1);
    const line = (x0: number, y0: number, x1: number, y1: number) => {
      const m = new THREE.Mesh(geo, mat);
      m.rotation.x = -Math.PI / 2;
      m.position.copy(V((x0 + x1) / 2, (y0 + y1) / 2, 0.03));
      m.receiveShadow = true;
      this.lineMeshes.push({ m, alongX: y0 === y1, len: Math.hypot(x1 - x0, y1 - y0) });
      g.add(m);
    };
    const W = COURT_HALF_W;
    const D = COURT_HALF_W + 1.37;
    const L = COURT_HALF_L;
    line(-D, -L, D, -L);
    line(-D, L, D, L);
    line(-D, -L, -D, L);
    line(D, -L, D, L);
    line(-W, -L, -W, L);
    line(W, -L, W, L);
    line(-W, -SERVICE_LINE, W, -SERVICE_LINE);
    line(-W, SERVICE_LINE, W, SERVICE_LINE);
    line(0, -SERVICE_LINE, 0, SERVICE_LINE);
    line(0, -L, 0, -L + 0.15);
    line(0, L, 0, L - 0.15);
    return g;
  }

  private net(): THREE.Group {
    const g = new THREE.Group();
    const span = NET_HALF_SPAN * 2;
    const shape = new THREE.Shape();
    shape.moveTo(-NET_HALF_SPAN, 0);
    shape.lineTo(NET_HALF_SPAN, 0);
    shape.lineTo(NET_HALF_SPAN, NET_H_POST);
    for (let i = 10; i >= -10; i--) {
      const x = (i / 10) * NET_HALF_SPAN;
      const t = Math.abs(x) / NET_HALF_SPAN;
      shape.lineTo(x, NET_H_CENTRE + (NET_H_POST - NET_H_CENTRE) * t * t);
    }
    shape.lineTo(-NET_HALF_SPAN, 0);
    const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape), new THREE.MeshLambertMaterial({ color: 0x1c241d, transparent: true, opacity: 0.72, side: THREE.DoubleSide, depthWrite: false }));
    mesh.layers.set(NO_OUTLINE);
    const tape = new THREE.Mesh(new THREE.BoxGeometry(span, 0.08, 0.04), new THREE.MeshLambertMaterial({ color: 0xf4f1e6 }));
    tape.position.y = NET_H_CENTRE + 0.04;
    tape.castShadow = true;
    for (const sx of [-1, 1]) {
      const post = box(0.1, NET_H_POST + 0.05, 0.1, 0x2b2f2b);
      post.position.set(sx * (NET_HALF_SPAN + 0.05), (NET_H_POST + 0.05) / 2, 0);
      g.add(post);
    }
    g.add(mesh, tape);
    return g;
  }

  setSurface(s: Surface): void {
    if (s === this.surface) return;
    this.surface = s;
    this.courtMat.color.setHex(SURFACE_COLORS[s].court);
    this.outMat.color.setHex(SURFACE_COLORS[s].out);
    this.courtMat.map = s === "grass" ? this.mowCourt : this.speckle;
    this.outMat.map = s === "grass" ? this.mowOut : null;
    this.courtMat.needsUpdate = this.outMat.needsUpdate = true;
  }

  setConditions(time: TimeOfDay, weather: Weather): void {
    this.island.setConditions(time, weather);
    // wet sheen: the court and run-off pick up a soft highlight in rain
    const wet = weather === "rain";
    for (const m of [this.courtMat, this.outMat]) {
      m.shininess = wet ? 40 : 0;
      m.specular.setHex(wet ? 0x5a6a78 : 0x000000);
    }
  }

  react(kind: CrowdMood, now = performance.now()): void {
    this.island.react(kind, now);
  }

  setBoard(top: string, bottom: string): void {
    this.island.setBoard(top, bottom);
  }

  setView(v: ViewOptions): void {
    this.view = v;
    this.updateExtent();
  }

  resize(w: number, h: number, dpr: number): void {
    this.width = w;
    this.height = h;
    this.dpr = dpr;
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.updateExtent();
  }

  // Device pixels per art pixel: always a whole number, so every art pixel is the same size.
  private get artPx(): number {
    return this.view.mode === "pixel" ? this.curArtPx : 1;
  }

  // The whole number of device pixels per art pixel that puts players nearest their target height.
  private chooseArtPx(): number {
    const tall = this.fit().s * Math.cos(this.frame.elev) * PLAYER_M * this.dpr; // player height, device px
    const want = (PLAYER_ART_PX * 3) / this.view.pixelSize;
    const exact = Math.max(1, tall / want);
    const lo = Math.max(1, Math.floor(exact));
    const hi = lo + 1;
    return Math.abs(tall / lo - want) <= Math.abs(tall / hi - want) ? lo : hi;
  }

  private updateExtent(): void {
    const P = this.artPx;
    const bw = Math.round(this.width * this.dpr);
    const bh = Math.round(this.height * this.dpr);
    const lowW = Math.ceil(bw / P);
    const lowH = Math.ceil(bh / P);
    this.extW = (lowW * P) / this.dpr;
    this.extH = (lowH * P) / this.dpr;
    if (this.view.mode === "pixel") this.pixel.setSize(lowW, lowH);
  }

  setReserved(top: number, cornerW: number, cornerH: number): void {
    this.reserved = { top, cornerW, cornerH };
  }

  // Camera-space extents of the framing box at a yaw, with the world unturned.
  private get frame() {
    return this.view.classic ? VIEWS.classic : VIEWS.court;
  }

  private boxExtents(yaw: number): { w: number; h: number } {
    const { elev, hx, hy } = this.frame;
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-elev, yaw, 0, "YXZ"));
    const inv = q.clone().invert();
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const cx of [-hx, hx])
      for (const cy of [-hy, hy])
        for (const cz of [0, 2.2]) {
          const v = V(cx, cy, cz).applyQuaternion(inv);
          x0 = Math.min(x0, v.x);
          x1 = Math.max(x1, v.x);
          y0 = Math.min(y0, v.y);
          y1 = Math.max(y1, v.y);
        }
    return { w: x1 - x0, h: y1 - y0 };
  }

  // Fit the framing box into the screen the HUD leaves free: CSS px per metre and the centre.
  private fit(): { s: number; cx: number; cy: number } {
    const ext = this.boxExtents(this.view.classic ? -Math.PI / 4 : 0);
    const W = this.width;
    const H = this.height;
    const { top, cornerW, cornerH } = this.reserved;
    const fitIn = (l: number, t: number, r: number, b: number) => ({ s: Math.min((b - t) / ext.h, (r - l) / ext.w), cx: (l + r) / 2, cy: (t + b) / 2 });
    let best = fitIn(0, top, W, H);
    if (cornerW > 0 && cornerH > 0) {
      const below = fitIn(0, top, W, H - cornerH);
      const beside = fitIn(cornerW, top, W, H);
      best = below.s >= beside.s ? below : beside;
    }
    return best;
  }

  private placeCamera(f: FrameView): void {
    // Orthographic, looking down at the view's pitch. The camera itself never moves: it sits on the court's centre
    // line and every framing change (HUD, zoom, replay focus) shifts the frustum instead,
    // snapped to whole art pixels, so still things never shimmer.
    const yaw = f.yaw;
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-this.frame.elev, yaw, 0, "YXZ"));
    const dir = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
    this.camera.position.copy(dir.multiplyScalar(60));
    this.camera.quaternion.copy(q);
    this.camera.updateMatrixWorld();
    // Scale: fit the framing box (for this view, not this exact frame, so the scale holds
    // still through the changeover turn) into the screen the HUD leaves free. The hint box
    // sits in a corner, so try clearing it from below and from the side and keep whichever
    // leaves the court bigger.
    const best = this.fit();
    // When no whole art-pixel size lands players inside the PRD's 18 px cap, draw the
    // island a little smaller instead (at most a few percent).
    if (this.view.mode === "pixel") {
      const tall = (best.s * Math.cos(this.frame.elev) * PLAYER_M * this.dpr) / this.artPx;
      if (tall > PLAYER_MAX_ART_PX) best.s *= PLAYER_MAX_ART_PX / tall;
    }
    this.scale = best.s;
    const S = Math.max(1e-3, best.s * f.zoom); // CSS px per metre
    // the point to centre: the court, or the replay's focus
    let fx = 0;
    let fy = 0;
    if (f.focus) {
      const p = V(f.focus.x, f.focus.y, 0.2).applyAxisAngle(new THREE.Vector3(0, 1, 0), f.turn).applyMatrix4(this.camera.matrixWorldInverse);
      fx = p.x;
      fy = p.y;
    } else {
      const p = V(0, 0, 0.6).applyMatrix4(this.camera.matrixWorldInverse);
      fx = p.x;
      fy = p.y;
    }
    let left = fx - best.cx / S;
    let topY = fy + best.cy / S;
    if (this.view.mode === "pixel") {
      const u = this.artPx / this.dpr / S; // metres per art pixel
      left = Math.round(left / u) * u;
      topY = Math.round(topY / u) * u;
    }
    this.camera.left = left;
    this.camera.right = left + this.extW / S;
    this.camera.top = topY;
    this.camera.bottom = topY - this.extH / S;
    this.camera.near = 12;
    this.camera.far = 110;
    this.camera.updateProjectionMatrix();
  }

  // Court lines are drawn at whatever ground width covers one art pixel on screen at this
  // framing (about 1 px, never less), so a line never breaks into dots. Real lines are 5 cm,
  // a third of an art pixel at 1080p.
  private sizeLines(): void {
    const S = Math.max(1e-3, this.camera.right - this.camera.left) / this.extW; // metres per CSS px
    const u = this.view.mode === "pixel" ? (S * this.artPx) / this.dpr : S; // metres per art (device) pixel
    const toScreen = (x: number, y: number) => {
      const v = V(x, y, 0).transformDirection(this.world.matrixWorld).multiplyScalar(1).applyMatrix3(new THREE.Matrix3().setFromMatrix4(this.camera.matrixWorldInverse));
      return { x: v.x / u, y: v.y / u };
    };
    const ax = toScreen(1, 0);
    const ay = toScreen(0, 1);
    const need = (A: { x: number; y: number }, N: { x: number; y: number }) => {
      const k = Math.abs(A.x) >= Math.abs(A.y) ? Math.abs(N.y - (N.x * A.y) / A.x) : Math.abs(N.x - (N.y * A.x) / A.y);
      return Math.max(0.05, 1.05 / Math.max(1e-6, k));
    };
    const tx = need(ax, ay); // thickness (along y) of lines that run along x
    const ty = need(ay, ax);
    for (const l of this.lineMeshes) {
      if (l.alongX) l.m.scale.set(l.len + ty, tx, 1);
      else l.m.scale.set(ty, l.len + tx, 1);
    }
  }

  // Screen position (CSS px) of a sim-space point, for DOM overlays.
  project(x: number, y: number, z: number): { x: number; y: number } {
    const v = V(x, y, z).applyMatrix4(this.world.matrixWorld).project(this.camera);
    return { x: ((v.x + 1) / 2) * this.extW, y: ((1 - v.y) / 2) * this.extH };
  }

  // Art pixels per metre of height at the current framing (for the player-height gate).
  get artPixelsPerMetre(): number {
    return (this.scale * Math.cos(this.frame.elev)) / (this.artPx / this.dpr);
  }

  render(f: FrameView, now = performance.now()): void {
    this.setSurface(f.surface);
    const turn = this.view.mode === "pixel" ? Math.round(f.turn / TURN_STEP) * TURN_STEP : f.turn;
    this.world.rotation.y = turn;
    this.world.updateMatrixWorld();
    if (this.view.mode === "pixel") {
      const P = this.chooseArtPx();
      if (P !== this.curArtPx) {
        this.curArtPx = P;
        this.updateExtent();
      }
    }
    this.placeCamera({ ...f, turn });
    this.sizeLines();
    this.island.update(now);
    const camQuat = this.camera.quaternion;
    this.players[0].update(f.players[0], camQuat, turn);
    this.players[1].update(f.players[1], camQuat, turn);
    const b = f.ball;
    // The fence stops a dead ball: past it, the sim's ball (still rolling out the point)
    // would draw on the path or the island's face.
    const inside = Math.abs(b.x) < FENCE_X && Math.abs(b.y) < FENCE_Y;
    this.ball.visible = b.visible && inside;
    this.shadow.visible = b.visible && inside;
    this.ball.position.copy(V(b.x, b.y, Math.max(0.14, b.z)));
    this.shadow.position.copy(V(b.x, b.y, 0.04));
    const sh = Math.max(0.6, 1 - b.z / 6);
    this.shadow.scale.set(sh, sh, sh);
    this.landing.visible = f.landing.show && Math.abs(f.landing.x) < FENCE_X && Math.abs(f.landing.y) < FENCE_Y;
    if (f.landing.show) this.landing.position.copy(V(f.landing.x, f.landing.y, 0.05));
    this.contact.visible = f.contact.show;
    if (f.contact.show) {
      this.contact.position.copy(V(f.contact.x, f.contact.y, 0.05));
      const stem = this.contact.getObjectByName("stem")!;
      stem.scale.y = Math.max(0.05, f.contact.z);
    }
    this.target.visible = f.target.t >= 0;
    if (f.target.t >= 0) {
      this.target.position.copy(V(f.target.x, f.target.y, 0.055));
      (this.target.material as THREE.MeshBasicMaterial).opacity = 1 - f.target.t;
      const s = 1 + f.target.t * 0.4;
      this.target.scale.set(s, s, s);
    }
    const m = new THREE.Matrix4();
    this.marks.count = f.marks.length;
    f.marks.forEach((k, i) => {
      m.makeTranslation(k.x, 0.035, -k.y);
      this.marks.setMatrixAt(i, m);
    });
    this.marks.instanceMatrix.needsUpdate = true;
    if (this.view.mode === "pixel") {
      this.pixel.render(this.renderer, this.scene, this.camera, this.artPx, Math.round(this.height * this.dpr), this.view);
    } else {
      this.renderer.shadowMap.needsUpdate = true;
      this.renderer.setRenderTarget(null);
      this.renderer.render(this.scene, this.camera);
    }
  }

  dispose(): void {
    this.pixel.dispose();
    this.renderer.dispose();
  }
}
