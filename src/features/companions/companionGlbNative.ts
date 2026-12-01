import { Asset } from 'expo-asset';
import { File, Paths } from 'expo-file-system';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

import { buildGlbCompanionRigFromScene, type GlbCompanionRig } from './companionGlbRig';
import type { CompanionId } from './types';

interface ImageDimensions {
  readonly width: number;
  readonly height: number;
}

interface GltfJsonImage {
  name?: string;
  mimeType?: string;
  bufferView?: number;
  uri?: string;
}

interface GltfJsonBufferView {
  byteOffset?: number;
  byteLength: number;
}

interface GltfJsonRoot {
  images?: GltfJsonImage[];
  bufferViews?: GltfJsonBufferView[];
}

const GLB_MAGIC = 0x46546c67;
const GLB_JSON_CHUNK = 0x4e4f534a;
const GLB_BIN_CHUNK = 0x004e4942;

function readUint32LE(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset] ?? 0) |
    ((bytes[offset + 1] ?? 0) << 8) |
    ((bytes[offset + 2] ?? 0) << 16) |
    ((bytes[offset + 3] ?? 0) << 24)
  ) >>> 0;
}

function writeUint32LE(bytes: Uint8Array, offset: number, value: number): void {
  bytes[offset] = value & 0xff;
  bytes[offset + 1] = (value >>> 8) & 0xff;
  bytes[offset + 2] = (value >>> 16) & 0xff;
  bytes[offset + 3] = (value >>> 24) & 0xff;
}

function parsePngDimensions(bytes: Uint8Array): ImageDimensions | null {
  if (bytes.length < 24 || bytes[0] !== 0x89 || bytes[1] !== 0x50 || bytes[2] !== 0x4e || bytes[3] !== 0x47) {
    return null;
  }
  const width =
    ((bytes[16] ?? 0) << 24) |
    ((bytes[17] ?? 0) << 16) |
    ((bytes[18] ?? 0) << 8) |
    (bytes[19] ?? 0);
  const height =
    ((bytes[20] ?? 0) << 24) |
    ((bytes[21] ?? 0) << 16) |
    ((bytes[22] ?? 0) << 8) |
    (bytes[23] ?? 0);
  return width > 0 && height > 0 ? { width, height } : null;
}

function parseJpegDimensions(bytes: Uint8Array): ImageDimensions | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return null;
  }
  let offset = 2;
  while (offset + 8 < bytes.length) {
    if (bytes[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    const marker = bytes[offset + 1] ?? 0;
    if (marker === 0xd8 || marker === 0xd9 || marker === 0x00 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2;
      continue;
    }
    const segLen = ((bytes[offset + 2] ?? 0) << 8) | (bytes[offset + 3] ?? 0);
    if (segLen < 2) {
      break;
    }
    const isSof =
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf);
    if (isSof && offset + 8 < bytes.length) {
      const height = ((bytes[offset + 5] ?? 0) << 8) | (bytes[offset + 6] ?? 0);
      const width = ((bytes[offset + 7] ?? 0) << 8) | (bytes[offset + 8] ?? 0);
      if (width > 0 && height > 0) {
        return { width, height };
      }
      return null;
    }
    offset += 2 + segLen;
  }
  return null;
}

function decodeUtf8(bytes: Uint8Array): string {
  if (typeof TextDecoder !== 'undefined') {
    return new TextDecoder('utf-8').decode(bytes);
  }
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += String.fromCharCode(bytes[i] ?? 0);
  }
  return out;
}

function encodeUtf8(str: string): Uint8Array {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(str);
  }
  const out = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i += 1) {
    out[i] = str.charCodeAt(i) & 0xff;
  }
  return out;
}

/**
 * Loads a native-compatible GLB companion model (with PNG/JPEG textures) via expo-asset,
 * extracts embedded texture slices to the app cache directory so expo-gl's stbi_load
 * uploads them cleanly onto Three.js WebGLRenderer on iOS/Android Expo Go, and returns
 * the exact same GlbCompanionRig used on web.
 */
export async function loadNativeCompanionGlbRig(
  id: CompanionId,
  moduleId: number,
): Promise<GlbCompanionRig> {
  const asset = Asset.fromModule(moduleId);
  await asset.downloadAsync();
  const sourceUri = asset.localUri || asset.uri;
  if (!sourceUri) {
    throw new Error(`Unable to resolve local URI for native GLB asset (${id})`);
  }

  const rawBuffer = await new File(sourceUri).arrayBuffer();
  const rawBytes = new Uint8Array(rawBuffer);

  if (rawBytes.length < 28 || readUint32LE(rawBytes, 0) !== GLB_MAGIC) {
    throw new Error(`Invalid GLB header for native companion (${id})`);
  }

  const jsonLength = readUint32LE(rawBytes, 12);
  const jsonType = readUint32LE(rawBytes, 16);
  if (jsonType !== GLB_JSON_CHUNK || 20 + jsonLength + 8 > rawBytes.length) {
    throw new Error(`Invalid GLB JSON chunk for native companion (${id})`);
  }

  const gltfJson = JSON.parse(decodeUtf8(rawBytes.subarray(20, 20 + jsonLength))) as GltfJsonRoot;
  const binHeaderOffset = 20 + jsonLength;
  const binLength = readUint32LE(rawBytes, binHeaderOffset);
  const binType = readUint32LE(rawBytes, binHeaderOffset + 4);
  if (binType !== GLB_BIN_CHUNK) {
    throw new Error(`Missing GLB binary chunk for native companion (${id})`);
  }

  const binStart = binHeaderOffset + 8;
  const binBytes = rawBytes.subarray(binStart, binStart + binLength);

  const textureDimsByUri = new Map<string, ImageDimensions>();
  const images = gltfJson.images ?? [];
  const bufferViews = gltfJson.bufferViews ?? [];

  for (let i = 0; i < images.length; i += 1) {
    const img = images[i];
    if (!img || img.bufferView === undefined) {
      continue;
    }
    const bv = bufferViews[img.bufferView];
    if (!bv) {
      continue;
    }

    const sliceStart = bv.byteOffset ?? 0;
    const imgBytes = binBytes.subarray(sliceStart, sliceStart + bv.byteLength);
    const isJpeg = img.mimeType === 'image/jpeg';
    const ext = isJpeg ? 'jpg' : 'png';
    const dims = (isJpeg ? parseJpegDimensions(imgBytes) : parsePngDimensions(imgBytes)) ?? {
      width: 1024,
      height: 1024,
    };

    const cacheFile = new File(Paths.cache, `our-universe-${id}-tex-${i}.${ext}`);
    cacheFile.write(imgBytes);

    textureDimsByUri.set(cacheFile.uri, dims);
    img.uri = cacheFile.uri;
    delete img.bufferView;
    delete img.mimeType;
  }

  const rawJsonBytes = encodeUtf8(JSON.stringify(gltfJson));
  const paddedJsonLen = (rawJsonBytes.length + 3) & ~3;
  const paddedBinLen = (binBytes.length + 3) & ~3;
  const totalLength = 12 + 8 + paddedJsonLen + 8 + paddedBinLen;
  const patchedGlb = new Uint8Array(totalLength);

  writeUint32LE(patchedGlb, 0, GLB_MAGIC);
  writeUint32LE(patchedGlb, 4, 2);
  writeUint32LE(patchedGlb, 8, totalLength);
  writeUint32LE(patchedGlb, 12, paddedJsonLen);
  writeUint32LE(patchedGlb, 16, GLB_JSON_CHUNK);
  patchedGlb.set(rawJsonBytes, 20);
  for (let i = rawJsonBytes.length; i < paddedJsonLen; i += 1) {
    patchedGlb[20 + i] = 0x20;
  }

  const patchedBinHdr = 20 + paddedJsonLen;
  writeUint32LE(patchedGlb, patchedBinHdr, paddedBinLen);
  writeUint32LE(patchedGlb, patchedBinHdr + 4, GLB_BIN_CHUNK);
  patchedGlb.set(binBytes, patchedBinHdr + 8);

  const manager = new THREE.LoadingManager();
  manager.addHandler(/\.(png|jpe?g)$/i, {
    load(
      url: string,
      onLoad: (tex: THREE.Texture) => void,
      _onProgress?: (event: ProgressEvent) => void,
      onError?: (err: unknown) => void,
    ) {
      const dims = textureDimsByUri.get(url);
      if (!dims) {
        onError?.(new Error(`Missing dimensions for native companion texture: ${url}`));
        return new THREE.Texture();
      }
      const texture = new THREE.Texture({
        localUri: url,
        width: dims.width,
        height: dims.height,
      } as unknown as HTMLImageElement);
      texture.needsUpdate = true;
      Promise.resolve().then(() => onLoad(texture));
      return texture;
    },
  } as unknown as THREE.Loader);

  const loader = new GLTFLoader(manager);
  return new Promise<GlbCompanionRig>((resolve, reject) => {
    loader.parse(
      patchedGlb.buffer,
      '',
      (gltf) => {
        resolve(buildGlbCompanionRigFromScene(id, gltf.scene));
      },
      (err) => {
        reject(err instanceof Error ? err : new Error(String(err)));
      },
    );
  });
}
