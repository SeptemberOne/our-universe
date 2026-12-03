import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');

test('PWA manifest.json, icons, +html.tsx, and safe service worker are valid', () => {
  const manifestPath = path.join(REPO_ROOT, 'public', 'manifest.json');
  assert.ok(fs.existsSync(manifestPath));
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  assert.equal(manifest.name, 'Our Universe');
  assert.equal(manifest.short_name, 'Our Universe');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.theme_color, '#070B1A');
  assert.equal(manifest.background_color, '#070B1A');
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 2);

  for (const icon of manifest.icons) {
    const iconFile = path.join(REPO_ROOT, 'public', icon.src.replace(/^\/+/, ''));
    assert.ok(fs.existsSync(iconFile), `Missing icon file ${icon.src}`);
  }

  assert.ok(fs.existsSync(path.join(REPO_ROOT, 'public', 'icons', 'apple-touch-icon.png')));

  const htmlTsx = fs.readFileSync(path.join(REPO_ROOT, 'src', 'app', '+html.tsx'), 'utf8');
  assert.match(htmlTsx, /apple-mobile-web-app-capable/);
  assert.match(htmlTsx, /apple-touch-icon/);
  assert.match(htmlTsx, /viewport-fit=cover/);
  assert.match(htmlTsx, /\/manifest\.json/);

  const swJs = fs.readFileSync(path.join(REPO_ROOT, 'public', 'sw.js'), 'utf8');
  assert.match(swJs, /url\.origin !== self\.location\.origin/);
  assert.match(swJs, /url\.pathname\.startsWith\('\/api\/'\)/);
  assert.match(swJs, /authorization/);
});
