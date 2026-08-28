// IgoeScan — server-side fetch + check endpoint
// Replaces the free public CORS proxies the browser scanner depends on.
//
//   /api/scan?url=example.com                  -> { html, robots, llms, ... }
//   /api/scan?url=example.com&mode=checks      -> { score, grade, pillars, checks[] }
//
// Runs on Netlify Functions (Node 18+, global fetch).

const UA = 'Mozilla/5.0 (compatible; IgoeScan/1.0; +https://igoescan.com)';
const FETCH_TIMEOUT = 12000;
const MAX_BYTES = 3_000_000;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Cache-Control': 'public, max-age=300',
  'Content-Type': 'application/json; charset=utf-8',
};

/* ---------- helpers ---------- */

function normalizeUrl(raw) {
  if (!raw) return null;
  let s = String(raw).trim();
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
  let u;
  try { u = new URL(s); } catch { return null; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  const h = u.hostname.toLowerCase();
  // SSRF guard — no internal targets
  if (
    h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.internal') ||
    h === '0.0.0.0' || h === '::1' || h === '[::1]' ||
    /^127\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h) ||
    /^169\.254\./.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h)
  ) return null;
  if (!h.includes('.')) return null;
  return u;
}

async function grab(url, timeout = FETCH_TIMEOUT) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeout);
  try {
    const res = await fetch(url, {
      redirect: 'follow',
      signal: ctl.signal,
      headers: { 'User-Agent': UA, 'Accept': '*/*', 'Accept-Language': 'en-US,en;q=0.9' },
    });
    const buf = await res.arrayBuffer();
    const body = new TextDecoder('utf-8', { fatal: false })
      .decode(buf.byteLength > MAX_BYTES ? buf.slice(0, MAX_BYTES) : buf);
    return {
      ok: res.ok,
      status: res.status,
      finalUrl: res.url || url,
      contentType: res.headers.get('content-type') || '',
      bytes: buf.byteLength,
      truncated: buf.byteLength > MAX_BYTES,
      body,
    };
  } catch (e) {
    return { ok: false, status: 0, finalUrl: url, error: e.name === 'AbortError' ? 'timeout' : String(e.message || e), body: '' };
  } finally {
    clearTimeout(t);
  }
}

/* ---------- checks ---------- */

const AI_BOTS = [
  ['GPTBot', 'ChatGPT / OpenAI'],
  ['ClaudeBot', 'Anthropic / Claude'],
  ['PerplexityBot', 'Perplexity AI'],
  ['Google-Extended', 'Google AI Overviews'],
  ['OAI-SearchBot', 'OpenAI Search'],
  ['CCBot', 'Common Crawl'],
  ['Applebot-Extended', 'Apple Intelligence'],
  ['Bytespider', 'ByteDance / TikTok AI'],
];

// Parse robots.txt into { agent: {allow:[], disallow:[]} }
function parseRobots(txt) {
  const groups = {};
  let agents = [];
  let expectingAgents = true;
  for (const raw of String(txt).split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, '').trim();
    if (!line) continue;
    const m = line.match(/^([A-Za-z-]+)\s*:\s*(.*)$/);
    if (!m) continue;
    const field = m[1].toLowerCase();
    const value = m[2].trim();
    if (field === 'user-agent') {
      if (!expectingAgents) { agents = []; expectingAgents = true; }
      const key = value.toLowerCase();
      groups[key] = groups[key] || { allow: [], disallow: [] };
      agents.push(key);
    } else if (field === 'allow' || field === 'disallow') {
      expectingAgents = false;
      for (const k of agents) groups[k][field].push(value);
    }
  }
  return groups;
}

// Does this robots.txt block `bot` from the site root?
function botStatus(groups, bot) {
  const key = bot.toLowerCase();
  const g = groups[key] || groups['*'];
  const explicit = !!groups[key];
  if (!g) return { blocked: false, explicit: false, note: 'no matching rule — crawling permitted by default' };
  const blocksRoot = g.disallow.some(p => p === '/' );
  const allowsRoot = g.allow.some(p => p === '/' );
  if (blocksRoot && !allowsRoot) {
    return { blocked: true, explicit,
      note: explicit ? `explicitly disallowed` : `blocked by the wildcard (User-agent: *) rule` };
  }
  return { blocked: false, explicit,
    note: explicit ? 'explicitly permitted' : 'permitted via the wildcard rule' };
}

function jsonLdTypes(html) {
  const types = new Set();
  let blocks = 0;
  const re = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html))) {
    blocks++;
    for (const t of m[1].matchAll(/"@type"\s*:\s*"([A-Za-z]+)"/g)) types.add(t[1]);
  }
  return { blocks, types: [...types].sort() };
}

function runChecks({ html, robots, llms, robotsStatus, llmsStatus, pageStatus }) {
  const checks = [];
  const add = (pillar, id, label, state, detail) =>
    checks.push({ pillar, id, label, state, detail });

  const has = re => re.test(html);
  const grab1 = re => (html.match(re) || [])[1];

  /* --- SEO fundamentals --- */
  const title = grab1(/<title[^>]*>([\s\S]*?)<\/title>/i);
  add('seo', 'title', 'Page title', title ? (title.length >= 20 && title.length <= 65 ? 'pass' : 'warn') : 'fail',
      title ? `${title.trim().length} chars — "${title.trim().slice(0, 80)}"` : 'No <title> found.');

  const desc = grab1(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i);
  add('seo', 'description', 'Meta description', desc ? (desc.length >= 70 && desc.length <= 165 ? 'pass' : 'warn') : 'fail',
      desc ? `${desc.length} chars` : 'No meta description found.');

  const h1s = (html.match(/<h1[\s>]/gi) || []).length;
  add('seo', 'h1', 'H1 heading', h1s === 1 ? 'pass' : h1s === 0 ? 'fail' : 'warn',
      h1s === 1 ? 'Exactly one H1.' : h1s === 0 ? 'No H1 on the page.' : `${h1s} H1 headings found — should be one.`);

  add('seo', 'canonical', 'Canonical tag', has(/<link[^>]+rel=["']canonical["']/i) ? 'pass' : 'warn',
      has(/<link[^>]+rel=["']canonical["']/i) ? 'Canonical present.' : 'No canonical tag.');

  add('seo', 'viewport', 'Mobile viewport', has(/<meta[^>]+name=["']viewport["']/i) ? 'pass' : 'fail',
      has(/<meta[^>]+name=["']viewport["']/i) ? 'Viewport tag present.' : 'No viewport tag — mobile rendering will be wrong.');

  const imgs = (html.match(/<img\b[^>]*>/gi) || []);
  const noAlt = imgs.filter(t => !/\balt\s*=/.test(t)).length;
  add('seo', 'alt', 'Image alt text', imgs.length === 0 ? 'warn' : noAlt === 0 ? 'pass' : noAlt / imgs.length > 0.25 ? 'fail' : 'warn',
      imgs.length === 0 ? 'No images found on the page.' : `${noAlt} of ${imgs.length} images missing alt text.`);

  /* --- GEO / structured data --- */
  const ld = jsonLdTypes(html);
  add('geo', 'jsonld', 'Structured data', ld.blocks > 0 ? 'pass' : 'fail',
      ld.blocks > 0 ? `${ld.blocks} JSON-LD block(s), ${ld.types.length} schema types.` : 'No JSON-LD structured data found.');

  const medical = ld.types.some(t => /^(MedicalBusiness|Physician|MedicalClinic|Dentist|MedicalOrganization|Hospital)$/.test(t));
  add('geo', 'medical-schema', 'Medical / Physician schema', medical ? 'pass' : 'fail',
      medical ? `Found: ${ld.types.filter(t => /Medical|Physician|Dentist|Hospital/.test(t)).join(', ')}` :
      'No MedicalBusiness, Physician or MedicalClinic schema. AI cannot confirm you are a medical provider.');

  const local = ld.types.includes('LocalBusiness') || ld.types.includes('PostalAddress');
  add('geo', 'local', 'Local business / address schema', local ? 'pass' : 'warn',
      local ? 'Address present in structured data.' : 'No LocalBusiness or PostalAddress schema found.');

  add('geo', 'geo', 'Geo coordinates', ld.types.includes('GeoCoordinates') ? 'pass' : 'warn',
      ld.types.includes('GeoCoordinates') ? 'GeoCoordinates present.' : 'No GeoCoordinates — local AI search needs pinpoint anchoring.');

  const faqContent = /frequently asked|<h[23][^>]*>\s*(what|how|why|when|is|do|can)\b/i.test(html);
  add('geo', 'faq', 'FAQ schema', ld.types.includes('FAQPage') ? 'pass' : faqContent ? 'fail' : 'warn',
      ld.types.includes('FAQPage') ? 'FAQPage schema present.' :
      faqContent ? 'FAQ content found but no FAQPage schema — the answers are invisible to AI.' : 'No FAQ content or schema.');

  const rev = ld.types.includes('Review') || ld.types.includes('AggregateRating');
  add('geo', 'reviews', 'Review / rating schema', rev ? 'pass' : 'warn',
      rev ? 'Review or AggregateRating schema present.' : 'No Review or AggregateRating schema — you are excluded from "best" queries.');

  add('geo', 'speakable', 'Speakable markup', ld.types.includes('SpeakableSpecification') ? 'pass' : 'warn',
      ld.types.includes('SpeakableSpecification') ? 'SpeakableSpecification present.' : 'No SpeakableSpecification for voice assistants.');

  add('geo', 'og', 'Open Graph tags', has(/<meta[^>]+property=["']og:/i) ? 'pass' : 'warn',
      has(/<meta[^>]+property=["']og:/i) ? 'Open Graph tags present.' : 'No Open Graph tags.');

  /* --- E-E-A-T --- */
  add('eeat', 'author', 'Author attribution',
      (ld.types.includes('Person') || has(/rel=["']author["']|itemprop=["']author["']/i)) ? 'pass' : 'warn',
      (ld.types.includes('Person') || has(/rel=["']author["']/i)) ? 'Authorship signal found.' :
      'No clear author attribution. AI engines prioritise content with named authorship.');

  add('eeat', 'disclaimer', 'Medical disclaimer', /medical disclaimer|not intended as medical advice|for informational purposes/i.test(html) ? 'pass' : 'warn',
      /medical disclaimer|not intended as medical advice/i.test(html) ? 'Medical disclaimer present.' :
      'No medical disclaimer. Google’s medical quality guidelines expect one.');

  add('eeat', 'hipaa', 'HIPAA notice', /hipaa/i.test(html) ? 'pass' : 'warn',
      /hipaa/i.test(html) ? 'HIPAA reference found.' : 'No HIPAA notice or compliance statement detected.');

  add('eeat', 'privacy', 'Privacy policy', /privacy[-\s]?policy/i.test(html) ? 'pass' : 'warn',
      /privacy[-\s]?policy/i.test(html) ? 'Privacy policy linked.' : 'No privacy policy link found.');

  add('eeat', 'credentials', 'Credentials on page',
      /\b(MD|DO|DPM|DC|PA-C|NP|FACS|FAAD|DDS|DMD|PhD)\b/.test(html) ? 'pass' : 'warn',
      /\b(MD|DO|DPM|DC|PA-C|NP)\b/.test(html) ? 'Provider credentials found in page text.' :
      'No provider credentials (MD, DO, DPM…) detected.');

  add('eeat', 'citations', 'Citations to authoritative sources',
      /pubmed|ncbi\.nlm\.nih\.gov|mayoclinic|nih\.gov|cdc\.gov|nejm|jamanetwork/i.test(html) ? 'pass' : 'warn',
      /pubmed|nih\.gov|mayoclinic|cdc\.gov/i.test(html) ? 'Links to authoritative medical sources found.' :
      'No links to PubMed, NIH, Mayo Clinic or medical journals. Citations are a core E-E-A-T signal for medical content.');

  /* --- crawler access --- */
  const robotsFound = robotsStatus === 200 && /user-agent/i.test(robots || '');
  add('crawler', 'robots', 'robots.txt', robotsFound ? 'pass' : 'warn',
      robotsFound ? 'robots.txt found and parsed.' : `No usable robots.txt (HTTP ${robotsStatus}).`);

  const groups = robotsFound ? parseRobots(robots) : {};
  const blockedBots = [];
  for (const [bot, label] of AI_BOTS) {
    const st = robotsFound ? botStatus(groups, bot) : { blocked: false, explicit: false, note: 'no robots.txt — crawling permitted' };
    if (st.blocked) blockedBots.push(`${bot} (${label})`);
  }
  // ONE consolidated finding rather than eight near-identical ones
  add('crawler', 'ai-bots', 'AI crawler access',
      blockedBots.length === 0 ? 'pass' : blockedBots.length >= 4 ? 'fail' : 'warn',
      blockedBots.length === 0
        ? `All ${AI_BOTS.length} major AI crawlers can reach this site.`
        : `${blockedBots.length} of ${AI_BOTS.length} AI crawlers are blocked by robots.txt: ${blockedBots.join(', ')}.`);

  add('crawler', 'llms', 'llms.txt', llmsStatus === 200 && (llms || '').trim().length > 40 ? 'pass' : 'fail',
      llmsStatus === 200 ? 'llms.txt found at the site root.' :
      'No llms.txt. This emerging standard tells AI models who you are and which pages are authoritative, in plain language they can use directly.');

  add('crawler', 'noindex', 'Index permission', has(/<meta[^>]+name=["']robots["'][^>]+noindex/i) ? 'fail' : 'pass',
      has(/<meta[^>]+name=["']robots["'][^>]+noindex/i) ? 'A noindex meta tag is present — this page is asking to be excluded.' :
      'No noindex tag — search engines and AI crawlers may index the page.');

  const words = html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ')
                    .replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().split(' ').length;
  add('crawler', 'depth', 'Content depth', words > 800 ? 'pass' : words > 300 ? 'warn' : 'fail',
      `Roughly ${words.toLocaleString('en-US')} words of text. ${words > 800 ? 'Sufficient depth for citation.' : 'Thin — AI has little to quote.'}`);

  /* --- video --- */
  const embed = /youtube\.com\/embed|player\.vimeo\.com|<video[\s>]/i.test(html);
  add('video', 'embed', 'Video on page', embed ? 'pass' : 'fail',
      embed ? 'Video content found.' : 'No video found. A short physician introduction is the highest-engagement asset a practice site can carry.');
  add('video', 'videoobject', 'VideoObject schema', ld.types.includes('VideoObject') ? 'pass' : 'fail',
      ld.types.includes('VideoObject') ? 'VideoObject schema present.' : 'No VideoObject schema — AI cannot cite video it cannot identify.');
  add('video', 'transcript', 'Transcript / captions', /transcript|<track\b/i.test(html) ? 'pass' : 'fail',
      /transcript|<track\b/i.test(html) ? 'Transcript or captions found.' :
      'No transcript. A 3-minute physician FAQ video becomes ~600 words of citable text once transcribed.');

  /* --- scoring: weighted, GEO and crawler access carry the thesis --- */
  const WEIGHTS = { seo: 0.15, geo: 0.30, eeat: 0.20, crawler: 0.30, video: 0.05 };
  const NAMES = { seo:'SEO Fundamentals', geo:'GEO — AI Answer Optimization', eeat:'E-E-A-T Authority',
                  crawler:'AI Crawler Access', video:'Video Assets' };
  const pillars = {};
  for (const key of Object.keys(WEIGHTS)) {
    const set = checks.filter(c => c.pillar === key);
    const earned = set.reduce((s, c) => s + (c.state === 'pass' ? 1 : c.state === 'warn' ? 0.5 : 0), 0);
    const score = set.length ? Math.round((earned / set.length) * 100) : 0;
    pillars[key] = { name: NAMES[key], score, weight: WEIGHTS[key],
      passed: set.filter(c => c.state==='pass').length,
      warned: set.filter(c => c.state==='warn').length,
      failed: set.filter(c => c.state==='fail').length };
  }
  const score = Math.round(Object.entries(pillars).reduce((s, [k, p]) => s + p.score * WEIGHTS[k], 0));
  const grade = score >= 95 ? 'A+' : score >= 85 ? 'A' : score >= 75 ? 'B' : score >= 65 ? 'C' : score >= 50 ? 'D' : 'F';

  return { score, grade, pillars, checks, schemaTypes: ld.types, pageStatus };
}

/* ---------- handler ---------- */

export default async (request) => {
  if (request.method === 'OPTIONS') return new Response('', { status: 204, headers: CORS });

  const params = new URL(request.url).searchParams;
  const target = normalizeUrl(params.get('url'));
  const mode = (params.get('mode') || 'raw').toLowerCase();

  if (!target) {
    return new Response(JSON.stringify({ ok: false, error: 'Provide a valid public ?url=' }),
      { status: 400, headers: CORS });
  }

  const origin = target.origin;
  const [page, robots, llms] = await Promise.all([
    grab(target.toString()),
    grab(origin + '/robots.txt', 8000),
    grab(origin + '/llms.txt', 8000),
  ]);

  if (mode === 'checks') {
    if (!page.ok || !page.body) {
      return new Response(JSON.stringify({
        ok: false, url: target.toString(), pageStatus: page.status,
        error: page.error || `Could not fetch the page (HTTP ${page.status}).`,
      }), { status: 200, headers: CORS });
    }
    const result = runChecks({
      html: page.body, robots: robots.body, llms: llms.body,
      robotsStatus: robots.status, llmsStatus: llms.status, pageStatus: page.status,
    });
    return new Response(JSON.stringify({
      ok: true, url: page.finalUrl, scannedAt: new Date().toISOString(), ...result,
    }), { status: 200, headers: CORS });
  }

  // raw mode — what the browser scanner consumes
  return new Response(JSON.stringify({
    ok: page.ok, url: page.finalUrl, status: page.status,
    contentType: page.contentType, bytes: page.bytes, truncated: page.truncated,
    error: page.error || null,
    contents: page.body,
    robots: robots.status === 200 ? robots.body : '',
    robotsStatus: robots.status,
    llms: llms.status === 200 ? llms.body : '',
    llmsStatus: llms.status,
  }), { status: 200, headers: CORS });
};

// NOTE: do NOT set `export const config = { path: '/api/scan' }` here.
// Declaring a custom path disables the default /.netlify/functions/scan
// endpoint, and the force-redirect in netlify.toml targets that default
// endpoint -- the combination produced a 404 on /api/scan. Routing for
// /api/scan is handled by the [[redirects]] block in netlify.toml instead.
