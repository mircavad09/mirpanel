import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';

const ordersPath = '/sifarislerim.html';
const targets = ['https://mirpanel.com', 'https://mirpanel-frankfurt.onrender.com'];
const hash = (script) => createHash('sha256').update(script.replace(/\r\n/g, '\n')).digest('hex');

function ordersAsset(html) {
  const matches = [...html.matchAll(/<script\b[^>]*\bsrc=["'](\/browser-orders\.js\?v=[\w.-]+)["']/gi)];
  return matches.length === 1 ? matches[0][1] : null;
}

export async function verifyPublicRelease({sha, asset, expectedScript, request = fetch, githubToken}) {
  if (!/^[a-f0-9]{40}$/.test(sha)) throw new Error('Expected a full Git commit SHA');
  if (!asset) throw new Error('Expected one versioned browser-orders.js in the release HTML');
  const headers = {accept: 'application/vnd.github+json'};
  if (githubToken) headers.authorization = `Bearer ${githubToken}`;
  const get = async (url, label, options = {}) => {
    const response = await request(url, {...options, signal: AbortSignal.timeout(15000)});
    if (!response.ok) throw new Error(`${label}: HTTP ${response.status}`);
    return response;
  };
  const checkUrl = `https://api.github.com/repos/mircavad09/mirpanel/commits/${sha}/check-runs?check_name=Cloudflare%20Pages&filter=latest`;
  const [checkResponse] = await Promise.all([
    get(checkUrl, 'Cloudflare Pages check', {headers}),
    get(targets[1] + '/healthz', 'Render health'),
  ]);
  const {check_runs: runs} = await checkResponse.json();
  const check = runs?.find((run) => run.name === 'Cloudflare Pages' && run.app?.slug === 'cloudflare-workers-and-pages' && run.head_sha === sha);
  if (check?.status !== 'completed' || check.conclusion !== 'success') {
    throw new Error(`Cloudflare Pages check: ${check?.conclusion || check?.status || 'missing'} for ${sha}`);
  }
  const html = await get(targets[0] + ordersPath, targets[0] + ordersPath);
  if (ordersAsset(await html.text()) !== asset) throw new Error(`${targets[0]}: Sifarişlərim asset version does not match ${asset}`);
  const sha256 = hash(expectedScript);
  await Promise.all(targets.map(async (origin) => {
    // Test the normal public URL and its normal cache key, not a cache-bypassing probe.
    const js = await get(origin + asset, origin + asset);
    if (!/\b(?:java|ecma)script\b/i.test(js.headers.get('content-type') || '')) {
      throw new Error(`${origin}: browser-orders.js did not return JavaScript`);
    }
    if (hash(await js.text()) !== sha256) throw new Error(`${origin}: browser-orders.js SHA-256 does not match the release`);
  }));
  return {sha, asset, sha256, hosts: targets, pagesDeployment: check.details_url};
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const root = new URL('../', import.meta.url);
    const git = (...args) => execFileSync('git', args, {cwd: root, encoding: 'utf8'});
    const sha = git('rev-parse', 'HEAD').trim();
    const html = git('show', `${sha}:sifarislerim.html`);
    const expectedScript = git('show', `${sha}:browser-orders.js`);
    console.log(JSON.stringify(await verifyPublicRelease({sha, asset: ordersAsset(html), expectedScript, githubToken: process.env.GH_TOKEN}), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
