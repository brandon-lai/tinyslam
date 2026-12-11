// The pixel pass. The scene renders into a small target (one texel per art pixel), then a
// post pass adds 1 px outlines from depth and normal edges, an optional 4×4 ordered dither,
// and snaps every pixel to a fixed palette; a last pass upscales it to the canvas with
// whole device pixels per art pixel (nearest neighbour, never filtered).
import * as THREE from "three";
import { NO_OUTLINE } from "./island";

// 32 colours. Six are fixed (ball, line paint, lamp light, skin, near-black, fence black);
// the other 26 are a k-means fit (OKLab) to unpaletted frames of the island itself on
// every surface, time and weather, weighted towards the dry day, after the materials were
// moved to the reference's muted day: olive grass, slate-teal court, brick roof, cream.
export const PALETTE = [
  // near-blacks and the dark greens of shade and night
  "#0f1a14", "#17222a", "#232418", "#2b3224", "#2f393c", "#3c432a", "#3e4c46", "#515432", "#535448",
  // olive grass, sage foliage, slate-teal court
  "#666239", "#746f4e", "#82834c", "#66703f", "#51665d", "#697d6f", "#949784", "#bbc0c1",
  // wood, deck, clay, brick roof
  "#563523", "#72432c", "#8e4f34", "#926641", "#a95d3d", "#ba714a", "#ae8f60",
  // cream walls, canvas, gravel, paper, skin, lamp light, ball
  "#b4a98b", "#c5bc9a", "#dcd2b7", "#f7e0ae", "#f4f1e6", "#d9a77e", "#f2c46a", "#e5ec4c",
] as const;

export interface PixelOptions {
  palette: boolean;
  dither: boolean;
  outlines: boolean;
}

const FULLSCREEN_VS = /* glsl */ `
void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const POST_FS = /* glsl */ `
precision highp float;
out vec4 outColor;
uniform sampler2D tColor;
uniform sampler2D tNormal;
uniform sampler2D tDepth;
uniform vec2 res;
uniform float depthRange;
uniform float depthEdge;
uniform vec3 palLab[32];
uniform vec3 palRgb[32];
uniform bool usePalette;
uniform bool useDither;
uniform bool useOutline;

vec3 toSrgb(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
}
vec3 toLinear(vec3 c) {
  return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c));
}
vec3 oklab(vec3 srgb) {
  vec3 c = toLinear(srgb);
  float l = 0.4122214708 * c.r + 0.5363325363 * c.g + 0.0514459929 * c.b;
  float m = 0.2119034982 * c.r + 0.6806995451 * c.g + 0.1073969566 * c.b;
  float s = 0.0883024619 * c.r + 0.2817188376 * c.g + 0.6299787005 * c.b;
  l = pow(max(l, 0.0), 1.0 / 3.0); m = pow(max(m, 0.0), 1.0 / 3.0); s = pow(max(s, 0.0), 1.0 / 3.0);
  return vec3(0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
              1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
              0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s);
}
float bayer(ivec2 p) {
  int i = (p.x & 3) + ((p.y & 3) << 2);
  int b[16] = int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5);
  return (float(b[i]) + 0.5) / 16.0;
}
float depthAt(ivec2 q) {
  q = clamp(q, ivec2(0), ivec2(res) - 1);
  return texelFetch(tDepth, q, 0).r;
}
vec3 normalAt(ivec2 q) {
  q = clamp(q, ivec2(0), ivec2(res) - 1);
  return texelFetch(tNormal, q, 0).rgb * 2.0 - 1.0;
}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec4 c = texelFetch(tColor, p, 0);
  if (c.a < 0.5) { outColor = vec4(0.0); return; }
  vec3 rgb = toSrgb(c.rgb / c.a);
  if (useOutline) {
    float d = depthAt(p);
    float edge = 0.0;
    if (d < 1.0) {
      // Depth edge: this pixel is nearer than a neighbour by more than depthEdge metres,
      // so it is the outer edge of the front object. One pixel wide by construction.
      ivec2 o[4] = ivec2[4](ivec2(1, 0), ivec2(-1, 0), ivec2(0, 1), ivec2(0, -1));
      for (int k = 0; k < 4; k++) {
        if ((depthAt(p + o[k]) - d) * depthRange > depthEdge) edge = 1.0;
      }
      // Normal edge (a crease inside one object): compare right and up only, for 1 px.
      if (edge == 0.0) {
        vec3 n = normalAt(p);
        for (int k = 0; k < 4; k += 2) {
          ivec2 q = p + o[k];
          if (abs(depthAt(q) - d) * depthRange < depthEdge && dot(n, normalAt(q)) < 0.82) edge = 0.5;
        }
      }
    }
    if (edge > 0.75) rgb *= 0.42;
    else if (edge > 0.0) rgb *= 0.74;
  }
  if (useDither) rgb += (bayer(p) - 0.5) * 0.085;
  if (usePalette) {
    vec3 lab = oklab(clamp(rgb, 0.0, 1.0));
    float best = 1e9;
    vec3 pick = rgb;
    for (int i = 0; i < 32; i++) {
      vec3 dl = lab - palLab[i];
      dl.x *= 1.4;
      float e = dot(dl, dl);
      if (e < best) { best = e; pick = palRgb[i]; }
    }
    rgb = pick;
  }
  outColor = vec4(clamp(rgb, 0.0, 1.0), 1.0);
}
`;

const BLIT_FS = /* glsl */ `
precision highp float;
out vec4 outColor;
uniform sampler2D tPost;
uniform float P;
uniform vec2 low;
uniform float canvasH;
void main() {
  int x = int(floor(gl_FragCoord.x / P));
  int fromTop = int(floor((canvasH - gl_FragCoord.y) / P));
  vec4 c = texelFetch(tPost, ivec2(x, int(low.y) - 1 - fromTop), 0);
  outColor = vec4(c.rgb * c.a, c.a);
}
`;

function srgbToOklab(hex: string): THREE.Vector3 {
  const n = parseInt(hex.slice(1), 16);
  const lin = (v: number) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const r = lin((n >> 16) & 255);
  const g = lin((n >> 8) & 255);
  const b = lin(n & 255);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return new THREE.Vector3(0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s);
}

function srgbVec(hex: string): THREE.Vector3 {
  const n = parseInt(hex.slice(1), 16);
  return new THREE.Vector3(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

export class PixelPipeline {
  private rtColor: THREE.WebGLRenderTarget;
  private rtNormal: THREE.WebGLRenderTarget;
  private rtPost: THREE.WebGLRenderTarget;
  private normalMat = new THREE.MeshNormalMaterial({ flatShading: true });
  private post: THREE.ShaderMaterial;
  private blit: THREE.ShaderMaterial;
  private quadScene = new THREE.Scene();
  private quad: THREE.Mesh;
  private quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  lowW = 1;
  lowH = 1;

  constructor() {
    const opts = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false };
    this.rtColor = new THREE.WebGLRenderTarget(1, 1, { ...opts, type: THREE.HalfFloatType });
    this.rtNormal = new THREE.WebGLRenderTarget(1, 1, { ...opts, depthTexture: new THREE.DepthTexture(1, 1) });
    this.rtPost = new THREE.WebGLRenderTarget(1, 1, { ...opts, depthBuffer: false });
    this.post = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: FULLSCREEN_VS,
      fragmentShader: POST_FS,
      uniforms: {
        tColor: { value: this.rtColor.texture },
        tNormal: { value: this.rtNormal.texture },
        tDepth: { value: this.rtNormal.depthTexture },
        res: { value: new THREE.Vector2(1, 1) },
        depthRange: { value: 1 },
        depthEdge: { value: 0.4 },
        palLab: { value: PALETTE.map(srgbToOklab) },
        palRgb: { value: PALETTE.map(srgbVec) },
        usePalette: { value: true },
        useDither: { value: false },
        useOutline: { value: true },
      },
      depthTest: false,
      depthWrite: false,
    });
    this.blit = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: FULLSCREEN_VS,
      fragmentShader: BLIT_FS,
      uniforms: { tPost: { value: this.rtPost.texture }, P: { value: 3 }, low: { value: new THREE.Vector2(1, 1) }, canvasH: { value: 1 } },
      depthTest: false,
      depthWrite: false,
      transparent: false,
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.post);
    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);
  }

  setSize(lowW: number, lowH: number): void {
    if (lowW === this.lowW && lowH === this.lowH) return;
    this.lowW = lowW;
    this.lowH = lowH;
    this.rtColor.setSize(lowW, lowH);
    this.rtNormal.setSize(lowW, lowH);
    this.rtPost.setSize(lowW, lowH);
    (this.post.uniforms.res.value as THREE.Vector2).set(lowW, lowH);
    (this.blit.uniforms.low.value as THREE.Vector2).set(lowW, lowH);
  }

  render(r: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.OrthographicCamera, P: number, canvasH: number, o: PixelOptions): void {
    const clearColor = new THREE.Color();
    r.getClearColor(clearColor);
    const clearAlpha = r.getClearAlpha();
    r.setClearColor(0x000000, 0);
    // 1. normals and depth of the solid scene (layer 0 only: no fence mesh, rain or rings)
    const layers = camera.layers.mask;
    camera.layers.set(0);
    scene.overrideMaterial = this.normalMat;
    r.setRenderTarget(this.rtNormal);
    r.clear();
    r.render(scene, camera);
    scene.overrideMaterial = null;
    camera.layers.mask = layers;
    camera.layers.enable(NO_OUTLINE);
    // 2. colour, with shadows
    r.shadowMap.needsUpdate = true;
    r.setRenderTarget(this.rtColor);
    r.clear();
    r.render(scene, camera);
    // 3. outlines, dither, palette, at art resolution
    this.post.uniforms.depthRange.value = camera.far - camera.near;
    this.post.uniforms.usePalette.value = o.palette;
    this.post.uniforms.useDither.value = o.dither;
    this.post.uniforms.useOutline.value = o.outlines;
    this.quad.material = this.post;
    r.setRenderTarget(this.rtPost);
    r.render(this.quadScene, this.quadCam);
    // 4. whole-pixel upscale to the canvas
    this.blit.uniforms.P.value = P;
    this.blit.uniforms.canvasH.value = canvasH;
    this.quad.material = this.blit;
    r.setRenderTarget(null);
    r.clear();
    r.render(this.quadScene, this.quadCam);
    r.setClearColor(clearColor, clearAlpha);
  }

  dispose(): void {
    this.rtColor.dispose();
    this.rtNormal.dispose();
    this.rtPost.dispose();
    this.post.dispose();
    this.blit.dispose();
  }
}
