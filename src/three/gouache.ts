import * as THREE from 'three';

/**
 * Storybook look: an ink-and-watercolour illustration on cream paper, like a picture-book page.
 * One full-screen pass over the rendered city (colour + depth):
 * - thin sepia ink lines where depth or colour changes, a little wobbly and broken, like a pen sketch
 * - pale, transparent washes: colour thinned toward the paper, uneven blooms, darker wet edges, granulation
 * - the picture fades into blank paper with a soft, irregular edge (a vignette, not a full-bleed photo)
 */
const fragmentShader = /* glsl */ `
  #include <packing>
  uniform sampler2D tColor;
  uniform sampler2D tDepth;
  uniform vec2 resolution;
  uniform float cameraNear;
  uniform float cameraFar;
  uniform vec3 paper;
  uniform vec3 ink;
  uniform vec2 focus;
  varying vec2 vUv;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
  }
  float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.02; a *= 0.5; } return v; }
  float lum(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
  float depthAt(vec2 uv) {
    float z = perspectiveDepthToViewZ(texture2D(tDepth, uv).x, cameraNear, cameraFar);
    return -z;
  }

  void main() {
    vec2 px = 1.0 / resolution;
    vec2 frag = vUv * resolution;
    float scale = resolution.y / 900.0;

    // Washes bleed a little past the lines: sample colour slightly offset and softened.
    vec2 bleed = (vec2(fbm(frag * 0.02 / scale), fbm(frag * 0.02 / scale + 9.0)) - 0.5) * px * 6.0 * scale;
    vec3 c = vec3(0.0);
    c += texture2D(tColor, vUv + bleed).rgb * 0.4;
    c += texture2D(tColor, vUv + bleed + vec2(2.0, 0.0) * px * scale).rgb * 0.15;
    c += texture2D(tColor, vUv + bleed - vec2(2.0, 0.0) * px * scale).rgb * 0.15;
    c += texture2D(tColor, vUv + bleed + vec2(0.0, 2.0) * px * scale).rgb * 0.15;
    c += texture2D(tColor, vUv + bleed - vec2(0.0, 2.0) * px * scale).rgb * 0.15;

    // Transparent watercolour: thin the pigment toward the paper, keep some saturation.
    float l = lum(c);
    vec3 wash = mix(vec3(l), c, 1.25);
    wash = mix(paper, wash, 0.72);
    // Blooms (uneven pigment), granulation, and paper left unpainted here and there.
    float bloom = fbm(frag * 0.008 / scale + 4.0);
    wash = mix(wash, wash * wash / max(paper, vec3(0.01)), (bloom - 0.45) * 0.5);
    float gran = noise(frag * 0.9);
    wash *= mix(0.95, 1.02, gran);
    float gap = smoothstep(0.62, 0.78, fbm(frag * 0.012 / scale + 21.0));
    wash = mix(wash, paper, gap * 0.55);

    // Ink: edges in depth (silhouettes) and in shading (folds, roof lines), pen-wobbled and broken.
    vec2 wob = (vec2(noise(frag * 0.07 / scale), noise(frag * 0.07 / scale + 5.0)) - 0.5) * px * 2.5 * scale;
    vec2 uv = vUv + wob;
    float d = depthAt(uv);
    float dl = depthAt(uv - vec2(px.x, 0.0)), dr = depthAt(uv + vec2(px.x, 0.0));
    float du = depthAt(uv - vec2(0.0, px.y)), dd = depthAt(uv + vec2(0.0, px.y));
    float dEdge = (abs(dl - dr) + abs(du - dd)) / max(d, 1.0);
    float cl = lum(texture2D(tColor, uv - vec2(px.x, 0.0)).rgb) - lum(texture2D(tColor, uv + vec2(px.x, 0.0)).rgb);
    float cu = lum(texture2D(tColor, uv - vec2(0.0, px.y)).rgb) - lum(texture2D(tColor, uv + vec2(0.0, px.y)).rgb);
    float cEdge = length(vec2(cl, cu));
    float line = max(smoothstep(0.02, 0.07, dEdge), smoothstep(0.08, 0.22, cEdge) * 0.7);
    line *= smoothstep(0.2, 0.45, noise(frag * 0.05 / scale + 30.0)) * 0.35 + 0.65; // broken strokes
    // Far away: fewer, lighter lines, like a sketch that loosens toward the horizon.
    line *= 1.0 - smoothstep(1500.0, 3200.0, d);
    // Wet edge: pigment pools just inside a line.
    wash = mix(wash, wash * 0.86, smoothstep(0.03, 0.12, cEdge) * 0.6);

    vec3 col = mix(wash, ink, line * 0.72);

    // The picture fades into blank paper with a soft, ragged edge around the focus.
    vec2 p = (vUv - focus) * vec2(resolution.x / resolution.y, 1.0);
    float r = length(p) + (fbm(vUv * 5.0) - 0.5) * 0.22;
    float fade = smoothstep(0.42, 0.72, r);
    // Sky and anything very far is paper too.
    fade = max(fade, smoothstep(2600.0, 4200.0, d));
    col = mix(col, paper, fade);

    // Paper grain over everything.
    col *= mix(0.965, 1.015, fbm(frag * 0.6));
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

export class Gouache {
  private target: THREE.WebGLRenderTarget;
  private quad: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private quadScene = new THREE.Scene();
  private quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  constructor(private renderer: THREE.WebGLRenderer, private scene: THREE.Scene, private camera: THREE.PerspectiveCamera) {
    this.target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthTexture: new THREE.DepthTexture(1, 1) });
    const paper = new THREE.Color(PAPER_COLOR);
    this.quad = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        uniforms: {
          tColor: { value: this.target.texture },
          tDepth: { value: this.target.depthTexture },
          resolution: { value: new THREE.Vector2(1, 1) },
          cameraNear: { value: camera.near },
          cameraFar: { value: camera.far },
          paper: { value: new THREE.Vector3(paper.r, paper.g, paper.b) },
          ink: { value: new THREE.Vector3().setFromColor(new THREE.Color(0x4a3a2c)) },
          focus: { value: new THREE.Vector2(0.5, 0.52) },
        },
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader,
        depthTest: false,
        depthWrite: false,
      }),
    );
    this.quadScene.add(this.quad);
  }

  setSize(w: number, h: number, pixelRatio: number): void {
    this.target.setSize(Math.round(w * pixelRatio), Math.round(h * pixelRatio));
    this.quad.material.uniforms.resolution!.value.set(w * pixelRatio, h * pixelRatio);
  }

  /** Where the picture is centred (0..1 screen coords), e.g. where you stand. */
  setFocus(x: number, y: number): void {
    const f = this.quad.material.uniforms.focus!.value as THREE.Vector2;
    f.lerp(new THREE.Vector2(Math.min(0.75, Math.max(0.25, x)), Math.min(0.75, Math.max(0.3, y))), 0.08);
  }

  render(): void {
    this.renderer.setRenderTarget(this.target);
    this.renderer.render(this.scene, this.camera);
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.quadScene, this.quadCam);
  }
}

/** The page: warm cream, like the paper in a picture book. */
export const PAPER_COLOR = 0xf1e9dc;

/** Watercolour palettes per season: pale washes, mostly paper, a few warm accents. */
export const GOUACHE = [
  { ground: 0xf0e7d6, campus: 0xeadcbf, park: 0xe3b25c, road: 0xd9cfc1, water: 0x9cc0d8, b: [0xf6eee0, 0xe9c3a6, 0xcbd8bf, 0xc5d3df], sky: PAPER_COLOR }, // fall
  { ground: 0xf4f1ea, campus: 0xece8df, park: 0xe2e2d8, road: 0xd7d3cc, water: 0xaac2d6, b: [0xfaf7f1, 0xe3cfc6, 0xd3ddd6, 0xcfd9e3], sky: PAPER_COLOR }, // winter
  { ground: 0xeeefdb, campus: 0xe6e8cc, park: 0xbcd99a, road: 0xd8d2c7, water: 0xa3cbe3, b: [0xfbf3ec, 0xf1cdd3, 0xd5e6c4, 0xcbdbe9], sky: PAPER_COLOR }, // spring
  { ground: 0xe9eed2, campus: 0xe0e6c2, park: 0x9fcb82, road: 0xd6d0c4, water: 0x96c4e0, b: [0xf8f0e2, 0xefcda9, 0xc9e0b8, 0xc2d6e6], sky: PAPER_COLOR }, // summer
];

/** Tree crowns by season: ochre and orange in fall, bare in winter, blossom in spring, green in summer. */
export const TREE_COLORS = [
  [0xe8a33a, 0xd9792e, 0xf0c44c, 0xc9662a],
  [0xeae6df, 0xdcd8d0, 0xf2efe9, 0xd2ccc2],
  [0xf2b8c6, 0xb9d98f, 0xf6cfd8, 0xa6cf7c],
  [0x7fb35a, 0x94c46a, 0x6aa24c, 0xa8cf78],
];
