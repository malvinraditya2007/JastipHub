import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import sharp from 'sharp';
import { createServer as createViteServer } from 'vite';
import { createApp } from '../jastiphub-backend/src/app.js';
import { configuration } from '../jastiphub-backend/src/config.js';
import { errorHandler, missing } from '../jastiphub-backend/src/errors.js';
import { allowedAppOrigins } from '../jastiphub-backend/src/security.js';
import { testDatabase } from './helpers/database.js';

const databaseEnv = { DB_HOST: 'test.invalid', DB_USER: 'test', DB_NAME: 'test' };

test('server configuration preserves origin and cookie security', () => {
  const config = configuration(databaseEnv);
  assert.equal(config.port, 3001);
  assert.equal(config.origin, 'http://127.0.0.1:5173');
  assert.deepEqual([...allowedAppOrigins(config)], [config.origin, 'http://localhost:5173']);
  assert.equal(allowedAppOrigins(config).has('http://127.0.0.1:3001'), false);
  assert.throws(() => configuration({ ...databaseEnv, PORT: 'invalid' }), /PORT/);
  assert.throws(() => configuration({ ...databaseEnv, COOKIE_SAME_SITE: 'none' }), /HTTPS/);
  assert.throws(() => configuration({ ...databaseEnv, NODE_ENV: 'production' }), /HTTPS/);
  const production = configuration({
    ...databaseEnv,
    NODE_ENV: 'production',
    APP_ORIGIN: 'https://app.example.com',
    COOKIE_SAME_SITE: 'none',
  });
  assert.deepEqual([...allowedAppOrigins(production)], ['https://app.example.com']);
});

test(
  'separate Vite and Express servers: authentication, CSRF, and uploads',
  { timeout: 60000 },
  async (t) => {
    const fixture = await testDatabase();
    const uploadDir = await mkdtemp(join(tmpdir(), 'jastiphub-server-split-'));
    const backend = createServer();
    let vite;
    const previousApiUrl = process.env.VITE_API_BASE_URL;
    t.after(async () => {
      if (previousApiUrl === undefined) delete process.env.VITE_API_BASE_URL;
      else process.env.VITE_API_BASE_URL = previousApiUrl;
      await vite?.close();
      backend.closeAllConnections();
      await new Promise((resolve) => backend.close(resolve));
      assert.equal(dirname(resolve(uploadDir)), resolve(tmpdir()));
      assert.ok(basename(uploadDir).startsWith('jastiphub-server-split-'));
      await rm(uploadDir, { recursive: true, force: true });
    });
    backend.listen(0, '127.0.0.1');
    await once(backend, 'listening');
    const backendOrigin = 'http://127.0.0.1:' + backend.address().port;
    const apiUrl = backendOrigin + '/api/v1';
    process.env.VITE_API_BASE_URL = apiUrl + '/';
    vite = await createViteServer({
      configFile: resolve('jastiphub-frontend/vite.config.js'),
      mode: 'test',
      server: { port: 0, strictPort: false, open: false },
    });
    await vite.listen();
    const frontendOrigin = 'http://127.0.0.1:' + vite.httpServer.address().port;
    const config = {
      ...configuration(databaseEnv),
      origin: frontendOrigin,
      uploadDir,
    };
    const app = await createApp(fixture.database, config);
    app.use((req, res, next) => next(missing()));
    app.use(errorHandler);
    backend.on('request', app);
    const browserHeaders = { Origin: frontendOrigin, 'X-Requested-With': 'JastipHub' };
    const nativeFetch = globalThis.fetch;
    const api = await vite.ssrLoadModule('/src/services/api.js');
    let cookie = '';
    let lastSetCookies = [];
    const previousWindow = globalThis.window;
    globalThis.window = new EventTarget();
    t.after(() => {
      globalThis.fetch = nativeFetch;
      if (previousWindow === undefined) delete globalThis.window;
      else globalThis.window = previousWindow;
    });
    // Node memerlukan cookie jar eksplisit. Pemeriksaan header CORS dilakukan terpisah.
    globalThis.fetch = async (url, options) => {
      assert.ok(url.startsWith(apiUrl + '/'));
      assert.equal(options.credentials, 'include');
      assert.equal(options.headers['X-Requested-With'], 'JastipHub');
      const response = await nativeFetch(url, {
        ...options,
        headers: {
          ...options.headers,
          Origin: frontendOrigin,
          ...(cookie ? { Cookie: cookie } : {}),
        },
      });
      assert.equal(response.headers.get('access-control-allow-origin'), frontendOrigin);
      assert.equal(response.headers.get('access-control-allow-credentials'), 'true');
      lastSetCookies = response.headers.getSetCookie();
      for (const value of lastSetCookies) {
        cookie = /Expires=Thu, 01 Jan 1970/i.test(value) ? '' : value.split(';')[0];
      }
      return response;
    };

    await t.test('Vite serves the frontend and React routes independently', async () => {
      assert.notEqual(frontendOrigin, backendOrigin);
      const response = await nativeFetch(frontendOrigin + '/login');
      assert.equal(response.status, 200);
      assert.match(await response.text(), /\/src\/main\.jsx/);
      assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
      const root = await nativeFetch(backendOrigin + '/');
      assert.equal(root.status, 404);
      assert.equal((await root.json()).error.code, 'NOT_FOUND');
    });
    await t.test(
      'frontend API uses VITE_API_BASE_URL and health response is unchanged',
      async () => {
        assert.deepEqual(await api.request('/health'), { status: 'ok', database: 'mysql' });
        assert.deepEqual(await api.request('/auth/session'), { user: null, csrfToken: null });
      },
    );
    await t.test('trip listing preserves its data and pagination response', async () => {
      assert.deepEqual(await api.request('/trips', { full: true }), {
        data: [],
        meta: { page: 1, pageSize: 12, total: 0, pages: 0 },
      });
      assert.ok((await api.request('/destinations')).length > 0);
    });
    await t.test('CORS preflight permits credentials and CSRF headers', async () => {
      const response = await nativeFetch(apiUrl + '/auth/login', {
        method: 'OPTIONS',
        headers: {
          Origin: frontendOrigin,
          'Access-Control-Request-Method': 'POST',
          'Access-Control-Request-Headers': 'content-type,x-requested-with,x-csrf-token',
        },
      });
      assert.equal(response.status, 204);
      assert.equal(response.headers.get('access-control-allow-origin'), frontendOrigin);
      assert.equal(response.headers.get('access-control-allow-credentials'), 'true');
      assert.match(response.headers.get('access-control-allow-headers'), /X-CSRF-Token/i);
      assert.match(response.headers.get('access-control-allow-headers'), /X-Requested-With/i);
    });
    await t.test('untrusted origins and anonymous uploads are rejected', async () => {
      const blocked = await nativeFetch(apiUrl + '/health', {
        headers: { Origin: 'https://untrusted.invalid' },
      });
      assert.equal(blocked.status, 403);
      assert.equal((await blocked.json()).error.code, 'INVALID_ORIGIN');
      const upload = await nativeFetch(apiUrl + '/uploads', {
        method: 'POST',
        headers: browserHeaders,
      });
      assert.equal(upload.status, 401);
      assert.equal((await upload.json()).error.code, 'UNAUTHENTICATED');
    });
    await t.test('login validates credentials and creates an HttpOnly session cookie', async () => {
      await assert.rejects(
        api.request('/auth/login', {
          method: 'POST',
          body: { handle: fixture.user.handle, password: 'incorrect' },
        }),
        (error) => error.status === 401 && error.code === 'INVALID_CREDENTIALS',
      );
      const result = await api.request('/auth/login', {
        method: 'POST',
        body: { handle: fixture.user.handle, password: fixture.password },
      });
      assert.equal(result.user.id, fixture.user.id);
      assert.equal(result.user.phone, fixture.user.phone);
      assert.equal('sessionToken' in result, false);
      assert.match(result.csrfToken, /^[a-f0-9]{64}$/);
      assert.match(cookie, /^jh_session=[a-f0-9]{64}$/);
      assert.match(lastSetCookies[0], /HttpOnly/i);
      assert.match(lastSetCookies[0], /SameSite=Lax/i);
      assert.equal(fixture.sessions.size, 1);
      api.setCsrfToken(result.csrfToken);
    });
    await t.test('session and protected profile remain available on later requests', async () => {
      const session = await api.request('/auth/session');
      assert.equal(session.user.id, fixture.user.id);
      assert.match(session.csrfToken, /^[a-f0-9]{64}$/);
      assert.equal((await api.request('/me')).id, fixture.user.id);
      assert.deepEqual(await api.request('/me/saved-trips'), []);
    });
    await t.test('missing or incorrect CSRF tokens cannot log out', async () => {
      for (const csrf of [null, 'incorrect']) {
        api.setCsrfToken(csrf);
        await assert.rejects(
          api.request('/auth/logout', { method: 'POST' }),
          (error) => error.status === 403 && error.code === 'CSRF_EXPIRED',
        );
        assert.equal(fixture.sessions.size, 1);
      }
      api.setCsrfToken((await api.request('/auth/session')).csrfToken);
    });
    await t.test('write requests also require the trusted origin and request header', async () => {
      const session = await api.request('/auth/session');
      for (const headers of [
        { Cookie: cookie, 'X-CSRF-Token': session.csrfToken },
        {
          ...browserHeaders,
          Cookie: cookie,
          'X-CSRF-Token': session.csrfToken,
          'X-Requested-With': '',
        },
      ]) {
        const response = await nativeFetch(apiUrl + '/auth/logout', { method: 'POST', headers });
        assert.equal(response.status, 403);
        assert.equal((await response.json()).error.code, 'INVALID_ORIGIN');
      }
    });
    await t.test('multipart upload writes a WebP and the backend serves its URL', async () => {
      const bytes = await sharp({
        create: { width: 4, height: 4, channels: 3, background: '#066a61' },
      })
        .png()
        .toBuffer();
      const form = new FormData();
      form.append('purpose', 'avatar');
      form.append('file', new Blob([bytes], { type: 'image/png' }), 'avatar.png');
      const uploaded = await api.request('/uploads', { method: 'POST', body: form });
      assert.equal(uploaded.purpose, 'avatar');
      assert.match(uploaded.url, /^\/uploads\/[a-f0-9-]+\.webp$/);
      assert.equal(fixture.media.length, 1);
      const image = await nativeFetch(api.mediaUrl(uploaded.url));
      assert.equal(image.status, 200);
      assert.match(image.headers.get('content-type'), /image\/webp/);
      assert.equal(image.headers.get('cross-origin-resource-policy'), 'cross-origin');
      assert.equal((await sharp(Buffer.from(await image.arrayBuffer())).metadata()).format, 'webp');
      for (const unchanged of [
        '/art/logo.svg',
        'https://res.cloudinary.com/demo/image/upload/test.webp',
        'blob:test',
        'data:image/png;base64,AAAA',
      ]) {
        assert.equal(api.mediaUrl(unchanged), unchanged);
      }
    });
    await t.test('invalid uploads are still rejected', async () => {
      const form = new FormData();
      form.append('purpose', 'avatar');
      form.append('file', new Blob(['invalid'], { type: 'text/plain' }), 'invalid.txt');
      await assert.rejects(
        api.request('/uploads', { method: 'POST', body: form }),
        (error) => error.status === 422 && error.code === 'INVALID_IMAGE',
      );
      assert.equal(fixture.media.length, 1);
    });
    await t.test('logout clears the cookie and invalidates the session', async () => {
      const oldCookie = cookie;
      assert.deepEqual(await api.request('/auth/logout', { method: 'POST' }), { loggedOut: true });
      assert.equal(cookie, '');
      assert.equal(fixture.sessions.size, 0);
      api.setCsrfToken(null);
      assert.deepEqual(await api.request('/auth/session'), { user: null, csrfToken: null });
      const response = await nativeFetch(apiUrl + '/me', {
        headers: { ...browserHeaders, Cookie: oldCookie },
      });
      assert.equal(response.status, 401);
      assert.equal((await response.json()).error.code, 'UNAUTHENTICATED');
    });
    await t.test(
      'production cross-site cookies retain Secure, HttpOnly, and SameSite=None',
      async () => {
        const production = await createApp(fixture.database, {
          ...config,
          production: true,
          origin: 'https://app.example.com',
          cookieSameSite: 'none',
        });
        production.use(errorHandler);
        const server = production.listen(0, '127.0.0.1');
        await once(server, 'listening');
        try {
          const response = await nativeFetch(
            'http://127.0.0.1:' + server.address().port + '/api/v1/auth/login',
            {
              method: 'POST',
              headers: {
                Origin: 'https://app.example.com',
                'X-Requested-With': 'JastipHub',
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({ handle: fixture.user.handle, password: fixture.password }),
            },
          );
          assert.equal(response.status, 200);
          assert.match(response.headers.get('set-cookie'), /Secure/i);
          assert.match(response.headers.get('set-cookie'), /HttpOnly/i);
          assert.match(response.headers.get('set-cookie'), /SameSite=None/i);
          await response.json();
        } finally {
          server.closeAllConnections();
          await new Promise((resolve) => server.close(resolve));
        }
      },
    );
  },
);
