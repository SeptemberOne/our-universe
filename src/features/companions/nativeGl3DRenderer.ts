import * as THREE from 'three';

import type { CompanionSceneController } from './companionSceneController';

export interface NativeGLContextLike {
  readonly drawingBufferWidth: number;
  readonly drawingBufferHeight: number;
  readonly supportsWebGL2?: boolean;
  readonly createVertexArray?: unknown;
  readonly bindVertexArray?: unknown;
  readonly drawBuffers?: unknown;
  readonly getContextAttributes?: () => WebGLContextAttributes | null;
  readonly endFrameEXP?: () => void;
  readonly [key: string]: unknown;
}

export interface NativeSceneRendererHandle {
  readonly backend: 'three-webgl2' | 'native-gles2';
  render: (scene: THREE.Scene, camera: THREE.Camera) => void;
  setViewport: (width: number, height: number) => void;
  dispose: () => void;
}

export type NativeRendererInitResult =
  | { readonly ok: true; readonly handle: NativeSceneRendererHandle }
  | { readonly ok: false; readonly reason: string };

/**
 * Verify that an expo-gl context exposes genuine WebGL 2 (OpenGL ES 3.0) capabilities
 * rather than falling back to OpenGL ES 2.0 / WebGL 1.
 */
export function isGenuineWebGL2Context(gl: unknown): boolean {
  if (!gl || typeof gl !== 'object') {
    return false;
  }
  const ctx = gl as NativeGLContextLike;
  return (
    ctx.supportsWebGL2 === true &&
    typeof ctx.createVertexArray === 'function' &&
    typeof ctx.bindVertexArray === 'function' &&
    typeof ctx.drawBuffers === 'function'
  );
}

/**
 * Three.js r163+ rejects any context where `context instanceof WebGLRenderingContext` is true.
 * Some Expo Go native binaries expose OpenGL ES 3.0 (`supportsWebGL2 === true`) with a prototype
 * chain that still inherits from `WebGLRenderingContext`. When `gl` is verified as genuine WebGL 2,
 * wrap it in a plain Proxy so Three.js accepts it while forwarding all WebGL 2 calls to `gl`.
 */
export function adaptExpoWebGL2Context<T extends object>(gl: T): T {
  const needsPrototypeShield =
    typeof WebGLRenderingContext !== 'undefined' && gl instanceof WebGLRenderingContext;
  const hasContextAttrs =
    typeof (gl as NativeGLContextLike).getContextAttributes === 'function';

  if (!needsPrototypeShield && hasContextAttrs) {
    return gl;
  }

  const defaultAttrs: WebGLContextAttributes = {
    alpha: true,
    depth: true,
    stencil: false,
    antialias: false,
    premultipliedAlpha: true,
    preserveDrawingBuffer: false,
  };

  return new Proxy({} as T, {
    get(_target, prop) {
      if (prop === 'getContextAttributes') {
        return () => {
          const nativeFn = (gl as NativeGLContextLike).getContextAttributes;
          if (typeof nativeFn === 'function') {
            return nativeFn.call(gl) ?? defaultAttrs;
          }
          return defaultAttrs;
        };
      }
      const value = Reflect.get(gl, prop, gl);
      return typeof value === 'function' ? value.bind(gl) : value;
    },
    set(_target, prop, value) {
      return Reflect.set(gl, prop, value, gl);
    },
    has(_target, prop) {
      return Reflect.has(gl, prop);
    },
  });
}

const VERTEX_SHADER_ES100 = `
precision mediump float;

attribute vec3 aPosition;
attribute vec3 aNormal;

uniform mat4 uMvpMatrix;
uniform mat3 uNormalMatrix;

varying vec3 vNormal;

void main() {
  vNormal = normalize(uNormalMatrix * aNormal);
  gl_Position = uMvpMatrix * vec4(aPosition, 1.0);
}
`;

const FRAGMENT_SHADER_ES100 = `
precision mediump float;

uniform vec3 uColor;
uniform vec3 uEmissive;
uniform float uEmissiveIntensity;
uniform float uOpacity;
uniform float uUnlit;

varying vec3 vNormal;

void main() {
  if (uUnlit > 0.5) {
    gl_FragColor = vec4(uColor, uOpacity);
    return;
  }

  vec3 n = normalize(vNormal);
  if (!gl_FrontFacing) {
    n = -n;
  }

  // Soft 3-point celestial lighting matching createCelestialLighting in companionModels3D.ts
  vec3 hemiSky = vec3(0.92, 0.89, 1.0);
  vec3 hemiGround = vec3(0.10, 0.13, 0.27);
  float hemiFactor = clamp(n.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 ambient = mix(hemiGround, hemiSky, hemiFactor) * 0.62;

  vec3 keyDir = normalize(vec3(0.42, 0.65, 0.77));
  float keyDiff = max(dot(n, keyDir), 0.0);
  vec3 keyLight = vec3(1.0, 0.96, 0.90) * keyDiff * 0.72;

  vec3 rimDir = normalize(vec3(-0.62, 0.42, -0.62));
  float rimDiff = max(dot(n, rimDir), 0.0);
  vec3 rimLight = vec3(0.62, 0.85, 1.0) * rimDiff * 0.48;

  vec3 fillDir = normalize(vec3(0.35, -0.60, 0.70));
  float fillDiff = max(dot(n, fillDir), 0.0);
  vec3 warmFill = vec3(0.97, 0.82, 0.54) * fillDiff * 0.24;

  // Subtle fresnel rim glow for volumetric depth from every 360-degree angle
  float fresnel = pow(1.0 - abs(n.z), 2.2) * 0.18;
  vec3 lit = uColor * (ambient + keyLight + rimLight + warmFill)
    + uEmissive * uEmissiveIntensity
    + vec3(0.84, 0.78, 1.0) * fresnel;

  gl_FragColor = vec4(min(lit, vec3(1.0)), uOpacity);
}
`;

interface CachedMeshBuffers {
  readonly positionBuffer: WebGLBuffer;
  readonly normalBuffer: WebGLBuffer;
  readonly indexBuffer: WebGLBuffer | null;
  readonly drawCount: number;
  readonly indexed: boolean;
}

/**
 * Pure OpenGL ES 2.0 / WebGL 1 3D GPU renderer that renders the exact Three.js
 * CompanionSceneController 3D mesh hierarchy on any expo-gl context (including
 * WebGL 1 contexts unsupported by Three.js r163+).
 */
export class NativeGLES2SceneRenderer implements NativeSceneRendererHandle {
  readonly backend = 'native-gles2' as const;

  private readonly gl: WebGLRenderingContext;
  private readonly program: WebGLProgram;
  private readonly vertexShader: WebGLShader;
  private readonly fragmentShader: WebGLShader;

  private readonly aPosition: number;
  private readonly aNormal: number;
  private readonly uMvpMatrix: WebGLUniformLocation | null;
  private readonly uNormalMatrix: WebGLUniformLocation | null;
  private readonly uColor: WebGLUniformLocation | null;
  private readonly uEmissive: WebGLUniformLocation | null;
  private readonly uEmissiveIntensity: WebGLUniformLocation | null;
  private readonly uOpacity: WebGLUniformLocation | null;
  private readonly uUnlit: WebGLUniformLocation | null;

  private readonly geometryCache = new WeakMap<THREE.BufferGeometry, CachedMeshBuffers>();
  private readonly allocatedBuffers: WebGLBuffer[] = [];

  private readonly viewProjMatrix = new THREE.Matrix4();
  private readonly mvpMatrix = new THREE.Matrix4();
  private readonly normalMatrix = new THREE.Matrix3();
  private readonly opaqueMeshes: THREE.Mesh[] = [];
  private readonly transparentMeshes: THREE.Mesh[] = [];

  private viewportWidth: number;
  private viewportHeight: number;
  private disposed = false;

  constructor(gl: WebGLRenderingContext) {
    this.gl = gl;
    this.viewportWidth = Math.max(1, gl.drawingBufferWidth || 1);
    this.viewportHeight = Math.max(1, gl.drawingBufferHeight || 1);

    const vs = this.compileShader(gl.VERTEX_SHADER, VERTEX_SHADER_ES100);
    const fs = this.compileShader(gl.FRAGMENT_SHADER, FRAGMENT_SHADER_ES100);
    const program = gl.createProgram();
    if (!program) {
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      throw new Error('native_gles2_program_creation_failed');
    }

    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(program) || 'unknown_link_error';
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      throw new Error(`native_gles2_link_failed:${log}`);
    }

    this.vertexShader = vs;
    this.fragmentShader = fs;
    this.program = program;

    this.aPosition = gl.getAttribLocation(program, 'aPosition');
    this.aNormal = gl.getAttribLocation(program, 'aNormal');
    this.uMvpMatrix = gl.getUniformLocation(program, 'uMvpMatrix');
    this.uNormalMatrix = gl.getUniformLocation(program, 'uNormalMatrix');
    this.uColor = gl.getUniformLocation(program, 'uColor');
    this.uEmissive = gl.getUniformLocation(program, 'uEmissive');
    this.uEmissiveIntensity = gl.getUniformLocation(program, 'uEmissiveIntensity');
    this.uOpacity = gl.getUniformLocation(program, 'uOpacity');
    this.uUnlit = gl.getUniformLocation(program, 'uUnlit');
  }

  private compileShader(type: number, source: string): WebGLShader {
    const { gl } = this;
    const shader = gl.createShader(type);
    if (!shader) {
      throw new Error('native_gles2_shader_creation_failed');
    }
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(shader) || 'unknown_compile_error';
      gl.deleteShader(shader);
      throw new Error(`native_gles2_compile_failed:${log}`);
    }
    return shader;
  }

  private getOrUploadGeometry(geometry: THREE.BufferGeometry): CachedMeshBuffers | null {
    const existing = this.geometryCache.get(geometry);
    if (existing) {
      return existing;
    }

    const posAttr = geometry.getAttribute('position');
    if (!posAttr) {
      return null;
    }

    if (!geometry.getAttribute('normal')) {
      geometry.computeVertexNormals();
    }
    const normAttr = geometry.getAttribute('normal');
    if (!normAttr) {
      return null;
    }

    const { gl } = this;
    const posData =
      posAttr.array instanceof Float32Array ? posAttr.array : new Float32Array(posAttr.array);
    const normData =
      normAttr.array instanceof Float32Array ? normAttr.array : new Float32Array(normAttr.array);

    const positionBuffer = gl.createBuffer();
    const normalBuffer = gl.createBuffer();
    if (!positionBuffer || !normalBuffer) {
      if (positionBuffer) gl.deleteBuffer(positionBuffer);
      if (normalBuffer) gl.deleteBuffer(normalBuffer);
      return null;
    }

    gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, posData, gl.STATIC_DRAW);

    gl.bindBuffer(gl.ARRAY_BUFFER, normalBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, normData, gl.STATIC_DRAW);

    this.allocatedBuffers.push(positionBuffer, normalBuffer);

    const indexAttr = geometry.getIndex();
    let indexBuffer: WebGLBuffer | null = null;
    let drawCount = posAttr.count;
    let indexed = false;

    if (indexAttr) {
      indexBuffer = gl.createBuffer();
      if (!indexBuffer) {
        return null;
      }
      const idxData =
        indexAttr.array instanceof Uint16Array
          ? indexAttr.array
          : new Uint16Array(indexAttr.array);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idxData, gl.STATIC_DRAW);
      this.allocatedBuffers.push(indexBuffer);
      drawCount = indexAttr.count;
      indexed = true;
    }

    const entry: CachedMeshBuffers = {
      positionBuffer,
      normalBuffer,
      indexBuffer,
      drawCount,
      indexed,
    };
    this.geometryCache.set(geometry, entry);
    return entry;
  }

  setViewport(width: number, height: number): void {
    this.viewportWidth = Math.max(1, Math.round(width));
    this.viewportHeight = Math.max(1, Math.round(height));
  }

  render(scene: THREE.Scene, camera: THREE.Camera): void {
    if (this.disposed) {
      return;
    }

    const { gl } = this;
    const vpW = Math.max(1, gl.drawingBufferWidth || this.viewportWidth);
    const vpH = Math.max(1, gl.drawingBufferHeight || this.viewportHeight);

    scene.updateMatrixWorld(true);
    camera.updateMatrixWorld(true);
    this.viewProjMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);

    gl.viewport(0, 0, vpW, vpH);
    gl.clearColor(0, 0, 0, 0);
    gl.depthMask(true);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(this.program);

    this.opaqueMeshes.length = 0;
    this.transparentMeshes.length = 0;

    scene.traverseVisible((obj) => {
      if (!(obj instanceof THREE.Mesh)) {
        return;
      }
      const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
      if (!mat) {
        return;
      }
      if (mat.transparent || mat.opacity < 1) {
        this.transparentMeshes.push(obj);
      } else {
        this.opaqueMeshes.push(obj);
      }
    });

    for (const mesh of this.opaqueMeshes) {
      this.drawMesh(mesh, true);
    }
    for (const mesh of this.transparentMeshes) {
      const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      this.drawMesh(mesh, mat?.depthWrite !== false);
    }

    gl.depthMask(true);
  }

  private drawMesh(mesh: THREE.Mesh, depthWrite: boolean): void {
    const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    if (!mat || !mat.visible || mat.opacity <= 0.001) {
      return;
    }

    const buffers = this.getOrUploadGeometry(mesh.geometry);
    if (!buffers || buffers.drawCount <= 0) {
      return;
    }

    const { gl } = this;
    gl.depthMask(depthWrite);

    this.mvpMatrix.multiplyMatrices(this.viewProjMatrix, mesh.matrixWorld);
    this.normalMatrix.getNormalMatrix(mesh.matrixWorld);

    if (this.uMvpMatrix) {
      gl.uniformMatrix4fv(this.uMvpMatrix, false, this.mvpMatrix.elements);
    }
    if (this.uNormalMatrix) {
      gl.uniformMatrix3fv(this.uNormalMatrix, false, this.normalMatrix.elements);
    }

    const color =
      'color' in mat && mat.color instanceof THREE.Color
        ? mat.color
        : new THREE.Color(0xffffff);
    if (this.uColor) {
      gl.uniform3f(this.uColor, color.r, color.g, color.b);
    }

    const isUnlit = mat instanceof THREE.MeshBasicMaterial;
    if (this.uUnlit) {
      gl.uniform1f(this.uUnlit, isUnlit ? 1.0 : 0.0);
    }

    if (
      !isUnlit &&
      'emissive' in mat &&
      mat.emissive instanceof THREE.Color &&
      this.uEmissive &&
      this.uEmissiveIntensity
    ) {
      const intensity =
        'emissiveIntensity' in mat && typeof mat.emissiveIntensity === 'number'
          ? mat.emissiveIntensity
          : 1.0;
      gl.uniform3f(this.uEmissive, mat.emissive.r, mat.emissive.g, mat.emissive.b);
      gl.uniform1f(this.uEmissiveIntensity, intensity);
    } else {
      if (this.uEmissive) {
        gl.uniform3f(this.uEmissive, 0, 0, 0);
      }
      if (this.uEmissiveIntensity) {
        gl.uniform1f(this.uEmissiveIntensity, 0);
      }
    }

    if (this.uOpacity) {
      gl.uniform1f(this.uOpacity, mat.opacity);
    }

    if (this.aPosition >= 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffers.positionBuffer);
      gl.enableVertexAttribArray(this.aPosition);
      gl.vertexAttribPointer(this.aPosition, 3, gl.FLOAT, false, 0, 0);
    }

    if (this.aNormal >= 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffers.normalBuffer);
      gl.enableVertexAttribArray(this.aNormal);
      gl.vertexAttribPointer(this.aNormal, 3, gl.FLOAT, false, 0, 0);
    }

    if (buffers.indexed && buffers.indexBuffer) {
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffers.indexBuffer);
      gl.drawElements(gl.TRIANGLES, buffers.drawCount, gl.UNSIGNED_SHORT, 0);
    } else {
      gl.drawArrays(gl.TRIANGLES, 0, buffers.drawCount);
    }
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    const { gl } = this;
    try {
      for (const buffer of this.allocatedBuffers) {
        gl.deleteBuffer(buffer);
      }
      this.allocatedBuffers.length = 0;
      gl.deleteProgram(this.program);
      gl.deleteShader(this.vertexShader);
      gl.deleteShader(this.fragmentShader);
    } catch {
      // Context may already be destroyed on unmount.
    }
  }
}

/**
 * Safely initialize a native 3D renderer on an expo-gl context.
 * 1. If the context exposes genuine WebGL 2, tries Three.js WebGLRenderer (with prototype shield).
 * 2. If WebGL 1 or Three.js initialization fails for any reason, seamlessly falls back to the
 *    dedicated OpenGL ES 2.0 / WebGL 1 3D GPU mesh renderer (NativeGLES2SceneRenderer).
 * 3. Never throws — returns `{ ok: false }` if the GL context itself is unusable.
 */
export function createNativeCompanionRenderer(input: {
  readonly gl: NativeGLContextLike;
  readonly controller: CompanionSceneController;
  readonly viewportWidth: number;
  readonly viewportHeight: number;
  readonly createThreeRenderer?: (
    adaptedGl: unknown,
    canvas: HTMLCanvasElement,
  ) => THREE.WebGLRenderer;
}): NativeRendererInitResult {
  const { gl, controller, viewportWidth, viewportHeight } = input;
  const bufferWidth = Math.max(1, gl.drawingBufferWidth || viewportWidth || 1);
  const bufferHeight = Math.max(1, gl.drawingBufferHeight || viewportHeight || 1);

  if (isGenuineWebGL2Context(gl)) {
    let threeRenderer: THREE.WebGLRenderer | null = null;
    try {
      const adaptedGl = adaptExpoWebGL2Context(gl);
      const mockCanvas = {
        width: bufferWidth,
        height: bufferHeight,
        style: {},
        addEventListener: () => {},
        removeEventListener: () => {},
        clientWidth: Math.max(1, viewportWidth),
        clientHeight: Math.max(1, viewportHeight),
      } as unknown as HTMLCanvasElement;

      threeRenderer = input.createThreeRenderer
        ? input.createThreeRenderer(adaptedGl, mockCanvas)
        : new THREE.WebGLRenderer({
            canvas: mockCanvas,
            context: adaptedGl as unknown as WebGL2RenderingContext,
            alpha: true,
            antialias: false,
          });

      threeRenderer.setSize(bufferWidth, bufferHeight, false);
      threeRenderer.setClearColor(0x000000, 0);
      threeRenderer.outputColorSpace = THREE.SRGBColorSpace;
      threeRenderer.toneMapping = THREE.ACESFilmicToneMapping;
      threeRenderer.toneMappingExposure = 1.22;
      // Verify initial render succeeds before committing to the Three.js path.
      threeRenderer.render(controller.scene, controller.camera);

      const activeRenderer = threeRenderer;
      return {
        ok: true,
        handle: {
          backend: 'three-webgl2',
          render: (scene, camera) => activeRenderer.render(scene, camera),
          setViewport: (w, h) => activeRenderer.setSize(Math.max(1, w), Math.max(1, h), false),
          dispose: () => {
            try {
              activeRenderer.dispose();
            } catch {
              // Ignore disposal errors on lost contexts.
            }
          },
        },
      };
    } catch {
      try {
        threeRenderer?.dispose();
      } catch {
        // Ignore cleanup failure from partially initialized renderer.
      }
    }
  }

  // Dedicated OpenGL ES 2.0 / WebGL 1 3D GPU renderer fallback.
  try {
    const gles2 = new NativeGLES2SceneRenderer(gl as unknown as WebGLRenderingContext);
    gles2.setViewport(bufferWidth, bufferHeight);
    gles2.render(controller.scene, controller.camera);
    return { ok: true, handle: gles2 };
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'native_renderer_init_failed';
    return { ok: false, reason };
  }
}
