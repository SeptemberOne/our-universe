import assert from 'node:assert/strict';
import test from 'node:test';

const BASE_URL =
  process.env.CF_STAGING_URL?.trim().replace(/\/+$/, '') ||
  'https://our-universe-api-staging.valve-database.workers.dev';

async function apiJson(pathname, options = {}) {
  const res = await fetch(`${BASE_URL}${pathname}`, options);
  const body = await res.json();
  return { status: res.status, headers: res.headers, body };
}

test('Cloudflare staging full E2E: Auth, Rate Limit, Couple, R2 Photos, Letters, Garden, Mahjong', async () => {
  const health = await apiJson('/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.body.runtime, 'cloudflare-workers');

  const suffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  const emailA = `luna_${suffix}@example.com`;
  const emailB = `sol_${suffix}@example.com`;
  const emailC = `outsider_${suffix}@example.com`;
  const password = 'CelestialPassword123!';

  // 1. Register Users A, B, C
  const regA = await apiJson('/api/auth/register', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: emailA, password, displayName: 'Luna', preferredLanguage: 'en' }),
  });
  assert.equal(regA.status, 201);

  const regB = await apiJson('/api/auth/register', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: emailB, password, displayName: 'Sol', preferredLanguage: 'zh-CN' }),
  });
  assert.equal(regB.status, 201);
  const tokenB = regB.body.accessToken;

  const regC = await apiJson('/api/auth/register', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: emailC, password, displayName: 'Outsider' }),
  });
  assert.equal(regC.status, 201);
  const tokenC = regC.body.accessToken;

  // 2. Brute-force rate limit test on dedicated rate-limit email
  const rateEmail = `ratelimit_${suffix}@example.com`;
  for (let i = 0; i < 5; i += 1) {
    const failLogin = await apiJson('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: rateEmail, password: 'WrongPassword!' }),
    });
    assert.equal(failLogin.status, 401);
  }
  const lockedLogin = await apiJson('/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: rateEmail, password: 'WrongPassword!' }),
  });
  assert.equal(lockedLogin.status, 429);

  // 3. Login + Refresh Token Rotation for User A
  const loginA = await apiJson('/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: emailA, password }),
  });
  assert.equal(loginA.status, 200);
  const refreshedA = await apiJson('/api/auth/refresh', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ refreshToken: loginA.body.refreshToken }),
  });
  assert.equal(refreshedA.status, 200);
  const tokenA = refreshedA.body.accessToken;

  // 4. Couple creation + invitation lifecycle + 2-member cap
  const coupleRes = await apiJson('/api/couple', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenA}` },
    body: JSON.stringify({ title: 'Our Universe Staging' }),
  });
  assert.equal(coupleRes.status, 201);

  const inviteRes = await apiJson('/api/couple/invitations', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenA}` },
    body: JSON.stringify({ ttlHours: 24 }),
  });
  assert.equal(inviteRes.status, 201);

  const acceptB = await apiJson('/api/couple/invitations/accept', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenB}` },
    body: JSON.stringify({ token: inviteRes.body.token }),
  });
  assert.equal(acceptB.status, 200);
  assert.equal(acceptB.body.memberSlot, 2);

  // 3rd member blocked
  const invite3 = await apiJson('/api/couple/invitations', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenA}` },
    body: JSON.stringify({ ttlHours: 24 }),
  });
  assert.equal(invite3.status, 409);

  // 5. Private R2 Photo Upload, Linked Download, Tampered/Unauthorized Denial, Delete
  const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
  const uploadRes = await apiJson('/api/photos', {
    method: 'POST',
    headers: { 'content-type': 'image/jpeg', authorization: `Bearer ${tokenA}` },
    body: jpegBytes,
  });
  assert.equal(uploadRes.status, 201);
  const photoId = uploadRes.body.id;

  const listB = await apiJson('/api/photos', { headers: { authorization: `Bearer ${tokenB}` } });
  assert.equal(listB.status, 200);
  assert.equal(listB.body.photos.length, 1);

  const downloadB = await fetch(listB.body.photos[0].signedUrl);
  assert.equal(downloadB.status, 200);
  assert.equal(downloadB.headers.get('cache-control'), 'private, max-age=3600');
  assert.deepEqual(new Uint8Array(await downloadB.arrayBuffer()), jpegBytes);

  // Tampered signature rejected
  const tamperedUrl = `${listB.body.photos[0].signedUrl}tamper`;
  const tamperedRes = await fetch(tamperedUrl);
  assert.equal(tamperedRes.status, 403);

  // Unrelated User C denied
  const denyC = await fetch(`${BASE_URL}/api/photos/${photoId}`, {
    headers: { authorization: `Bearer ${tokenC}` },
  });
  assert.equal(denyC.status, 403);

  // Delete photo & verify 404
  const delA = await apiJson(`/api/photos/${photoId}`, {
    method: 'DELETE',
    headers: { authorization: `Bearer ${tokenA}` },
  });
  assert.equal(delA.status, 200);
  const afterDel = await fetch(`${BASE_URL}/api/photos/${photoId}`, {
    headers: { authorization: `Bearer ${tokenB}` },
  });
  assert.equal(afterDel.status, 404);

  // 6. Love Letters + Translation Cache + Star Reward Idempotency
  const letterRes = await apiJson('/api/letters', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenA}` },
    body: JSON.stringify({
      title: 'Under the Stars',
      body: 'Always yours in every universe.',
      letterType: 'love_letter',
    }),
  });
  assert.equal(letterRes.status, 201);
  const letterId = letterRes.body.letter.id;

  const claimSend1 = await apiJson(`/api/letters/${letterId}/claim-reward`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenA}` },
    body: JSON.stringify({ trigger: 'send' }),
  });
  assert.equal(claimSend1.status, 200);
  assert.equal(claimSend1.body.awarded, true);
  assert.equal(claimSend1.body.starsAwarded, 3);

  const claimSend2 = await apiJson(`/api/letters/${letterId}/claim-reward`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenA}` },
    body: JSON.stringify({ trigger: 'send' }),
  });
  assert.equal(claimSend2.status, 200);
  assert.equal(claimSend2.body.alreadyClaimed, true);

  // Cross-couple letter delete denied
  const crossDelete = await apiJson(`/api/letters/${letterId}`, {
    method: 'DELETE',
    headers: { authorization: `Bearer ${tokenC}` },
  });
  assert.equal(crossDelete.status, 400); // User C has no couple

  // 7. Dream Garden: Game Reward + Purchase + Placements
  const completionId = `mahjong_${suffix}`;
  const gameClaim1 = await apiJson('/api/garden/rewards/claim', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenB}` },
    body: JSON.stringify({ gameType: 'mahjong', completionId }),
  });
  assert.equal(gameClaim1.status, 200);
  assert.equal(gameClaim1.body.awarded, true);
  assert.equal(gameClaim1.body.starBalance, 8); // 3 from letter + 5 from mahjong

  const gameClaimDup = await apiJson('/api/garden/rewards/claim', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenB}` },
    body: JSON.stringify({ gameType: 'mahjong', completionId }),
  });
  assert.equal(gameClaimDup.status, 200);
  assert.equal(gameClaimDup.body.alreadyClaimedToday, true);

  const purchase = await apiJson('/api/garden/purchase', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenA}` },
    body: JSON.stringify({ decorationId: 'small_flower' }),
  });
  assert.equal(purchase.status, 200);
  assert.equal(purchase.body.starBalance, 6);

  const savePlace = await apiJson('/api/garden/placements', {
    method: 'PUT',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenB}` },
    body: JSON.stringify({ placements: [{ decorationId: 'small_flower', gridCol: 2, gridRow: 2 }] }),
  });
  assert.equal(savePlace.status, 200);
  assert.equal(savePlace.body.count, 1);

  // 8. Mahjong Stats, Tutorial, & Shared Couple Leaderboard
  const tutRes = await apiJson('/api/mahjong/tutorial', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenA}` },
    body: JSON.stringify({ completed: true }),
  });
  assert.equal(tutRes.status, 200);

  const statsRes = await apiJson('/api/mahjong/stats', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenA}` },
    body: JSON.stringify({
      completed: true,
      beatSpirit: true,
      timeSeconds: 185,
      score: 2450,
      difficulty: 'clever',
      botScore: 1900,
      botCompleted: false,
    }),
  });
  assert.equal(statsRes.status, 200);
  assert.equal(statsRes.body.highestScore, 2450);

  const lbSubmit = await apiJson('/api/mahjong/leaderboard', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenA}` },
    body: JSON.stringify({
      roundCompletionId: completionId,
      playerName: 'Luna',
      score: 2450,
      difficulty: 'clever',
      timeSeconds: 185,
    }),
  });
  assert.equal(lbSubmit.status, 200);
  assert.equal(lbSubmit.body.qualified, true);
  assert.equal(lbSubmit.body.rank, 1);

  // Partner B sees Luna's leaderboard score
  const lbB = await apiJson('/api/mahjong/leaderboard', {
    headers: { authorization: `Bearer ${tokenB}` },
  });
  assert.equal(lbB.status, 200);
  assert.equal(lbB.body.entries.length, 1);
  assert.equal(lbB.body.entries[0].player_name, 'Luna');

  // 9. Logout & Session Revocation
  const logoutA = await apiJson('/api/auth/logout', {
    method: 'POST',
    headers: { authorization: `Bearer ${tokenA}` },
  });
  assert.equal(logoutA.status, 200);
  const meAfterLogout = await apiJson('/api/auth/me', {
    headers: { authorization: `Bearer ${tokenA}` },
  });
  assert.equal(meAfterLogout.status, 401);
});
