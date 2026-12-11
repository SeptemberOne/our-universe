import { handleAuthRoutes } from './handlers/auth.js';
import { handleCoupleRoutes } from './handlers/couple.js';
import { handleGardenRoutes } from './handlers/garden.js';
import { handleLetterRoutes } from './handlers/letters.js';
import { handleLittleLoveRoutes } from './handlers/littleLove.js';
import { handleMahjongRoutes } from './handlers/mahjong.js';
import { handlePhotoRoutes } from './handlers/photos.js';
import {
  authenticateRequest,
  buildCorsHeaders,
  errorResponse,
  jsonResponse,
} from './http.js';
import type { Env } from './types.js';

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method.toUpperCase();

    if (method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: buildCorsHeaders(request, env),
      });
    }

    if (method === 'GET' && path === '/api/health') {
      return jsonResponse(request, env, {
        ok: true,
        service: 'our-universe-api',
        runtime: 'cloudflare-workers',
      });
    }

    try {
      const authResponse = await handleAuthRoutes(request, env, path);
      if (authResponse) {
        return authResponse;
      }

      const photoResponse = await handlePhotoRoutes(request, env, path);
      if (photoResponse) {
        return photoResponse;
      }

      const auth = await authenticateRequest(request, env);
      if (!auth) {
        return errorResponse(request, env, 'UNAUTHORIZED', 'Authentication required.', 401);
      }

      const coupleResponse = await handleCoupleRoutes(request, env, path, auth);
      if (coupleResponse) {
        return coupleResponse;
      }

      const letterResponse = await handleLetterRoutes(request, env, path, auth);
      if (letterResponse) {
        return letterResponse;
      }

      const gardenResponse = await handleGardenRoutes(request, env, path, auth);
      if (gardenResponse) {
        return gardenResponse;
      }

      const mahjongResponse = await handleMahjongRoutes(request, env, path, auth);
      if (mahjongResponse) {
        return mahjongResponse;
      }

      const littleLoveResponse = await handleLittleLoveRoutes(request, env, path, auth);
      if (littleLoveResponse) {
        return littleLoveResponse;
      }

      return errorResponse(request, env, 'NOT_FOUND', 'Route not found.', 404);
    } catch (error) {
      console.error('Unhandled Worker error:', error instanceof Error ? error.message : String(error));
      return errorResponse(request, env, 'INTERNAL_ERROR', 'An unexpected error occurred.', 500);
    }
  },
};
