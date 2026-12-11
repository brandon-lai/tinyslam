// Bot portraits: the in-game figure (tennis whites, accent cap and wristband) plus the
// roster's hair colour and style, standing on a tile of the bot's best surface, drawn
// through the same pixel pass as the match. Original figures only: no faces, outfits or logos.
// Rendered once on a dev-only page and saved as PNGs (scripts/portraits.ts).
import * as THREE from "three";
import { PixelPipeline } from "./pixel";
import { SURFACE_COLORS } from "./render";
import type { Surface } from "@/sim/constants";

export interface PortraitLook {
  accent: string;
  hair: string;
  hairStyle: "short" | "pony" | "bun";
  hand: "R" | "L";
  surface: string;
}

export const ART_W = 40;
export const ART_H = 48;
export const PIXEL = 4;

const SKIN = 0xd9a77e;
const WHITES = 0xf4f1e6;

function box(g: THREE.Object3D, w: number, h: number, d: number, color: number | string, x: number, y: number, z: number): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color, flatShading: true }));
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  g.add(m);
  return m;
}

function figure(look: PortraitLook): THREE.Group {
  const g = new THREE.Group();
  const hand = look.hand === "L" ? -1 : 1;
  for (const sx of [-0.11, 0.11]) box(g, 0.14, 0.78, 0.16, SKIN, sx, 0.43, 0);
  box(g, 0.44, 0.3, 0.28, WHITES, 0, 0.88, 0);
  box(g, 0.48, 0.6, 0.3, WHITES, 0, 1.3, 0);
  box(g, 0.26, 0.28, 0.26, SKIN, 0, 1.76, 0);
  // hair under the cap, then the cap in the accent
  box(g, 0.28, 0.16, 0.08, look.hair, 0, 1.78, -0.14);
  if (look.hairStyle !== "short") for (const sx of [-0.145, 0.145]) box(g, 0.04, 0.2, 0.2, look.hair, sx, 1.74, -0.04);
  if (look.hairStyle === "pony") box(g, 0.1, 0.34, 0.1, look.hair, 0.04, 1.6, -0.2);
  if (look.hairStyle === "bun") box(g, 0.16, 0.14, 0.14, look.hair, 0, 1.98, -0.16);
  box(g, 0.3, 0.12, 0.34, look.accent, 0, 1.92, 0.03);
  box(g, 0.3, 0.04, 0.14, look.accent, 0, 1.87, 0.22);
  // free arm, and the hitting arm holding the racket across the body in a ready stance
  box(g, 0.1, 0.55, 0.1, SKIN, -0.3 * hand, 1.25, 0);
  const arm = new THREE.Group();
  arm.position.set(0.3 * hand, 1.52, 0);
  arm.rotation.set(-0.75, 0, -0.45 * hand);
  box(arm, 0.1, 0.55, 0.1, SKIN, 0, -0.27, 0);
  box(arm, 0.13, 0.1, 0.13, look.accent, 0, -0.48, 0);
  box(arm, 0.04, 0.32, 0.04, 0x2b2b2b, 0, -0.7, 0);
  box(arm, 0.3, 0.36, 0.04, 0x1f3b2c, 0, -1.02, 0);
  box(arm, 0.2, 0.26, 0.05, 0xdcd2b7, 0, -1.02, 0);
  g.add(arm);
  return g;
}

export class PortraitRenderer {
  private r: THREE.WebGLRenderer;
  private pipe = new PixelPipeline();
  private cam: THREE.OrthographicCamera;

  constructor(canvas: HTMLCanvasElement) {
    canvas.width = ART_W * PIXEL;
    canvas.height = ART_H * PIXEL;
    this.r = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true, preserveDrawingBuffer: true });
    this.r.setPixelRatio(1);
    this.r.setSize(canvas.width, canvas.height, false);
    this.r.shadowMap.enabled = true;
    this.r.shadowMap.type = THREE.BasicShadowMap;
    this.pipe.setSize(ART_W, ART_H);
    // A three-quarter view from the front, a little above, framed so the figure is ~40 art px tall.
    const h = 2.25;
    const w = (h * ART_W) / ART_H;
    this.cam = new THREE.OrthographicCamera(-w / 2, w / 2, h / 2, -h / 2, 0.1, 40);
    this.cam.position.set(2.6, 3.0, 7.0);
    this.cam.lookAt(0, 1.0, 0);
  }

  draw(look: PortraitLook): void {
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xfff6e0, 0x4a5a40, 1.5));
    const sun = new THREE.DirectionalLight(0xfff1d6, 2.2);
    sun.position.set(3, 6, 4);
    sun.castShadow = true;
    sun.shadow.mapSize.set(512, 512);
    Object.assign(sun.shadow.camera, { left: -2, right: 2, top: 2, bottom: -2 });
    sun.shadow.bias = -0.0008;
    scene.add(sun);
    const surf = (look.surface in SURFACE_COLORS ? look.surface : "hard") as Surface;
    const tile = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.12, 1.8), new THREE.MeshLambertMaterial({ color: SURFACE_COLORS[surf].court }));
    tile.position.y = -0.06;
    tile.receiveShadow = true;
    const line = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.02, 0.1), new THREE.MeshLambertMaterial({ color: 0xf4f1e6 }));
    line.position.set(0, 0.01, 0.6);
    scene.add(tile, line, figure(look));
    this.pipe.render(this.r, scene, this.cam, PIXEL, ART_H * PIXEL, { palette: true, dither: false, outlines: true });
    scene.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
    });
    sun.shadow.map?.dispose();
  }

  dispose(): void {
    this.pipe.dispose();
    this.r.dispose();
  }
}
