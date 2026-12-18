import assert from 'node:assert/strict';
import test from 'node:test';
import {verifyPublicRelease} from '../../scripts/verify-public-release.mjs';

const pages = 'https://mirpanel.com';
const render = 'https://mirpanel-frankfurt.onrender.com';
const sha = '1'.repeat(40);
const asset = '/browser-orders.js?v=replacement-history-1';
const script = 'const currentRelease = true;\n';

function fixture({conclusion = 'success', pagesAsset = asset, pagesScript = script, renderScript = script, renderHealth = 200, expectedScript = script} = {}) {
  return verifyPublicRelease({
    sha, asset, expectedScript,
    request: async (url) => {
      const {origin, pathname} = new URL(url);
      if (origin === 'https://api.github.com') {
        assert.match(pathname, new RegExp(sha + '/check-runs$'));
        return Response.json({check_runs: [{name: 'Cloudflare Pages', app: {slug: 'cloudflare-workers-and-pages'}, status: 'completed', conclusion, head_sha: sha}]});
      }
      assert.ok(origin === pages || origin === render);
      if (pathname === '/healthz') return new Response('', {status: renderHealth});
      if (pathname === '/sifarislerim.html') {
        assert.equal(origin, pages);
        return new Response(`<script src="${pagesAsset}"></script>`, {headers: {'content-type': 'text/html'}});
      }
      assert.equal(pathname, '/browser-orders.js');
      return new Response(origin === pages ? pagesScript : renderScript,
        {headers: {'content-type': 'text/javascript'}});
    },
  });
}

test('checks successful Pages deploy, Render health, HTML version and both actual bundles', async () => {
  assert.equal((await fixture()).asset, asset);
});
test('rejects failed Pages deployment even if live asset happens to match', async () => {
  await assert.rejects(fixture({conclusion: 'failure'}), /Cloudflare Pages.*failure/);
});
test('rejects old HTML and stale script bytes even when the other host is current', async () => {
  await assert.rejects(fixture({pagesAsset: '/browser-orders.js?v=old'}), /mirpanel.com.*version/);
  await assert.rejects(fixture({pagesScript: 'old content'}), /mirpanel.com.*SHA-256/);
  await assert.rejects(fixture({renderScript: 'stale content'}), /onrender.com.*SHA-256/);
  await assert.rejects(fixture({expectedScript: 'newer release'}), /SHA-256/);
});
test('rejects unhealthy Render deployment', async () => {
  await assert.rejects(fixture({renderHealth: 503}), /Render.*503/);
});
