import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

/**
 * Gouache picture-book look, as one full-screen pass over the rendered city:
 * - Kuwahara filter: flat, opaque patches of colour, the way thick paint sits on paper
 * - a little wobble before sampling, so straight edges look hand-painted
 * - darker pigment where colours meet (paint pools at the edge of a stroke)
 * - matte, chalky colour (lifted darks, gently richer mids)
 * - paper grain and soft uneven washes on top
 */
const GouacheShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    resolution: { value: new THREE.Vector2(1, 1) },
    radius: { value: 3 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 resolution;
    uniform float radius;
    varying vec2 vUv;

    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float noise(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
    }
    float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; } return v; }
    float lum(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }

    void main() {
      vec2 px = 1.0 / resolution;
      vec2 frag = vUv * resolution;
      // Hand-painted wobble.
      vec2 uv = vUv + (vec2(noise(frag * 0.045), noise(frag * 0.045 + 17.0)) - 0.5) * px * 3.0;

      // Kuwahara: of the four quadrants around this pixel, take the mean of the calmest one.
      vec3 m[4]; vec3 s[4];
      for (int k = 0; k < 4; k++) { m[k] = vec3(0.0); s[k] = vec3(0.0); }
      int R = int(radius);
      float n = float((R + 1) * (R + 1));
      for (int j = 0; j <= 8; j++) {
        if (j > R) break;
        for (int i = 0; i <= 8; i++) {
          if (i > R) break;
          vec3 c0 = texture2D(tDiffuse, uv + vec2(-i, -j) * px).rgb;
          vec3 c1 = texture2D(tDiffuse, uv + vec2( i, -j) * px).rgb;
          vec3 c2 = texture2D(tDiffuse, uv + vec2(-i,  j) * px).rgb;
          vec3 c3 = texture2D(tDiffuse, uv + vec2( i,  j) * px).rgb;
          m[0] += c0; s[0] += c0 * c0;
          m[1] += c1; s[1] += c1 * c1;
          m[2] += c2; s[2] += c2 * c2;
          m[3] += c3; s[3] += c3 * c3;
        }
      }
      vec3 col = vec3(0.0);
      float best = 1e9;
      for (int k = 0; k < 4; k++) {
        vec3 mean = m[k] / n;
        vec3 v = abs(s[k] / n - mean * mean);
        float sv = v.r + v.g + v.b;
        if (sv < best) { best = sv; col = mean; }
      }

      // Pigment pools where colours meet.
      float l = lum(texture2D(tDiffuse, uv + vec2(-2.0, 0.0) * px).rgb) - lum(texture2D(tDiffuse, uv + vec2(2.0, 0.0) * px).rgb);
      float t = lum(texture2D(tDiffuse, uv + vec2(0.0, -2.0) * px).rgb) - lum(texture2D(tDiffuse, uv + vec2(0.0, 2.0) * px).rgb);
      float edge = smoothstep(0.03, 0.25, length(vec2(l, t)));
      col = mix(col, col * col * 1.1, edge * 0.45);

      // Brush strokes: streaky noise whose direction drifts across the page.
      float ang = fbm(frag * 0.006) * 6.2832;
      vec2 d = vec2(cos(ang), sin(ang));
      vec2 q = vec2(dot(frag, d), dot(frag, vec2(-d.y, d.x)));
      float stroke = noise(q * vec2(0.05, 0.55));
      col *= mix(0.93, 1.06, stroke);

      // Matte gouache: cool violet shadows, warm lights, no true black.
      float g = lum(col);
      col = mix(col, col * vec3(0.82, 0.86, 1.1), smoothstep(0.5, 0.1, g) * 0.55);
      col = mix(col, col * vec3(1.05, 1.0, 0.9), smoothstep(0.55, 0.95, g) * 0.35);
      col = col * 0.92 + 0.03;

      // Paper grain, uneven washes, and a soft page edge.
      float grain = fbm(frag * 0.35);
      float wash = fbm(frag * 0.004 + 3.0);
      col *= mix(0.92, 1.03, grain) * mix(0.94, 1.04, wash);
      vec2 c = vUv - 0.5;
      col *= 1.0 - dot(c, c) * 0.35;
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }`,
};

export class Gouache {
  readonly composer: EffectComposer;
  private pass: ShaderPass;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
    this.composer = new EffectComposer(renderer);
    this.composer.addPass(new RenderPass(scene, camera));
    this.pass = new ShaderPass(GouacheShader);
    this.composer.addPass(this.pass);
    this.composer.addPass(new OutputPass());
  }

  setSize(w: number, h: number, pixelRatio: number): void {
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(w, h);
    (this.pass.uniforms.resolution!.value as THREE.Vector2).set(w * pixelRatio, h * pixelRatio);
    // Brush size in screen pixels, so it reads the same on a phone and a laptop.
    this.pass.uniforms.radius!.value = Math.max(3, Math.min(6, Math.round(3.5 * pixelRatio)));
  }

  render(): void {
    this.composer.render();
  }
}

/** Gouache palettes per season: opaque pigments, a little richer than the paper ones. */
export const GOUACHE = [
  { ground: 0xecdcb9, campus: 0xe8cf9f, park: 0xd88f3f, road: 0x9a8f9c, water: 0x4f86b8, b: [0xf4e6c8, 0xd98a64, 0x88a98a, 0x7fa0c0], sky: 0xf2dfbf }, // fall
  { ground: 0xf1f1ea, campus: 0xe7ebe6, park: 0xd9e2dc, road: 0x9ea2b0, water: 0x6f93b8, b: [0xfbf8f1, 0xd3a497, 0xa9c2b8, 0x9fb5cf], sky: 0xe5ebee }, // winter
  { ground: 0xe6edcc, campus: 0xdde7bd, park: 0x8cc46a, road: 0x9a93a0, water: 0x5ea3d4, b: [0xfbf1e8, 0xeda9b5, 0xb4d69c, 0x9dc0e3], sky: 0xf3efdd }, // spring
  { ground: 0xdbe8b8, campus: 0xd1e2a8, park: 0x5fa653, road: 0x958d9b, water: 0x3f95d0, b: [0xf8eedb, 0xe9ad78, 0xa3cf8e, 0x8ab6dd], sky: 0xebf2de }, // summer
];
