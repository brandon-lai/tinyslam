// three.js view of the match. Phase 1 draws a grey-box court; Phase 2 swaps in the island
// and the pixel pipeline behind the same interface. Sim coordinates: x across, y along
// (net at 0), z up. three.js: x = x, y = z, z = −y.
import * as THREE from "three";
import { COURT_HALF_L, COURT_HALF_W, NET_HALF_SPAN, NET_H_CENTRE, NET_H_POST, SERVICE_LINE, type Surface } from "@/sim/constants";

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
  clay: { court: 0xb8643f, out: 0xa65a3a },
  hard: { court: 0x3d6f9e, out: 0x4f7f62 },
  grass: { court: 0x5e8c43, out: 0x527c3b },
};

function box(w: number, h: number, d: number, color: number): THREE.Mesh {
  return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color }));
}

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

  constructor(shirt: number) {
    const skin = 0xd9a77e;
    this.shirtMat = new THREE.MeshLambertMaterial({ color: shirt });
    const shorts = box(0.42, 0.28, 0.26, 0x2a2f2a);
    shorts.position.y = 0.88;
    for (const sx of [-0.11, 0.11]) {
      const leg = box(0.14, 0.78, 0.16, skin);
      leg.geometry.translate(0, -0.39, 0);
      leg.position.set(sx, 0.82, 0);
      this.legs.push(leg);
      this.body.add(leg);
    }
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.58, 0.28), this.shirtMat);
    torso.position.y = 1.3;
    const head = box(0.26, 0.28, 0.26, skin);
    head.position.y = 1.76;
    const hair = box(0.28, 0.1, 0.28, 0x3a2a1e);
    hair.position.y = 1.91;
    this.body.add(shorts, torso, head, hair);
    // racket: pivot at the shoulder of the hitting arm
    const arm = box(0.1, 0.55, 0.1, skin);
    arm.position.y = -0.27;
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
    this.ring.position.y = 0.012;
    this.root.add(this.marker, this.ring);
    // charge meter: a bar beside the player that faces the camera
    this.meterBg = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 1.0), new THREE.MeshBasicMaterial({ color: 0x1b241e, depthTest: false }));
    this.meter = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.96), new THREE.MeshBasicMaterial({ color: 0xe8d35a, depthTest: false }));
    this.meter.geometry.translate(0, 0.48, 0);
    this.meterBg.renderOrder = 10;
    this.meter.renderOrder = 11;
    this.root.add(this.meterBg, this.meter);
  }

  update(p: PlayerView, camQuat: THREE.Quaternion, worldTurn: number): void {
    this.root.position.copy(V(p.x, p.y, 0));
    // face the net: near player (side −1) looks toward +y (three −z)
    this.body.rotation.y = p.side < 0 ? 0 : Math.PI;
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
  private courtMat = new THREE.MeshLambertMaterial({ color: SURFACE_COLORS.hard.court });
  private outMat = new THREE.MeshLambertMaterial({ color: SURFACE_COLORS.hard.out });
  private players: [PlayerModel, PlayerModel];
  private ball: THREE.Mesh;
  private shadow: THREE.Mesh;
  private landing: THREE.Mesh;
  private contact: THREE.Group;
  private target: THREE.Mesh;
  private marks: THREE.InstancedMesh;
  private surface: Surface = "hard";
  private width = 1;
  private height = 1;
  // Screen space the HUD covers, in CSS px: a strip along the top (scoreboard) and a
  // box in the bottom-left corner (key hints). The court is framed around both.
  private reserved = { top: 0, cornerW: 0, cornerH: 0 };

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
    this.renderer.setClearColor(0x000000, 0);
    this.camera = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 200);
    this.scene.add(this.world);
    const hemi = new THREE.HemisphereLight(0xfff6e0, 0x4a5a40, 1.6);
    const sun = new THREE.DirectionalLight(0xfff1d6, 1.4);
    sun.position.set(-8, 20, 6);
    this.scene.add(hemi, sun);

    // ground and court
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(COURT_HALF_W * 2 + 8, COURT_HALF_L * 2 + 10), this.outMat);
    ground.rotation.x = -Math.PI / 2;
    const court = new THREE.Mesh(new THREE.PlaneGeometry(COURT_HALF_W * 2 + 2.74, COURT_HALF_L * 2), this.courtMat);
    court.rotation.x = -Math.PI / 2;
    court.position.y = 0.002;
    this.world.add(ground, court);
    this.world.add(this.lines());
    this.world.add(this.net());

    this.players = [new PlayerModel(0xf2ede0), new PlayerModel(0xb5523b)];
    this.world.add(this.players[0].root, this.players[1].root);

    this.ball = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), new THREE.MeshBasicMaterial({ color: 0xe5ec4c }));
    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(0.11, 16), new THREE.MeshBasicMaterial({ color: 0x10180f, transparent: true, opacity: 0.45, depthWrite: false }));
    this.shadow.rotation.x = -Math.PI / 2;
    this.landing = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.36, 28), new THREE.MeshBasicMaterial({ color: 0xf6e86a, transparent: true, opacity: 0.95, depthWrite: false }));
    this.landing.rotation.x = -Math.PI / 2;
    this.target = new THREE.Mesh(new THREE.RingGeometry(0.34, 0.48, 28), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false }));
    this.target.rotation.x = -Math.PI / 2;
    this.contact = new THREE.Group();
    const cdot = new THREE.Mesh(new THREE.RingGeometry(0.1, 0.16, 16), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false }));
    cdot.rotation.x = -Math.PI / 2;
    const stem = new THREE.Mesh(new THREE.BoxGeometry(0.03, 1, 0.03), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5 }));
    stem.geometry.translate(0, 0.5, 0);
    stem.name = "stem";
    this.contact.add(cdot, stem);
    const markGeo = new THREE.CircleGeometry(0.1, 10);
    markGeo.rotateX(-Math.PI / 2);
    this.marks = new THREE.InstancedMesh(markGeo, new THREE.MeshBasicMaterial({ color: 0x8e4a2e, transparent: true, opacity: 0.7, depthWrite: false }), 24);
    this.marks.count = 0;
    this.world.add(this.ball, this.shadow, this.landing, this.target, this.contact, this.marks);
  }

  private lines(): THREE.Group {
    const g = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: 0xf4f1e6 });
    const w = 0.05;
    const line = (x0: number, y0: number, x1: number, y1: number) => {
      const len = Math.hypot(x1 - x0, y1 - y0);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(x0 === x1 ? w : len + w, x0 === x1 ? len + w : w), mat);
      m.rotation.x = -Math.PI / 2;
      m.position.copy(V((x0 + x1) / 2, (y0 + y1) / 2, 0.006));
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
    const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape), new THREE.MeshLambertMaterial({ color: 0x1c241d, transparent: true, opacity: 0.72, side: THREE.DoubleSide }));
    const tape = new THREE.Mesh(new THREE.BoxGeometry(span, 0.06, 0.03), new THREE.MeshBasicMaterial({ color: 0xf4f1e6 }));
    tape.position.y = NET_H_CENTRE + 0.03;
    for (const sx of [-1, 1]) {
      const post = box(0.08, NET_H_POST + 0.05, 0.08, 0x2b2f2b);
      post.position.set(sx * (NET_HALF_SPAN + 0.04), (NET_H_POST + 0.05) / 2, 0);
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
  }

  resize(w: number, h: number, dpr: number): void {
    this.width = w;
    this.height = h;
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
  }

  setReserved(top: number, cornerW: number, cornerH: number): void {
    this.reserved = { top, cornerW, cornerH };
  }

  private placeCamera(f: FrameView): void {
    // Orthographic, 33° down, looking along the court from the near end (or diagonal).
    const elev = (33 * Math.PI) / 180;
    const dist = 60;
    const yaw = f.yaw;
    const target = new THREE.Vector3(0, 0.6, 0);
    if (f.focus) target.copy(V(f.focus.x, f.focus.y, 0.2).applyAxisAngle(new THREE.Vector3(0, 1, 0), f.turn));
    const dir = new THREE.Vector3(Math.sin(yaw) * Math.cos(elev), Math.sin(elev), Math.cos(yaw) * Math.cos(elev));
    this.camera.position.copy(target).addScaledVector(dir, dist);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(target);
    // Fit the ground (every corner, plus head height, at the current yaw and turn) into
    // the screen the HUD leaves free. The hint box sits in a corner, so try clearing it
    // from below and from the side, and keep whichever leaves the court bigger.
    this.camera.updateMatrixWorld();
    this.world.updateMatrixWorld();
    const gw = COURT_HALF_W + 4.2;
    const gl = COURT_HALF_L + 5.2;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const [cx, cy, cz] of [[-gw, -gl, 0], [gw, -gl, 0], [-gw, gl, 0], [gw, gl, 0], [-gw, -gl, 2], [gw, -gl, 2], [-gw, gl, 2], [gw, gl, 2]]) {
      const v = V(cx, cy, cz).applyMatrix4(this.world.matrixWorld).applyMatrix4(this.camera.matrixWorldInverse);
      x0 = Math.min(x0, v.x);
      x1 = Math.max(x1, v.x);
      y0 = Math.min(y0, v.y);
      y1 = Math.max(y1, v.y);
    }
    const bw = (x1 - x0 + 1) / f.zoom;
    const bh = (y1 - y0 + 1) / f.zoom;
    const mx = (x0 + x1) / 2;
    const my = (y0 + y1) / 2;
    const W = this.width;
    const H = this.height;
    const { top, cornerW, cornerH } = this.reserved;
    const fitIn = (l: number, t: number, r: number, b: number) => {
      const u = Math.max(bh / Math.max(1, b - t), bw / Math.max(1, r - l));
      return { u, cx: (l + r) / 2, cy: (t + b) / 2 };
    };
    let best = fitIn(0, top, W, H);
    if (cornerW > 0 && cornerH > 0) {
      const below = fitIn(0, top, W, H - cornerH);
      const beside = fitIn(cornerW, top, W, H);
      best = below.u <= beside.u ? below : beside;
    }
    this.camera.left = mx - best.cx * best.u;
    this.camera.right = mx + (W - best.cx) * best.u;
    this.camera.top = my + best.cy * best.u;
    this.camera.bottom = my - (H - best.cy) * best.u;
    this.camera.near = 1;
    this.camera.far = 140;
    this.camera.updateProjectionMatrix();
  }

  // Screen position (CSS px) of a sim-space point, for DOM overlays.
  project(x: number, y: number, z: number): { x: number; y: number } {
    const v = V(x, y, z).applyMatrix4(this.world.matrixWorld).project(this.camera);
    return { x: ((v.x + 1) / 2) * this.width, y: ((1 - v.y) / 2) * this.height };
  }

  render(f: FrameView): void {
    this.setSurface(f.surface);
    this.world.rotation.y = f.turn;
    this.world.updateMatrixWorld();
    this.placeCamera(f);
    const camQuat = this.camera.quaternion;
    this.players[0].update(f.players[0], camQuat, f.turn);
    this.players[1].update(f.players[1], camQuat, f.turn);
    const b = f.ball;
    this.ball.visible = b.visible;
    this.shadow.visible = b.visible;
    this.ball.position.copy(V(b.x, b.y, Math.max(0.09, b.z)));
    this.shadow.position.copy(V(b.x, b.y, 0.008));
    const sh = Math.max(0.5, 1 - b.z / 6);
    this.shadow.scale.set(sh, sh, sh);
    this.landing.visible = f.landing.show;
    if (f.landing.show) this.landing.position.copy(V(f.landing.x, f.landing.y, 0.01));
    this.contact.visible = f.contact.show;
    if (f.contact.show) {
      this.contact.position.copy(V(f.contact.x, f.contact.y, 0.011));
      const stem = this.contact.getObjectByName("stem")!;
      stem.scale.y = Math.max(0.05, f.contact.z);
    }
    this.target.visible = f.target.t >= 0;
    if (f.target.t >= 0) {
      this.target.position.copy(V(f.target.x, f.target.y, 0.013));
      (this.target.material as THREE.MeshBasicMaterial).opacity = 1 - f.target.t;
      const s = 1 + f.target.t * 0.4;
      this.target.scale.set(s, s, s);
    }
    const m = new THREE.Matrix4();
    this.marks.count = f.marks.length;
    f.marks.forEach((k, i) => {
      m.makeTranslation(k.x, 0.004, -k.y);
      this.marks.setMatrixAt(i, m);
    });
    this.marks.instanceMatrix.needsUpdate = true;
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.renderer.dispose();
  }
}
