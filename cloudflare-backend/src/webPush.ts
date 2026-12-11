import { fromBase64Url, toBase64Url } from './crypto.js';

const encoder = new TextEncoder();

export interface PushSubscriptionRecord {
  readonly id: string;
  readonly endpoint: string;
  readonly p256dh: string;
  readonly auth: string;
}

export interface WebPushSendResult {
  readonly ok: boolean;
  readonly status: number;
  readonly expired: boolean;
  readonly error?: string;
}

function concatBytes(...arrays: Uint8Array[]): Uint8Array {
  const total = arrays.reduce((sum, arr) => sum + arr.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const arr of arrays) {
    out.set(arr, offset);
    offset += arr.length;
  }
  return out;
}

async function hkdfDeriveBits(
  ikmBytes: Uint8Array,
  saltBytes: Uint8Array,
  infoBytes: Uint8Array,
  byteLength: number,
): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    'raw',
    ikmBytes.buffer as ArrayBuffer,
    'HKDF',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: saltBytes.buffer as ArrayBuffer,
      info: infoBytes.buffer as ArrayBuffer,
    },
    key,
    byteLength * 8,
  );
  return new Uint8Array(bits);
}

/**
 * Signs an RFC 8292 VAPID ES256 JWT using Web Crypto ECDSA P-256.
 */
export async function createVapidAuthorizationHeader(input: {
  readonly endpoint: string;
  readonly vapidPublicKey: string;
  readonly vapidPrivateKey: string;
  readonly subject: string;
}): Promise<string> {
  const pubBytes = fromBase64Url(input.vapidPublicKey);
  if (pubBytes.length !== 65 || pubBytes[0] !== 0x04) {
    throw new Error('Invalid VAPID public key format');
  }
  const x = toBase64Url(pubBytes.slice(1, 33));
  const y = toBase64Url(pubBytes.slice(33, 65));

  const privateKey = await crypto.subtle.importKey(
    'jwk',
    {
      kty: 'EC',
      crv: 'P-256',
      x,
      y,
      d: input.vapidPrivateKey,
      ext: true,
    },
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  );

  const origin = new URL(input.endpoint).origin;
  const headerB64 = toBase64Url(encoder.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const payloadB64 = toBase64Url(
    encoder.encode(
      JSON.stringify({
        aud: origin,
        exp: Math.floor(Date.now() / 1000) + 12 * 3600,
        sub: input.subject,
      }),
    ),
  );

  const signingInput = `${headerB64}.${payloadB64}`;
  const sig = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    privateKey,
    encoder.encode(signingInput),
  );

  const jwt = `${signingInput}.${toBase64Url(new Uint8Array(sig))}`;
  return `vapid t=${jwt}, k=${input.vapidPublicKey}`;
}

/**
 * Encrypts a UTF-8 Web Push payload according to RFC 8291 (aes128gcm).
 */
export async function encryptWebPushPayload(
  payloadJson: string,
  p256dhBase64Url: string,
  authBase64Url: string,
): Promise<Uint8Array> {
  const uaPublicBytes = fromBase64Url(p256dhBase64Url);
  const authSecretBytes = fromBase64Url(authBase64Url);

  if (uaPublicBytes.length !== 65 || uaPublicBytes[0] !== 0x04) {
    throw new Error('Invalid subscriber p256dh key');
  }
  if (authSecretBytes.length < 16) {
    throw new Error('Invalid subscriber auth secret');
  }

  const uaPublicKey = await crypto.subtle.importKey(
    'raw',
    uaPublicBytes.buffer as ArrayBuffer,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    [],
  );

  const ephemeral = (await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits'],
  )) as CryptoKeyPair;

  const asPublicBytes = new Uint8Array(
    await crypto.subtle.exportKey('raw', ephemeral.publicKey),
  );

  const sharedSecret = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: 'ECDH', public: uaPublicKey },
      ephemeral.privateKey,
      256,
    ),
  );

  const webPushInfo = concatBytes(
    encoder.encode('WebPush: info\0'),
    uaPublicBytes,
    asPublicBytes,
  );
  const ikm = await hkdfDeriveBits(sharedSecret, authSecretBytes, webPushInfo, 32);

  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);

  const cekBytes = await hkdfDeriveBits(
    ikm,
    salt,
    encoder.encode('Content-Encoding: aes128gcm\0'),
    16,
  );
  const nonceBytes = await hkdfDeriveBits(
    ikm,
    salt,
    encoder.encode('Content-Encoding: nonce\0'),
    12,
  );

  const cek = await crypto.subtle.importKey(
    'raw',
    cekBytes.buffer as ArrayBuffer,
    { name: 'AES-GCM' },
    false,
    ['encrypt'],
  );

  const plaintext = concatBytes(encoder.encode(payloadJson), new Uint8Array([0x02]));
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: nonceBytes.buffer as ArrayBuffer, tagLength: 128 },
      cek,
      plaintext.buffer as ArrayBuffer,
    ),
  );

  const header = new Uint8Array(21 + asPublicBytes.length);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, 4096, false);
  header[20] = asPublicBytes.length;
  header.set(asPublicBytes, 21);

  return concatBytes(header, ciphertext);
}

/**
 * Sends a single encrypted Web Push notification to a browser/iOS push endpoint.
 */
export async function sendWebPushNotification(input: {
  readonly subscription: PushSubscriptionRecord;
  readonly payload: Record<string, unknown>;
  readonly vapidPublicKey: string;
  readonly vapidPrivateKey: string;
  readonly vapidSubject: string;
  readonly fetchImpl?: typeof fetch;
}): Promise<WebPushSendResult> {
  const fetcher = input.fetchImpl ?? fetch;
  try {
    const authHeader = await createVapidAuthorizationHeader({
      endpoint: input.subscription.endpoint,
      vapidPublicKey: input.vapidPublicKey,
      vapidPrivateKey: input.vapidPrivateKey,
      subject: input.vapidSubject,
    });
    const encryptedBody = await encryptWebPushPayload(
      JSON.stringify(input.payload),
      input.subscription.p256dh,
      input.subscription.auth,
    );

    const response = await fetcher(input.subscription.endpoint, {
      method: 'POST',
      headers: {
        authorization: authHeader,
        'content-encoding': 'aes128gcm',
        'content-type': 'application/octet-stream',
        ttl: '86400',
        urgency: 'high',
      },
      body: encryptedBody.buffer as ArrayBuffer,
    });

    const expired = response.status === 404 || response.status === 410;
    return {
      ok: response.ok,
      status: response.status,
      expired,
      error: response.ok ? undefined : `Push service returned HTTP ${response.status}`,
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      expired: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
