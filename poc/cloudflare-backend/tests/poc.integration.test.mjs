import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const POC_DIR = path.resolve(__dirname, '..');
const PERSIST_DIR = path.join('.wrangler', 'poc-test-state');
const PORT = 8791;
const REMOTE_BASE_URL = process.env.POC_BASE_URL?.trim() || '';
const BASE_URL = REMOTE_BASE_URL || `http://127.0.0.1:${PORT}`;

async function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForHealth(timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${BASE_URL}/api/health`);
      if (res.ok) {
        return;
      }
    } catch {
      // Server still starting.
    }
    await sleep(250);
  }
  throw new Error('Timed out waiting for wrangler dev /api/health');
}

function startWranglerDev() {
  const proc = spawn(
    'npx.cmd',
    [
      'wrangler',
      'dev',
      '--local',
      '--port',
      String(PORT),
      '--persist-to',
      PERSIST_DIR,
      '--show-interactive-dev-session=false',
    ],
    {
      cwd: POC_DIR,
      shell: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    },
  );
  return proc;
}

async function stopWranglerDev(proc) {
  if (!proc || proc.killed) {
    return;
  }
  if (process.platform === 'win32' && proc.pid) {
    spawn('taskkill', ['/pid', String(proc.pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    proc.kill('SIGTERM');
  }
  await sleep(600);
}

async function apiJson(pathname, options = {}) {
  const res = await fetch(`${BASE_URL}${pathname}`, options);
  const body = await res.json();
  return { status: res.status, headers: res.headers, body };
}

test('Cloudflare D1 + R2 + Workers isolated PoC: all 12 two-user security & persistence flows', async () => {
  let server = null;
  if (!REMOTE_BASE_URL) {
    // Apply schema to fresh test persistence directory
    await new Promise((resolve, reject) => {
      const migrate = spawn(
        'npx.cmd',
        [
          'wrangler',
          'd1',
          'execute',
          'our-universe-poc-db',
          '--local',
          '--persist-to',
          PERSIST_DIR,
          '--file',
          'migrations/0001_poc_schema.sql',
        ],
        { cwd: POC_DIR, shell: true, stdio: ['pipe', 'pipe', 'pipe'] },
      );
      migrate.on('exit', (code) => {
        if (code === 0) resolve();
        else reject(new Error(`D1 migration failed with code ${code}`));
      });
    });

    server = startWranglerDev();
  }
  try {
    await waitForHealth();

    // Benchmark PBKDF2 CPU/wall time inside Worker
    const bench = await apiJson('/api/benchmark/pbkdf2');
    assert.equal(bench.status, 200);
    console.log('Measured PBKDF2 timings (ms):', JSON.stringify(bench.body.pbkdf2WallMs));

    const suffix = Date.now();
    const userAEmail = `luna_${suffix}@example.com`;
    const userBEmail = `sol_${suffix}@example.com`;
    const userCEmail = `outsider_${suffix}@example.com`;
    const password = 'CelestialPassword123!';

    // 1. Registration and login
    const regA = await apiJson('/api/auth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: userAEmail, password, displayName: 'Luna' }),
    });
    assert.equal(regA.status, 201);
    assert.ok(regA.body.accessToken);
    assert.ok(regA.body.refreshToken);

    const loginA = await apiJson('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: userAEmail, password }),
    });
    assert.equal(loginA.status, 200);
    const tokenA = loginA.body.accessToken;
    const refreshA = loginA.body.refreshToken;

    const regB = await apiJson('/api/auth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: userBEmail, password, displayName: 'Sol' }),
    });
    assert.equal(regB.status, 201);
    const tokenB = regB.body.accessToken;

    const regC = await apiJson('/api/auth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: userCEmail, password, displayName: 'Outsider' }),
    });
    assert.equal(regC.status, 201);
    const tokenC = regC.body.accessToken;

    // 2. Session persistence & refresh
    const meA = await apiJson('/api/auth/me', {
      headers: { authorization: `Bearer ${tokenA}` },
    });
    assert.equal(meA.status, 200);
    assert.equal(meA.body.user.displayName, 'Luna');

    const refreshedA = await apiJson('/api/auth/refresh', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ refreshToken: refreshA }),
    });
    assert.equal(refreshedA.status, 200);
    const activeTokenA = refreshedA.body.accessToken;

    // 3. Couple creation
    const coupleRes = await apiJson('/api/couple', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${activeTokenA}`,
      },
      body: JSON.stringify({ title: 'Two Hearts' }),
    });
    assert.equal(coupleRes.status, 201);
    const coupleId = coupleRes.body.coupleId;

    // 4. Invitation generation (and self-invite prevention)
    const inviteRes = await apiJson('/api/couple/invitations', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${activeTokenA}`,
      },
      body: JSON.stringify({ ttlHours: 24 }),
    });
    assert.equal(inviteRes.status, 201);
    const inviteToken = inviteRes.body.token;
    assert.ok(inviteToken.startsWith('ou_'));

    const selfAccept = await apiJson('/api/couple/invitations/accept', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${activeTokenA}`,
      },
      body: JSON.stringify({ token: inviteToken }),
    });
    assert.equal(selfAccept.status, 409);

    // 6a. Expired invitation test (using negative TTL on a separate invite)
    const expiredInvite = await apiJson('/api/couple/invitations', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${activeTokenA}`,
      },
      body: JSON.stringify({ ttlHours: -1 }),
    });
    assert.equal(expiredInvite.status, 201);
    const expiredAccept = await apiJson('/api/couple/invitations/accept', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${tokenB}`,
      },
      body: JSON.stringify({ token: expiredInvite.body.token }),
    });
    assert.equal(expiredAccept.status, 410);

    // 6b. Revoked invitation test
    const revocableInvite = await apiJson('/api/couple/invitations', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${activeTokenA}`,
      },
      body: JSON.stringify({ ttlHours: 24 }),
    });
    assert.equal(revocableInvite.status, 201);
    const revokeRes = await apiJson('/api/couple/invitations/revoke', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${activeTokenA}`,
      },
      body: JSON.stringify({ invitationId: revocableInvite.body.invitationId }),
    });
    assert.equal(revokeRes.status, 200);
    const revokedAccept = await apiJson('/api/couple/invitations/accept', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${tokenB}`,
      },
      body: JSON.stringify({ token: revocableInvite.body.token }),
    });
    assert.equal(revokedAccept.status, 409);

    // 5. Invitation redemption by User B
    const acceptB = await apiJson('/api/couple/invitations/accept', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${tokenB}`,
      },
      body: JSON.stringify({ token: inviteToken }),
    });
    assert.equal(acceptB.status, 200);
    assert.equal(acceptB.body.coupleId, coupleId);
    assert.equal(acceptB.body.memberSlot, 2);

    // Duplicate redemption rejected
    const duplicateAccept = await apiJson('/api/couple/invitations/accept', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${tokenC}`,
      },
      body: JSON.stringify({ token: inviteToken }),
    });
    assert.equal(duplicateAccept.status, 409);

    // 7. Attempted third-member registration (new invite attempt blocked at 2 members)
    const thirdInviteAttempt = await apiJson('/api/couple/invitations', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${activeTokenA}`,
      },
      body: JSON.stringify({ ttlHours: 24 }),
    });
    assert.equal(thirdInviteAttempt.status, 409);

    // 8. Private photograph upload by User A
    const sampleJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
    const uploadRes = await apiJson('/api/photos', {
      method: 'POST',
      headers: {
        'content-type': 'image/jpeg',
        authorization: `Bearer ${activeTokenA}`,
      },
      body: sampleJpeg,
    });
    assert.equal(uploadRes.status, 201);
    const photoId = uploadRes.body.id;

    // 9. Photograph retrieval by linked account (User B)
    const listB = await apiJson('/api/photos', {
      headers: { authorization: `Bearer ${tokenB}` },
    });
    assert.equal(listB.status, 200);
    assert.equal(listB.body.photos.length, 1);
    const signedUrl = listB.body.photos[0].signedUrl;

    const downloadB = await fetch(signedUrl);
    assert.equal(downloadB.status, 200);
    assert.equal(downloadB.headers.get('cache-control'), 'private, max-age=3600');
    const downloadedBytes = new Uint8Array(await downloadB.arrayBuffer());
    assert.deepEqual(downloadedBytes, sampleJpeg);

    // 10. Photograph access denial for unrelated account (User C)
    const downloadC = await fetch(`${BASE_URL}/api/photos/${photoId}`, {
      headers: { authorization: `Bearer ${tokenC}` },
    });
    assert.equal(downloadC.status, 403);

    const listC = await apiJson('/api/photos', {
      headers: { authorization: `Bearer ${tokenC}` },
    });
    assert.equal(listC.status, 200);
    assert.equal(listC.body.photos.length, 0);

    // 11. Session revocation
    const logoutA = await apiJson('/api/auth/logout', {
      method: 'POST',
      headers: { authorization: `Bearer ${activeTokenA}` },
    });
    assert.equal(logoutA.status, 200);

    const meAfterLogout = await apiJson('/api/auth/me', {
      headers: { authorization: `Bearer ${activeTokenA}` },
    });
    assert.equal(meAfterLogout.status, 401);

    // 12. Database & R2 persistence after restarting local development environment (or fresh edge session)
    if (!REMOTE_BASE_URL && server) {
      await stopWranglerDev(server);
      server = startWranglerDev();
      await waitForHealth();
    }

    const reloginB = await apiJson('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: userBEmail, password }),
    });
    assert.equal(reloginB.status, 200);

    const coupleAfterRestart = await apiJson('/api/couple', {
      headers: { authorization: `Bearer ${reloginB.body.accessToken}` },
    });
    assert.equal(coupleAfterRestart.status, 200);
    assert.equal(coupleAfterRestart.body.members.length, 2);

    const photosAfterRestart = await apiJson('/api/photos', {
      headers: { authorization: `Bearer ${reloginB.body.accessToken}` },
    });
    assert.equal(photosAfterRestart.status, 200);
    assert.equal(photosAfterRestart.body.photos.length, 1);

    const downloadAfterRestart = await fetch(photosAfterRestart.body.photos[0].signedUrl);
    assert.equal(downloadAfterRestart.status, 200);
    assert.deepEqual(new Uint8Array(await downloadAfterRestart.arrayBuffer()), sampleJpeg);
  } finally {
    await stopWranglerDev(server);
  }
});
