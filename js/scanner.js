/* ================================================================
   AI READINESS SCANNER — C-Health Connections
   scanner.js — Pure ASCII, no smart quotes or special chars in strings
================================================================ */

/* ----------------------------------------------------------------
   UTILITY HELPERS
---------------------------------------------------------------- */
function cleanDomain(raw) {
  var d = raw.trim().toLowerCase();
  if (!d.startsWith('http')) d = 'https://' + d;
  try {
    var u = new URL(d);
    return u.origin;
  } catch(e) { return null; }
}

function sleep(ms) { return new Promise(function(r) { setTimeout(r, ms); }); }

function gradeFromScore(score) {
  if (score >= 90) return 'A';
  if (score >= 75) return 'B';
  if (score >= 55) return 'C';
  if (score >= 35) return 'D';
  return 'F';
}

function gradeColor(grade) {
  var map = {
    A: '#09b85a',   /* vivid green */
    B: '#1a6fd4',   /* vivid blue */
    C: '#f5a800',   /* vivid yellow */
    D: '#e86400',   /* vivid orange */
    F: '#e02020'    /* vivid red */
  };
  return map[grade] || map['F'];
}
function gradeBgClass(grade) {
  var map = { A:'ga', B:'gb', C:'gc', D:'gd', F:'gf' };
  return map[grade] || 'gf';
}

function statusIcon(status) {
  if (status === 'pass')          return '<div class="sdot sp"><i class="fas fa-check"></i></div>';
  if (status === 'warn')          return '<div class="sdot sw"><i class="fas fa-exclamation"></i></div>';
  if (status === 'unverifiable')  return '<div class="sdot su"><i class="fas fa-question"></i></div>';
  return '<div class="sdot sf"><i class="fas fa-times"></i></div>';
}

/* ----------------------------------------------------------------
   FETCH WEBSITE HTML — 4-proxy waterfall with timeout per attempt
---------------------------------------------------------------- */
async function fetchWithTimeout(url, ms) {
  var ctrl = new AbortController();
  var t = setTimeout(function(){ ctrl.abort(); }, ms);
  try {
    var r = await fetch(url, { signal: ctrl.signal });
    clearTimeout(t);
    return r;
  } catch(e) { clearTimeout(t); throw e; }
}

async function fetchSiteHTML(origin) {
  var enc = encodeURIComponent(origin);
  var rawUrl = origin;

  /* ── Helper: validate fetched HTML is real page content, not an error page ── */
  function isValidHtml(text) {
    if (!text || text.length < 500) return false;
    var lo = text.toLowerCase();
    /* Reject proxy error pages */
    if (lo.includes('error fetching') && lo.includes('proxy')) return false;
    if (lo.includes('"error"') && text.length < 2000) return false;
    /* Must look like an HTML document */
    return lo.includes('<html') || lo.includes('<!doctype') || lo.includes('<head') || lo.includes('<body');
  }

  /* ── Proxy waterfall — 7 services, each with independent timeout ── */
  var proxies = [
    /* 1. AllOrigins — widely used, good Cloudflare bypass rate */
    { url: '/api/scan?url=' + enc, type:'json', key:'contents', timeout: 15000 },
    { url: 'https://api.allorigins.win/get?url=' + enc,                         type:'json', key:'contents',  timeout: 12000 },
    /* 2. corsproxy.io — European datacenter, different IP pool */
    { url: 'https://corsproxy.io/?' + enc,                                       type:'text', key:null,        timeout: 12000 },
    /* 3. CodeTabs — reliable for most CMS sites */
    { url: 'https://api.codetabs.com/v1/proxy?quest=' + enc,                    type:'text', key:null,        timeout: 12000 },
    /* 4. Thingproxy — Freeboard's proxy, good for WordPress/Wix */
    { url: 'https://thingproxy.freeboard.io/fetch/' + rawUrl,                   type:'text', key:null,        timeout: 12000 },
    /* 5. Google AMP Cache — fetches any public page via Google's servers.
          Google's own infrastructure bypasses most Cloudflare blocks because
          Google is whitelisted by nearly every CDN/WAF. */
    { url: 'https://cdn.ampproject.org/v1/fetch/' + rawUrl.replace('https://','').replace('http://',''),
                                                                                  type:'text', key:null,        timeout: 14000, ampMode: true },
    /* 6. htmlpreview.github — lightweight pass-through proxy */
    { url: 'https://api.allorigins.win/raw?url=' + enc,                         type:'text', key:null,        timeout: 10000 },
    /* 7. Direct fetch — works when CORS is open or when running locally */
    { url: rawUrl,                                                                type:'text', key:null,        timeout: 10000, direct: true }
  ];

  var lastErr = null;
  for (var i = 0; i < proxies.length; i++) {
    var p = proxies[i];
    try {
      var res = await fetchWithTimeout(p.url, p.timeout || 12000);
      if (!res.ok) throw new Error('HTTP ' + res.status);

      var text = '';
      if (p.type === 'json') {
        var data = await res.json();
        text = (p.key && data[p.key]) ? data[p.key] : '';
      } else {
        text = await res.text();
      }

      /* AMP cache returns AMP-transformed HTML — still usable for our checks */
      if (p.ampMode) {
        /* AMP HTML is valid for title, meta, schema, headings, images, links */
        if (text && text.length > 500 && (text.toLowerCase().includes('<html') || text.toLowerCase().includes('<!doctype'))) {
          return text;
        }
        throw new Error('AMP cache returned non-HTML');
      }

      /* Direct fetch: only accept if we got CORS headers (won't throw above) */
      if (p.direct) {
        if (isValidHtml(text)) return text;
        throw new Error('Direct fetch blocked by CORS');
      }

      if (!isValidHtml(text)) throw new Error('Proxy returned error page or empty content');
      return text;

    } catch(e) {
      lastErr = e;
      /* Continue to next proxy */
    }
  }
  throw lastErr || new Error('All proxies failed');
}

async function fetchRobotsTxt(origin) {
  var robotsUrl = origin + '/robots.txt';
  var enc = encodeURIComponent(robotsUrl);
  var proxies = [
    { url: '/api/scan?url=' + enc, type:'json', key:'contents', timeout: 15000 },
    { url: 'https://api.allorigins.win/get?url=' + enc,              type:'json', key:'contents' },
    { url: 'https://corsproxy.io/?' + enc,                            type:'text', key:null       },
    { url: 'https://api.codetabs.com/v1/proxy?quest=' + enc,         type:'text', key:null       },
    { url: 'https://thingproxy.freeboard.io/fetch/' + robotsUrl,     type:'text', key:null       },
    { url: 'https://api.allorigins.win/raw?url=' + enc,              type:'text', key:null       },
    { url: robotsUrl,                                                  type:'text', key:null, direct:true }
  ];
  for (var i = 0; i < proxies.length; i++) {
    try {
      var p = proxies[i];
      var res = await fetchWithTimeout(p.url, 8000);
      if (!res.ok) continue;
      var text = '';
      if (p.type === 'json') {
        var data = await res.json();
        text = data[p.key] || '';
      } else {
        text = await res.text();
      }
      /* robots.txt should be plain text, not an HTML error page */
      if (text && text.length > 5 && !text.trim().toLowerCase().startsWith('<!doctype') && !text.trim().toLowerCase().startsWith('<html')) {
        return text;
      }
    } catch(e) { /* try next */ }
  }
  return '';
}

async function fetchLlmsTxt(origin) {
  var llmsUrl = origin + '/llms.txt';
  var enc = encodeURIComponent(llmsUrl);
  var proxies = [
    { url: '/api/scan?url=' + enc, type:'json', key:'contents', timeout: 15000 },
    { url: 'https://api.allorigins.win/get?url=' + enc,          type:'json', key:'contents' },
    { url: 'https://corsproxy.io/?' + enc,                        type:'text', key:null       },
    { url: 'https://api.codetabs.com/v1/proxy?quest=' + enc,     type:'text', key:null       },
    { url: 'https://thingproxy.freeboard.io/fetch/' + llmsUrl,   type:'text', key:null       },
    { url: llmsUrl,                                                type:'text', key:null, direct:true }
  ];
  for (var i = 0; i < proxies.length; i++) {
    try {
      var p = proxies[i];
      var res = await fetchWithTimeout(p.url, 6000);
      if (!res.ok) continue;
      var text = p.type === 'json' ? ((await res.json())[p.key] || '') : (await res.text());
      /* llms.txt should be short and readable — if it looks like an error page skip it */
      if (text && text.length > 20 && text.length < 50000 && !text.trim().toLowerCase().startsWith('<!doctype')) return text;
    } catch(e) { /* try next */ }
  }
  return '';
}

/* ----------------------------------------------------------------
   PARSE HTML
---------------------------------------------------------------- */
function parseHTML(html) {
  var parser = new DOMParser();
  return parser.parseFromString(html, 'text/html');
}

/* ----------------------------------------------------------------
   SEO CHECKS
---------------------------------------------------------------- */
function checkSEO(doc, origin, html) {
  var checks = [];

  // 1. Title tag
  var titleEl = doc.querySelector('title');
  var titleText = titleEl ? titleEl.textContent.trim() : '';
  if (!titleText) {
    checks.push({ name:'Page Title Tag', status:'fail',
      detail:'No title tag found on the homepage.',
      fix:'Add a descriptive title tag (50-60 characters) including your specialty and location.' });
  } else if (titleText.length < 30) {
    checks.push({ name:'Page Title Tag', status:'warn',
      detail:'Title found but very short (' + titleText.length + ' chars): "' + titleText.substring(0,70) + '"',
      fix:'Expand your title to 50-60 characters. Include your specialty, city, and a keyword.' });
  } else if (titleText.length > 65) {
    checks.push({ name:'Page Title Tag', status:'warn',
      detail:'Title is too long (' + titleText.length + ' chars) and may be truncated in search results.',
      fix:'Shorten your title to under 60 characters while keeping key information.' });
  } else {
    checks.push({ name:'Page Title Tag', status:'pass',
      detail:'Good title found (' + titleText.length + ' chars): "' + titleText.substring(0,70) + '"' });
  }

  // 2. Meta description
  var metaDescEl = doc.querySelector('meta[name="description"]');
  var descContent = metaDescEl ? (metaDescEl.getAttribute('content') || '').trim() : '';
  if (!descContent) {
    checks.push({ name:'Meta Description', status:'fail',
      detail:'No meta description found. AI engines and Google use this for summaries.',
      fix:'Write a compelling 150-160 character meta description including your specialty, location, and a call to action.' });
  } else if (descContent.length < 70) {
    checks.push({ name:'Meta Description', status:'warn',
      detail:'Meta description found but short (' + descContent.length + ' chars).',
      fix:'Expand to 150-160 characters for maximum visibility in search results and AI snippets.' });
  } else {
    checks.push({ name:'Meta Description', status:'pass',
      detail:'Meta description present (' + descContent.length + ' chars).' });
  }

  // 3. H1 tag
  var h1s = doc.querySelectorAll('h1');
  if (h1s.length === 0) {
    checks.push({ name:'H1 Heading', status:'fail',
      detail:'No H1 heading found on the page.',
      fix:'Add one clear H1 heading that describes your practice and primary service.' });
  } else if (h1s.length > 1) {
    checks.push({ name:'H1 Heading', status:'warn',
      detail:'Multiple H1 tags found (' + h1s.length + '). Best practice is exactly one H1 per page.',
      fix:'Reduce to a single H1. Use H2 and H3 for sub-sections.' });
  } else {
    checks.push({ name:'H1 Heading', status:'pass',
      detail:'Single H1 found: "' + h1s[0].textContent.trim().substring(0,80) + '"' });
  }

  // 4. H2 headings
  var h2s = doc.querySelectorAll('h2');
  if (h2s.length === 0) {
    checks.push({ name:'H2 Sub-Headings', status:'warn',
      detail:'No H2 headings found. Structured content with headings helps AI parse your page.',
      fix:'Add H2 headings to organize your content into clear sections (services, about, location, etc.).' });
  } else {
    checks.push({ name:'H2 Sub-Headings', status:'pass',
      detail:h2s.length + ' H2 heading(s) found - good content structure.' });
  }

  // 5. HTTPS
  var isHttps = origin.startsWith('https://');
  checks.push({
    name: 'HTTPS / SSL Security',
    status: isHttps ? 'pass' : 'fail',
    detail: isHttps ? 'Site is served over HTTPS - secure connection confirmed.' : 'Site is not using HTTPS. This is a critical trust and ranking signal.',
    fix: isHttps ? null : 'Install an SSL certificate immediately. HTTPS is required for medical sites by Google policy and HIPAA best practice.'
  });

  // 6. Canonical tag
  var canonical = doc.querySelector('link[rel="canonical"]');
  if (!canonical) {
    checks.push({ name:'Canonical Tag', status:'warn',
      detail:'No canonical tag found. This can cause duplicate content issues.',
      fix:'Add a canonical link tag pointing to the preferred URL of each page.' });
  } else {
    checks.push({ name:'Canonical Tag', status:'pass',
      detail:'Canonical tag present: ' + (canonical.getAttribute('href') || '').substring(0,60) });
  }

  // 7. Meta viewport
  var viewport = doc.querySelector('meta[name="viewport"]');
  if (!viewport) {
    checks.push({ name:'Mobile Viewport Tag', status:'fail',
      detail:'No viewport meta tag found. Site may not display correctly on mobile devices.',
      fix:'Add the mobile viewport meta tag to your HTML head section.' });
  } else {
    checks.push({ name:'Mobile Viewport Tag', status:'pass',
      detail:'Mobile viewport tag present - mobile-friendly display configured.' });
  }

  // 8. Images alt text
  var images = doc.querySelectorAll('img');
  var imagesNoAlt = Array.from(images).filter(function(i) {
    return !i.getAttribute('alt') || i.getAttribute('alt').trim() === '';
  });
  if (images.length > 0 && imagesNoAlt.length > images.length * 0.5) {
    checks.push({ name:'Image Alt Text', status:'fail',
      detail:imagesNoAlt.length + ' of ' + images.length + ' images are missing alt text.',
      fix:'Add descriptive alt text to all images. This helps accessibility and image search visibility.' });
  } else if (imagesNoAlt.length > 0) {
    checks.push({ name:'Image Alt Text', status:'warn',
      detail:imagesNoAlt.length + ' of ' + images.length + ' images missing alt text.',
      fix:'Fill in alt text for the remaining images for full accessibility and SEO benefit.' });
  } else if (images.length > 0) {
    checks.push({ name:'Image Alt Text', status:'pass',
      detail:'All ' + images.length + ' images have alt text - great for accessibility and SEO.' });
  } else {
    checks.push({ name:'Image Alt Text', status:'warn',
      detail:'No images detected on the homepage.',
      fix:'Consider adding professional photos of your practice and team.' });
  }

  // 9. Internal links
  var links = doc.querySelectorAll('a[href]');
  var hostname = '';
  try { hostname = new URL(origin).hostname; } catch(e) {}
  var internalLinks = Array.from(links).filter(function(l) {
    var href = l.getAttribute('href') || '';
    return href.startsWith('/') || href.includes(hostname);
  });
  if (internalLinks.length < 3) {
    checks.push({ name:'Internal Link Structure', status:'warn',
      detail:'Only ' + internalLinks.length + ' internal links detected on the homepage.',
      fix:'Add more internal links to key pages: Services, About, Contact, Blog. Good internal linking helps AI engines map your site.' });
  } else {
    checks.push({ name:'Internal Link Structure', status:'pass',
      detail:internalLinks.length + ' internal links found - good site connectivity.' });
  }

  // 10. Page load / size
  var sizeKb = Math.round(html.length / 1024);
  if (sizeKb > 500) {
    checks.push({ name:'Page Size (HTML)', status:'warn',
      detail:'Homepage HTML is ' + sizeKb + 'KB - may be heavy for fast loading.',
      fix:'Minify HTML, defer non-critical scripts, and compress assets to improve load time.' });
  } else {
    checks.push({ name:'Page Size (HTML)', status:'pass',
      detail:'Homepage HTML is ' + sizeKb + 'KB - reasonable size.' });
  }

  // 11. Title keyword quality — does it contain a specialty or medical term?
  var medSpecialties = [
    // Core terms
    'medicine','medical','health','clinic','doctor','physician','surgery','surgical','practice','care',
    // Primary specialties
    'orthopedic','orthopedics','cardiology','cardiology','dermatology','dermatologist',
    'pediatric','pediatrics','family','internal','functional','integrative','chiropractic','chiropractor',
    'dental','dentist','dentistry','therapy','therapist','psychiatry','psychiatrist',
    'oncology','oncologist','gynecology','gynecologist','neurology','neurologist',
    'urology','urologist','vascular','wound','vein','pain','regenerative','aesthetic','wellness',
    // Common missing specialties
    'implant','implants','cosmetic','sleep','allergy','allergist','podiatry','podiatrist',
    'optometry','optometrist','ophthalmology','ophthalmologist','endocrinology','endocrinologist',
    'rheumatology','rheumatologist','gastroenterology','gastroenterologist','pulmonology','pulmonologist',
    'infectious','hematology','nephrology','geriatric','geriatrics','sports','spine','back',
    'hormone','hormones','weight','obesity','bariatric','plastic','reconstructive',
    'ear','nose','throat','ent','hearing','vision','eye','eyes','skin','acne','laser',
    'iv','infusion','ketamine','stem cell','prp','peptide','longevity','anti-aging',
    'men','women','sexual','fertility','prenatal','ob-gyn','obgyn','midwife','midwifery',
    'urgent','emergency','telehealth','telemedicine','concierge','direct primary',
    'physical','occupational','speech','rehabilitation','rehab','behavioral','mental',
    'addiction','recovery','detox','counseling','counselor','psychologist','psychology',
    'naturopath','naturopathic','homeopath','acupuncture','acupuncturist','ayurveda',
    'veterinary','vet','animal','pet'
  ];
  var titleLow = titleText.toLowerCase();
  var hasMedTitleKw = medSpecialties.some(function(kw){ return titleLow.includes(kw); });
  if (!titleText) {
    /* Already handled above — skip duplicate */
  } else if (!hasMedTitleKw) {
    checks.push({ name:'Title Keyword Relevance', status:'warn',
      detail:'Page title does not appear to contain a medical specialty keyword: "' + titleText.substring(0,65) + '"',
      fix:'Include your specialty (e.g., "Functional Medicine", "Orthopedic Surgeon") in the title so search engines and AI can categorize your practice correctly.' });
  } else {
    checks.push({ name:'Title Keyword Relevance', status:'pass',
      detail:'Title contains a recognizable medical specialty term — good topical signal.' });
  }

  // 12. Location / city keyword in title or description
  /* We look for any capitalized word that reads like a city/state — at least one word of 3+ chars
     followed optionally by comma + 2-char state, or a state abbreviation list */
  var stateAbbrs = ['al','ak','az','ar','ca','co','ct','de','fl','ga','hi','id','il','in','ia','ks',
    'ky','la','me','md','ma','mi','mn','ms','mo','mt','ne','nv','nh','nj','nm','ny','nc','nd','oh',
    'ok','or','pa','ri','sc','sd','tn','tx','ut','vt','va','wa','wv','wi','wy','dc'];
  var titleAndDesc = (titleText + ' ' + descContent).toLowerCase();
  var hasLocationSignal = stateAbbrs.some(function(s){
    return new RegExp('\\b' + s + '\\b').test(titleAndDesc);
  }) || /\b[a-z]{3,},?\s+[a-z]{2}\b/.test(titleAndDesc);
  if (!hasLocationSignal) {
    checks.push({ name:'Location Signal in Title/Description', status:'warn',
      detail:'No city or state indicator detected in your title or meta description. Local search and AI require geographic context.',
      fix:'Add your city and state to your title tag and meta description (e.g., "Austin, TX" or "Chicago, Illinois") so AI engines can surface you for local searches.' });
  } else {
    checks.push({ name:'Location Signal in Title/Description', status:'pass',
      detail:'Geographic location signal detected in title or meta description — good for local AI search.' });
  }

  // 13. HTML lang attribute — language declaration
  var htmlEl = doc.documentElement;
  var langAttr = htmlEl ? (htmlEl.getAttribute('lang') || '').trim() : '';
  if (!langAttr) {
    checks.push({ name:'HTML Language Declaration', status:'warn',
      detail:'No lang attribute found on the <html> element. AI crawlers and screen readers use this to identify page language.',
      fix:'Add lang="en" to your opening <html> tag: <html lang="en">.' });
  } else {
    checks.push({ name:'HTML Language Declaration', status:'pass',
      detail:'HTML lang attribute present: lang="' + langAttr + '"' });
  }

  // 14. Page speed signals — render-blocking scripts, lazy loading, image optimization
  var renderBlockingScripts = Array.from(doc.querySelectorAll('script[src]')).filter(function(s) {
    return !s.hasAttribute('async') && !s.hasAttribute('defer') && !s.hasAttribute('type');
  }).length;
  var lazyImages = Array.from(doc.querySelectorAll('img[loading="lazy"]')).length;
  var totalImgsForSpeed = doc.querySelectorAll('img').length;
  var hasPreconnect = doc.querySelector('link[rel="preconnect"]') !== null;
  var hasFontDisplay = html.toLowerCase().includes('font-display') || html.toLowerCase().includes('display=swap');

  if (renderBlockingScripts > 10) {
    checks.push({ name:'Page Speed Signals', status:'fail',
      detail: renderBlockingScripts + ' render-blocking scripts detected — significant performance risk.',
      fix:'Audit all script tags. Add defer to anything not needed for initial render. Use a CDN and enable caching.' });
  } else if (renderBlockingScripts > 5) {
    checks.push({ name:'Page Speed Signals', status:'warn',
      detail: renderBlockingScripts + ' render-blocking <script> tags detected (no async/defer). This delays page load and can hurt both Core Web Vitals and AI crawler efficiency.',
      fix:'Add async or defer to non-critical script tags. Load third-party scripts (analytics, chat widgets) after the page content.' });
  } else {
    checks.push({ name:'Page Speed Signals', status:'pass',
      detail:'No significant render-blocking script issues detected. Good page load hygiene.' });
  }

  // 14b. Mobile-friendliness beyond viewport — font size, touch targets, media queries
  var hasMediaQuery = htmlLow.includes('@media') || htmlLow.includes('min-width') || htmlLow.includes('max-width');
  var hasMobileFontSize = htmlLow.includes('font-size:16') || htmlLow.includes('font-size: 16') ||
    htmlLow.includes('rem') || htmlLow.includes('em;') || htmlLow.includes('clamp(');
  var lazyImgRatio = totalImgsForSpeed > 0 ? (lazyImages / totalImgsForSpeed) : 1;
  var mobileTouchTargets = Array.from(doc.querySelectorAll('a,button,input,select,textarea')).length;
  var allLinksText = Array.from(doc.querySelectorAll('a')).map(function(a){ return a.textContent.trim(); });
  var shortLinkCount = allLinksText.filter(function(t){ return t.length > 0 && t.length < 3; }).length;

  if (!viewport) {
    /* Already flagged by Mobile Viewport check above */
  } else if (!hasMediaQuery && !hasMobileFontSize) {
    checks.push({ name:'Mobile-Friendly CSS Signals', status:'warn',
      detail:'Viewport tag is present but no responsive CSS media queries or fluid font sizing detected. On smaller screens the layout may not reflow correctly.',
      fix:'Use CSS media queries (@media) to adjust layout for phones and tablets. Set body font-size to at least 16px to pass Google mobile usability. Use em/rem units for fluid typography.' });
  } else if (lazyImgRatio < 0.4 && totalImgsForSpeed > 4) {
    checks.push({ name:'Mobile-Friendly CSS Signals', status:'warn',
      detail:'Responsive CSS detected, but most images lack lazy-loading (loading="lazy"). On mobile, this delays the initial paint and can hurt Core Web Vitals.',
      fix:'Add loading="lazy" to all images that are below the fold. Keep only the hero/above-fold image eager-loaded. This is a quick win for mobile page speed.' });
  } else {
    checks.push({ name:'Mobile-Friendly CSS Signals', status:'pass',
      detail:'Responsive CSS signals detected (media queries, fluid typography). Site appears configured for mobile display.' });
  }

  // 15. Heading hierarchy — do H2s exist when H1 does?
  if (h1s.length === 1 && h2s.length === 0) {
    checks.push({ name:'Heading Hierarchy (H1→H2)', status:'warn',
      detail:'Page has an H1 but no H2 headings. AI engines need a content hierarchy to understand page topics.',
      fix:'Break your page into sections with H2 headings (Services, About, Location, FAQ). This is how AI engines map your page content.' });
  } else if (h1s.length >= 1 && h2s.length >= 3) {
    checks.push({ name:'Heading Hierarchy (H1→H2)', status:'pass',
      detail:'Good heading hierarchy: ' + h1s.length + ' H1 and ' + h2s.length + ' H2 headings.' });
  } else if (h1s.length >= 1 && h2s.length > 0) {
    checks.push({ name:'Heading Hierarchy (H1→H2)', status:'warn',
      detail:'Only ' + h2s.length + ' H2 heading(s). More structured sections improve AI topical understanding.',
      fix:'Aim for at least 3-5 H2 headings that describe your key services, your team, and your location.' });
  }
  /* If h1s.length === 0 the H1 check above already flagged it — no duplicate */

  return checks;
}

/* ----------------------------------------------------------------
   GEO CHECKS
---------------------------------------------------------------- */
function checkGEO(doc, html) {
  var checks = [];
  var htmlLow = html.toLowerCase();
  var schemaScripts = doc.querySelectorAll('script[type="application/ld+json"]');
  var hasSchema = schemaScripts.length > 0;
  var schemaContent = '';
  schemaScripts.forEach(function(s) { schemaContent += s.textContent.toLowerCase(); });

  // 0. Schema validation — detect and flag malformed / empty JSON-LD blocks
  var validSchemaCount = 0;
  var invalidSchemaCount = 0;
  schemaScripts.forEach(function(s) {
    var raw = s.textContent.trim();
    if (!raw || raw === '{}' || raw === '[]' || raw.length < 20) {
      invalidSchemaCount++;
      return;
    }
    try { JSON.parse(raw); validSchemaCount++; } catch(e) { invalidSchemaCount++; }
  });
  if (invalidSchemaCount > 0) {
    checks.push({ name:'Schema Markup Validity', status:'warn',
      detail: invalidSchemaCount + ' JSON-LD schema block(s) appear to be empty or malformed (invalid JSON). Broken schema is ignored by Google and AI crawlers — it gives no benefit and may cause crawl errors.',
      fix:'Open Google\'s Rich Results Test (search.google.com/test/rich-results) and paste your URL. Fix any JSON syntax errors. Validate that each @type and required property is properly formatted.' });
  } else if (validSchemaCount > 0) {
    checks.push({ name:'Schema Markup Validity', status:'pass',
      detail: validSchemaCount + ' JSON-LD schema block(s) are valid and parseable by Google and AI crawlers.' });
  }

  // 1. Any Schema
  if (!hasSchema) {
    checks.push({ name:'Structured Data (Schema.org)', status:'fail',
      detail:'No JSON-LD structured data found. This is one of the most important signals for AI search engines.',
      fix:'Add Schema.org markup immediately - start with LocalBusiness, MedicalBusiness, and Physician schemas.' });
  } else {
    checks.push({ name:'Structured Data (Schema.org)', status:'pass',
      detail:schemaScripts.length + ' JSON-LD schema block(s) found on the page.' });
  }

  // 2. Medical schema
  var hasMedicalSchema = schemaContent.includes('medicalbusiness') || schemaContent.includes('physician') ||
    schemaContent.includes('medicalclinic') || schemaContent.includes('doctor');
  if (!hasSchema || !hasMedicalSchema) {
    checks.push({ name:'Medical / Physician Schema', status:'fail',
      detail:'No MedicalBusiness, Physician, or MedicalClinic schema type found.',
      fix:'Add a Physician or MedicalClinic schema type. This directly tells AI engines your site is a medical authority.' });
  } else {
    checks.push({ name:'Medical / Physician Schema', status:'pass',
      detail:'Medical schema type (Physician/MedicalClinic/MedicalBusiness) detected.' });
  }

  // 3. LocalBusiness schema
  var hasLocalBiz = schemaContent.includes('localbusiness') || schemaContent.includes('address') || schemaContent.includes('geo');
  if (!hasLocalBiz) {
    checks.push({ name:'Local Business Schema', status: hasSchema ? 'warn' : 'fail',
      detail:'LocalBusiness schema with address and geo coordinates not detected.',
      fix:'Add LocalBusiness schema including address, phone, geo coordinates, and opening hours. Critical for local AI search.' });
  } else {
    checks.push({ name:'Local Business Schema', status:'pass',
      detail:'Local business information found in structured data.' });
  }

  // 4. FAQ Schema
  var hasFAQ = schemaContent.includes('faqpage') || schemaContent.includes('question') ||
    htmlLow.includes('faq') || htmlLow.includes('frequently asked');
  if (!hasFAQ) {
    checks.push({ name:'FAQ Schema / Content', status:'fail',
      detail:'No FAQ page or FAQ schema found. AI chatbots love to pull from FAQ content.',
      fix:'Add an FAQ section with 5-10 questions patients commonly ask. Mark it up with FAQPage schema.' });
  } else {
    var hasFaqSchema = schemaContent.includes('faqpage');
    checks.push({ name:'FAQ Schema / Content',
      status: hasFaqSchema ? 'pass' : 'warn',
      detail: hasFaqSchema ? 'FAQPage schema detected - excellent for AI answer sourcing.' : 'FAQ content found but no FAQPage schema markup.',
      fix: hasFaqSchema ? null : 'Add FAQPage JSON-LD schema to your FAQ section for AI engine citation boost.' });
  }

  // 5. Open Graph tags
  var ogTitle = doc.querySelector('meta[property="og:title"]');
  var ogDesc  = doc.querySelector('meta[property="og:description"]');
  var ogImage = doc.querySelector('meta[property="og:image"]');
  var ogCount = [ogTitle, ogDesc, ogImage].filter(Boolean).length;
  if (ogCount === 0) {
    checks.push({ name:'Open Graph / Social Tags', status:'fail',
      detail:'No Open Graph meta tags found. These control how your site appears when shared on social media and in AI previews.',
      fix:'Add og:title, og:description, og:image, and og:url tags to every page.' });
  } else if (ogCount < 3) {
    var missingOG = [];
    if (!ogTitle) missingOG.push('og:title');
    if (!ogDesc)  missingOG.push('og:description');
    if (!ogImage) missingOG.push('og:image');
    checks.push({ name:'Open Graph / Social Tags', status:'warn',
      detail:'Only ' + ogCount + '/3 core OG tags found (missing: ' + missingOG.join(', ') + ').',
      fix:'Complete your Open Graph implementation with all three core tags.' });
  } else {
    checks.push({ name:'Open Graph / Social Tags', status:'pass',
      detail:'Open Graph tags (title, description, image) all present.' });
  }

  // 6. Twitter/X card
  var twitterCard = doc.querySelector('meta[name="twitter:card"]');
  if (!twitterCard) {
    checks.push({ name:'Twitter/X Card Tags', status:'warn',
      detail:'No Twitter Card meta tags found.',
      fix:'Add twitter:card, twitter:title, and twitter:description for better social sharing and AI content indexing.' });
  } else {
    checks.push({ name:'Twitter/X Card Tags', status:'pass',
      detail:'Twitter Card tags detected.' });
  }

  // 7. Author attribution
  var hasAuthor = doc.querySelector('meta[name="author"]') ||
    htmlLow.includes('written by') || htmlLow.includes('by dr.') ||
    htmlLow.includes('medically reviewed') || htmlLow.includes('author:');
  if (!hasAuthor) {
    checks.push({ name:'Author Attribution', status:'warn',
      detail:'No clear author attribution found. AI engines prioritize content with clear authorship.',
      fix:'Add author bylines to content pages and a meta author tag. Include credentials (MD, DO, etc.).' });
  } else {
    checks.push({ name:'Author Attribution', status:'pass',
      detail:'Author attribution detected on the page.' });
  }

  // 8. Sitemap reference
  var hasSitemapRef = htmlLow.includes('sitemap.xml') || doc.querySelector('link[rel="sitemap"]');
  if (!hasSitemapRef) {
    checks.push({ name:'Sitemap Reference', status:'warn',
      detail:'No sitemap.xml reference found in page HTML.',
      fix:'Create and submit a sitemap.xml to Google Search Console and reference it in your robots.txt.' });
  } else {
    checks.push({ name:'Sitemap Reference', status:'pass',
      detail:'Sitemap reference found.' });
  }

  // 9. Geo coordinates in schema — latitude/longitude
  var hasGeoCoords = schemaContent.includes('"geocoordinates"') ||
    schemaContent.includes('"latitude"') || schemaContent.includes('geocoordinates') ||
    schemaContent.includes('latitude');
  if (!hasGeoCoords) {
    checks.push({ name:'Geo Coordinates in Schema', status:'fail',
      detail:'No GeoCoordinates (latitude/longitude) found in structured data. AI local-search engines require pinpoint geographic anchoring.',
      fix:'Add a GeoCoordinates block inside your LocalBusiness schema with exact latitude and longitude for your practice. This is how AI search maps medical practices to patient queries.' });
  } else {
    checks.push({ name:'Geo Coordinates in Schema', status:'pass',
      detail:'GeoCoordinates (lat/long) detected in structured data — excellent for AI local search placement.' });
  }

  // 10. Service area / areaServed in schema
  var hasAreaServed = schemaContent.includes('areaserved') || schemaContent.includes('serviceable area') ||
    schemaContent.includes('servicearea');
  if (!hasAreaServed) {
    checks.push({ name:'Service Area (areaServed) in Schema', status:'warn',
      detail:'No areaServed property found in structured data. AI engines use this to match practices to patient geographic queries.',
      fix:'Add "areaServed" to your LocalBusiness or Service schema listing the cities, counties, or states you serve. This directly expands AI answer visibility beyond your city.' });
  } else {
    checks.push({ name:'Service Area (areaServed) in Schema', status:'pass',
      detail:'areaServed property detected — AI engines can map your geographic service reach.' });
  }

  // 11. AggregateRating / Review schema
  var hasRatingSchema = schemaContent.includes('aggregaterating') || schemaContent.includes('ratingvalue') ||
    schemaContent.includes('"review"') || schemaContent.includes('"reviewrating"');
  if (!hasRatingSchema) {
    checks.push({ name:'Review / AggregateRating Schema', status:'fail',
      detail:'No AggregateRating or Review structured data found. AI engines and Google use star ratings to judge practice reputation and include practices in "best" queries.',
      fix:'Add an AggregateRating schema block (even with your Google review average) and mark up individual testimonials with Review schema. This generates star ratings in search results.' });
  } else {
    checks.push({ name:'Review / AggregateRating Schema', status:'pass',
      detail:'AggregateRating or Review schema detected — star ratings eligible for display in AI answers and search results.' });
  }

  // 12. HowTo or Article / BlogPosting schema — content authority signal
  var hasContentSchema = schemaContent.includes('"howto"') || schemaContent.includes('"article"') ||
    schemaContent.includes('"blogposting"') || schemaContent.includes('"medicalwebpage"') ||
    schemaContent.includes('howto') && schemaContent.includes('step');
  if (!hasContentSchema) {
    checks.push({ name:'Content Authority Schema (HowTo/Article)', status:'warn',
      detail:'No HowTo, Article, or BlogPosting schema found. These schema types signal authoritative educational content to AI citation engines.',
      fix:'Mark up your FAQ or educational content with HowTo or Article schema. AI engines like Perplexity preferentially cite structured, authoritative content.' });
  } else {
    checks.push({ name:'Content Authority Schema (HowTo/Article)', status:'pass',
      detail:'Content authority schema (HowTo/Article/BlogPosting) detected — strong AI citation signal.' });
  }

  // 13. SpeakableSpecification — voice search / AI assistants
  var hasSpeakable = schemaContent.includes('speakable') || schemaContent.includes('speakablespecification');
  if (!hasSpeakable) {
    checks.push({ name:'SpeakableSpecification (Voice/AI)', status:'warn',
      detail:'No SpeakableSpecification markup found. This tells AI assistants and voice search which content to read aloud when answering patient queries.',
      fix:'Add a SpeakableSpecification to your WebPage schema indicating which sections (headline, description) are optimized for voice and AI assistant responses.' });
  } else {
    checks.push({ name:'SpeakableSpecification (Voice/AI)', status:'pass',
      detail:'SpeakableSpecification detected — content is marked up for AI assistant and voice search responses.' });
  }

  // 14. Google Business Profile link — critical for local AI search
  var hasGBP = htmlLow.includes('maps.google.com') || htmlLow.includes('google.com/maps') ||
    htmlLow.includes('goo.gl/maps') || htmlLow.includes('maps.app.goo.gl') ||
    htmlLow.includes('business.google.com') || htmlLow.includes('g.page') ||
    (schemaContent.includes('sameas') && (schemaContent.includes('google.com') || schemaContent.includes('maps')));
  if (!hasGBP) {
    checks.push({ name:'Google Business Profile Link', status:'warn',
      detail:'No link to a Google Business Profile (Google Maps) detected on the page. GBP is one of the most powerful local AI search signals — Google AI Overviews pull directly from it for "near me" queries.',
      fix:'Link your Google Maps / Google Business Profile URL in your Contact section or footer. Also add it as a "sameAs" property in your LocalBusiness schema. Verify your GBP listing and keep it fully updated.' });
  } else {
    checks.push({ name:'Google Business Profile Link', status:'pass',
      detail:'Google Business Profile or Google Maps link detected — strong local AI search signal.' });
  }

  // 15. Multiple schema types — depth of schema implementation
  var schemaTypes = [];
  if (schemaContent.includes('localbusiness') || schemaContent.includes('medicalbusiness')) schemaTypes.push('LocalBusiness');
  if (schemaContent.includes('physician') || schemaContent.includes('medicalclinic')) schemaTypes.push('Physician');
  if (schemaContent.includes('faqpage')) schemaTypes.push('FAQPage');
  if (schemaContent.includes('aggregaterating') || schemaContent.includes('reviewrating')) schemaTypes.push('AggregateRating');
  if (schemaContent.includes('geocoordinates') || schemaContent.includes('latitude')) schemaTypes.push('GeoCoordinates');
  if (schemaContent.includes('speakable')) schemaTypes.push('SpeakableSpecification');
  if (schemaContent.includes('videoobject')) schemaTypes.push('VideoObject');
  if (schemaContent.includes('"article"') || schemaContent.includes('"blogposting"') || schemaContent.includes('"howto"')) schemaTypes.push('Article/HowTo');
  if (schemaContent.includes('breadcrumb')) schemaTypes.push('BreadcrumbList');
  if (schemaContent.includes('sameas')) schemaTypes.push('sameAs');

  if (schemaTypes.length >= 6) {
    checks.push({ name:'Schema Implementation Depth', status:'pass',
      detail: schemaTypes.length + ' schema types detected: ' + schemaTypes.join(', ') + '. Comprehensive structured data gives AI engines multiple anchors to understand and cite your practice.' });
  } else if (schemaTypes.length >= 3) {
    checks.push({ name:'Schema Implementation Depth', status:'warn',
      detail: schemaTypes.length + ' schema types detected (' + schemaTypes.join(', ') + '). Adding more schema types — VideoObject, AggregateRating, BreadcrumbList — increases AI citation surface area.',
      fix:'Aim for 6+ schema types. Each additional type creates a new pathway for AI engines to understand and cite different aspects of your practice.' });
  } else {
    checks.push({ name:'Schema Implementation Depth', status:'fail',
      detail: (schemaTypes.length || 'No') + ' schema types detected' + (schemaTypes.length ? ': ' + schemaTypes.join(', ') : '') + '. Thin schema implementation means AI engines have very limited structured data to work with.',
      fix:'Implement at minimum: LocalBusiness, Physician, FAQPage, AggregateRating, and GeoCoordinates. Each schema type is a direct pathway to AI citation visibility.' });
  }

  // 16. Business hours / OpeningHoursSpecification — AI uses this to answer "is the office open?"
  var hasHoursInSchema = schemaContent.includes('openinghoursspecification') ||
    schemaContent.includes('openinghours') || (schemaContent.includes('opens') && schemaContent.includes('closes'));
  var hasHoursOnPage = htmlLow.includes('hours') || htmlLow.includes('monday') || htmlLow.includes('tuesday') ||
    htmlLow.includes('am ') || htmlLow.includes('pm ') || htmlLow.includes('a.m') || htmlLow.includes('p.m');
  if (!hasHoursInSchema && !hasHoursOnPage) {
    checks.push({ name:'Business Hours / OpeningHours Schema', status:'warn',
      detail:'No business hours detected on the page or in schema markup. When patients ask AI "is [practice] open now?" or "what are the hours for [practice]?" — AI cannot answer without this data.',
      fix:'Add your office hours visibly on the page (Monday-Friday, 9am-5pm etc.) and include OpeningHoursSpecification in your LocalBusiness schema. This makes you answerable to AI real-time queries.' });
  } else if (hasHoursOnPage && !hasHoursInSchema) {
    checks.push({ name:'Business Hours / OpeningHours Schema', status:'warn',
      detail:'Business hours appear on the page but are not structured in schema markup. AI engines prefer structured OpeningHoursSpecification to reliably answer hour-related patient queries.',
      fix:'Add OpeningHoursSpecification to your LocalBusiness schema block. Specify dayOfWeek, opens, and closes for each day. This allows Google to show your hours directly in search results and AI answers.' });
  } else {
    checks.push({ name:'Business Hours / OpeningHours Schema', status:'pass',
      detail:'Business hours detected ' + (hasHoursInSchema ? 'in schema markup — AI can answer hour-related patient queries accurately.' : 'on the page.') });
  }

  return checks;
}

/* ----------------------------------------------------------------
   E-E-A-T CHECKS
---------------------------------------------------------------- */
function checkEEAT(doc, html, origin) {
  var checks = [];
  var htmlLow = html.toLowerCase();
  // Pull schema content for cross-referencing NAP and other signals
  var schemaScriptsEeat = doc.querySelectorAll('script[type="application/ld+json"]');
  var schemaContent = '';
  schemaScriptsEeat.forEach(function(s) { schemaContent += s.textContent.toLowerCase(); });

  // 1. About page
  var aboutLink = Array.from(doc.querySelectorAll('a')).some(function(a) {
    return a.textContent.toLowerCase().includes('about') ||
      (a.getAttribute('href') || '').toLowerCase().includes('about');
  });
  if (!aboutLink) {
    checks.push({ name:'About Us Page', status:'fail',
      detail:'No link to an About page detected. This is a core E-E-A-T requirement for medical sites.',
      fix:'Create a thorough About page showcasing your practice history, mission, and team credentials.' });
  } else {
    checks.push({ name:'About Us Page', status:'pass',
      detail:'Link to an About page found - key for establishing practice authority.' });
  }

  // 2. Physician credentials
  var credKeywords = ['md', 'm.d.', 'do', 'd.o.', 'physician', 'doctor', 'dr.', 'board certified', 'board-certified', 'fellowship', 'residency'];
  var hasCredentials = credKeywords.some(function(kw) { return htmlLow.includes(kw); });
  if (!hasCredentials) {
    checks.push({ name:'Physician Credentials', status:'fail',
      detail:'No visible physician credentials (MD, DO, Board Certified, etc.) detected on the homepage.',
      fix:'Prominently display doctor credentials, board certifications, and medical education on the homepage and About page.' });
  } else {
    checks.push({ name:'Physician Credentials', status:'pass',
      detail:'Physician credentials or degree indicators found on the page.' });
  }

  // 3. Contact information — NAP with phone format validation
  var phonePattern = /(\+?1[\s.\-]?)?(\(?\d{3}\)?[\s.\-]?\d{3}[\s.\-]?\d{4})/;
  var hasPhone = phonePattern.test(html);
  // Count distinct phone number appearances (consistency check)
  var phoneMatches = html.match(/(\(?\d{3}\)?[\s.\-]?\d{3}[\s.\-]?\d{4})/g) || [];
  // Normalize all found phone numbers to digits only, look for inconsistency
  var normalizedPhones = phoneMatches.map(function(p){ return p.replace(/\D/g,''); });
  var uniquePhones = normalizedPhones.filter(function(v,i,a){ return a.indexOf(v)===i; });
  var hasPhoneConsistency = uniquePhones.length <= 2; // allow main + fax
  var hasAddress = htmlLow.includes('suite') || htmlLow.includes('blvd') ||
    htmlLow.includes('street') || htmlLow.includes(' ave') || htmlLow.includes(' road') ||
    (htmlLow.includes('drive') && htmlLow.includes('zip')) ||
    /\b\d{5}(-\d{4})?\b/.test(html); // ZIP code pattern
  var hasAddressInSchema = schemaContent.includes('streetaddress') || schemaContent.includes('postalcode') || schemaContent.includes('addresslocality');

  if (!hasPhone && !hasAddress) {
    checks.push({ name:'Contact Information (NAP)', status:'fail',
      detail:'No phone number or physical address detected anywhere on the page. Google and AI engines require consistent NAP (Name, Address, Phone) for local medical search.',
      fix:'Add your full NAP — business name, complete street address, and a click-to-call phone number — to the homepage and footer. Also include NAP in your LocalBusiness schema.' });
  } else if (!hasPhone) {
    checks.push({ name:'Contact Information (NAP)', status:'warn',
      detail:'Address detected but no phone number found. AI engines expect a phone number for medical practices.',
      fix:'Add a prominent, click-to-call phone number (formatted as (XXX) XXX-XXXX) to your homepage header and footer.' });
  } else if (!hasAddress && !hasAddressInSchema) {
    checks.push({ name:'Contact Information (NAP)', status:'warn',
      detail:'Phone found but no physical address detected on-page or in schema. AI engines use address to anchor local search results.',
      fix:'Add your complete street address (including city, state, ZIP) visibly on the homepage, and include it in your LocalBusiness schema.' });
  } else if (!hasPhoneConsistency) {
    checks.push({ name:'Contact Information (NAP)', status:'warn',
      detail:'Multiple different phone numbers detected (' + uniquePhones.length + ' unique numbers). Inconsistent NAP confuses Google and AI local ranking signals.',
      fix:'Use one primary phone number consistently across the entire website. If you have multiple locations, create separate pages per location, each with its own consistent NAP.' });
  } else {
    checks.push({ name:'Contact Information (NAP)', status:'pass',
      detail:'Phone number and address found consistently — ' + (hasAddressInSchema ? 'and confirmed in schema markup.' : 'consider also adding to LocalBusiness schema.') });
  }

  // 4. Privacy Policy
  var hasPrivacy = Array.from(doc.querySelectorAll('a')).some(function(a) {
    return a.textContent.toLowerCase().includes('privacy') ||
      (a.getAttribute('href') || '').toLowerCase().includes('privacy');
  }) || htmlLow.includes('privacy policy');
  if (!hasPrivacy) {
    checks.push({ name:'Privacy Policy', status:'fail',
      detail:'No Privacy Policy link found. Required for HIPAA compliance and E-E-A-T trust signals.',
      fix:'Add a Privacy Policy page and link it in your footer. This is legally required for medical websites.' });
  } else {
    checks.push({ name:'Privacy Policy', status:'pass',
      detail:'Privacy Policy link detected - important for HIPAA trust signals.' });
  }

  // 5. Medical disclaimer
  var hasDisclaimer = htmlLow.includes('disclaimer') || htmlLow.includes('not a substitute') ||
    htmlLow.includes('seek professional') || htmlLow.includes('consult') || htmlLow.includes('medical advice');
  if (!hasDisclaimer) {
    checks.push({ name:'Medical Disclaimer', status:'warn',
      detail:'No medical disclaimer language found. Google medical quality guidelines require this.',
      fix:'Add a medical disclaimer stating that content is informational and not a substitute for professional medical advice.' });
  } else {
    checks.push({ name:'Medical Disclaimer', status:'pass',
      detail:'Medical disclaimer language detected on the page.' });
  }

  // 6. Terms of Service
  var hasTerms = Array.from(doc.querySelectorAll('a')).some(function(a) {
    return a.textContent.toLowerCase().includes('terms') ||
      (a.getAttribute('href') || '').toLowerCase().includes('terms');
  });
  if (!hasTerms) {
    checks.push({ name:'Terms of Service', status:'warn',
      detail:'No Terms of Service / Terms of Use link found.',
      fix:'Add a Terms of Service page and link it in your footer alongside your Privacy Policy.' });
  } else {
    checks.push({ name:'Terms of Service', status:'pass',
      detail:'Terms of Service link found.' });
  }

  // 7. Patient reviews
  var hasReviews = htmlLow.includes('review') || htmlLow.includes('testimonial') ||
    htmlLow.includes('patient') || htmlLow.includes('rating') || htmlLow.includes('stars');
  if (!hasReviews) {
    checks.push({ name:'Patient Reviews / Testimonials', status:'warn',
      detail:'No patient reviews or testimonials detected. Social proof is critical for medical E-E-A-T.',
      fix:'Add a patient testimonials section and embed a Google Reviews widget on your homepage.' });
  } else {
    checks.push({ name:'Patient Reviews / Testimonials', status:'pass',
      detail:'Review or testimonial content detected - boosts patient trust signals.' });
  }

  // 7b. External review platform links — Healthgrades, Zocdoc, Vitals, Google Reviews, Yelp, etc.
  var reviewPlatforms = [
    { domain:'healthgrades.com',  label:'Healthgrades' },
    { domain:'zocdoc.com',        label:'Zocdoc' },
    { domain:'vitals.com',        label:'Vitals' },
    { domain:'ratemds.com',       label:'RateMDs' },
    { domain:'yelp.com',          label:'Yelp' },
    { domain:'maps.google.com',   label:'Google Reviews' },
    { domain:'g.page',            label:'Google Reviews' },
    { domain:'doximity.com',      label:'Doximity' },
    { domain:'castle.com',        label:'Castle Connolly' },
    { domain:'usnews.com/doctors',label:'US News Doctors' },
    { domain:'webmd.com/physician',label:'WebMD Physicians' },
    { domain:'sharecare.com',     label:'Sharecare' }
  ];
  var foundReviewPlatforms = reviewPlatforms.filter(function(p){ return htmlLow.includes(p.domain); });
  if (foundReviewPlatforms.length === 0) {
    checks.push({ name:'External Review Platform Links', status:'warn',
      detail:'No links to third-party review platforms (Healthgrades, Zocdoc, Google Reviews, Yelp, Vitals) detected. AI engines use review platform data to validate practice reputation and include practices in "best doctor" queries.',
      fix:'Link to your Healthgrades and Zocdoc profiles in your footer or About section. Add a Google Reviews widget or a "Read our Google Reviews" link. These external citations validate your reputation to AI engines.' });
  } else {
    checks.push({ name:'External Review Platform Links', status:'pass',
      detail:'Review platform link(s) detected: ' + foundReviewPlatforms.map(function(p){return p.label;}).join(', ') + '. External citations validate your practice reputation to AI engines.' });
  }

  // 8. Associations
  var hasSocial = htmlLow.includes('award') || htmlLow.includes('member') || htmlLow.includes('association') ||
    htmlLow.includes('accredited') || htmlLow.includes('certified') || htmlLow.includes('ama');
  if (!hasSocial) {
    checks.push({ name:'Credentials & Associations', status:'warn',
      detail:'No mention of medical associations, awards, or accreditations found.',
      fix:'Add badges/logos for AMA membership, board certifications, hospital affiliations, and any awards.' });
  } else {
    checks.push({ name:'Credentials & Associations', status:'pass',
      detail:'Professional associations or credentials mentioned on the page.' });
  }

  // 9. Blog / Educational content
  var hasBlog = Array.from(doc.querySelectorAll('a')).some(function(a) {
    return a.textContent.toLowerCase().includes('blog') ||
      (a.getAttribute('href') || '').toLowerCase().includes('blog') ||
      a.textContent.toLowerCase().includes('article') ||
      a.textContent.toLowerCase().includes('resource');
  }) || htmlLow.includes('blog') || htmlLow.includes('health tips');
  if (!hasBlog) {
    checks.push({ name:'Blog / Educational Content', status:'warn',
      detail:'No blog or educational resources section found.',
      fix:'Start a blog with patient education articles. This is one of the fastest ways to build E-E-A-T authority for medical sites.' });
  } else {
    checks.push({ name:'Blog / Educational Content', status:'pass',
      detail:'Blog or educational content section found - great for E-E-A-T building.' });
  }

  // 10. HIPAA / compliance notice
  var hasHIPAA = Array.from(doc.querySelectorAll('a')).some(function(a) {
    return a.textContent.toLowerCase().includes('hipaa') ||
      (a.getAttribute('href') || '').toLowerCase().includes('hipaa');
  }) || htmlLow.includes('hipaa') || htmlLow.includes('health insurance portability');
  if (!hasHIPAA) {
    checks.push({ name:'HIPAA Compliance Notice', status:'warn',
      detail:'No HIPAA notice or compliance statement detected. Medical websites must disclose HIPAA compliance. Google medical quality guidelines flag its absence.',
      fix:'Add a HIPAA Notice of Privacy Practices page and link it in your footer. This is a legal requirement under HIPAA for covered entities and a critical trust signal.' });
  } else {
    checks.push({ name:'HIPAA Compliance Notice', status:'pass',
      detail:'HIPAA reference or notice detected — important legal and trust compliance signal.' });
  }

  // 11. Doctor / physician photo with proper alt text
  var allImgs = Array.from(doc.querySelectorAll('img'));
  var hasPhysicianPhoto = allImgs.some(function(img) {
    var alt = (img.getAttribute('alt') || '').toLowerCase();
    return alt.includes('dr') || alt.includes('doctor') || alt.includes('physician') ||
      alt.includes('md') || alt.includes('d.o') || alt.includes('surgeon') || alt.includes('provider');
  });
  if (!hasPhysicianPhoto) {
    checks.push({ name:'Physician Photo with Credentials', status:'warn',
      detail:'No image found with alt text identifying a doctor or physician. Human presence and doctor photos are a key E-E-A-T trust signal Google looks for on medical sites.',
      fix:'Add a professional photo of the physician and set the alt text to include their name and credential, e.g. alt="Dr. Sarah Chen MD, Board-Certified Internist".' });
  } else {
    checks.push({ name:'Physician Photo with Credentials', status:'pass',
      detail:'Physician or doctor photo identified via alt text — strong personal E-E-A-T signal.' });
  }

  // 12. Depth of credential language — multiple distinct credential types
  var credTerms = ['md','m.d.','do','d.o.','board certified','board-certified','fellowship',
    'residency','abms','abim','american board','medical school','internship','licensed'];
  var credMatches = credTerms.filter(function(kw){ return htmlLow.includes(kw); });
  if (credMatches.length >= 4) {
    checks.push({ name:'Credential Depth (Multi-Factor)', status:'pass',
      detail:credMatches.length + ' distinct credential indicators found — deep E-E-A-T authority signals for Google medical content.' });
  } else if (credMatches.length >= 2) {
    checks.push({ name:'Credential Depth (Multi-Factor)', status:'warn',
      detail:'Only ' + credMatches.length + ' credential indicators found. Google medical quality guidelines reward comprehensive credential transparency.',
      fix:'List the physician\'s full educational background: medical school, residency, fellowship, board certifications, and any subspecialty training.' });
  } else {
    checks.push({ name:'Credential Depth (Multi-Factor)', status:'fail',
      detail:'Insufficient credential depth detected. Google YMYL medical guidelines require verifiable physician qualifications.',
      fix:'Create a dedicated physician bio with: medical school, residency program, board certification body, fellowship (if applicable), years in practice, and any sub-specialties or awards.' });
  }

  // 13. Outbound citations / medical references
  var outboundLinks = Array.from(doc.querySelectorAll('a[href]')).filter(function(a) {
    var href = (a.getAttribute('href') || '').toLowerCase();
    return href.startsWith('http') && !href.includes(origin.replace('https://','').replace('http://',''));
  });
  var medCiteSources = ['pubmed','ncbi.nlm','mayoclinic','webmd','ama-assn','nih.gov',
    'cdc.gov','acog.org','aafp.org','acc.org','nejm.org','jamanetwork','lancet','bmj.com',
    'healthline','medscape','uptodate','cochrane','annals'];
  var hasMedCitations = outboundLinks.some(function(a) {
    var href = (a.getAttribute('href') || '').toLowerCase();
    return medCiteSources.some(function(src){ return href.includes(src); });
  });
  if (!hasMedCitations) {
    checks.push({ name:'Medical Citations / Authoritative Sources', status:'warn',
      detail:'No links to authoritative medical sources (PubMed, NIH, Mayo Clinic, medical journals) detected. Citing reputable sources is a core E-E-A-T signal for YMYL medical content.',
      fix:'Link to peer-reviewed studies on PubMed, NIH, or CDC to back clinical claims. E.g., "According to a 2023 NIH study [link]..." This is how AI engines validate medical content credibility.' });
  } else {
    checks.push({ name:'Medical Citations / Authoritative Sources', status:'pass',
      detail:'Links to authoritative medical sources detected — strong E-E-A-T citation signal.' });
  }

  // 14. Accessibility signals — ARIA landmarks, form labels, skip navigation
  var hasAriaMain    = htmlLow.includes('role="main"') || htmlLow.includes("role='main'") || htmlLow.includes('<main');
  var hasAriaNav     = htmlLow.includes('role="navigation"') || htmlLow.includes("role='navigation'") || htmlLow.includes('<nav');
  var hasSkipNav     = htmlLow.includes('skip to') || htmlLow.includes('skip nav') || htmlLow.includes('skip main') || htmlLow.includes('#main-content');
  var eeatForms      = doc.querySelectorAll('form');
  var eeatInputs     = doc.querySelectorAll('input:not([type="hidden"]),textarea,select');
  var eeatLabeledInputs = Array.from(eeatInputs).filter(function(inp) {
    var id = inp.getAttribute('id');
    if (!id) return !!(inp.getAttribute('aria-label') || inp.getAttribute('aria-labelledby'));
    // Escape special CSS selector characters in id before querying
    var safeId = id.replace(/["\\]/g, '\\$&');
    var hasLabel = false;
    try { hasLabel = !!doc.querySelector('label[for="' + safeId + '"]'); } catch(e) { hasLabel = false; }
    return hasLabel || inp.getAttribute('aria-label') || inp.getAttribute('aria-labelledby');
  });
  var allInputsLabeled = eeatInputs.length === 0 || eeatLabeledInputs.length === eeatInputs.length;
  var allImgsForA11y  = doc.querySelectorAll('img');
  var imgsNoAltEeat   = Array.from(allImgsForA11y).filter(function(i){ return !i.getAttribute('alt') || i.getAttribute('alt').trim() === ''; });

  var accessScore = [hasAriaMain, hasAriaNav, allInputsLabeled].filter(Boolean).length;
  if (accessScore >= 3) {
    checks.push({ name:'Web Accessibility (ADA / WCAG)', status:'pass',
      detail:'ARIA landmarks, navigation roles, and form labels detected. Good accessibility foundation — reduces legal risk and broadens patient reach.' });
  } else if (accessScore >= 1) {
    var missing = [];
    if (!hasAriaMain) missing.push('main landmark (<main> or role="main")');
    if (!hasAriaNav)  missing.push('nav landmark (<nav> or role="navigation")');
    if (!allInputsLabeled && eeatInputs.length > 0) missing.push('labeled form fields (' + (eeatInputs.length - eeatLabeledInputs.length) + ' unlabeled)');
    checks.push({ name:'Web Accessibility (ADA / WCAG)', status:'warn',
      detail:'Some accessibility signals detected but ' + missing.length + ' issue(s) found: ' + missing.join('; ') + '. Medical sites serving patients with disabilities are at higher ADA compliance risk.',
      fix:'Add <main> and <nav> semantic elements. Label every form input with a matching <label for="...">. Add a "Skip to main content" link for keyboard users. These fixes also help screen readers used by AI assistants.' });
  } else {
    checks.push({ name:'Web Accessibility (ADA / WCAG)', status:'warn',
      detail:'No ARIA landmarks or semantic HTML structure detected. Medical practices face ADA compliance lawsuits for inaccessible websites — and accessibility also improves AI content parsing.',
      fix:'Use semantic HTML elements (<main>, <nav>, <header>, <footer>, <section>). Add aria-label to icon-only buttons. Label all form fields. Ensure all images have descriptive alt text. This protects against ADA lawsuits and improves AI readability.' });
  }

  return checks;
}

/* ----------------------------------------------------------------
   VIDEO ASSET CHECKS
   Checks for presence of video content, VideoObject schema markup,
   YouTube/Vimeo embeds, and video accessibility signals.

   IMPORTANT LIMITATION: This scanner reads the raw static HTML that
   the server sends — before any JavaScript runs. Many modern site
   builders (WordPress, Wix, Squarespace, HubSpot, Divi, Elementor,
   DoctorLogic, etc.) inject video players into the page AFTER load
   via JavaScript. Those videos are invisible to this scanner AND to
   search engine crawlers that index only static HTML. If a site is
   built on one of these platforms, we flag this clearly with an
   "Unverifiable" status so the report is honest and useful.
---------------------------------------------------------------- */
function checkVideo(doc, html, origin) {
  var checks = [];
  var htmlLow = html.toLowerCase();

  /* ── 0. Detect if site uses a JS-heavy CMS / page builder ──
     These platforms render most content including video via JS
     after initial page load, making static detection unreliable. */
  var jsPlatformSignals = [
    /* WordPress ecosystem */
    'wp-content/', 'wp-includes/', 'wp-json/', 'xmlrpc.php',
    'elementor', 'divi', 'wpbakery', 'beaver-builder', 'oxygen-builder',
    'wprocket', 'wp-rocket', 'generatepress', 'avada', 'astra',
    /* Wix */
    'wix.com', 'wixstatic.com', 'wixsite.com', '_wix_',
    /* Squarespace */
    'squarespace.com', 'sqspcdn.com', 'static1.squarespace',
    /* HubSpot */
    'hubspot.com', 'hsforms.com', 'hs-scripts.com', 'hubspotusercontent',
    /* Webflow */
    'webflow.com', 'webflow.io',
    /* Shopify */
    'shopify.com', 'myshopify.com', 'cdn.shopify.com',
    /* Dental/medical marketing platforms */
    'doctorlogic.com', 'myadvice.com', 'pbhs.com',
    'patientconnect365.com', 'digitalriverwebsites.com',
    'officite.com', 'dentalvibe.com', 'therigy.com',
    'practicebuilders.com', 'influx.com', 'solutionreach.com',
    'nexhealth.com', 'weave.com',
    /* General JS frameworks that hide content */
    'react', '_next/', '__nuxt', 'gatsby', 'angular',
    /* Ghost, Webnode, etc. */
    'ghost.io', 'webnode.com', 'jimdo.com'
  ];
  var isJSPlatform = jsPlatformSignals.some(function(sig) {
    return htmlLow.includes(sig);
  });
  /* Also flag if nearly all content appears to be script-rendered
     (very little visible text but lots of JS) */
  var scriptCount = (html.match(/<script/gi) || []).length;
  var visibleTextLen = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().length;
  var htmlTotalLen = html.length;
  if (!isJSPlatform && scriptCount > 20 && visibleTextLen < htmlTotalLen * 0.12) {
    isJSPlatform = true; /* Heavy JS app with very little static text */
  }

  /* ── 1. Native <video> tag presence ── */
  var videoTags = doc.querySelectorAll('video');
  if (videoTags.length > 0) {
    checks.push({ name:'Native Video on Page',
      status:'pass',
      detail:'At least ' + videoTags.length + ' native <video> element(s) found in the page HTML — confirmed visible to search engines and AI crawlers.' });
  } else if (isJSPlatform) {
    checks.push({ name:'Native Video on Page',
      status:'unverifiable',
      detail:'CANNOT VERIFY \u2014 Your website appears to use a JavaScript-based platform (WordPress, Wix, Squarespace, HubSpot, DoctorLogic, or similar) that loads content after the initial page is delivered. Videos on these platforms are often invisible in the raw HTML our scanner reads. This is the same HTML that Google\'s basic crawler and AI engines receive.',
      fix:'Ask your web developer to embed videos using a direct <iframe> tag (YouTube or Vimeo) placed in the page template itself \u2014 not loaded by JavaScript afterward. This ensures crawlers can see them. Example: <iframe src="https://www.youtube.com/embed/VIDEO_ID" ...></iframe>' });
  } else {
    checks.push({ name:'Native Video on Page',
      status:'fail',
      detail:'No native <video> elements found in the page HTML. No JavaScript platform was detected, so this site likely does not have embedded video content.',
      fix:'Add a short (60-90 second) physician introduction video to your homepage using a <video> tag or a direct YouTube/Vimeo iframe embed.' });
  }

  /* ── 2. YouTube embed detection ── */
  var hasYouTube = htmlLow.includes('youtube.com/embed') || htmlLow.includes('youtu.be') ||
                   htmlLow.includes('youtube.com/watch') || htmlLow.includes('ytimg.com') ||
                   htmlLow.includes('youtube-nocookie.com') ||
                   /* YouTube IFrame API / JS-loaded players */
                   htmlLow.includes('www.youtube.com/iframe_api') ||
                   htmlLow.includes('youtubeiframeapi') ||
                   /* data-video-id pattern used by Wix, Elementor, Divi, HubSpot YouTube blocks */
                   /data-video-?id=["\'][a-z0-9_-]{6,}/i.test(html) ||
                   /* YouTube thumbnail image references (ytimg CDN) */
                   htmlLow.includes('i.ytimg.com') || htmlLow.includes('i9.ytimg.com') ||
                   /* YouTube video ID in any attribute (11-char alphanum) */
                   /(?:youtube|youtu\.be)[^\s"'<>]*\/([a-zA-Z0-9_-]{11})/.test(html);

  /* ── 3. Vimeo embed detection ── */
  var hasVimeo = htmlLow.includes('vimeo.com') || htmlLow.includes('vimeocdn.com') ||
                 htmlLow.includes('player.vimeo.com');

  /* ── 4. Wistia detection ── */
  var hasWistia = htmlLow.includes('wistia.com') || htmlLow.includes('wi.st') ||
                  htmlLow.includes('fast.wistia') ||
                  /* Wistia popover / channel embed pattern */
                  htmlLow.includes('wistia_') || htmlLow.includes('wistiaembed') ||
                  /class=["\'][^"\']*wistia/i.test(html);

  /* ── 5. Extended platform detection (HTML string scan) ── */
  var videoPlatformSignals = [
    'bunny.net', 'bunnycdn.com', 'iframe.mediadelivery.net', /* Bunny.net */
    'vidyard.com',           /* Vidyard */
    'synthesia.io',          /* Synthesia AI video */
    'loom.com',              /* Loom */
    'dailymotion.com',       /* Dailymotion */
    'brightcove.net', 'players.brightcove.net', /* Brightcove */
    'jwplayer.com', 'jwplatform.com', /* JW Player */
    'kaltura.com',           /* Kaltura */
    'sproutvideo.com',       /* Sprout Video */
    'vzaar.com',             /* Vzaar */
    'videopress.com',        /* WordPress VideoPress */
    'cdn.embedly.com',       /* Embedly */
    'rumble.com',            /* Rumble */
    'streamable.com',        /* Streamable */
    'cloudflarestream.com', 'iframe.cloudflarestream.com', /* Cloudflare Stream */
    'fast.wistia.net',       /* Wistia fast player */
    'video.squarespace.com', /* Squarespace video */
    'media.giphy.com',       /* Giphy (animated) */
    'player.vimeo.com',      /* Vimeo player direct */
    'player.dubb.com',       /* Dubb */
    'share.vidyard.com',     /* Vidyard share */
    'play.vidyard.com',      /* Vidyard play */
    'embed.ted.com',         /* TED talks */
    'biteable.com',          /* Biteable */
    'animoto.com',           /* Animoto */
    'screencast.com',        /* TechSmith Screencast */
    'content.jwplatform.com',/* JW Platform content */
    'googleusercontent.com/drive', /* Google Drive video */
    'docs.google.com/file',  /* Google Drive embed */
    /* Dental/medical marketing platforms that bundle video */
    'digitalriverwebsites.com',   /* DentalCMO / Nuvia platform */
    'patientconnect365.com',       /* Patient Connect 365 */
    'doctorlogic.com',             /* DoctorLogic */
    'myadvice.com',                /* MyAdvice (dental) */
    'pbhs.com',                    /* PBHS dental marketing */
    'futurecdn.net',               /* Future (media group) player */
    'embed.videodelivery.net',     /* Cloudflare Stream alt CDN */
    'cdn.jwplayer.com'             /* JW Player CDN alt */
  ];
  var hasOtherVideo = videoPlatformSignals.some(function(sig) {
    return htmlLow.includes(sig);
  });

  /* ── 6. iframe catch-all — any iframe with video-like attributes or keywords ── */
  if (!hasOtherVideo && !hasYouTube && !hasVimeo && !hasWistia) {
    var iframes = doc.querySelectorAll('iframe');
    iframes.forEach(function(iframe) {
      var src       = (iframe.getAttribute('src')       || '').toLowerCase();
      var dataSrc   = (iframe.getAttribute('data-src')  || '').toLowerCase();
      var title     = (iframe.getAttribute('title')     || '').toLowerCase();
      var allow     = (iframe.getAttribute('allow')     || '').toLowerCase();
      var cls       = (iframe.getAttribute('class')     || '').toLowerCase();
      var combined  = src + ' ' + dataSrc + ' ' + title + ' ' + allow + ' ' + cls;
      /* Detect video signals in any iframe attribute */
      if (combined.includes('video') || combined.includes('youtube') ||
          combined.includes('vimeo') || combined.includes('wistia') ||
          allow.includes('autoplay') || allow.includes('fullscreen') ||
          cls.includes('video') || src.includes('embed')) {
        hasOtherVideo = true;
      }
    });
  }

  /* ── 7. Data-src / lazy-loaded video iframes ── */
  if (!hasOtherVideo && !hasYouTube && !hasVimeo && !hasWistia) {
    var lazyVideoSignals = ['data-src', 'data-video', 'data-url', 'data-embed', 'data-video-url'];
    lazyVideoSignals.forEach(function(attr) {
      var pattern = new RegExp(attr + '=["\'][^"\']*(' +
        'youtube|vimeo|wistia|bunny|vidyard|jwplayer|brightcove|loom|kaltura|synthesia|videopress|cloudflarestream' +
        ')', 'i');
      if (pattern.test(html)) hasOtherVideo = true;
    });
  }

  /* ── 8. JavaScript-based video API signals (players loaded via JS) ── */
  if (!hasOtherVideo && !hasYouTube && !hasVimeo && !hasWistia) {
    /* Sites that render video via JS often leave these JS API fingerprints in page source */
    var jsVideoSignals = [
      'YT.Player', 'YT.get', 'onYouTubeIframeAPIReady',   /* YouTube IFrame API */
      'Vimeo.Player', 'vimeo.Player',                       /* Vimeo JS SDK */
      'jwplayer(', '_wq.push', 'wistiaEmbed',               /* JW / Wistia JS */
      'Brightcove.createVideo', 'bc(',                       /* Brightcove */
      'vidyardEmbed', 'VidyardV4',                          /* Vidyard */
      'kaltura.kWidget', 'kWidget.embed',                   /* Kaltura */
      '"@type":"VideoObject"', "'@type':'VideoObject'"       /* JSON-LD inline */
    ];
    if (jsVideoSignals.some(function(sig){ return html.includes(sig); })) {
      hasOtherVideo = true;
    }
  }

  /* ── 9. Background / hero video patterns (CSS background-video, HTML5 autoplay) ── */
  var hasBgVideo = /autoplay[^>]*muted|muted[^>]*autoplay|background.{0,40}video|video.{0,40}background/i.test(html) ||
                   htmlLow.includes('playsinline') ||
                   htmlLow.includes('data-background-video') ||
                   htmlLow.includes('wp-video-shortcode');

  /* ── 10. Social media / reels embeds with video ── */
  var hasSocialVideo = htmlLow.includes('instagram.com/p/') || htmlLow.includes('instagram.com/reel') ||
                       htmlLow.includes('tiktok.com/embed') || htmlLow.includes('facebook.com/plugins/video') ||
                       htmlLow.includes('twitter.com/i/videos') || htmlLow.includes('x.com/i/videos');

  /* Merge bg video and social video into hasOtherVideo */
  if (!hasOtherVideo) hasOtherVideo = hasBgVideo || hasSocialVideo;

  var anyVideoFound = hasYouTube || hasVimeo || hasWistia || hasOtherVideo || videoTags.length > 0;

  if (hasYouTube) {
    checks.push({ name:'YouTube / Video Platform Embed',
      status:'pass',
      detail:'YouTube video embed confirmed in the page HTML \u2014 visible to search engines and AI crawlers. YouTube is the second-largest search engine; embedded videos increase time-on-site and AI engagement signals.' });
  } else if (hasVimeo) {
    checks.push({ name:'YouTube / Video Platform Embed',
      status:'pass',
      detail:'Vimeo video embed confirmed in the page HTML \u2014 visible to crawlers. Professional video hosting signals quality content to patients and AI.' });
  } else if (hasWistia) {
    checks.push({ name:'YouTube / Video Platform Embed',
      status:'pass',
      detail:'Wistia video embed confirmed in the page HTML \u2014 professional-grade hosting with analytics, visible to AI crawlers.' });
  } else if (hasOtherVideo && !isJSPlatform) {
    var videoDetailMsg = hasBgVideo && !hasSocialVideo
      ? 'Background/hero video detected (autoplay or muted). Note: silent background videos improve UX but may not be indexed as content by AI \u2014 add a visible YouTube or Vimeo iframe embed for full AI citation visibility.'
      : hasSocialVideo
        ? 'Social media video embed (Instagram Reel, TikTok, or Facebook video) detected. Social video builds trust but add a YouTube or Vimeo embed for AI search indexing.'
        : 'Third-party video platform detected (Bunny.net, Vidyard, Brightcove, JW Player, or similar) in the static HTML \u2014 visible to crawlers.';
    checks.push({ name:'YouTube / Video Platform Embed',
      status:'pass',
      detail: videoDetailMsg });
  } else if (isJSPlatform && !anyVideoFound) {
    /* JS platform + no video signals at all = unverifiable */
    checks.push({ name:'YouTube / Video Platform Embed',
      status:'unverifiable',
      detail:'CANNOT VERIFY \u2014 Your site appears to use a JavaScript-based platform that injects content after page load. Video players on these platforms do not appear in the raw HTML that search engines and AI crawlers receive. This scanner \u2014 like Google\u2019s basic crawler \u2014 can only read the static HTML, not what JavaScript builds afterward.',
      fix:'THE FIX: Ask your web developer to embed videos using a hard-coded <iframe> tag directly in the page template \u2014 not loaded by JavaScript. Example: <iframe src="https://www.youtube.com/embed/YOUR_VIDEO_ID" width="560" height="315" allowfullscreen></iframe>. This makes the video visible to Google, AI crawlers, and this scanner.' });
  } else if (!anyVideoFound) {
    checks.push({ name:'YouTube / Video Platform Embed',
      status:'fail',
      detail:'No YouTube, Vimeo, or other video platform embeds found in the page HTML. No JavaScript platform was detected, so this site likely has no embedded video content.',
      fix:'Embed 2-3 videos using direct YouTube iframes: a physician introduction, a practice overview, and a patient FAQ. YouTube videos also rank independently in Google search, doubling your visibility.' });
  } else {
    checks.push({ name:'YouTube / Video Platform Embed',
      status:'warn',
      detail:'Native video is present but no YouTube or Vimeo embeds found. Consider also hosting key videos on YouTube for additional search and AI visibility.',
      fix:'Upload your videos to YouTube and embed them on your site. Each video gets two chances to rank: on your website and directly in YouTube/Google search.' });
  }

  /* ── 6. VideoObject schema markup ── */
  var jsonLdBlocks = html.match(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi) || [];
  var hasVideoSchema = false;
  var hasVideoSchemaDetails = false;
  jsonLdBlocks.forEach(function(block) {
    var content = block.toLowerCase();
    if (content.includes('"videoobject"') || content.includes('"@type":"video"')) {
      hasVideoSchema = true;
      if (content.includes('thumbnailurl') && content.includes('uploaddatez')) {
        hasVideoSchemaDetails = true;
      }
    }
  });

  /* ── VideoObject schema markup ── */
  if (hasVideoSchema) {
    checks.push({ name:'VideoObject Schema Markup',
      status:'pass',
      detail:'VideoObject JSON-LD schema markup detected \u2014 AI engines and Google can read and cite your video content with full metadata (title, description, thumbnail, duration).' });
  } else if (anyVideoFound) {
    checks.push({ name:'VideoObject Schema Markup',
      status:'warn',
      detail:'Video content is present but no VideoObject JSON-LD schema markup was found. Without schema, AI engines and Google cannot properly index your video metadata.',
      fix:'Add a VideoObject schema block to each page with video. Include: name, description, thumbnailUrl, uploadDate, duration, and contentUrl. This makes videos eligible for Google video rich results and AI citations.' });
  } else if (isJSPlatform) {
    checks.push({ name:'VideoObject Schema Markup',
      status:'unverifiable',
      detail:'CANNOT VERIFY \u2014 Because your site uses a JavaScript platform, we cannot confirm whether VideoObject schema is present. Even if it is, schema attached to JavaScript-rendered video may not be read by Google or AI crawlers.',
      fix:'Add VideoObject JSON-LD schema in your site\u2019s <head> or page template \u2014 not injected by JavaScript. This ensures Google and AI engines can parse it regardless of how the page is built.' });
  } else {
    checks.push({ name:'VideoObject Schema Markup',
      status:'fail',
      detail:'No VideoObject schema markup found and no video content detected. AI search engines cannot cite video content that does not exist.',
      fix:'Create videos first (physician intro, practice overview), then add VideoObject JSON-LD schema. Video-enabled sites appear in significantly more AI-generated answers.' });
  }

  /* ── Video transcript / caption accessibility ── */
  var hasTranscript = htmlLow.includes('transcript') || htmlLow.includes('closed caption') ||
                      htmlLow.includes(' cc ') || htmlLow.includes('caption') || htmlLow.includes('subtitle');
  var hasTrackTag = doc.querySelectorAll('track[kind="captions"], track[kind="subtitles"]').length > 0;

  if (hasTrackTag) {
    checks.push({ name:'Video Captions / Transcripts',
      status:'pass',
      detail:'Video caption track(s) found using <track> element \u2014 captions improve ADA compliance and transcript text is indexed by AI crawlers.' });
  } else if ((hasYouTube || hasVimeo || videoTags.length > 0) && hasTranscript) {
    checks.push({ name:'Video Captions / Transcripts',
      status:'pass',
      detail:'Video transcript or caption reference detected \u2014 text transcripts let AI engines read and cite your video content.' });
  } else if (anyVideoFound) {
    checks.push({ name:'Video Captions / Transcripts',
      status:'warn',
      detail:'Video content detected but no caption tracks or text transcripts found. Without transcripts, AI engines cannot read your video content for citations.',
      fix:'Add a written transcript below each video player on the page. Enable YouTube auto-captions and clean them up. Transcript text is indexed as additional content for AI.' });
  } else if (isJSPlatform) {
    checks.push({ name:'Video Captions / Transcripts',
      status:'unverifiable',
      detail:'CANNOT VERIFY \u2014 If videos exist on your site but are loaded by JavaScript, transcripts embedded via JavaScript are also invisible to crawlers. For AI indexing, transcripts must be in the static HTML.',
      fix:'Place written transcripts directly in the page HTML \u2014 not injected by JavaScript. A 3-minute video transcript becomes 400\u2013600 words of AI-citable text if it lives in the static HTML.' });
  } else {
    checks.push({ name:'Video Captions / Transcripts',
      status:'fail',
      detail:'No video content or transcripts found. A 3-minute physician FAQ video transcript becomes 600 words of AI-citable content.',
      fix:'When you create videos, publish a written transcript below the video. Use YouTube auto-transcription as a starting point, then clean it up for accuracy.' });
  }

  /* ── Video count / content depth ── */
  var totalVideos = videoTags.length +
    (hasYouTube ? 1 : 0) +
    (hasVimeo ? 1 : 0) +
    (hasWistia || hasOtherVideo ? 1 : 0);

  if (totalVideos >= 3) {
    checks.push({ name:'Video Content Depth',
      status:'pass',
      detail:'Multiple video assets detected (' + totalVideos + ' video sources confirmed in HTML) \u2014 rich video libraries signal expertise to patients and AI engines.' });
  } else if (totalVideos >= 1) {
    checks.push({ name:'Video Content Depth',
      status:'warn',
      detail:'Some video content detected (' + totalVideos + ' video source). Medical practices with 3+ videos see significantly higher AI citation rates.',
      fix:'Build a core video library: (1) Physician introduction. (2) Services overview. (3) Patient FAQ. Each video = more citation opportunities for AI.' });
  } else if (isJSPlatform) {
    checks.push({ name:'Video Content Depth',
      status:'unverifiable',
      detail:'CANNOT VERIFY \u2014 Your site uses a JavaScript platform and no video signals were found in the static HTML. If you have videos, they are likely loaded by JavaScript and are invisible to this scanner, to Google\u2019s basic crawler, and to AI indexing engines.',
      fix:'This is the key action item for your web developer: ensure videos are embedded using hard-coded iframe tags in the page source, not injected via JavaScript. Otherwise, your video content cannot be discovered or cited by Google or AI.' });
  } else {
    checks.push({ name:'Video Content Depth',
      status:'fail',
      detail:'No video content detected on the page. 72% of patients prefer video over text when researching medical procedures \u2014 and AI engines cite video-rich sites more frequently.',
      fix:'Start with one 60-second physician introduction video. Record on a smartphone, upload to YouTube, embed above the fold. Then add a services overview and patient FAQ video.' });
  }

  /* ── Physician introduction video ── */
  var hasDoctorVideo = false;
  var videoKeywords = ['meet the doctor', 'meet dr', 'about dr', 'welcome from', 'our doctor', 'our physician', 'introduction'];
  videoKeywords.forEach(function(kw) {
    if (htmlLow.includes(kw) && anyVideoFound) hasDoctorVideo = true;
  });

  if (hasDoctorVideo) {
    checks.push({ name:'Physician Introduction Video',
      status:'pass',
      detail:'Physician introduction video detected \u2014 patients who watch a physician introduction video book at 3x the rate of those who do not.' });
  } else if (anyVideoFound) {
    checks.push({ name:'Physician Introduction Video',
      status:'warn',
      detail:'Video content found but no physician introduction video signals detected. A personal introduction video is the single highest-converting video type for medical practices.',
      fix:'Record a 60-90 second physician introduction: name, specialty, philosophy, and why you love helping patients. Add "Meet Dr. [Name]" text near the video for clear context.' });
  } else if (isJSPlatform) {
    checks.push({ name:'Physician Introduction Video',
      status:'unverifiable',
      detail:'CANNOT VERIFY \u2014 If a physician introduction video exists on your site, it is likely loaded by JavaScript and is invisible to this scanner and to AI crawlers. A video that cannot be indexed cannot be cited.',
      fix:'Your #1 priority: ensure the physician introduction video is embedded with a hard-coded YouTube iframe in the page HTML. This single change makes it discoverable by Google and every major AI engine.' });
  } else {
    checks.push({ name:'Physician Introduction Video',
      status:'fail',
      detail:'No physician introduction video found. Patients choose doctors before walking in the door \u2014 a physician introduction video is the most powerful trust asset you can add to your site.',
      fix:'Record a 60-90 second intro on your phone. Say your name, specialty, who you help, and what makes your approach different. Post to YouTube, embed above the fold.' });
  }

  return checks;
}

/* ----------------------------------------------------------------
   DESIGN QUALITY CHECKS
   Evaluates visual design, UX, conversion signals, and 2026
   standards — separate from AI readiness.
---------------------------------------------------------------- */
function checkDesign(doc, html, origin) {
  var checks = [];
  var htmlLow = html.toLowerCase();

  /* ── 1. Hero Section ── */
  /* Look for above-the-fold hero: large heading + image/background + CTA */
  var h1 = doc.querySelector('h1');
  var heroSignals = 0;
  if (h1) heroSignals++;
  /* Background images or hero-style sections */
  var hasBgImage = /background(-image)?\s*:\s*url\s*\(/i.test(html) ||
                   htmlLow.includes('hero') || htmlLow.includes('banner') ||
                   htmlLow.includes('jumbotron') || htmlLow.includes('cover');
  if (hasBgImage) heroSignals++;
  /* CTA button in the first part of the page */
  var firstThird = html.substring(0, Math.floor(html.length / 3));
  var firstThirdLow = firstThird.toLowerCase();
  var heroCta = /book|schedul|appointment|contact|call|get started|free consult/i.test(firstThird);
  if (heroCta) heroSignals++;

  if (heroSignals >= 3) {
    checks.push({ name:'Hero Section', status:'pass',
      detail:'Strong hero section detected: prominent H1 heading, visual background, and a call-to-action button in the above-the-fold area. First impressions drive patient decisions.',
      fix: null });
  } else if (heroSignals === 2) {
    checks.push({ name:'Hero Section', status:'warn',
      detail:'Partial hero section — missing either a strong H1, visual background, or an above-the-fold CTA button. The hero is the most-viewed section of any website and must immediately communicate who you are and what to do next.',
      fix:'Ensure your hero has: (1) A bold H1 with your specialty and city, (2) A full-width background image or video, (3) A prominent "Book Appointment" button visible without scrolling.' });
  } else {
    checks.push({ name:'Hero Section', status:'fail',
      detail:'No clear hero section detected. Most patients decide within 3 seconds whether to stay or leave — a compelling hero section is not optional.',
      fix:'Build a full-width hero section above the fold with your headline, a physician photo or background image, and a single dominant call-to-action button.' });
  }

  /* ── 2. Primary Call-to-Action Button ── */
  var allLinks = doc.querySelectorAll('a, button');
  var ctaKeywords = /book|schedul|appointment|call us|contact|get started|free consult|request/i;
  var ctaCount = 0;
  allLinks.forEach(function(el) {
    if (ctaKeywords.test(el.textContent || '') || ctaKeywords.test(el.getAttribute('href') || '')) {
      ctaCount++;
    }
  });
  if (ctaCount >= 3) {
    checks.push({ name:'Call-to-Action Buttons', status:'pass',
      detail:ctaCount + ' CTA buttons detected (Book, Schedule, Contact, etc.). Multiple clear CTAs guide patients toward booking at every scroll position.',
      fix: null });
  } else if (ctaCount >= 1) {
    checks.push({ name:'Call-to-Action Buttons', status:'warn',
      detail:'Only ' + ctaCount + ' CTA button(s) found. Best-practice medical sites have CTAs in the header, hero, mid-page, and footer so patients can book at any point without scrolling back up.',
      fix:'Add "Book Appointment" or "Schedule a Visit" buttons in at least 3 locations: header, hero section, and mid-page. Each should be a visually distinct button, not just a text link.' });
  } else {
    checks.push({ name:'Call-to-Action Buttons', status:'fail',
      detail:'No clear booking or contact CTA buttons found. Without a visible "Book Now" button, patients have no obvious next step and will leave.',
      fix:'Add a prominent call-to-action button ("Book Appointment", "Schedule a Free Consultation") in the header and hero. Make it a contrasting color that stands out from the rest of the design.' });
  }

  /* ── 3. Mobile Responsive Design ── */
  var hasViewport = !!doc.querySelector('meta[name="viewport"]');
  var hasMediaQueries = /@media\s*\(/i.test(html);
  var hasFlexOrGrid = /display\s*:\s*(flex|grid)/i.test(html);
  var responsiveScore = (hasViewport ? 1 : 0) + (hasMediaQueries ? 1 : 0) + (hasFlexOrGrid ? 1 : 0);
  if (responsiveScore === 3) {
    checks.push({ name:'Mobile-Responsive Design', status:'pass',
      detail:'Viewport meta tag, CSS media queries, and flex/grid layout detected. Site is built for mobile patients — over 70% of healthcare searches happen on a phone.',
      fix: null });
  } else if (responsiveScore >= 1) {
    checks.push({ name:'Mobile-Responsive Design', status:'warn',
      detail:'Partial mobile responsiveness. Viewport is ' + (hasViewport ? 'set' : 'missing') + ', media queries are ' + (hasMediaQueries ? 'present' : 'absent') + '. A site that looks broken on mobile loses the majority of your potential patients.',
      fix:'Audit your site on an iPhone and Android device. Use CSS media queries for breakpoints at 768px and 480px. Ensure buttons are at least 44px tall for easy tapping.' });
  } else {
    checks.push({ name:'Mobile-Responsive Design', status:'fail',
      detail:'No mobile responsiveness signals found. With 70%+ of healthcare searches on mobile, a non-responsive site is an active conversion killer.',
      fix:'Rebuild using a responsive CSS framework. Every element — nav, hero, forms, buttons — must reflow cleanly on a 375px screen.' });
  }

  /* ── 4. Page Load Speed Signals ── */
  var renderBlockingScripts = (html.match(/<script(?![^>]*\b(async|defer)\b)[^>]*src=[^>]*>/gi) || []).length;
  var hasLazyLoad = /loading\s*=\s*["']lazy["']/i.test(html);
  var imageCount = doc.querySelectorAll('img').length;
  var lazyCount = doc.querySelectorAll('img[loading="lazy"]').length;

  if (renderBlockingScripts <= 3 && hasLazyLoad) {
    checks.push({ name:'Page Load Speed', status:'pass',
      detail:'Good speed signals: ' + renderBlockingScripts + ' render-blocking scripts and lazy-loading images detected. Fast pages reduce bounce rate and improve search rankings.',
      fix: null });
  } else if (renderBlockingScripts <= 8) {
    checks.push({ name:'Page Load Speed', status:'warn',
      detail:renderBlockingScripts + ' render-blocking scripts detected' + (hasLazyLoad ? '' : ', and no lazy-loading on images') + '. Every extra second of load time costs 7% of conversions.',
      fix:'Add async or defer to all non-critical script tags. Add loading="lazy" to all images below the fold. Consider a CDN for images.' });
  } else {
    checks.push({ name:'Page Load Speed', status:'fail',
      detail:renderBlockingScripts + ' render-blocking scripts are slowing your page. Google Core Web Vitals and patient experience both suffer significantly.',
      fix:'Audit with PageSpeed Insights (pagespeed.web.dev). Remove or defer unused scripts, compress images to WebP, and enable browser caching.' });
  }

  /* ── 5. Professional Photography / Imagery ── */
  var imgs = doc.querySelectorAll('img');
  var hasStockSignals = htmlLow.includes('stock') || htmlLow.includes('shutterstock') ||
                        htmlLow.includes('gettyimages') || htmlLow.includes('depositphotos') ||
                        htmlLow.includes('istockphoto');
  var imageAltTexts = Array.from(imgs).map(function(i){ return (i.getAttribute('alt') || '').toLowerCase(); });
  var hasPhysicianPhoto = imageAltTexts.some(function(a){
    return /doctor|physician|dr\.|dentist|surgeon|specialist|provider|staff|team/i.test(a);
  }) || htmlLow.includes('physician') || htmlLow.includes('meet the doctor') || htmlLow.includes('meet dr');

  if (imgs.length >= 4 && hasPhysicianPhoto && !hasStockSignals) {
    checks.push({ name:'Professional Photography', status:'pass',
      detail:'Multiple images detected including what appears to be physician/team photography. Real photos of your doctor and practice build patient trust 3x more effectively than stock images.',
      fix: null });
  } else if (imgs.length >= 2) {
    checks.push({ name:'Professional Photography', status:'warn',
      detail:(hasStockSignals ? 'Stock image source detected. ' : '') + (hasPhysicianPhoto ? '' : 'No clear physician photo found. ') + 'Stock photography signals inauthenticity; patients can spot it immediately.',
      fix:'Invest in a professional headshot session for the physician and a practice walkthrough shoot. Feature the physician\'s face prominently in the hero section — this is the highest-trust element on a medical website.' });
  } else {
    checks.push({ name:'Professional Photography', status:'fail',
      detail:'Very few images detected. A medical website without photography feels cold, anonymous, and untrustworthy. Patients need to see who they are trusting with their health.',
      fix:'Add: (1) A professional physician headshot in the hero, (2) Office/exam room photos, (3) Staff team photo. Real photos increase time-on-page by 40%.' });
  }

  /* ── 6. Clear Value Proposition / Headline ── */
  var h1Text = h1 ? (h1.textContent || '').trim() : '';
  var hasSpecialtyInH1 = /medicine|medical|health|dental|doctor|physician|clinic|care|therapy|wellness|surgery|ortho|cardio|neuro|derm|pedia/i.test(h1Text);
  var h1Length = h1Text.length;

  if (h1Text && h1Length >= 20 && h1Length <= 90 && hasSpecialtyInH1) {
    checks.push({ name:'Clear Value Proposition', status:'pass',
      detail:'Strong headline detected: "' + h1Text.substring(0, 80) + (h1Text.length > 80 ? '...' : '') + '". Tells patients what you do immediately.',
      fix: null });
  } else if (h1Text && h1Length >= 10) {
    checks.push({ name:'Clear Value Proposition', status:'warn',
      detail:'H1 headline found ("' + h1Text.substring(0, 60) + '") but ' + (h1Length < 20 ? 'too short to communicate your specialty clearly' : h1Length > 90 ? 'too long — patients skim, not read' : 'does not clearly state your medical specialty') + '.',
      fix:'Rewrite your H1 to answer: "Who you are, what you treat, and where." Example: "Austin\'s Top-Rated Functional Medicine Practice — Helping You Thrive Without Medication."' });
  } else {
    checks.push({ name:'Clear Value Proposition', status:'fail',
      detail:'No clear H1 headline found. Without an immediately visible value proposition, patients do not know what you do or why they should choose you.',
      fix:'Add a single, clear H1 headline to your hero section that states your specialty, the patient benefit, and ideally your location. This is the most-read text on your entire website.' });
  }

  /* ── 7. Contact Info Visibility ── */
  var bodyText = doc.body ? doc.body.textContent : '';
  var phoneMatch = bodyText.match(/\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/);
  var hasPhone = !!phoneMatch;
  var headerHtml = html.substring(0, Math.floor(html.length * 0.15)).toLowerCase();
  var phoneInHeader = /\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/.test(html.substring(0, Math.floor(html.length * 0.15)));
  var hasAddress = /\d+\s+[a-z]+\s+(street|st|avenue|ave|road|rd|blvd|boulevard|drive|dr|lane|ln|way|court|ct)/i.test(bodyText);

  if (hasPhone && phoneInHeader && hasAddress) {
    checks.push({ name:'Contact Info Visibility', status:'pass',
      detail:'Phone number visible in the header/top area and address detected. Patients can reach you immediately without searching.',
      fix: null });
  } else if (hasPhone) {
    checks.push({ name:'Contact Info Visibility', status:'warn',
      detail:'Phone number found but ' + (!phoneInHeader ? 'not visible in the header area' : '') + (!hasAddress ? (phoneInHeader ? 'no address detected' : ' and no address') : '') + '. Patients expect to see your number at the top of every page.',
      fix:'Place your phone number in the top navigation bar as a clickable tel: link. Add your full address in the footer. These must be visible on every page without scrolling.' });
  } else {
    checks.push({ name:'Contact Info Visibility', status:'fail',
      detail:'No phone number detected in the page HTML. Patients who cannot immediately find your contact info will call a competitor.',
      fix:'Add a click-to-call phone number to your header: <a href="tel:+15551234567">(555) 123-4567</a>. Make it large, visible, and present on every page.' });
  }

  /* ── 8. Navigation Structure ── */
  var navEl = doc.querySelector('nav') || doc.querySelector('[role="navigation"]') ||
              doc.querySelector('header ul') || doc.querySelector('.nav') || doc.querySelector('#nav');
  var navLinks = navEl ? navEl.querySelectorAll('a') : doc.querySelectorAll('header a');
  var navCount = navLinks.length;
  var hasMobileMenu = htmlLow.includes('hamburger') || htmlLow.includes('mobile-menu') ||
                      htmlLow.includes('mobile-nav') || htmlLow.includes('nav-toggle') ||
                      htmlLow.includes('menu-toggle') || htmlLow.includes('sidebar-menu');

  if (navCount >= 4 && navCount <= 9) {
    checks.push({ name:'Navigation Structure', status:'pass',
      detail:navCount + ' navigation links found — clean, focused structure. Good navigation reduces bounce rate by making it easy for patients to find services, about, and contact pages.',
      fix: null });
  } else if (navCount >= 2) {
    checks.push({ name:'Navigation Structure', status:'warn',
      detail:navCount + ' navigation links found. ' + (navCount < 4 ? 'Too few — patients cannot easily find Services, About, and Contact.' : 'Consider simplifying — too many links create decision paralysis.'),
      fix:'Optimal medical site navigation: Home, Services (dropdown), About, Patient Resources, Contact, and a sticky "Book Now" button. Keep it to 5-7 items max.' });
  } else {
    checks.push({ name:'Navigation Structure', status:'fail',
      detail:'Navigation is missing or has fewer than 2 links. Patients cannot find key pages.',
      fix:'Add a full navigation bar with links to Services, About/Team, Patient Info, and Contact. Include a "Book Appointment" button as a visually distinct CTA in the nav.' });
  }

  /* ── 9. Testimonials / Social Proof ── */
  var testimonialSignals = [
    'testimonial', 'review', 'patient said', 'what our patients', 'stars', 'rating',
    'google review', 'healthgrades', '5-star', 'five star', 'verified patient',
    'feedback', 'what patients say', 'patient experience'
  ];
  var hasTestimonials = testimonialSignals.some(function(sig){ return htmlLow.includes(sig); });
  var starRatingEl = doc.querySelector('[class*="star"], [class*="rating"], [itemprop="ratingValue"]');

  if (hasTestimonials && starRatingEl) {
    checks.push({ name:'Testimonials & Social Proof', status:'pass',
      detail:'Patient testimonials and star rating markup detected. Social proof is the #1 conversion driver for new patients — 94% of patients read online reviews before choosing a doctor.',
      fix: null });
  } else if (hasTestimonials) {
    checks.push({ name:'Testimonials & Social Proof', status:'warn',
      detail:'Testimonial content found but no structured star rating or review widget. Text-only reviews are less convincing than visible star ratings.',
      fix:'Add a Google Reviews widget or Healthgrades badge with visible star ratings. Embed at least 3-5 patient testimonials with photos (with permission) in a visually designed section.' });
  } else {
    checks.push({ name:'Testimonials & Social Proof', status:'fail',
      detail:'No patient testimonials or review content detected. Without social proof, new patients have no way to evaluate your practice.',
      fix:'Add a dedicated testimonials section with 3-5 real patient quotes (with permission). Include star ratings, patient first name, and condition treated. Link to your Google Business Profile for more reviews.' });
  }

  /* ── 10. Services Section ── */
  var serviceSignals = ['services', 'treatments', 'specialties', 'conditions', 'what we treat', 'what we offer', 'procedures'];
  var hasServicesSection = serviceSignals.some(function(s){ return htmlLow.includes(s); });
  var serviceHeadings = Array.from(doc.querySelectorAll('h2,h3')).filter(function(el){
    return serviceSignals.some(function(s){ return (el.textContent||'').toLowerCase().includes(s); });
  });

  if (hasServicesSection && serviceHeadings.length >= 1) {
    checks.push({ name:'Services / Treatments Section', status:'pass',
      detail:'Services or treatments section detected with clear headings. Patients need to immediately see if you treat their specific condition.',
      fix: null });
  } else if (hasServicesSection) {
    checks.push({ name:'Services / Treatments Section', status:'warn',
      detail:'Services mentioned but no dedicated, clearly structured section found. Patients scan pages looking for their specific condition — if they cannot find it quickly, they leave.',
      fix:'Create a dedicated Services section with individual cards or tiles for each treatment. Use icons, brief descriptions, and links to individual service pages.' });
  } else {
    checks.push({ name:'Services / Treatments Section', status:'fail',
      detail:'No services or treatments section detected. Patients cannot determine if you treat their condition.',
      fix:'Add a prominently placed Services section listing each treatment with a brief description. Consider individual service pages for your top 5-6 offerings — they dramatically improve SEO and patient education.' });
  }

  /* ── 11. About / Team Section ── */
  var aboutSignals = ['about', 'our team', 'meet the doctor', 'meet dr', 'our physician', 'our staff', 'our practice', 'who we are'];
  var hasAbout = aboutSignals.some(function(s){ return htmlLow.includes(s); });
  var hasBioContent = /years of experience|trained at|graduated|board.certif|fellowship|residency/i.test(html);

  if (hasAbout && hasBioContent) {
    checks.push({ name:'About / Physician Bio', status:'pass',
      detail:'About section with physician background detected. Authentic physician bios with training details are a top patient trust signal and a strong E-E-A-T factor.',
      fix: null });
  } else if (hasAbout) {
    checks.push({ name:'About / Physician Bio', status:'warn',
      detail:'About page or section found but no detailed physician biography (training, years of experience, board certifications) detected.',
      fix:'Write a full physician bio: medical school, residency, fellowship, board certifications, years in practice, and why they chose this specialty. This is one of the most-read pages on a medical site.' });
  } else {
    checks.push({ name:'About / Physician Bio', status:'fail',
      detail:'No About section or physician bio detected. Patients will not book with a doctor they know nothing about.',
      fix:'Add an About page and a homepage teaser section with the physician\'s photo, name, credentials, and 2-3 sentences about their background and philosophy.' });
  }

  /* ── 12. Visual Hierarchy / Content Structure ── */
  var h2s = doc.querySelectorAll('h2');
  var h3s = doc.querySelectorAll('h3');
  var paraCount = doc.querySelectorAll('p').length;
  var listCount = doc.querySelectorAll('ul li, ol li').length;
  var hasIcons = htmlLow.includes('fa-') || htmlLow.includes('icon') || htmlLow.includes('svg');

  var structureScore = 0;
  if (h2s.length >= 3) structureScore++;
  if (h3s.length >= 2) structureScore++;
  if (paraCount >= 8) structureScore++;
  if (listCount >= 5) structureScore++;
  if (hasIcons) structureScore++;

  if (structureScore >= 4) {
    checks.push({ name:'Visual Hierarchy & Content Structure', status:'pass',
      detail:'Good content structure: ' + h2s.length + ' H2 headings, ' + h3s.length + ' H3 subheadings, ' + paraCount + ' paragraphs, icon usage detected. Well-structured pages keep patients engaged and improve both SEO and readability.',
      fix: null });
  } else if (structureScore >= 2) {
    checks.push({ name:'Visual Hierarchy & Content Structure', status:'warn',
      detail:'Basic structure in place (' + h2s.length + ' H2s, ' + paraCount + ' paragraphs) but missing ' + (h3s.length < 2 ? 'H3 subheadings, ' : '') + (listCount < 5 ? 'bulleted lists, ' : '') + (hasIcons ? '' : 'icons/visual separators') + '. Pages that look like walls of text have very high bounce rates.',
      fix:'Break content into scannable chunks: use H2 for major sections, H3 for sub-points, bullet lists for features/benefits, and icon cards for services. Aim for no block of text longer than 4 lines.' });
  } else {
    checks.push({ name:'Visual Hierarchy & Content Structure', status:'fail',
      detail:'Poor content structure detected. Very few headings, lists, or visual elements — the page likely reads as a wall of text.',
      fix:'Completely restructure the page with clear H2 section headers, icon-based service cards, bulleted benefit lists, and clear visual breaks between sections. Modern medical sites look like premium product pages, not textbooks.' });
  }

  /* ── 13. Footer Completeness ── */
  var footerEl = doc.querySelector('footer');
  var footerHtml = footerEl ? (footerEl.innerHTML || '') : html.substring(html.lastIndexOf('<footer') >= 0 ? html.lastIndexOf('<footer') : html.length - 2000);
  var footerLow = footerHtml.toLowerCase();
  var footerScore = 0;
  if (/\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/.test(footerHtml)) footerScore++;
  if (/\d+\s+[a-z]+\s+(street|st|avenue|ave|road|rd|blvd|drive|dr|lane|ln|way|court|ct)/i.test(footerHtml)) footerScore++;
  if (footerLow.includes('privacy') || footerLow.includes('terms')) footerScore++;
  if (footerLow.includes('copyright') || footerLow.includes('\u00a9')) footerScore++;
  if (footerLow.includes('facebook') || footerLow.includes('instagram') || footerLow.includes('linkedin')) footerScore++;

  if (footerScore >= 4) {
    checks.push({ name:'Footer Completeness', status:'pass',
      detail:'Complete footer detected with contact info, legal links, and social media. A complete footer reinforces trust and is expected by patients at the bottom of every page.',
      fix: null });
  } else if (footerScore >= 2) {
    checks.push({ name:'Footer Completeness', status:'warn',
      detail:'Partial footer — missing some of: ' + (!footerLow.includes('privacy') ? 'Privacy Policy, ' : '') + (!/\d{3}[-.\s]?\d{3}[-.\s]?\d{4}/.test(footerHtml) ? 'phone number, ' : '') + (!/\d+\s+[a-z]+/.test(footerHtml) ? 'address, ' : '') + (!(footerLow.includes('facebook') || footerLow.includes('instagram')) ? 'social links' : '') + '.',
      fix:'A complete medical site footer includes: practice name, address, phone (click-to-call), email, business hours, Privacy Policy, HIPAA Notice, social media links, and copyright.' });
  } else {
    checks.push({ name:'Footer Completeness', status:'fail',
      detail:'Incomplete or missing footer. Patients scroll to the footer to find contact info and legal pages.',
      fix:'Build a complete footer with your practice name, full address, phone number, email, links to Privacy Policy and HIPAA Notice, social media icons, and copyright year.' });
  }

  /* ── 14. Color, Branding & Modern Aesthetic ── */
  var hasCustomFonts = htmlLow.includes('fonts.googleapis.com') || htmlLow.includes('typekit') ||
                       htmlLow.includes('adobe fonts') || htmlLow.includes('@font-face');
  var hasCSSVariables = /--[a-z][\w-]*\s*:/i.test(html);
  var hasGradients = /linear-gradient|radial-gradient/i.test(html);
  var hasShadows = /box-shadow|text-shadow/i.test(html);
  var hasBorderRadius = /border-radius\s*:/i.test(html);
  var modernCssScore = (hasCustomFonts ? 1 : 0) + (hasCSSVariables ? 1 : 0) +
                       (hasGradients ? 1 : 0) + (hasShadows ? 1 : 0) + (hasBorderRadius ? 1 : 0);

  if (modernCssScore >= 4) {
    checks.push({ name:'Modern Branding & Aesthetics', status:'pass',
      detail:'Modern CSS signals detected: custom fonts, CSS variables, gradients, shadows, and rounded corners. A polished aesthetic signals quality and professionalism before patients read a single word.',
      fix: null });
  } else if (modernCssScore >= 2) {
    checks.push({ name:'Modern Branding & Aesthetics', status:'warn',
      detail:'Basic styling present but missing some modern design elements (' + (!hasCustomFonts ? 'custom fonts, ' : '') + (!hasGradients ? 'gradients, ' : '') + (!hasShadows ? 'depth/shadows, ' : '') + '). In 2026 patients compare your site to Amazon and Apple before they compare it to other doctors.',
      fix:'Work with a designer to establish a brand color palette (2-3 colors), a modern sans-serif font pair, subtle card shadows, and consistent rounded corners on buttons and cards. These details signal "premium practice."' });
  } else {
    checks.push({ name:'Modern Branding & Aesthetics', status:'fail',
      detail:'Very basic or dated styling detected. A website that looks like it was built in 2014 actively signals to patients that your practice may not be keeping up with modern standards.',
      fix:'A complete brand refresh is needed. Establish: brand colors, typography system, consistent button styles, card-based layouts, and a modern hero section. Consider a professional medical website redesign.' });
  }

  /* ── 15. Online Booking / Scheduling Integration ── */
  var bookingPlatforms = [
    'zocdoc', 'healthgrades', 'zocdoc', 'nextdoor', 'practicefusion',
    'drchrono', 'athenahealth', 'kareo', 'simplepractice', 'jane.app',
    'calendly', 'acuityscheduling', 'vcita', 'patientpop', 'solutionreach',
    'ehr', 'emr', 'patient portal', 'my health', 'booking', 'schedule online',
    'request an appointment', 'book online', 'online scheduling', 'book now',
    'appointment request'
  ];
  var hasOnlineBooking = bookingPlatforms.some(function(sig){ return htmlLow.includes(sig); });
  var hasBookingForm = doc.querySelector('form') &&
    /appointment|booking|schedul|contact|patient/i.test((doc.querySelector('form') || {}).innerHTML || '');

  if (hasOnlineBooking) {
    checks.push({ name:'Online Booking / Scheduling', status:'pass',
      detail:'Online booking or scheduling integration detected. Practices with online booking see 30% more new patient appointments — patients book after hours when staff are unavailable.',
      fix: null });
  } else if (hasBookingForm) {
    checks.push({ name:'Online Booking / Scheduling', status:'warn',
      detail:'A contact or appointment request form is present but no real-time online booking integration detected. Form submissions require staff follow-up; real-time booking converts immediately.',
      fix:'Integrate a real-time scheduling tool: Zocdoc, Calendly, Acuity Scheduling, or your EHR\'s patient portal. Display the booking widget prominently on the homepage and services pages.' });
  } else {
    checks.push({ name:'Online Booking / Scheduling', status:'fail',
      detail:'No online booking or appointment request form detected. Patients expect to be able to request an appointment without calling — phone-only booking loses the majority of after-hours leads.',
      fix:'Add an online appointment request form as a minimum. Better: integrate real-time scheduling via Zocdoc, Calendly, or your practice management system. This single change can increase new patient volume by 20-30%.' });
  }

  return checks;
}

/* ----------------------------------------------------------------
   AI CRAWLER CHECKS
---------------------------------------------------------------- */
function checkAICrawlers(robotsTxt, html, llmsTxt) {
  var checks = [];
  var robots = robotsTxt.toLowerCase();
  var htmlLow = html.toLowerCase();

  var aiCrawlers = [
    { name:'GPTBot',          label:'GPTBot (ChatGPT / OpenAI)',           agent:'gptbot',           description:'Powers ChatGPT web browsing and training data' },
    { name:'ClaudeBot',       label:'ClaudeBot (Anthropic / Claude)',       agent:'claudebot',        description:'Powers Anthropic Claude AI assistant' },
    { name:'PerplexityBot',   label:'PerplexityBot (Perplexity AI)',        agent:'perplexitybot',    description:'Powers Perplexity AI search answers' },
    { name:'Google-Extended', label:'Google-Extended (AI Overviews)',       agent:'google-extended',  description:'Powers Google AI Overviews in search results' },
    { name:'CCBot',           label:'CCBot (Common Crawl)',                 agent:'ccbot',            description:'Powers many AI training datasets including GPT-4' },
    { name:'OAI-SearchBot',   label:'OAI-SearchBot (OpenAI Search)',        agent:'oai-searchbot',    description:'Powers OpenAI search / ChatGPT Browse mode' },
    { name:'Applebot',        label:'Applebot (Apple Intelligence / Siri)', agent:'applebot',         description:'Powers Apple Intelligence, Siri Suggestions, and Spotlight Search' },
    { name:'Bytespider',      label:'Bytespider (ByteDance / TikTok AI)',   agent:'bytespider',       description:'Powers ByteDance AI products and TikTok search' },
    { name:'Grok',            label:'Grok (xAI / X.com)',                   agent:'grok',             description:'Powers xAI Grok AI assistant integrated into X (Twitter)' },
    { name:'Meta-ExternalAgent', label:'Meta-ExternalAgent (Meta AI)',      agent:'meta-externalagent', description:'Powers Meta AI on Facebook, Instagram, and WhatsApp' },
    { name:'YouBot',          label:'YouBot (You.com AI Search)',           agent:'youbot',           description:'Powers You.com AI search and answer engine' },
    { name:'cohere-ai',       label:'cohere-ai (Cohere AI)',                agent:'cohere-ai',        description:'Powers Cohere enterprise AI and search products' },
  ];

  var robotsFound = robots.length > 50;
  if (!robotsFound) {
    checks.push({ name:'robots.txt File', status:'warn',
      detail:'Could not fetch or parse your robots.txt file. This file controls what search and AI crawlers can access.',
      fix:'Make sure your robots.txt is accessible at yourdomain.com/robots.txt and is correctly formatted.' });
  } else {
    checks.push({ name:'robots.txt File', status:'pass',
      detail:'robots.txt file found and accessible.' });
  }

  // Helper: check if a robots.txt section contains a root-level Disallow (Disallow: /)
  // Must match "disallow: /" followed by newline, end-of-string, or whitespace — NOT "/admin/" etc.
  function hasRootDisallow(section) {
    return /disallow:\s*\/(\s|$)/m.test(section);
  }
  // Helper: check if a section contains an Allow: / rule
  function hasRootAllow(section) {
    return /allow:\s*\/(\s|$)/m.test(section);
  }

  aiCrawlers.forEach(function(crawler) {
    var crawlerSection = extractCrawlerSection(robots, crawler.agent);
    var wildcardSection = extractCrawlerSection(robots, '*');
    var hasExplicitEntry = robots.includes('user-agent: ' + crawler.agent);
    var isExplicitlyBlocked = hasExplicitEntry &&
      hasRootDisallow(crawlerSection) &&
      !hasRootAllow(crawlerSection);
    // Blocked via wildcard only if wildcard has root Disallow AND no root Allow AND crawler has no explicit entry
    var wildcardBlocks = hasRootDisallow(wildcardSection) && !hasRootAllow(wildcardSection);
    var isBlockedViaAll = !hasExplicitEntry && wildcardBlocks;

    if (isExplicitlyBlocked) {
      checks.push({
        name: crawler.label,
        status: 'fail',
        detail: crawler.label + ' is BLOCKED in your robots.txt. ' + crawler.description + ' cannot index your site.',
        fix: 'Remove or update the User-agent: ' + crawler.name + ' Disallow: / rule in robots.txt to allow AI indexing.'
      });
    } else if (isBlockedViaAll) {
      checks.push({
        name: crawler.label,
        status: 'warn',
        detail: 'A wildcard Disallow: / rule may be blocking ' + crawler.label + '. No explicit Allow rule found.',
        fix: 'Add "User-agent: ' + crawler.name + '\nAllow: /" to your robots.txt to explicitly allow AI crawling.'
      });
    } else {
      checks.push({
        name: crawler.label,
        status: 'pass',
        detail: crawler.label + ' appears to have crawl access. ' + crawler.description + '.'
      });
    }
  });

  // llms.txt — the emerging standard for AI crawler self-description
  var llmsFound = llmsTxt && llmsTxt.length > 30;
  if (!llmsFound) {
    checks.push({ name:'llms.txt (AI Self-Description File)', status:'fail',
      detail:'No llms.txt file found at the site root. This emerging standard (adopted by Perplexity, Anthropic, and OpenAI) tells AI language models who you are, what services you offer, and which pages are authoritative — in plain language AI can use directly.',
      fix:'Create a /llms.txt file at your site root that describes your practice, services, and authoritative pages in plain language. This is how forward-thinking medical sites guide AI to cite them accurately.' });
  } else {
    checks.push({ name:'llms.txt (AI Self-Description File)', status:'pass',
      detail:'llms.txt file found. AI language models have a machine-readable description of your practice, services, and authoritative pages.' });
  }

  // robots.txt AI-specific meta tags (noai / noimageai)
  var hasAINoIndex = htmlLow.includes('noai') || htmlLow.includes('noimageai');
  if (hasAINoIndex) {
    checks.push({ name:'AI Content Restriction Tags', status:'warn',
      detail:'AI-blocking meta tags (noai/noimageai) detected in page HTML. These prevent AI training and may limit AI citation of your content.',
      fix:'Review your meta tags to ensure you are not accidentally blocking AI crawlers from reading your medical content.' });
  } else {
    checks.push({ name:'AI Content Restriction Tags', status:'pass',
      detail:'No AI-blocking meta tags (noai/noimageai) detected — AI crawlers can access your content freely.' });
  }

  // Search robots noindex check — sometimes sites accidentally block themselves
  var metaRobots = html ? (function(){
    var m = html.match(/<meta[^>]+name=["']robots["'][^>]*>/i);
    return m ? m[0].toLowerCase() : '';
  })() : '';
  var isNoIndexed = metaRobots.includes('noindex');
  if (isNoIndexed) {
    checks.push({ name:'Search Engine Index Permission', status:'fail',
      detail:'A "noindex" robots meta tag was detected. This tells Google and all AI crawlers NOT to index your site. This is a critical blocking error.',
      fix:'Remove the noindex directive from your robots meta tag immediately. Use content="index,follow" instead. This single fix can restore months of lost visibility.' });
  } else {
    checks.push({ name:'Search Engine Index Permission', status:'pass',
      detail:'No noindex meta tag found — search engines and AI crawlers are permitted to index your site.' });
  }

  // Content depth for AI indexing
  // Strip scripts, styles, JSON-LD, nav, footer, and HTML tags before counting
  // so we measure real body copy — not code or boilerplate
  var contentOnly = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')   // remove all JS
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')     // remove all CSS
    .replace(/<!--[\s\S]*?-->/g, ' ')              // remove HTML comments
    .replace(/<(nav|header|footer|noscript)[^>]*>[\s\S]*?<\/\1>/gi, ' ') // remove nav/header/footer
    .replace(/<[^>]+>/g, ' ')                      // strip remaining tags
    .replace(/\s+/g, ' ').trim();
  var wordCount = contentOnly.split(' ').filter(function(w){ return w.length > 2; }).length;
  if (wordCount < 300) {
    checks.push({ name:'Content Depth for AI Training', status:'fail',
      detail:'Page appears to contain very little text content (~' + wordCount + ' words). AI engines require substantial, expert-level text to learn from and cite your practice.',
      fix:'Expand your homepage content to at least 1,000 words covering your services, approach, team credentials, and patient FAQs. AI systems literally need text to cite.' });
  } else if (wordCount < 800) {
    checks.push({ name:'Content Depth for AI Training', status:'warn',
      detail:'Page contains moderate text content (~' + wordCount + ' words). More depth improves AI citation frequency and quality.',
      fix:'Aim for 1,500+ words on your homepage combining service descriptions, physician bio, FAQs, and patient outcomes. AI citation frequency is directly correlated with content depth.' });
  } else {
    checks.push({ name:'Content Depth for AI Training', status:'pass',
      detail:'Page has substantial text content (~' + wordCount + ' words) — sufficient depth for AI training and citation.' });
  }

  return checks;
}

function extractCrawlerSection(robotsTxt, agentName) {
  var lines = robotsTxt.split('\n');
  var inSection = false;
  var section = '';
  for (var i = 0; i < lines.length; i++) {
    var trimmed = lines[i].trim().toLowerCase();
    if (trimmed.startsWith('user-agent:')) {
      var agent = trimmed.replace('user-agent:', '').trim();
      // Only match the exact agent name requested — never wildcard-match specific agents
      var matches = (agentName === '*') ? (agent === '*') : (agent === agentName);
      if (matches) { inSection = true; }
      else if (inSection) { inSection = false; } // hit a new user-agent block, stop
    }
    if (inSection) section += trimmed + '\n';
    if (inSection && trimmed === '' && section.length > 20) inSection = false;
  }
  return section;
}

/* ----------------------------------------------------------------
   SCORE CALCULATOR
   Critical checks (schema, AI blockers, HTTPS, noindex) are
   weighted 2x so a single failure has a proportionally larger
   impact on the final score — reflecting real-world consequences.
---------------------------------------------------------------- */
var CRITICAL_CHECKS = [
  /* AI Readiness — original critical checks */
  'Structured Data (Schema.org)',
  'Medical / Physician Schema',
  'HTTPS / SSL Security',
  'Search Engine Index Permission',
  'GPTBot (ChatGPT / OpenAI)',
  'Google-Extended (AI Overviews)',
  'llms.txt (AI Self-Description File)',
  'Review / AggregateRating Schema',
  'Geo Coordinates in Schema',
  'Credential Depth (Multi-Factor)',
  'Medical Citations / Authoritative Sources',
  'Content Depth for AI Training',
  /* Design — highest-conversion elements get 2x weight */
  'Hero Section',
  'Call-to-Action Buttons',
  'Online Booking / Scheduling',
  'Mobile-Responsive Design'
];

function calculateScore(checks) {
  if (!checks || checks.length === 0) return 0;
  var totalWeight = 0;
  var earnedPoints = 0;
  checks.forEach(function(c) {
    if (!c || !c.name) return;
    var w = CRITICAL_CHECKS.indexOf(c.name) >= 0 ? 2 : 1;
    totalWeight += w;
    if (c.status === 'pass')              earnedPoints += w;
    else if (c.status === 'warn')         earnedPoints += w * 0.4;
    else if (c.status === 'unverifiable') earnedPoints += w * 0.5; /* neutral — not a fail, not a pass */
    /* fail = 0 */
  });
  if (totalWeight === 0) return 0;
  return Math.round((earnedPoints / totalWeight) * 100);
}

/* ----------------------------------------------------------------
   SUMMARY & TIP TEXT
---------------------------------------------------------------- */
function getCategorySummaryText(id, grade, pass, fail, warn) {
  var texts = {
    seo: {
      A: 'Excellent SEO fundamentals! Title tags, meta descriptions, heading structure, location signals, and page quality all meet the highest standards. Your technical foundation gives search engines and AI every signal they need.',
      B: 'Good SEO setup with a few gaps. Missing elements — typically location signals or heading depth — are limiting your ranking ceiling. These are fast, high-impact fixes.',
      C: 'Several important SEO elements are missing or thin. These gaps are likely costing you meaningful patient traffic every month, especially for specialty + city searches.',
      D: 'Significant SEO deficiencies detected. Title, description, heading structure, or location signals are absent or inadequate. Urgent attention needed to avoid continued ranking erosion.',
      F: 'Critical SEO failures found. Your practice may be nearly invisible to both search engines and AI. Foundational elements like title tags, meta descriptions, and heading structure need immediate correction.'
    },
    geo: {
      A: 'Outstanding GEO signals! Schema markup is comprehensive — including physician type, local business, geo coordinates, service area, review ratings, and content authority schemas. Your site is engineered to be cited by ChatGPT, Perplexity, and Google AI Overviews.',
      B: 'Strong GEO foundation with notable gaps. A few schema additions (geo coordinates, AggregateRating, or SpeakableSpecification) would meaningfully boost your AI answer citation rate.',
      C: 'Key structured data is missing. Without medical schema, geo coordinates, and review markup, AI engines cannot reliably identify your practice type, location, or reputation. You are likely being passed over for practices with complete schema.',
      D: 'Weak GEO signals across the board. Missing schema means ChatGPT, Perplexity, and Google AI Overviews have no structured data to anchor citations to your practice. You are effectively invisible to AI-generated local health searches.',
      F: 'No GEO optimization found. Your site has zero structured data — no schema, no geo anchors, no AI-readable markup of any kind. You are invisible to the AI search revolution that is currently reshaping how patients find doctors.'
    },
    eeat: {
      A: 'Exceptional E-E-A-T authority signals. Credential depth, physician photo, HIPAA compliance, medical citations, educational content, and all trust elements are present. Google medical quality evaluators would rate this site as highly authoritative.',
      B: 'Good authority signals with meaningful room for improvement. Gaps in credential depth, medical citations, or compliance notices are holding back your maximum trust score. These are high-value fixes for YMYL rankings.',
      C: 'E-E-A-T deficiencies that Google medical quality guidelines would flag. Missing elements — medical disclaimer, HIPAA notice, citation depth, or physician photo — create measurable trust gaps that depress YMYL rankings.',
      D: 'Weak E-E-A-T authority. Google specifically applies heightened scrutiny to medical sites, and multiple missing trust signals here would be flagged by quality evaluators. High-priority remediation recommended.',
      F: 'Critical E-E-A-T failures. Medical sites with low E-E-A-T are among the most heavily deprioritized by Google. Missing physician credentials, disclaimers, HIPAA notices, and educational content put this site at serious ranking risk.'
    },
    ai: {
      A: 'Excellent AI crawler access. All major AI engines — ChatGPT, Perplexity, Claude, Google AI Overviews, Apple Intelligence — are permitted and guided by a comprehensive robots.txt and llms.txt. Your practice is engineered to appear in AI-generated answers.',
      B: 'Good AI crawler access with a few gaps. Missing llms.txt or explicit rules for newer crawlers (OAI-SearchBot, Applebot) mean some AI platforms have limited or uncertain access. Quick fixes available.',
      C: 'Some AI crawlers have limited or blocked access. Missing llms.txt and gaps in crawler permissions are directly suppressing your AI search visibility. Practices that address these appear in AI answers; yours may not.',
      D: 'Multiple AI crawlers blocked or unaddressed. GPTBot, Google-Extended, or other critical AI crawlers appear to have restricted access. No llms.txt means AI engines have no guided description of your practice.',
      F: 'AI crawlers are blocked or entirely unaddressed. ChatGPT, Perplexity, and Google AI Overviews cannot properly index your practice. With 48% of healthcare consumers now using AI to find providers, this is an active, ongoing patient-acquisition failure.'
    }
  };
  texts.video = {
    A: 'Excellent video presence. Native video, platform embeds, VideoObject schema, captions, and a physician introduction video are all in place. Video is the highest-trust content format for patients — and you\'re using it correctly.',
    B: 'Good video foundation with a few gaps. Adding VideoObject schema markup or a written transcript would strengthen your video\'s AI indexability and improve citation potential.',
    C: 'Some video assets detected but key elements are missing — schema markup, transcripts, or physician introduction video. Video without proper structure is invisible to AI engines.',
    D: 'Limited video content and weak video signals. Without VideoObject schema and a physician introduction video, AI engines cannot properly index your video content or include it in recommendations.',
    F: 'No video content detected. Medical practices with video convert patients at 3x the rate of those without. A physician introduction video is the single highest-impact trust asset you can add — and it takes 60 seconds to record.'
  };
  texts.design = {
    A: 'Outstanding website design. Hero section, CTAs, mobile responsiveness, photography, testimonials, services layout, and modern aesthetics are all working together. Your site looks and performs like a premium practice — patients trust you before they read a single word.',
    B: 'Strong design foundation with a few gaps. A polished hero, better social proof, or a more complete footer would push this into A territory. The visual experience is good but not yet the premium standard that converts at the highest rate.',
    C: 'Average design quality. Several key elements — clear CTAs, professional photography, modern aesthetics, or online booking — are missing or underdeveloped. Patients compare your site to every other website they visit, and average loses.',
    D: 'Below-average design. Multiple critical UX elements are absent: clear value proposition, booking options, social proof, or mobile optimization. A site at this level is actively losing patients to better-designed competitors.',
    F: 'Critical design failures detected. The website lacks the fundamental elements patients expect: a compelling hero, clear CTAs, professional imagery, and a modern aesthetic. This site is likely driving patients away rather than converting them.'
  };
  return (texts[id] && texts[id][grade]) || (pass + ' checks passed, ' + warn + ' warnings, ' + fail + ' issues found.');
}

function getCategoryTip(id, grade) {
  if (grade === 'A') return null;
  var tips = {
    seo: {
      B: '<strong>Top Fix:</strong> Add your city and state to your title tag and meta description. Local AI search specifically matches "specialty + city" queries, and most practice sites skip this. One change, measurable results.',
      C: '<strong>Top Fix:</strong> Your title tag, meta description, and H2 heading structure are the three highest-leverage SEO elements for medical practices. Getting all three right can meaningfully shift your local rankings within 30 days.',
      D: '<strong>Top Fix:</strong> Your homepage is missing fundamental SEO signals. Start with: (1) A 55-character title including specialty + city, (2) A 155-character meta description with a patient benefit + CTA, (3) At least 4 H2 headings structuring your page sections.',
      F: '<strong>Urgent Fix:</strong> Your site lacks the most basic SEO signals. Without a proper title tag, meta description, and content structure, both Google and AI engines treat your site as an uncategorized page. These are fast fixes with an outsized impact on your visibility.'
    },
    geo: {
      B: '<strong>Top Fix:</strong> Adding GeoCoordinates (latitude/longitude) to your LocalBusiness schema is the most overlooked local AI search fix. It takes 5 minutes and directly anchors your practice to geographic patient queries.',
      C: '<strong>Top Fix:</strong> Your site has some schema but is missing the structured data layers that drive AI citation: GeoCoordinates, AggregateRating, and SpeakableSpecification. Each one adds a new pathway for AI engines to discover and cite your practice.',
      D: '<strong>Top Fix:</strong> Adding a complete Physician + LocalBusiness schema block with geo coordinates is the single highest-impact GEO fix available. Without it, AI engines have no machine-readable anchor for your practice identity, location, or specialty.',
      F: '<strong>Urgent Fix:</strong> Your site has zero structured data. AI engines like ChatGPT and Perplexity cannot identify your practice type, location, or specialty. Implementing Physician + LocalBusiness + FAQPage schema is the foundational step that makes everything else work.'
    },
    eeat: {
      B: '<strong>Top Fix:</strong> Add medical citations (links to PubMed or NIH) to support any clinical claims on your site. This is a fast, high-signal E-E-A-T improvement that Google YMYL guidelines specifically reward.',
      C: '<strong>Top Fix:</strong> Three missing elements drive most E-E-A-T deficiencies: (1) HIPAA notice page linked from the footer, (2) Medical disclaimer in the footer, (3) Physician photo with credential-rich alt text. These are fast to add and create significant trust signal improvement.',
      D: '<strong>Top Fix:</strong> Your site is missing multiple E-E-A-T pillars that Google\'s medical quality guidelines require. Prioritize: physician bio with full credentials, HIPAA notice, medical disclaimer, and at least one blog article with cited medical sources.',
      F: '<strong>Urgent Fix:</strong> This site would score very poorly under Google\'s medical quality evaluation framework. Physician credentials, HIPAA compliance, medical disclaimers, and educational content are not optional for YMYL medical sites — they directly determine whether Google promotes or suppresses your pages.'
    },
    ai: {
      B: '<strong>Top Fix:</strong> Create a /llms.txt file at your site root. Describe your practice, physician, services, and key pages in plain language. This is the AI equivalent of a business card that every major AI engine can read — and most medical practices don\'t have one.',
      C: '<strong>Top Fix:</strong> You have gaps in both AI crawler permissions and AI discovery files. Start with llms.txt (15 minutes to create) and then audit your robots.txt for any wildcard Disallow rules that may be blocking newer AI crawlers like OAI-SearchBot and Applebot.',
      D: '<strong>Top Fix:</strong> Multiple critical AI crawlers — likely including GPTBot or Google-Extended — are restricted. Review your robots.txt and remove any broad Disallow rules. Then create an llms.txt to guide the crawlers that gain access. These two fixes directly determine which AI platforms can cite your practice.',
      F: '<strong>Urgent Fix:</strong> AI crawlers cannot access your content. This is not a theoretical problem — it means ChatGPT, Perplexity, and Google AI Overviews are actively unable to include your practice in answers to "doctors near me" and specialty searches. Fixing crawler access in robots.txt is the single most urgent AI visibility change you can make.'
    }
  };
  tips.design = {
    B: '<strong>Top Fix:</strong> Add a structured testimonials section with star ratings and patient quotes. Social proof is the #1 conversion driver for new patients — 94% of patients read reviews before choosing a doctor. A well-designed review section can move your conversion rate significantly.',
    C: '<strong>Top Fix:</strong> Three quick wins: (1) Add a prominent "Book Appointment" button in your header and hero section, (2) Place a real physician photo above the fold, (3) Add a patient testimonials section with star ratings. These three elements have the highest ROI for patient conversion.',
    D: '<strong>Top Fix:</strong> Your site needs a complete hero section overhaul. Build a full-width above-the-fold section with: a clear headline stating your specialty + location, a professional physician photo, and a single dominant "Book Now" button in a contrasting color. This one section drives most of your first impressions.',
    F: '<strong>Urgent Fix:</strong> A complete redesign is needed. Modern patients compare your site to Apple, Amazon, and every premium brand they interact with daily. A 2026 medical website requires: compelling hero, mobile-first design, real photography, online booking, patient reviews, and clear service descriptions. Consider a professional medical website rebuild.'
  };
  tips.video = {
    B: '<strong>Top Fix:</strong> Add a VideoObject JSON-LD schema block for each video on your page. Include name, description, thumbnailUrl, uploadDate, duration, and embedUrl. This makes your videos eligible for Google Video rich results and gives AI engines the metadata needed to cite your video content in answers.',
    C: '<strong>Top Fix:</strong> Two quick wins: (1) Add VideoObject schema for any existing video — it takes 10 minutes and immediately makes video content AI-readable. (2) Add a written transcript below the video player — even a rough one. AI engines read text, not video pixels.',
    D: '<strong>Top Fix:</strong> Record a 60-90 second physician introduction video on your phone. Good lighting, plain background, say your name and specialty. Upload to YouTube, embed on your homepage. This single addition can move your video score from D to B overnight.',
    F: '<strong>Urgent Fix:</strong> No video = invisible in the highest-trust content format patients use to evaluate doctors. Priority order: (1) Physician intro video on YouTube, embedded above the fold. (2) VideoObject schema. (3) Written transcript. (4) Practice overview video. Start with #1 today.'
  };
  if (!tips[id]) return null;
  /* Return grade-specific tip, or fall back to the lowest grade available */
  return tips[id][grade] || tips[id]['F'] || null;
}

/* ----------------------------------------------------------------
   LAST SCAN STORE — holds data for PDF export
---------------------------------------------------------------- */
var _lastScan = { domain: null, results: null, timestamp: null };

/* ----------------------------------------------------------------
   RENDER RESULTS  — clean one-page layout
---------------------------------------------------------------- */
/* ----------------------------------------------------------------
   SCORE HISTORY — persists last scan per domain in localStorage
   so we can show +/- delta on subsequent scans.
---------------------------------------------------------------- */
function saveScoreHistory(domain, aiScore, designScore) {
  try {
    var key  = 'igs_hist_' + domain.toLowerCase().replace(/[^a-z0-9]/g,'_');
    var prev = JSON.parse(localStorage.getItem(key) || 'null');
    var now  = { ai: aiScore, design: designScore, ts: Date.now() };
    localStorage.setItem(key, JSON.stringify(now));
    return prev; /* null on first scan for this domain */
  } catch(e) { return null; }
}

function scoreDeltaHTML(current, previous, label) {
  if (previous === null || previous === undefined) return '';
  var diff = current - previous;
  if (diff === 0) return '<span style="font-size:0.72rem;color:var(--text-3);margin-left:6px">same as last scan</span>';
  var color = diff > 0 ? '#09b85a' : '#e02020';
  var icon  = diff > 0 ? 'fa-arrow-up' : 'fa-arrow-down';
  return '<span style="font-size:0.72rem;font-weight:700;color:' + color + ';margin-left:6px">' +
    '<i class="fas ' + icon + '" style="font-size:0.65rem"></i> ' +
    (diff > 0 ? '+' : '') + diff + ' vs last ' + label + ' scan</span>';
}

function renderResults(domain, results) {
  _lastScan.domain    = domain;
  _lastScan.results   = results;
  _lastScan.timestamp = new Date().toLocaleDateString('en-US',{month:'long',day:'numeric',year:'numeric',hour:'2-digit',minute:'2-digit'});
  var CAT_ICONS = { seo:'ico-seo', geo:'ico-geo', eeat:'ico-eat', ai:'ico-ai', video:'ico-video', design:'ico-design' };
  /* AI Readiness categories — the original 5 */
  var aiCategories = [
    { id:'seo',   label:'SEO',          fullLabel:'SEO Fundamentals',             icon:'fa-chart-line',     checks: results.seo   },
    { id:'geo',   label:'GEO',          fullLabel:'GEO — AI Answer Optimization', icon:'fa-map-marker-alt', checks: results.geo   },
    { id:'eeat',  label:'E-E-A-T',      fullLabel:'E-E-A-T Authority',            icon:'fa-user-md',        checks: results.eeat  },
    { id:'ai',    label:'AI Crawlers',  fullLabel:'AI Crawler Access',            icon:'fa-robot',          checks: results.ai    },
    { id:'video', label:'Video Assets', fullLabel:'Video Assets & Schema',        icon:'fa-video',          checks: results.video },
  ];
  /* Design scorecard — separate from AI */
  var designCat = { id:'design', label:'Design', fullLabel:'Website Design & UX Quality', icon:'fa-paint-brush', checks: results.design || [] };
  /* All categories combined for findings/panels */
  var categories = aiCategories.concat([designCat]);

  categories.forEach(function(cat) {
    if (!Array.isArray(cat.checks)) cat.checks = [];
    cat.passCount         = cat.checks.filter(function(c){return c && c.status==='pass';}).length;
    cat.warnCount         = cat.checks.filter(function(c){return c && c.status==='warn';}).length;
    cat.failCount         = cat.checks.filter(function(c){return c && c.status==='fail';}).length;
    cat.unverifiableCount = cat.checks.filter(function(c){return c && c.status==='unverifiable';}).length;
    /* Detect proxy-blocked partial scan: only warns, no passes/fails/unverifiable.
       We now SCORE these (warn = 40pts each) so the user sees a real estimated grade. */
    cat.partial = (cat.passCount === 0 && cat.failCount === 0 && cat.warnCount > 0 && cat.unverifiableCount === 0);
    /* Detect site-blocked category: ALL checks are unverifiable (legacy path — should be rare now) */
    cat.siteBlocked = (cat.unverifiableCount > 0 && cat.passCount === 0 && cat.failCount === 0 && cat.warnCount === 0);
    /* Detect JS-platform unverifiable category: majority of checks are unverifiable but some passes/fails exist */
    cat.mostlyUnverifiable = (cat.unverifiableCount > 0 && !cat.siteBlocked && cat.unverifiableCount >= cat.failCount);
    /* Always score — even partial/blocked categories get a warn-based estimated score */
    cat.score = calculateScore(cat.checks);
    cat.grade = gradeFromScore(cat.score);
  });

  var totalPass         = categories.reduce(function(s,c){return s+c.passCount;},0);
  var totalWarn         = categories.reduce(function(s,c){return s+c.warnCount;},0);
  var totalFail         = categories.reduce(function(s,c){return s+c.failCount;},0);
  var totalUnverifiable = categories.reduce(function(s,c){return s+(c.unverifiableCount||0);},0);

  /* AI Readiness score = average of the 5 AI categories only */
  var aiScorableCats = aiCategories.filter(function(c){ return c.score !== null && c.score !== undefined; });
  var isFullyPartial  = aiScorableCats.length === 0;
  var overallScore    = isFullyPartial ? null : Math.round(aiScorableCats.reduce(function(s,c){return s+c.score;},0)/aiScorableCats.length);
  var overallGrade    = isFullyPartial ? '?' : gradeFromScore(overallScore);
  /* Design score — separate */
  var designScore = designCat.score;
  var designGrade = designCat.grade;

  /* ── Score history: save current, retrieve previous for delta ── */
  var prevHistory = saveScoreHistory(domain, overallScore, designScore);
  var prevAI      = prevHistory ? prevHistory.ai     : null;
  var prevDesign  = prevHistory ? prevHistory.design : null;

  /* ── Banner ── */
  document.getElementById('result-domain').textContent = domain;
  document.getElementById('result-timestamp').textContent = new Date().toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric',hour:'2-digit',minute:'2-digit'});
  document.getElementById('overall-score-num').textContent = overallScore !== null ? overallScore + '/100' : 'N/A';

  /* ── Dual scorecard: AI Readiness card + Design card side-by-side ── */
  var dsc = document.getElementById('design-scorecard');
  if (dsc) {
    var aiColor = overallGrade === '?' ? '#8899aa' : gradeColor(overallGrade);
    var dColor  = gradeColor(designGrade);
    var aiScoreDisplay = overallScore !== null ? overallScore + '/100' : 'N/A';
    var aiPassTotal  = aiCategories.reduce(function(s,c){return s+c.passCount;},0);
    var aiWarnTotal  = aiCategories.reduce(function(s,c){return s+c.warnCount;},0);
    var aiFailTotal  = aiCategories.reduce(function(s,c){return s+c.failCount;},0);

    /* Delta HTML for each card */
    var aiDelta  = overallScore !== null ? scoreDeltaHTML(overallScore, prevAI,     'AI') : '';
    var dsnDelta = scoreDeltaHTML(designScore, prevDesign, 'Design');

    /* Card 1 — AI Readiness (left) */
    var aiCard =
      '<div class="dsc-card dsc-card--ai">' +
        '<div class="dsc-left">' +
          '<div class="dsc-circle" style="background:' + aiColor + ';box-shadow:0 0 0 6px ' + aiColor + '33">' +
            '<span class="dsc-grade">' + (overallGrade === '?' ? '?' : overallGrade) + '</span>' +
          '</div>' +
          '<div style="min-width:0">' +
            '<div class="dsc-title">AI Readiness Score</div>' +
            '<div class="dsc-sub">' + aiScoreDisplay + ' \u2014 5 AI Categories' + aiDelta + '</div>' +
            '<div class="dsc-checks">' +
              '<span style="color:#18c45a;font-weight:600">' + aiPassTotal + ' passed</span>' +
              ' &middot; <span style="color:#f5bb00;font-weight:600">' + aiWarnTotal + ' warnings</span>' +
              ' &middot; <span style="color:#e82020;font-weight:600">' + aiFailTotal + ' failed</span>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="dsc-right">' +
          '<div class="dsc-score-num">' + aiScoreDisplay + '</div>' +
          '<div class="dsc-score-label">AI Score</div>' +
        '</div>' +
      '</div>';

    /* Card 2 — Design (right), clickable → opens accordion panel */
    var dCard =
      '<div class="dsc-card dsc-card--design" onclick="togglePanel(\'design\');scrollToPanel(\'design\')" style="cursor:pointer" title="View Design details \u2193">' +
        '<div class="dsc-left">' +
          '<div class="dsc-circle" style="background:' + dColor + ';box-shadow:0 0 0 6px ' + dColor + '33">' +
            '<span class="dsc-grade">' + designGrade + '</span>' +
          '</div>' +
          '<div style="min-width:0">' +
            '<div class="dsc-title">Design Score</div>' +
            '<div class="dsc-sub">' + designScore + '/100 \u2014 UX & Visual Quality' + dsnDelta + '</div>' +
            '<div class="dsc-checks" id="design-checks-summary">' +
              '<span style="color:#18c45a;font-weight:600">' + designCat.passCount + ' passed</span>' +
              ' &middot; <span style="color:#f5bb00;font-weight:600">' + designCat.warnCount + ' warnings</span>' +
              ' &middot; <span style="color:#e82020;font-weight:600">' + designCat.failCount + ' failed</span>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="dsc-right">' +
          '<div class="dsc-score-num">' + designScore + '/100</div>' +
          '<div class="dsc-score-label">Design Score <i class="fas fa-chevron-down" style="font-size:0.6rem;opacity:0.6;margin-left:3px"></i></div>' +
        '</div>' +
      '</div>';

    dsc.style.display = 'grid';
    dsc.innerHTML = aiCard + dCard;
  }
  document.getElementById('overall-checks-summary').innerHTML =
    '<span style="color:#18c45a;font-weight:600">' + totalPass + ' passed</span>' +
    ' &nbsp;&middot;&nbsp; ' +
    '<span style="color:#f5bb00;font-weight:600">' + totalWarn + ' warnings</span>' +
    ' &nbsp;&middot;&nbsp; ' +
    '<span style="color:#e82020;font-weight:600">' + totalFail + ' failed</span>' +
    (totalUnverifiable > 0 ? ' &nbsp;&middot;&nbsp; <span style="color:#f5a800;font-weight:600">' + totalUnverifiable + ' cannot verify</span>' : '');
  var gradeCircle = document.getElementById('overall-grade-circle');
  var overallColor = overallGrade === '?' ? '#8899aa' : gradeColor(overallGrade);
  gradeCircle.style.background = overallColor;
  gradeCircle.style.boxShadow  = '0 0 0 6px ' + overallColor + '33';
  document.getElementById('overall-grade-letter').textContent = overallGrade === '?' ? '?' : overallGrade;

  /* ── Nav CTA progression: bad AI grade → "Fix My Site" ── */
  var badGrades = ['F','D','C'];
  if (badGrades.indexOf(overallGrade) !== -1) {
    var headerBtn = document.getElementById('header-cta-btn');
    var mobileBtn = document.getElementById('mobile-cta-btn');
    if (headerBtn) {
      headerBtn.href = '#enrollment-section';
      headerBtn.innerHTML = 'Fix My Site <i class="fas fa-arrow-right" style="font-size:0.75rem"></i>';
    }
    if (mobileBtn) {
      mobileBtn.href = '#enrollment-section';
      mobileBtn.textContent = 'Fix My Site →';
    }
  }

  /* ── Design-grade CTA — inject a separate card below the sidebar when Design is D or F ── */
  var designCtaEl = document.getElementById('design-cta-card');
  if (designCtaEl) {
    var designBadGrades = ['F','D'];
    if (designBadGrades.indexOf(designGrade) !== -1) {
      var designCtaMsg = designGrade === 'F'
        ? 'Your site scored an <strong style="color:#e02020">F on Design</strong>. Patients are leaving before they read a single word.'
        : 'Your site scored a <strong style="color:#e86400">D on Design</strong>. A better-designed competitor is winning patients you should have.';
      designCtaEl.style.display = 'block';
      designCtaEl.innerHTML =
        '<div style="display:flex;align-items:center;gap:10px;margin-bottom:12px">' +
          '<div style="width:36px;height:36px;background:#be185d;border-radius:10px;display:flex;align-items:center;justify-content:center;flex-shrink:0">' +
            '<i class="fas fa-paint-brush" style="color:#fff;font-size:0.9rem"></i>' +
          '</div>' +
          '<div style="font-size:0.72rem;font-weight:800;text-transform:uppercase;letter-spacing:0.08em;color:#be185d">Design Score: ' + designGrade + '</div>' +
        '</div>' +
        '<p style="font-size:0.88rem;line-height:1.6;color:var(--text);margin:0 0 14px 0">' + designCtaMsg + '</p>' +
        '<a href="https://calendly.com/jeff-igoe/free-design-review" target="_blank" rel="noopener" ' +
           'style="display:flex;align-items:center;justify-content:center;gap:8px;width:100%;background:#be185d;color:#fff;' +
                  'font-size:0.88rem;font-weight:700;padding:12px 16px;border-radius:10px;text-decoration:none;margin-bottom:10px">' +
          '<i class="fas fa-calendar-check"></i> Book a Free Design Review' +
        '</a>' +
        '<p style="font-size:0.73rem;color:var(--text-3);text-align:center;margin:0">Free 15-min call \u00b7 No obligation</p>';
    } else {
      designCtaEl.style.display = 'none';
    }
  }

  /* ── 5 AI Readiness grade cards (AI categories only) ── */
  document.getElementById('category-overview').innerHTML = aiCategories.map(function(cat) {
    if (cat.partial || cat.siteBlocked) {
      /* Site blocked scanner — show real estimated grade with an asterisk note */
      var partialColor = gradeColor(cat.grade);
      return '<div class="grade-cell" onclick="togglePanel(\'' + cat.id + '\')">' +
        '<div class="gc-badge bg-' + cat.grade + '" style="position:relative">' + cat.grade + '<span style="position:absolute;top:-5px;right:-4px;font-size:0.65rem;color:#fff;background:#f5a800;border-radius:50%;width:14px;height:14px;display:flex;align-items:center;justify-content:center;font-weight:900">!</span></div>' +
        '<div class="gc-name">' + cat.label + '</div>' +
        '<div class="gc-sub" style="color:#f5a800;font-weight:700;font-size:0.7rem">&#x26A0; Est. \u2014 See Note</div>' +
        '<div class="gc-bar-t"><div class="gc-bar-f" style="background:' + partialColor + ';opacity:0.75" data-w="' + cat.score + '"></div></div>' +
      '</div>';
    }
    if (cat.mostlyUnverifiable) {
      /* JS-platform category — show N/V in amber, not a misleading letter grade */
      return '<div class="grade-cell" onclick="togglePanel(\'' + cat.id + '\')">' +
        '<div class="gc-badge" style="background:#f5a800;font-size:0.7rem;letter-spacing:-0.02em">N/V</div>' +
        '<div class="gc-name">' + cat.label + '</div>' +
        '<div class="gc-sub" style="color:#f5a800;font-weight:700">See Note &#x26A0;</div>' +
        '<div class="gc-bar-t"><div class="gc-bar-f" style="background:#f5a800" data-w="50"></div></div>' +
      '</div>';
    }
    return '<div class="grade-cell" onclick="togglePanel(\'' + cat.id + '\')">' +
      '<div class="gc-badge bg-' + cat.grade + '">' + cat.grade + '</div>' +
      '<div class="gc-name">' + cat.label + '</div>' +
      '<div class="gc-sub">' + cat.score + '/100</div>' +
      '<div class="gc-bar-t"><div class="gc-bar-f" style="background:' + gradeColor(cat.grade) + '" data-w="' + cat.score + '"></div></div>' +
    '</div>';
  }).join('');

  /* ── Key Findings — top issues list (fails first, then warns) ── */
  var findings = [];
  categories.forEach(function(cat) {
    (cat.checks || []).forEach(function(chk) {
      if (!chk || !chk.name) return;
      /* Include all non-pass items. For partial categories, warns are real recommendations. */
      if (chk.status !== 'pass' && !(cat.siteBlocked && chk.status === 'unverifiable')) {
        findings.push({ status: chk.status, name: chk.name, detail: chk.detail || '', catLabel: cat.label, partial: cat.partial });
      }
    });
  });
  /* Sort: fail first, warn second, unverifiable third */
  findings.sort(function(a,b){
    var order = {fail:0, warn:1, unverifiable:2};
    return (order[a.status]||3) - (order[b.status]||3);
  });
  /* Cap at 10 items so it fits on one page */
  var shown = findings.slice(0, 10);

  /* Include all categories in real counts — partial/blocked warn counts now count toward the summary */
  var realFail = categories.reduce(function(s,c){ return s + (c.siteBlocked ? 0 : c.failCount); }, 0);
  var realWarn = categories.reduce(function(s,c){ return s + (c.siteBlocked ? 0 : c.warnCount); }, 0);
  var realPass = categories.reduce(function(s,c){ return s + (c.siteBlocked ? 0 : c.passCount); }, 0);

  var actionSubEl = document.getElementById('action-sub-text');
  if (actionSubEl) {
    actionSubEl.textContent = realFail + ' issues, ' + realWarn + ' warnings found';
  }

  /* ── Insight strip ── */
  var failEl  = document.getElementById('insight-fail-count');
  var warnEl  = document.getElementById('insight-warn-count');
  var passEl  = document.getElementById('insight-pass-count');
  var msgEl   = document.getElementById('sr-insight-text');
  if (failEl)  failEl.textContent  = realFail;
  if (warnEl)  warnEl.textContent  = realWarn;
  if (passEl)  passEl.textContent  = realPass;
  if (msgEl) {
    /* Benchmark context: IgoeScan database baseline across 500+ medical sites */
    var benchmarkPct;
    if (overallScore >= 90) benchmarkPct = 'top 5%';
    else if (overallScore >= 80) benchmarkPct = 'top 15%';
    else if (overallScore >= 70) benchmarkPct = 'top 30%';
    else if (overallScore >= 55) benchmarkPct = 'top 50%';
    else if (overallScore >= 35) benchmarkPct = 'bottom 40%';
    else benchmarkPct = 'bottom 20%';

    var insightMsg;
    if (overallGrade === 'A') {
      insightMsg = 'Outstanding \u2014 you are in the ' + benchmarkPct + ' of medical websites scanned. Your site is engineered to be cited by AI. Maintain monthly updates to stay ahead.';
    } else if (overallGrade === 'B') {
      insightMsg = 'Good foundation \u2014 ' + benchmarkPct + ' of medical sites scanned. A few targeted fixes will reach an A and put you ahead of 90% of practices competing for the same patients.';
    } else if (overallGrade === 'C') {
      insightMsg = 'Average performance \u2014 ' + benchmarkPct + ' of medical sites scanned. AI can partially read your site, but critical signals are missing. Practices with an A-grade capture 3x more AI referrals.';
    } else if (overallGrade === 'D') {
      insightMsg = 'Below average \u2014 ' + benchmarkPct + ' of medical sites scanned. Patients are searching AI for your specialty right now \u2014 and your practice is not appearing in answers. Urgent fixes needed.';
    } else {
      insightMsg = 'Critical gaps detected \u2014 ' + benchmarkPct + ' of medical sites scanned. AI cannot reliably read, trust, or cite your website. Every day without fixes is new patients you are losing to AI-optimized competitors.';
    }
    msgEl.textContent = insightMsg;
  }

  document.getElementById('action-list').innerHTML = shown.length === 0
    ? '<div style="padding:14px 0;font-size:.85rem;color:#18c45a;font-weight:600"><i class="fas fa-check-circle" style="margin-right:6px"></i>No issues found — excellent work!</div>'
    : shown.map(function(f) {
        var dotClass = f.status === 'fail' ? 'fail' : (f.status === 'unverifiable' ? 'unverifiable' : 'warn');
        var icon     = f.status === 'fail' ? '<i class="fas fa-times"></i>' : (f.status === 'unverifiable' ? '<i class="fas fa-question"></i>' : '<i class="fas fa-exclamation"></i>');
        return '<div class="action-row">' +
          '<div class="action-dot ' + dotClass + '">' + icon + '</div>' +
          '<div class="action-body">' +
            '<div class="action-name">' + f.name + '</div>' +
            '<div class="action-detail">' + f.detail + '</div>' +
          '</div>' +
          '<div class="action-cat">' + f.catLabel + '</div>' +
        '</div>';
      }).join('');

  /* ── Collapsible detail accordion (screen only) ── */
  var DESIGN_DIVIDER =
    '<div style="display:flex;align-items:center;gap:14px;margin:28px 0 18px">' +
      '<div style="flex:1;height:2px;background:linear-gradient(90deg,#be185d22,#be185d55)"></div>' +
      '<div style="display:flex;align-items:center;gap:8px;background:#fdf2f8;border:1.5px solid #be185d44;border-radius:999px;padding:6px 16px;white-space:nowrap">' +
        '<i class="fas fa-paint-brush" style="color:#be185d;font-size:0.8rem"></i>' +
        '<span style="font-size:0.75rem;font-weight:800;text-transform:uppercase;letter-spacing:0.08em;color:#be185d">Website Design &amp; UX</span>' +
      '</div>' +
      '<div style="flex:1;height:2px;background:linear-gradient(270deg,#be185d22,#be185d55)"></div>' +
    '</div>';

  document.getElementById('detail-panels').innerHTML = categories.map(function(cat) {
    /* Insert the Design section divider before the design panel */
    var prefix = (cat.id === 'design') ? DESIGN_DIVIDER : '';
    var rowsHTML = (cat.checks || []).filter(function(chk){ return chk && chk.name; }).map(function(chk) {
      var isUnverifiable = chk.status === 'unverifiable';
      var dotCls = chk.status==='pass' ? 'sp' : (chk.status==='warn' ? 'sw' : (isUnverifiable ? 'su' : 'sf'));
      var icon   = chk.status==='pass' ? '<i class="fas fa-check"></i>' : (chk.status==='warn' ? '<i class="fas fa-exclamation"></i>' : (isUnverifiable ? '<i class="fas fa-question"></i>' : '<i class="fas fa-times"></i>'));
      var fixHTML = chk.fix && !isUnverifiable ? '<div class="c-fix"><strong>Fix:</strong> ' + chk.fix + '</div>' : '';
      /* For unverifiable rows: if the whole category is site-blocked, suppress per-row action boxes
         (the big banner above already explains everything). Only show per-row action for JS-platform pages. */
      var unverifiableBox = (isUnverifiable && chk.fix && !cat.siteBlocked)
        ? '<div class="c-unverifiable-action"><i class="fas fa-wrench" style="margin-right:6px;color:#f5a800"></i><strong>Action needed:</strong> ' + chk.fix + '</div>'
        : (isUnverifiable && chk.fix && cat.siteBlocked
            ? '<div class="c-fix" style="color:#8a6600"><strong>Recommended action:</strong> ' + chk.fix + '</div>'
            : '');
      return '<div class="crow' + (isUnverifiable ? ' crow-unverifiable' : '') + '">' +
        '<div class="sdot ' + dotCls + '">' + icon + '</div>' +
        '<div class="crow-text">' +
          '<div class="c-label">' + (chk.name || '') + '</div>' +
          '<div class="c-detail">' + (chk.detail || '') + '</div>' +
          fixHTML + unverifiableBox +
        '</div>' +
      '</div>';
    }).join('');

    var passC = '<span style="color:#18c45a;font-weight:600">' + cat.passCount + ' passed</span>';
    var warnC = (cat.partial || cat.siteBlocked)
      ? '<span style="color:#f5a800;font-weight:600">&#x26A0; ' + cat.warnCount + ' checks \u2014 could not verify (site blocked scanner)</span>'
      : '<span style="color:#f5bb00;font-weight:600">' + cat.warnCount + ' warnings</span>';
    var failC = '<span style="color:#e82020;font-weight:600">' + cat.failCount + ' failed</span>';
    var unverifC = (cat.unverifiableCount || 0) > 0
      ? ' &middot; <span style="color:#f5a800;font-weight:600">' + cat.unverifiableCount + ' cannot verify</span>'
      : '';
    var metaLine = (cat.partial || cat.siteBlocked)
      ? warnC
      : passC + ' &middot; ' + warnC + ' &middot; ' + failC + unverifC;

    var gradeEl = (cat.partial || cat.siteBlocked)
      ? '<div class="cat-grade bg-' + cat.grade + '" style="position:relative">' + cat.grade + '<span title="Estimated \u2014 site blocked scanner" style="position:absolute;top:-6px;right:-6px;font-size:0.6rem;color:#fff;background:#f5a800;border-radius:50%;width:15px;height:15px;display:flex;align-items:center;justify-content:center;font-weight:900">!</span></div>'
      : '<div class="cat-grade bg-' + cat.grade + '">' + cat.grade + '</div>';

    /* Summary paragraph + tip for this category */
    var summaryText = getCategorySummaryText(cat.id, cat.grade, cat.passCount, cat.failCount, cat.warnCount);
    var tipHTML = '';
    if (cat.grade !== 'A') {
      var tip = getCategoryTip(cat.id, cat.grade);
      if (tip) {
        tipHTML = '<div class="cat-tip"><i class="fas fa-lightbulb" style="color:#f5bb00;margin-right:7px;flex-shrink:0"></i><span>' + tip + '</span></div>';
      }
    }
    var summaryHTML = summaryText
      ? '<div class="cat-summary">' + summaryText + '</div>'
      : '';

    /* ── Site-blocked notice banner — shown when site blocked scanner (partial OR siteBlocked) ── */
    var unverifBannerHTML = '';
    if (cat.partial || cat.siteBlocked) {
      /* Large, prominent banner for site-blocked categories — shows estimated score with clear explanation */
      unverifBannerHTML =
        '<div style="background:#fff8e1;border:3px solid #f5a800;border-radius:12px;padding:20px 24px;margin-bottom:18px">' +
          '<div style="display:flex;align-items:flex-start;gap:14px">' +
            '<div style="font-size:2.2rem;flex-shrink:0;margin-top:2px">⚠️</div>' +
            '<div style="flex:1">' +
              '<div style="font-size:1.1rem;font-weight:800;color:#b37700;margin-bottom:10px">' +
                '&#x26A0; ESTIMATED SCORE \u2014 Site Blocked the Scanner' +
              '</div>' +
              '<div style="font-size:0.97rem;color:#5a3a00;line-height:1.7;margin-bottom:12px">' +
                '<strong>Your website\'s security system blocked all 4 of our proxy services</strong> (common with Cloudflare, Wix, Squarespace, and enterprise firewalls). ' +
                'Because we could not read your page HTML, the <strong>' + cat.fullLabel + '</strong> score shown above is an <strong>estimate based on industry best practices</strong> \u2014 ' +
                'it is not a confirmed audit of what is actually on your site.' +
              '</div>' +
              '<div style="background:#fff3cd;border-left:5px solid #f5a800;border-radius:8px;padding:14px 18px;margin-bottom:14px;font-size:0.97rem;line-height:1.7">' +
                '<strong style="font-size:1rem;display:block;margin-bottom:6px">&#x1F4CC; What the grade means here:</strong>' +
                'Every item below is marked as a <strong style="color:#c47a00">"could not verify"</strong> warning \u2014 not a confirmed failure. ' +
                'You may have many of these correctly set up. The grade reflects that we could not confirm them, not that they are broken. ' +
                '<strong>Use this list as a checklist to review with your web developer.</strong>' +
              '</div>' +
              '<div style="background:#ffeaea;border-left:5px solid #e82020;border-radius:8px;padding:14px 18px;margin-bottom:14px;font-size:0.97rem;line-height:1.7">' +
                '<strong style="font-size:1rem;display:block;margin-bottom:6px">&#x1F6A8; The Real Risk Here:</strong>' +
                'If this scanner cannot read your page HTML, there is a strong chance that <strong>Google\u2019s basic crawler and AI engines like ChatGPT, Perplexity, and Google AI Overviews face the same barrier</strong>. ' +
                'That means your schema markup, physician credentials, and structured data may be invisible to the AI-powered search tools your patients are using right now.' +
              '</div>' +
              '<div style="font-size:0.92rem;color:#5a3a00">' +
                '<strong>&#x1F527; Next Steps:</strong>' +
                '<ol style="margin:8px 0 0 20px;padding:0;line-height:2.1">' +
                  '<li>Use <a href="https://search.google.com/test/rich-results" target="_blank" rel="noopener" style="color:#1a6fd4;font-weight:600;text-decoration:underline">Google\'s Rich Results Test</a> to check if Google can see your schema.</li>' +
                  '<li>Use <a href="https://search.google.com/search-console" target="_blank" rel="noopener" style="color:#1a6fd4;font-weight:600;text-decoration:underline">Google Search Console</a> to check for crawl errors on your domain.</li>' +
                  '<li>Ask your web developer if security rules are blocking Googlebot, GPTBot, or other legitimate crawlers.</li>' +
                  '<li><a href="https://igoescan.com/contact" target="_blank" rel="noopener" style="color:#1a6fd4;font-weight:700;text-decoration:underline">Book a free manual audit</a> \u2014 we review your source code directly and deliver a full confirmed report.</li>' +
                '</ol>' +
              '</div>' +
            '</div>' +
          '</div>' +
        '</div>';
    } else if ((cat.unverifiableCount || 0) > 0) {
      /* JS-rendered content banner (for normally-fetched pages with JS-platform detection) */
      unverifBannerHTML =
        '<div class="cat-unverifiable-banner">' +
          '<div class="cat-unverif-icon"><i class="fas fa-exclamation-triangle"></i></div>' +
          '<div class="cat-unverif-body">' +
            '<div class="cat-unverif-title">&#x26A0; Scanner Limitation \u2014 Read This Before Contacting Your IT Team</div>' +
            '<div class="cat-unverif-msg">' +
              '<strong>If you see videos on your website but this report says it cannot verify them \u2014 here is why:</strong>' +
            '</div>' +
            '<div class="cat-unverif-msg" style="margin-top:8px">' +
              'Your website appears to run on a <strong>JavaScript-based platform</strong> (WordPress, Wix, Squarespace, HubSpot, DoctorLogic, or similar). ' +
              'These platforms build the page in two steps: first they send a basic HTML shell, then JavaScript runs and <em>adds</em> the video players, images, and other content. ' +
              'This scanner \u2014 <strong>just like Google\u2019s crawler and AI engines like ChatGPT and Perplexity</strong> \u2014 ' +
              'only reads that first HTML shell. It cannot see content that JavaScript adds afterward.' +
            '</div>' +
            '<div class="cat-unverif-msg" style="margin-top:10px;padding:10px 14px;background:#fff3cd;border-radius:6px;border-left:4px solid #f5a800;">' +
              '<strong>&#x1F4CC; This means:</strong> The videos your patients see on your website are <strong>invisible to Google\u2019s basic crawler and to AI engines like ChatGPT, Perplexity, and Google AI Overviews</strong>. ' +
              'If a search engine or AI can\u2019t see your videos, it can\u2019t index them, rank them, or cite your practice based on them. ' +
              'Your IT team is correct that the videos exist \u2014 the scanner is also correct that they cannot be found in the page source.' +
            '</div>' +
            '<div class="cat-unverif-action">' +
              '<strong>&#x1F527; The Fix (for your web developer):</strong><br>' +
              'Videos must be embedded using a <strong>hard-coded &lt;iframe&gt; tag</strong> placed directly in the page template \u2014 not injected by JavaScript after load. ' +
              'YouTube and Vimeo both provide an embed code that works this way:<br><br>' +
              '<code style="display:block;background:#fff;padding:8px 10px;border-radius:4px;font-size:0.8rem;border:1px solid #e0c060;word-break:break-all">' +
              '&lt;iframe src="https://www.youtube.com/embed/YOUR_VIDEO_ID" width="560" height="315" ' +
              'frameborder="0" allowfullscreen&gt;&lt;/iframe&gt;' +
              '</code><br>' +
              'Once the iframe is in the static HTML, this scanner, Google, and AI engines will all be able to see and index your videos.' +
            '</div>' +
          '</div>' +
        '</div>';
    }

    return prefix +
    '<div class="cat-section" id="panel-' + cat.id + '">' +
      '<div class="cat-head" onclick="togglePanel(\'' + cat.id + '\')">' +
        '<div class="cat-hl">' +
          '<div class="cat-ico ' + CAT_ICONS[cat.id] + '"><i class="fas ' + cat.icon + '"></i></div>' +
          '<div>' +
            '<div class="cat-title">' + cat.fullLabel + '</div>' +
            '<div class="cat-meta">' + metaLine + '</div>' +
          '</div>' +
        '</div>' +
        '<div class="cat-hr">' +
          gradeEl +
          '<i class="fas fa-chevron-down chevron" id="chevron-' + cat.id + '"></i>' +
        '</div>' +
      '</div>' +
      '<div class="cat-body" id="body-' + cat.id + '">' +
        unverifBannerHTML + summaryHTML + tipHTML + rowsHTML +
      '</div>' +
    '</div>';
  }).join('');

  /* ── Show results ── */
  document.getElementById('results-section').style.display = 'block';
  document.getElementById('results-section').scrollIntoView({ behavior:'smooth', block:'start' });

  /* ── Animate grade bars ── */
  setTimeout(function() {
    document.querySelectorAll('.gc-bar-f').forEach(function(bar) {
      var w = bar.getAttribute('data-w') || '0';
      bar.style.width = '0%';
      setTimeout(function() { bar.style.width = w + '%'; }, 100);
    });
  }, 300);
}

/* ----------------------------------------------------------------
   PARTIAL SCAN — runs when the target site blocks all proxies.
   We can still check: HTTPS, robots.txt AI-crawler rules, and
   flag everything we CANNOT check with honest "blocked" status.
---------------------------------------------------------------- */
function buildPartialResults(origin, robotsTxt, llmsTxt) {
  /* SEO — only HTTPS and domain basics can be confirmed */
  var isHttps = origin.startsWith('https://');
  var seo = [
    { name:'HTTPS / SSL Security',              status: isHttps ? 'pass' : 'fail',
      detail: isHttps ? 'Site uses HTTPS — secure connection confirmed.' : 'Site is not using HTTPS.',
      fix: isHttps ? null : 'Install an SSL certificate immediately.' },
    { name:'Page Title Tag',                    status:'warn', detail:'Could not fetch page HTML — title tag could not be checked.', fix:'Verify a 50-60 character title including your specialty and city.' },
    { name:'Meta Description',                  status:'warn', detail:'Could not fetch page HTML — meta description could not be checked.', fix:'Ensure a 150-160 character meta description is present on every page.' },
    { name:'H1 Heading',                        status:'warn', detail:'Could not fetch page HTML — H1 check skipped.', fix:'Confirm one clear H1 heading is on your homepage.' },
    { name:'H2 Sub-Headings',                   status:'warn', detail:'Could not fetch page HTML — H2 check skipped.', fix:'Add multiple H2 headings to organize your content.' },
    { name:'Canonical Tag',                     status:'warn', detail:'Could not fetch page HTML — canonical tag check skipped.', fix:'Add a canonical link tag to each page.' },
    { name:'Mobile Viewport Tag',               status:'warn', detail:'Could not fetch page HTML — viewport check skipped.', fix:'Ensure the viewport meta tag is present.' },
    { name:'Mobile-Friendly CSS Signals',       status:'warn', detail:'Could not fetch page HTML — mobile CSS check skipped.', fix:'Use @media queries and fluid typography (rem/em) for mobile-responsive design.' },
    { name:'Image Alt Text',                    status:'warn', detail:'Could not fetch page HTML — image alt-text check skipped.', fix:'Audit all images and add descriptive alt text.' },
    { name:'Internal Link Structure',           status:'warn', detail:'Could not fetch page HTML — internal links check skipped.', fix:'Ensure your homepage links to your key pages.' },
    { name:'Page Size (HTML)',                  status:'warn', detail:'Could not fetch page HTML — page size check skipped.', fix:'Keep your HTML under 500KB for best performance.' },
    { name:'Page Speed Signals',                status:'warn', detail:'Could not fetch page HTML — render-blocking script check skipped.', fix:'Add async or defer to non-critical scripts.' },
    { name:'Title Keyword Relevance',           status:'warn', detail:'Could not fetch page HTML — title keyword check skipped.', fix:'Include your medical specialty in the page title.' },
    { name:'Location Signal in Title/Description', status:'warn', detail:'Could not fetch page HTML — location signal check skipped.', fix:'Add your city and state to your title and meta description.' },
    { name:'HTML Language Declaration',         status:'warn', detail:'Could not fetch page HTML — language declaration check skipped.', fix:'Add lang="en" to your <html> tag.' },
    { name:'Heading Hierarchy (H1→H2)',         status:'warn', detail:'Could not fetch page HTML — heading hierarchy check skipped.', fix:'Use H1 for your main headline, then H2 for each section.' }
  ];

  /* GEO — all schema checks need the HTML; use 'warn' so the category gets a real estimated score */
  var geo = [
    { name:'Schema Markup Validity',                  status:'warn', detail:'Could not fetch page HTML — schema validation skipped. Verify your JSON-LD has no syntax errors.', fix:'Validate your JSON-LD at search.google.com/test/rich-results to ensure no syntax errors.' },
    { name:'Structured Data (Schema.org)',            status:'warn', detail:'Could not fetch page HTML — structured data check skipped. Most medical sites are missing critical schema.', fix:'Add JSON-LD schema (LocalBusiness, Physician, FAQPage) to your homepage.' },
    { name:'Medical / Physician Schema',              status:'warn', detail:'Could not fetch page HTML — medical schema check skipped. This is one of the most impactful missing items for AI citations.', fix:'Add a MedicalClinic or Physician schema type.' },
    { name:'Local Business Schema',                   status:'warn', detail:'Could not fetch page HTML — local business schema check skipped. Required for Google Maps and local AI results.', fix:'Include LocalBusiness schema with address, phone, and geo coordinates.' },
    { name:'FAQ Schema / Content',                    status:'warn', detail:'Could not fetch page HTML — FAQ schema check skipped. FAQPage schema generates rich results and AI citations.', fix:'Add a FAQ section with FAQPage schema markup.' },
    { name:'Open Graph / Social Tags',                status:'warn', detail:'Could not fetch page HTML — Open Graph tags check skipped. Missing OG tags hurt social sharing and AI link previews.', fix:'Add og:title, og:description, and og:image to every page.' },
    { name:'Twitter/X Card Tags',                     status:'warn', detail:'Could not fetch page HTML — Twitter card tags check skipped.', fix:'Add twitter:card and related tags.' },
    { name:'Author Attribution',                      status:'warn', detail:'Could not fetch page HTML — author attribution check skipped. Author markup strengthens E-E-A-T signals.', fix:'Add author bylines and a meta author tag.' },
    { name:'Sitemap Reference',                       status:'warn', detail:'Could not fetch page HTML — sitemap reference check skipped. Sitemap links help crawlers discover all your pages.', fix:'Reference your sitemap.xml in robots.txt and the page head.' },
    { name:'Geo Coordinates in Schema',               status:'warn', detail:'Could not fetch page HTML — geo coordinates check skipped. GeoCoordinates are essential for local AI search results.', fix:'Add GeoCoordinates with lat/long to your LocalBusiness schema.' },
    { name:'Service Area (areaServed) in Schema',     status:'warn', detail:'Could not fetch page HTML — service area schema check skipped. areaServed tells AI engines which patients you serve.', fix:'Add areaServed to your LocalBusiness or Service schema.' },
    { name:'Review / AggregateRating Schema',         status:'warn', detail:'Could not fetch page HTML — rating schema check skipped. AggregateRating schema generates star ratings in search results.', fix:'Add AggregateRating schema and mark up patient reviews.' },
    { name:'Content Authority Schema (HowTo/Article)',status:'warn', detail:'Could not fetch page HTML — content authority schema check skipped.', fix:'Add HowTo or Article schema to educational content sections.' },
    { name:'SpeakableSpecification (Voice/AI)',       status:'warn', detail:'Could not fetch page HTML — speakable schema check skipped. SpeakableSpecification flags content for AI voice assistants.', fix:'Add SpeakableSpecification to your WebPage schema.' },
    { name:'Google Business Profile Link',            status:'warn', detail:'Could not fetch page HTML — Google Business Profile link check skipped. This link strengthens local AI citations.', fix:'Link your Google Maps / Google Business Profile URL in your Contact section.' },
    { name:'Schema Implementation Depth',             status:'warn', detail:'Could not fetch page HTML — schema depth check skipped. Most medical sites use fewer than 3 schema types; top performers use 6+.', fix:'Aim for 6+ schema types: LocalBusiness, Physician, FAQPage, AggregateRating, GeoCoordinates, VideoObject.' },
    { name:'Business Hours / OpeningHours Schema',    status:'warn', detail:'Could not fetch page HTML — business hours schema check skipped. OpeningHours schema is used by Google and AI in local results.', fix:'Add OpeningHoursSpecification to your LocalBusiness schema and display hours on-page.' }
  ];

  /* E-E-A-T — all checks need the HTML; use 'warn' so the category gets a real estimated score */
  var eeat = [
    { name:'About Us Page',                           status:'warn', detail:'Could not fetch page HTML — About page check skipped. An About page is one of Google\'s top trust signals for medical sites.', fix:'Create a thorough About page with your practice history and team.' },
    { name:'Physician Credentials',                   status:'warn', detail:'Could not fetch page HTML — physician credentials check skipped. Visible MD/DO and board certifications are required for Google\'s YMYL quality guidelines.', fix:'Display MD/DO, board certifications prominently on the homepage.' },
    { name:'Contact Information (NAP)',               status:'warn', detail:'Could not fetch page HTML — NAP (name, address, phone) check skipped. Consistent NAP is critical for local search and AI citations.', fix:'Ensure your name, address, and phone number are visible on every page and in LocalBusiness schema.' },
    { name:'Privacy Policy',                          status:'warn', detail:'Could not fetch page HTML — privacy policy link check skipped. A linked Privacy Policy is a baseline trust requirement.', fix:'Add a Privacy Policy page and link it in your footer.' },
    { name:'Medical Disclaimer',                      status:'warn', detail:'Could not fetch page HTML — medical disclaimer check skipped. Required for YMYL compliance and liability protection.', fix:'Add a medical disclaimer to your homepage and all content pages.' },
    { name:'Terms of Service',                        status:'warn', detail:'Could not fetch page HTML — terms of service check skipped.', fix:'Add a Terms of Service page linked from your footer.' },
    { name:'Patient Reviews / Testimonials',          status:'warn', detail:'Could not fetch page HTML — patient reviews check skipped. Visible testimonials and star ratings increase conversion rates significantly.', fix:'Add a patient testimonials section and embed Google Reviews.' },
    { name:'External Review Platform Links',          status:'warn', detail:'Could not fetch page HTML — external review links check skipped. Links to Healthgrades/Zocdoc signal credibility to search engines.', fix:'Link to Healthgrades, Zocdoc, or Google Reviews profiles in your footer.' },
    { name:'Credentials & Associations',              status:'warn', detail:'Could not fetch page HTML — credential badges/logos check skipped. Association logos (AMA, hospital affiliations) are strong E-E-A-T signals.', fix:'Add logos for AMA membership, board certifications, and hospital affiliations.' },
    { name:'Blog / Educational Content',              status:'warn', detail:'Could not fetch page HTML — blog/educational content check skipped. Practices with a content library are 3× more likely to be cited by AI engines.', fix:'Start a blog with patient education articles to build E-E-A-T authority.' },
    { name:'HIPAA Compliance Notice',                 status:'warn', detail:'Could not fetch page HTML — HIPAA notice check skipped. A HIPAA Notice of Privacy Practices is legally required for healthcare providers.', fix:'Add a HIPAA Notice of Privacy Practices page and link it in your footer.' },
    { name:'Physician Photo with Credentials',        status:'warn', detail:'Could not fetch page HTML — physician photo check skipped. A professional photo with credential alt text strengthens trust and E-E-A-T.', fix:'Add a professional physician photo with credential alt text.' },
    { name:'Credential Depth (Multi-Factor)',         status:'warn', detail:'Could not fetch page HTML — credential depth check skipped. Listing full educational background, residency, and board certifications signals deep expertise.', fix:'List full educational background: school, residency, board certifications.' },
    { name:'Medical Citations / Authoritative Sources', status:'warn', detail:'Could not fetch page HTML — medical citations check skipped. Outbound links to PubMed, NIH, CDC show AI engines that your content is evidence-based.', fix:'Add outbound links to PubMed, NIH, or peer-reviewed sources to support clinical claims.' },
    { name:'Web Accessibility (ADA / WCAG)',          status:'warn', detail:'Could not fetch page HTML — accessibility check skipped. Accessibility issues can result in ADA liability and hurt search rankings.', fix:'Use semantic HTML (<main>, <nav>), label all form fields, and add alt text to all images.' }
  ];

  /* AI Crawlers — robots.txt and llms.txt ARE available */
  var ai = checkAICrawlers(robotsTxt, '', llmsTxt);

  /* Video Assets — all checks need the HTML; use 'warn' so the category gets a real estimated score */
  var video = [
    { name:'Native Video on Page',           status:'warn', detail:'Could not fetch page HTML — native video check skipped. If your videos are embedded via JavaScript (WordPress, Wix, etc.) they may also be invisible to Google and AI crawlers.', fix:'Add a physician introduction video to your homepage using a hard-coded <video> tag or <iframe> embed — not JavaScript injection.' },
    { name:'YouTube / Video Platform Embed', status:'warn', detail:'Could not fetch page HTML — video embed check skipped. Hard-coded YouTube iframes are visible to all crawlers; JavaScript-injected players are not.', fix:'Embed a YouTube video using a hard-coded <iframe src="https://www.youtube.com/embed/YOUR_ID"> tag so both crawlers and patients can find it.' },
    { name:'VideoObject Schema Markup',      status:'warn', detail:'Could not fetch page HTML — VideoObject schema check skipped. Without VideoObject schema, AI engines cannot properly identify or cite your video content.', fix:'Add VideoObject JSON-LD schema to any page with video content (name, description, thumbnailUrl, uploadDate, duration, contentUrl).' },
    { name:'Video Captions / Transcripts',   status:'warn', detail:'Could not fetch page HTML — captions/transcripts check skipped. Published transcripts provide 400-600 additional AI-citable words per video.', fix:'Publish text transcripts of your videos directly on the page. This doubles the citable content for AI engines.' },
    { name:'Video Content Depth',            status:'warn', detail:'Could not fetch page HTML — video library depth check skipped. Practices with 3+ videos see measurably higher patient trust and AI citation rates.', fix:'Build a library of 3+ videos: physician introduction, services overview, and patient FAQ.' },
    { name:'Physician Introduction Video',   status:'warn', detail:'Could not fetch page HTML — physician intro video check skipped. Physician intro videos increase new patient bookings by up to 3× compared to photo-only pages.', fix:'Record a 60-90 second physician introduction video and embed it prominently on your homepage.' }
  ];

  /* Design — all visual checks need the HTML; use 'warn' for estimated score */
  var design = [
    { name:'Hero Section',                    status:'warn', detail:'Could not fetch page HTML — hero section check skipped. A strong above-the-fold hero is the single most important conversion element on a medical website.', fix:'Build a full-width hero with a bold headline (specialty + city), physician photo, and a dominant "Book Appointment" button visible without scrolling.' },
    { name:'Call-to-Action Buttons',          status:'warn', detail:'Could not fetch page HTML — CTA button check skipped. Without visible booking buttons, patients have no clear next step.', fix:'Add "Book Appointment" or "Schedule a Visit" buttons in at least 3 locations: header, hero, and mid-page.' },
    { name:'Mobile-Responsive Design',        status:'warn', detail:'Could not fetch page HTML — mobile responsiveness check skipped. 70%+ of healthcare searches happen on mobile devices.', fix:'Audit your site on iPhone and Android. Use CSS media queries for breakpoints at 768px and 480px.' },
    { name:'Page Load Speed',                 status:'warn', detail:'Could not fetch page HTML — page speed check skipped. Every extra second of load time costs approximately 7% of conversions.', fix:'Run PageSpeed Insights (pagespeed.web.dev). Add async/defer to scripts, compress images to WebP, enable lazy loading.' },
    { name:'Professional Photography',        status:'warn', detail:'Could not fetch page HTML — photography check skipped. Real physician photos build patient trust 3x more effectively than stock images.', fix:'Invest in a professional headshot session. Feature the physician\'s face prominently in the hero — this is the highest-trust element on a medical website.' },
    { name:'Clear Value Proposition',         status:'warn', detail:'Could not fetch page HTML — headline check skipped. Without a clear H1 that states your specialty and location, patients cannot immediately determine if you treat their condition.', fix:'Write an H1 that answers: who you are, what you treat, and where. Example: "Austin\'s Top-Rated Functional Medicine Practice."' },
    { name:'Contact Info Visibility',         status:'warn', detail:'Could not fetch page HTML — contact info check skipped. Patients who cannot immediately find your phone number will call a competitor.', fix:'Place a click-to-call phone number in the header of every page. Add your full address in the footer.' },
    { name:'Navigation Structure',            status:'warn', detail:'Could not fetch page HTML — navigation check skipped. Clear navigation reduces bounce rate by helping patients find Services, About, and Contact immediately.', fix:'Optimal medical nav: Home, Services, About, Patient Resources, Contact, and a sticky "Book Now" button. Keep it to 5-7 items.' },
    { name:'Testimonials & Social Proof',     status:'warn', detail:'Could not fetch page HTML — testimonials check skipped. 94% of patients read online reviews before choosing a doctor.', fix:'Add a testimonials section with 3-5 patient quotes, star ratings, and a link to your Google Business Profile.' },
    { name:'Services / Treatments Section',   status:'warn', detail:'Could not fetch page HTML — services section check skipped. Patients need to immediately see if you treat their specific condition.', fix:'Create a dedicated Services section with individual cards for each treatment, icons, brief descriptions, and links to service pages.' },
    { name:'About / Physician Bio',           status:'warn', detail:'Could not fetch page HTML — physician bio check skipped. Patients will not book with a doctor they know nothing about.', fix:'Add an About page and homepage teaser with the physician\'s photo, name, credentials, and philosophy.' },
    { name:'Visual Hierarchy & Content Structure', status:'warn', detail:'Could not fetch page HTML — content structure check skipped. Pages that look like walls of text have very high bounce rates.', fix:'Use H2 section headers, icon-based service cards, bullet lists, and clear visual breaks. No block of text longer than 4 lines.' },
    { name:'Footer Completeness',             status:'warn', detail:'Could not fetch page HTML — footer check skipped. Patients scroll to the footer to find contact info and legal pages.', fix:'Complete footer includes: address, phone, Privacy Policy, HIPAA Notice, social media links, and copyright.' },
    { name:'Modern Branding & Aesthetics',    status:'warn', detail:'Could not fetch page HTML — design aesthetics check skipped. In 2026 patients compare your site to Apple and Amazon before comparing it to other doctors.', fix:'Establish a brand color palette, modern sans-serif font pair, card shadows, and consistent rounded corners on buttons.' },
    { name:'Online Booking / Scheduling',     status:'warn', detail:'Could not fetch page HTML — booking integration check skipped. Practices with online booking see 30% more new patient appointments.', fix:'Integrate Zocdoc, Calendly, or your EHR\'s patient portal. Display the booking widget prominently on your homepage.' }
  ];

  return { seo: seo, geo: geo, eeat: eeat, ai: ai, video: video, design: design };
}

function showPartialBanner(origin) {
  /* Remove any existing banner first */
  var old = document.getElementById('partial-scan-banner');
  if (old) old.parentNode.removeChild(old);

  var host = origin.replace('https://','').replace('http://','');
  var banner = document.createElement('div');
  banner.id = 'partial-scan-banner';
  banner.style.cssText = [
    'background:#fffbf0','border:2px solid #f5a800','border-radius:14px',
    'padding:20px 24px','margin:0 0 24px 0','display:flex','align-items:flex-start',
    'gap:16px','line-height:1.6'
  ].join(';');
  banner.innerHTML =
    '<span style="font-size:2.2rem;flex-shrink:0;margin-top:2px">⚠️</span>' +
    '<div style="flex:1">' +
      '<strong style="color:#b37700;display:block;font-size:1.1rem;margin-bottom:10px">' +
        host + ' — Site Security Is Blocking the Scanner' +
      '</strong>' +
      '<p style="margin:0 0 12px 0;font-size:0.96rem;color:#444;line-height:1.65">' +
        'We tried 4 different proxy services and <strong>none could load your page HTML</strong>. ' +
        'This is common with Cloudflare protection, Wix, Squarespace, and enterprise-grade firewalls. ' +
        '<strong>This does not mean your site is broken</strong> \u2014 it means your security system is blocking automated scanners.' +
      '</p>' +
      '<div style="background:#fff3cd;border-left:5px solid #f5a800;border-radius:8px;padding:12px 16px;margin-bottom:14px;font-size:0.95rem;line-height:1.65">' +
        '<strong style="font-size:0.97rem">&#x1F4CC; About the scores below:</strong> ' +
        'The GEO, E-E-A-T, and Video grades are <strong style="color:#b37700">estimates</strong> based on industry best practices \u2014 ' +
        'not a confirmed audit of your actual content. ' +
        'Look for the <strong>orange ⚠ badge</strong> and <strong>"Est. — See Note"</strong> label on each category card. ' +
        '<strong>Click any section to see exactly what to verify with your web developer.</strong>' +
      '</div>' +
      '<div style="background:#ffeaea;border-left:5px solid #e82020;border-radius:8px;padding:12px 16px;margin-bottom:14px;font-size:0.95rem;line-height:1.65">' +
        '<strong>&#x1F6A8; The real concern:</strong> ' +
        'If this scanner cannot read your page HTML, <strong>Google\'s crawler and AI engines like ChatGPT, Perplexity, and Google AI Overviews may face the same barrier</strong>. ' +
        'Your schema, physician credentials, and structured data could be invisible to the AI tools your patients are using to find doctors.' +
      '</div>' +
      '<div style="font-size:0.9rem;color:#555">' +
        '✅ <strong>AI Crawler checks ran successfully</strong> using your real robots.txt file. ' +
        '✅ <strong>SEO checks ran</strong> based on confirmed domain signals. ' +
        '&nbsp;&nbsp;<a href="https://igoescan.com/contact" target="_blank" rel="noopener" ' +
        'style="color:#1a6fd4;font-weight:700;text-decoration:underline">' +
        '&#x1F4CB; Book a free manual audit for a complete confirmed report &rarr;</a>' +
      '</div>' +
    '</div>';

  /* Insert before the report card */
  var rc = document.getElementById('report-card');
  if (rc) rc.parentNode.insertBefore(banner, rc);
}

/* ----------------------------------------------------------------
   UI HELPERS
---------------------------------------------------------------- */
function togglePanel(id) {
  var body    = document.getElementById('body-' + id);
  var chevron = document.getElementById('chevron-' + id);
  if (!body) return;
  var isOpen = body.style.display === 'block';
  body.style.display = isOpen ? 'none' : 'block';
  if (chevron) chevron.style.transform = isOpen ? '' : 'rotate(180deg)';
}

function scrollToPanel(id) {
  var el = document.getElementById('panel-' + id);
  if (el) el.scrollIntoView({ behavior:'smooth', block:'start' });
}

/* ----------------------------------------------------------------
   PROGRESS ANIMATION
---------------------------------------------------------------- */
async function animateProgress(steps) {
  var bar = document.getElementById('progress-bar');
  var pcts = [10, 22, 38, 54, 68, 82, 95];
  for (var i = 0; i < steps.length; i++) {
    var stepEl = document.getElementById('step-' + (i+1));
    if (stepEl) stepEl.classList.add('active');
    bar.style.width = pcts[i] + '%';
    await sleep(steps[i]);
    if (stepEl) {
      stepEl.classList.remove('active');
      stepEl.classList.add('done');
      var ico2 = stepEl.querySelector('.step-orb');
      if (ico2) ico2.innerHTML = '<i class="fas fa-check"></i>';
    }
  }
  bar.style.width = '100%';
}

/* ----------------------------------------------------------------
   MAIN SCAN ORCHESTRATOR
---------------------------------------------------------------- */
async function startScan() {
  var input  = document.getElementById('domain-input').value;
  var origin = cleanDomain(input);

  if (!origin) {
    alert('Please enter a valid domain name, e.g. yourpractice.com');
    return;
  }

  // Hide panels, show loader
  var wc = document.getElementById('what-we-check'); if (wc) wc.style.display = 'none';
  document.getElementById('results-section').style.display = 'none';
  document.getElementById('error-section').style.display = 'none';
  document.getElementById('loading-section').style.display = 'block';
  document.getElementById('loader-domain-name').textContent = origin.replace('https://','').replace('http://','');
  /* Disable all scan buttons during scan */
  var scanBtnEl    = document.getElementById('scan-btn');     if (scanBtnEl)    scanBtnEl.disabled    = true;
  var wwcBtnEl     = document.getElementById('wwc-scan-btn'); if (wwcBtnEl)     wwcBtnEl.disabled     = true;
  var heroBtnEl    = document.getElementById('hero-scan-btn');if (heroBtnEl)    heroBtnEl.disabled    = true;

  // Reset steps
  for (var s = 1; s <= 7; s++) {
    var el = document.getElementById('step-' + s);
    if (el) {
      el.classList.remove('active','done');
      var ico = el.querySelector('.step-orb');
      if (ico) ico.innerHTML = '<i class="fas ' + ['fa-globe','fa-chart-line','fa-map-marker-alt','fa-user-md','fa-robot','fa-video','fa-file-alt'][s-1] + '"></i>';
    }
  }
  document.getElementById('progress-bar').style.width = '0%';

  /* Progress timing extended to cover 7-proxy waterfall (up to ~14s per proxy attempt) */
  var progressPromise = animateProgress([900, 1400, 1600, 1400, 1200, 1000, 600]);

  var html = null;
  var fetchBlocked = false;

  try {
    html = await fetchSiteHTML(origin);
  } catch(err) {
    fetchBlocked = true;
  }

  /* Fetch robots.txt and llms.txt in parallel */
  var robotsTxt = '';
  var llmsTxt   = '';
  var parallelFetches = await Promise.allSettled([
    fetchRobotsTxt(origin),
    fetchLlmsTxt(origin)
  ]);
  if (parallelFetches[0].status === 'fulfilled') robotsTxt = parallelFetches[0].value || '';
  if (parallelFetches[1].status === 'fulfilled') llmsTxt   = parallelFetches[1].value || '';

  await progressPromise;
  await sleep(400);

  document.getElementById('loading-section').style.display = 'none';

  try {
    if (fetchBlocked) {
      /* ---- PARTIAL SCAN MODE ---- */
      var partialResults = buildPartialResults(origin, robotsTxt, llmsTxt);
      showPartialBanner(origin);
      renderResults(origin.replace('https://','').replace('http://',''), partialResults);
    } else {
      var safeHtml = html || '';
      var doc = parseHTML(safeHtml);
      var seoChecks   = []; try { seoChecks   = checkSEO(doc, origin, safeHtml);       } catch(e){ console.error('checkSEO error:',e);   seoChecks   = [{name:'SEO Checks',   status:'warn', detail:'Could not complete SEO checks: '+e.message}]; }
      var geoChecks   = []; try { geoChecks   = checkGEO(doc, safeHtml);               } catch(e){ console.error('checkGEO error:',e);   geoChecks   = [{name:'GEO Checks',   status:'warn', detail:'Could not complete GEO checks: '+e.message}]; }
      var eeatChecks  = []; try { eeatChecks  = checkEEAT(doc, safeHtml, origin);      } catch(e){ console.error('checkEEAT error:',e);  eeatChecks  = [{name:'E-E-A-T Checks',status:'warn', detail:'Could not complete E-E-A-T checks: '+e.message}]; }
      var aiChecks    = []; try { aiChecks    = checkAICrawlers(robotsTxt, safeHtml, llmsTxt); } catch(e){ console.error('checkAI error:',e); aiChecks = [{name:'AI Crawler Checks',status:'warn', detail:'Could not complete AI Crawler checks: '+e.message}]; }
      var videoChecks  = []; try { videoChecks  = checkVideo(doc, safeHtml, origin);      } catch(e){ console.error('checkVideo error:',e);  videoChecks  = [{name:'Video Checks',  status:'warn', detail:'Could not complete Video checks: '+e.message}]; }
      var designChecks = []; try { designChecks = checkDesign(doc, safeHtml, origin);     } catch(e){ console.error('checkDesign error:',e); designChecks = [{name:'Design Checks', status:'warn', detail:'Could not complete Design checks: '+e.message}]; }
      var results = { seo: seoChecks, geo: geoChecks, eeat: eeatChecks, ai: aiChecks, video: videoChecks, design: designChecks };
      renderResults(origin.replace('https://','').replace('http://',''), results);
    }
  } catch(scanErr) {
    console.error('Scan rendering error:', scanErr);
    document.getElementById('loading-section').style.display = 'none';
    var errSec = document.getElementById('error-section');
    if (errSec) {
      errSec.style.display = 'block';
      var errMsg = errSec.querySelector('.error-message, p, .error-detail');
      if (errMsg) errMsg.textContent = 'Scan error: ' + scanErr.message + '. Please try again or contact support.';
    }
  }

  /* Re-enable all scan buttons */
  var scanBtnEl2    = document.getElementById('scan-btn');     if (scanBtnEl2)    scanBtnEl2.disabled    = false;
  var wwcBtnEl2     = document.getElementById('wwc-scan-btn'); if (wwcBtnEl2)     wwcBtnEl2.disabled     = false;
  var heroBtnEl2    = document.getElementById('hero-scan-btn');if (heroBtnEl2)    heroBtnEl2.disabled    = false;
}

/* ----------------------------------------------------------------
   EXPORT SCAN PDF
   Builds a clean branded HTML report in a new window and triggers
   the browser's native Save as PDF print dialog.
---------------------------------------------------------------- */
function exportScanPDF() {
  if (!_lastScan.domain || !_lastScan.results) {
    alert('No scan results to export. Please run a scan first.');
    return;
  }

  var domain   = _lastScan.domain;
  var results  = _lastScan.results;
  var timestamp = _lastScan.timestamp;

  /* ── Rebuild category data ── */
  var aiCats = [
    { id:'seo',   label:'SEO Fundamentals',             icon:'chart-line',    checks: results.seo   },
    { id:'geo',   label:'GEO — AI Answer Optimization', icon:'map-marker-alt',checks: results.geo   },
    { id:'eeat',  label:'E-E-A-T Authority',            icon:'user-md',       checks: results.eeat  },
    { id:'ai',    label:'AI Crawler Access',            icon:'robot',         checks: results.ai    },
    { id:'video', label:'Video Assets & Schema',        icon:'video',         checks: results.video || [] },
  ];
  var designPdfCat = { id:'design', label:'Website Design & UX', icon:'paint-brush', checks: results.design || [] };
  var categories = aiCats.concat([designPdfCat]);
  categories.forEach(function(cat) {
    if (!cat.checks) cat.checks = [];
    cat.passCount        = cat.checks.filter(function(c){return c && c.status==='pass';}).length;
    cat.warnCount        = cat.checks.filter(function(c){return c && c.status==='warn';}).length;
    cat.failCount        = cat.checks.filter(function(c){return c && c.status==='fail';}).length;
    cat.unverifiableCount= cat.checks.filter(function(c){return c && c.status==='unverifiable';}).length;
    cat.partial          = (cat.passCount === 0 && cat.failCount === 0 && cat.warnCount > 0 && cat.unverifiableCount === 0);
    cat.siteBlocked      = (cat.unverifiableCount > 0 && cat.passCount === 0 && cat.failCount === 0 && cat.warnCount === 0);
    cat.score     = calculateScore(cat.checks);
    cat.grade     = gradeFromScore(cat.score);
  });
  /* AI score = avg of 5 AI cats; Design score = separate */
  var aiScore    = Math.round(aiCats.reduce(function(s,c){return s+c.score;},0)/aiCats.length);
  var overallScore  = aiScore;
  var overallGrade  = gradeFromScore(overallScore);
  var overallColor  = gradeColor(overallGrade);
  var dScore = designPdfCat.score;
  var dGrade = designPdfCat.grade;
  var dColor = gradeColor(dGrade);

  var totalPass = categories.reduce(function(s,c){return s+c.passCount;},0);
  var totalWarn = categories.reduce(function(s,c){return s+c.warnCount;},0);
  var totalFail = categories.reduce(function(s,c){return s+c.failCount;},0);

  /* ── All findings sorted fail→warn — include fix text for PDF ── */
  var findings = [];
  categories.forEach(function(cat) {
    cat.checks.forEach(function(chk) {
      /* Include all non-pass items; partial warn checks are real recommendations */
      if (chk.status !== 'pass') {
        findings.push({ status: chk.status, name: chk.name, detail: chk.detail, fix: chk.fix || null, catLabel: cat.label, partial: cat.partial });
      }
    });
  });
  findings.sort(function(a,b){ return ({fail:0,warn:1}[a.status]||2) - ({fail:0,warn:1}[b.status]||2); });

  /* ── Grade color helper ── */
  function gc(g) { return gradeColor(g); }
  function gradeLabel(g) {
    return {A:'Excellent',B:'Good',C:'Fair',D:'Poor',F:'Critical'}[g] || 'Unknown';
  }

  /* ── Build category rows HTML ── */
  var catRowsHTML = categories.map(function(cat) {
    var color = gc(cat.grade);
    var scoreText = cat.score + '/100' + (cat.partial ? ' (est.)' : '');
    var gradeText = cat.grade;

    var checksHTML = cat.checks.map(function(chk) {
      var icon  = chk.status === 'pass' ? '✓' : (chk.status === 'warn' ? '⚠' : '✗');
      var color2 = chk.status === 'pass' ? '#18a85a' : (chk.status === 'warn' ? '#d97706' : '#dc2626');
      var fixHtml = (chk.fix && chk.status !== 'pass')
        ? '<div style="font-size:10px;color:#047857;background:#ecfdf5;border-radius:4px;padding:3px 6px;margin-top:3px;line-height:1.4"><strong>Fix:</strong> ' + chk.fix + '</div>'
        : '';
      return '<tr>' +
        '<td style="width:24px;text-align:center;font-weight:700;color:' + color2 + ';padding:5px 8px 5px 0;vertical-align:top">' + icon + '</td>' +
        '<td style="padding:5px 8px 5px 0;font-weight:600;font-size:11px;color:#1a2340;vertical-align:top;white-space:nowrap">' + chk.name + '</td>' +
        '<td style="padding:5px 0;font-size:10.5px;color:#4a5568;line-height:1.4">' + chk.detail + fixHtml + '</td>' +
      '</tr>';
    }).join('');

    return '<div style="margin-bottom:24px;page-break-inside:avoid">' +
      '<div style="display:flex;align-items:center;gap:12px;background:#f0f4f8;border-radius:8px;padding:10px 14px;margin-bottom:8px">' +
        '<div style="width:38px;height:38px;border-radius:8px;background:' + color + ';display:flex;align-items:center;justify-content:center;font-size:16px;font-weight:900;color:#fff;flex-shrink:0">' + gradeText + '</div>' +
        '<div style="flex:1">' +
          '<div style="font-size:13px;font-weight:700;color:#1a2340">' + cat.label + '</div>' +
          '<div style="font-size:11px;color:#6b7a99">' + scoreText + ' &nbsp;&middot;&nbsp; ' + cat.passCount + ' passed &nbsp;&middot;&nbsp; ' + cat.warnCount + ' warnings &nbsp;&middot;&nbsp; ' + cat.failCount + ' failed</div>' +
        '</div>' +
        '<div style="font-size:11px;font-weight:600;color:' + color + ';border:1.5px solid ' + color + ';border-radius:6px;padding:3px 10px">' + gradeLabel(cat.grade) + '</div>' +
      '</div>' +
      '<table style="width:100%;border-collapse:collapse">' + checksHTML + '</table>' +
    '</div>';
  }).join('');

  /* ── Findings table HTML — with fix recommendations ── */
  var findingsHTML = findings.length === 0
    ? '<p style="color:#18a85a;font-weight:600;font-size:12px">No issues found — excellent work!</p>'
    : findings.map(function(f, i) {
        var icon  = f.status === 'fail' ? '✗' : '⚠';
        var color = f.status === 'fail' ? '#dc2626' : '#d97706';
        var bg    = i % 2 === 0 ? '#fafbfd' : '#fff';
        return '<div style="background:' + bg + ';border-radius:8px;padding:10px 12px;margin-bottom:6px;border-left:3px solid ' + color + '">' +
          '<div style="display:flex;align-items:flex-start;gap:8px;margin-bottom:4px">' +
            '<span style="font-weight:800;color:' + color + ';font-size:13px;flex-shrink:0;line-height:1.3">' + icon + '</span>' +
            '<div style="flex:1">' +
              '<div style="font-weight:700;font-size:11.5px;color:#1a2340;margin-bottom:2px">' + f.name + ' <span style="font-size:10px;font-weight:600;color:' + color + ';border:1px solid ' + color + ';border-radius:4px;padding:1px 6px;margin-left:4px">' + f.catLabel + '</span></div>' +
              '<div style="font-size:10.5px;color:#4a5568;line-height:1.45;margin-bottom:' + (f.fix ? '5px' : '0') + '">' + f.detail + '</div>' +
              (f.fix ? '<div style="font-size:10px;color:#047857;background:#ecfdf5;border-radius:4px;padding:4px 8px;line-height:1.4"><strong>Fix:</strong> ' + f.fix + '</div>' : '') +
            '</div>' +
          '</div>' +
        '</div>';
      }).join('');

  /* ── Full HTML document ── */
  var html = '<!DOCTYPE html><html lang="en"><head>' +
    '<meta charset="UTF-8"/>' +
    '<title>IgoeScan Report — ' + domain + '</title>' +
    '<style>' +
      '* { box-sizing: border-box; margin: 0; padding: 0; }' +
      'body { font-family: -apple-system, "Helvetica Neue", Arial, sans-serif; background: #fff; color: #1a2340; font-size: 12px; line-height: 1.5; }' +
      '.page { max-width: 860px; margin: 0 auto; padding: 32px 36px; }' +
      /* Header bar */
      '.rpt-header { display: flex; align-items: center; justify-content: space-between; border-bottom: 3px solid #0E4F97; padding-bottom: 18px; margin-bottom: 24px; }' +
      '.rpt-logo { font-size: 22px; font-weight: 900; color: #0E4F97; letter-spacing: -0.03em; }' +
      '.rpt-logo span { color: #9FC90E; }' +
      '.rpt-meta { text-align: right; font-size: 10.5px; color: #6b7a99; line-height: 1.7; }' +
      '.rpt-meta strong { color: #1a2340; font-size: 12px; }' +
      /* Score banner */
      '.score-banner { display: flex; align-items: center; gap: 24px; background: #040C1B; border-radius: 14px; padding: 22px 28px; margin-bottom: 24px; }' +
      '.score-grade { width: 72px; height: 72px; border-radius: 14px; display: flex; align-items: center; justify-content: center; font-size: 36px; font-weight: 900; color: #fff; flex-shrink: 0; }' +
      '.score-info { flex: 1; }' +
      '.score-domain { font-size: 18px; font-weight: 800; color: #fff; margin-bottom: 4px; }' +
      '.score-num { font-size: 13px; color: rgba(255,255,255,0.6); margin-bottom: 8px; }' +
      '.score-pills { display: flex; gap: 12px; flex-wrap: wrap; }' +
      '.score-pill { font-size: 10.5px; font-weight: 700; padding: 3px 10px; border-radius: 999px; }' +
      '.pill-fail { background: rgba(220,38,38,0.2); color: #fca5a5; }' +
      '.pill-warn { background: rgba(217,119,6,0.2); color: #fcd34d; }' +
      '.pill-pass { background: rgba(24,168,90,0.2); color: #6ee7b7; }' +
      /* Category grid */
      '.cat-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 28px; }' +
      '.cat-card { border: 1px solid #e2e8f0; border-radius: 10px; padding: 14px 16px; }' +
      '.cat-card-head { display: flex; align-items: center; gap: 10px; margin-bottom: 8px; }' +
      '.cat-grade-badge { width: 32px; height: 32px; border-radius: 7px; display: flex; align-items: center; justify-content: center; font-size: 15px; font-weight: 900; color: #fff; flex-shrink: 0; }' +
      '.cat-card-label { font-size: 11.5px; font-weight: 700; color: #1a2340; }' +
      '.cat-card-score { font-size: 10.5px; color: #6b7a99; }' +
      '.cat-bar-bg { height: 6px; background: #e2e8f0; border-radius: 999px; margin-bottom: 6px; overflow: hidden; }' +
      '.cat-bar-fill { height: 100%; border-radius: 999px; }' +
      '.cat-card-counts { font-size: 10px; color: #6b7a99; display: flex; gap: 10px; }' +
      /* Sections */
      '.section-title { font-size: 13px; font-weight: 800; color: #0E4F97; text-transform: uppercase; letter-spacing: 0.06em; margin-bottom: 12px; padding-bottom: 6px; border-bottom: 1.5px solid #e2e8f0; }' +
      '.findings-wrap { margin-bottom: 28px; }' +
      '.detail-wrap { margin-bottom: 8px; }' +
      /* Footer */
      '.rpt-footer { margin-top: 32px; padding-top: 16px; border-top: 1px solid #e2e8f0; display: flex; justify-content: space-between; align-items: center; }' +
      '.rpt-footer-left { font-size: 10px; color: #9ba8c0; line-height: 1.6; }' +
      '.rpt-footer-right { font-size: 10px; color: #0E4F97; font-weight: 700; text-align: right; }' +
      /* Print */
      '@media print {' +
      '  @page { size: Letter; margin: 14mm 12mm 16mm 12mm; }' +
      '  body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }' +
      '  .page { padding: 0; }' +
      '  button { display: none !important; }' +
      /* never split a finding across a page break */
      '  .check, .row, .cat, .cat-block, tr, li { break-inside: avoid; page-break-inside: avoid; }' +
      '  h1, h2, h3, .cat-head, .score-banner { break-after: avoid; page-break-after: avoid; }' +
      '  .checks, table { break-before: auto; page-break-before: auto; }' +
      /* stop empty cells collapsing into a blank block */
      '  .check td:empty, .row-right:empty { display: none; }' +
      '  .check { min-height: 0; }' +
      '}' +
    '</style>' +
    '</head><body><div class="page">' +

    /* ── Header ── */
    '<div class="rpt-header">' +
      '<div class="rpt-logo">Igoe<span>Scan</span></div>' +
      '<div class="rpt-meta">' +
        '<strong>AI Readiness Report</strong><br/>' +
        'Generated: ' + timestamp + '<br/>' +
        'Prepared by Conscious Health Connections, LLC<br/>' +
        'jeff.igoe@chealthconnections.com &nbsp;&middot;&nbsp; igoescan.com' +
      '</div>' +
    '</div>' +

    /* ── Score banner: two side-by-side cards ── */
    '<div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-bottom:24px">' +
      '<div class="score-banner" style="margin-bottom:0">' +
        '<div class="score-grade" style="background:' + overallColor + '">' + overallGrade + '</div>' +
        '<div class="score-info">' +
          '<div style="font-size:10px;color:rgba(255,255,255,0.5);font-weight:700;text-transform:uppercase;letter-spacing:0.08em;margin-bottom:2px">AI Readiness Score</div>' +
          '<div class="score-domain">' + domain + '</div>' +
          '<div class="score-num">' + overallScore + ' / 100 &nbsp;&middot;&nbsp; ' + gradeLabel(overallGrade) + '</div>' +
        '</div>' +
      '</div>' +
      '<div class="score-banner" style="margin-bottom:0;background:#1a0a30">' +
        '<div class="score-grade" style="background:' + dColor + '">' + dGrade + '</div>' +
        '<div class="score-info">' +
          '<div style="font-size:10px;color:rgba(255,255,255,0.5);font-weight:700;text-transform:uppercase;letter-spacing:0.08em;margin-bottom:2px">Design Score</div>' +
          '<div class="score-domain">' + domain + '</div>' +
          '<div class="score-num">' + dScore + ' / 100 &nbsp;&middot;&nbsp; ' + gradeLabel(dGrade) + '</div>' +
        '</div>' +
      '</div>' +
    '</div>' +
    '<div style="display:flex;gap:16px;margin-bottom:28px">' +
      '<span class="score-pill pill-fail" style="padding:4px 12px;border-radius:999px;background:rgba(220,38,38,0.15);color:#fca5a5;font-size:10.5px;font-weight:700">✗ ' + totalFail + ' Issues</span>' +
      '<span class="score-pill pill-warn" style="padding:4px 12px;border-radius:999px;background:rgba(217,119,6,0.15);color:#fcd34d;font-size:10.5px;font-weight:700">⚠ ' + totalWarn + ' Warnings</span>' +
      '<span class="score-pill pill-pass" style="padding:4px 12px;border-radius:999px;background:rgba(24,168,90,0.15);color:#6ee7b7;font-size:10.5px;font-weight:700">✓ ' + totalPass + ' Passing</span>' +
    '</div>' +

    /* ── AI category cards ── */
    '<div class="section-title">AI Readiness — Category Scores</div>' +
    '<div class="cat-grid">' +
    aiCats.map(function(cat) {
      var color = gc(cat.grade);
      var scoreText = cat.score + ' / 100';
      var gradeText = cat.grade;
      var barW      = cat.score;
      return '<div class="cat-card">' +
        '<div class="cat-card-head">' +
          '<div class="cat-grade-badge" style="background:' + color + '">' + gradeText + '</div>' +
          '<div><div class="cat-card-label">' + cat.label + '</div><div class="cat-card-score">' + scoreText + '</div></div>' +
        '</div>' +
        '<div class="cat-bar-bg"><div class="cat-bar-fill" style="width:' + barW + '%;background:' + color + '"></div></div>' +
        '<div class="cat-card-counts">' +
          '<span style="color:#18a85a">✓ ' + cat.passCount + ' passed</span>' +
          '<span style="color:#d97706">⚠ ' + cat.warnCount + ' warn</span>' +
          '<span style="color:#dc2626">✗ ' + cat.failCount + ' failed</span>' +
        '</div>' +
      '</div>';
    }).join('') +
    '</div>' +

    /* ── Design category card ── */
    '<div class="section-title" style="margin-top:8px">Website Design &amp; UX — Category Score</div>' +
    '<div style="margin-bottom:24px">' +
    (function(){
      var cat = designPdfCat;
      var color = gc(cat.grade);
      return '<div class="cat-card" style="border-color:' + color + '33;background:' + color + '08">' +
        '<div class="cat-card-head">' +
          '<div class="cat-grade-badge" style="background:' + color + '">' + cat.grade + '</div>' +
          '<div>' +
            '<div class="cat-card-label" style="font-size:13px">' + cat.label + '</div>' +
            '<div class="cat-card-score">' + cat.score + ' / 100 \u2014 ' + gradeLabel(cat.grade) + '</div>' +
          '</div>' +
        '</div>' +
        '<div class="cat-bar-bg"><div class="cat-bar-fill" style="width:' + cat.score + '%;background:' + color + '"></div></div>' +
        '<div class="cat-card-counts">' +
          '<span style="color:#18a85a">\u2713 ' + cat.passCount + ' passed</span>' +
          '<span style="color:#d97706">\u26a0 ' + cat.warnCount + ' warnings</span>' +
          '<span style="color:#dc2626">\u2717 ' + cat.failCount + ' failed</span>' +
        '</div>' +
      '</div>';
    })() +
    '</div>' +

    /* ── Priority findings ── */
    '<div class="findings-wrap">' +
      '<div class="section-title">Top Priorities — Issues &amp; Warnings</div>' +
      findingsHTML +
    '</div>' +

    /* ── Full detail by category ── */
    '<div class="detail-wrap">' +
      '<div class="section-title">Full Check Results by Category (AI Readiness + Design)</div>' +
      catRowsHTML +
    '</div>' +

    /* ── Footer ── */
    '<div class="rpt-footer">' +
      '<div class="rpt-footer-left">' +
        'IgoeScan is a free AI readiness scanner for medical practices.<br/>' +
        'Results are based on publicly accessible data and may not reflect all site characteristics.<br/>' +
        'Scan results do not constitute a guarantee of AI search visibility or rankings.' +
      '</div>' +
      '<div class="rpt-footer-right">' +
        'Fix your score at igoescan.com<br/>' +
        '$497/month &middot; No commitment' +
      '</div>' +
    '</div>' +

    '</div></body></html>';

  /* ── Method 1: Blob download (no popup needed) ── */
  /* Injects the report into a hidden iframe on the same page,
     then triggers print → Save as PDF from there.           */
  var existingFrame = document.getElementById('pdf-print-frame');
  if (existingFrame) existingFrame.remove();

  var iframe = document.createElement('iframe');
  iframe.id = 'pdf-print-frame';
  iframe.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;border:none;z-index:99999;background:#fff;';
  document.body.appendChild(iframe);

  iframe.contentDocument.open();
  iframe.contentDocument.write(html);
  iframe.contentDocument.close();

  /* Add a close button inside the iframe so user can dismiss */
  var closeBtn = iframe.contentDocument.createElement('button');
  closeBtn.textContent = '✕ Close & Return to Site';
  closeBtn.style.cssText = 'position:fixed;top:16px;left:50%;transform:translateX(-50%);z-index:10000;background:#0E4F97;color:#fff;border:none;border-radius:8px;padding:10px 24px;font-size:14px;font-weight:700;cursor:pointer;box-shadow:0 4px 20px rgba(0,0,0,0.3)';
  closeBtn.onclick = function() { iframe.remove(); };
  iframe.contentDocument.body.appendChild(closeBtn);

  /* Trigger print after render */
  setTimeout(function() {
    iframe.contentWindow.focus();
    iframe.contentWindow.print();
  }, 600);
}

function getStepIcon(n) {
  var icons = ['fa-globe','fa-chart-line','fa-map-marker-alt','fa-user-md','fa-robot','fa-file-alt'];
  return '<i class="fas ' + (icons[n-1] || 'fa-circle') + '"></i>';
}

/* ----------------------------------------------------------------
   EMAIL REPORT — submits to Formspree, sends scan data as context
---------------------------------------------------------------- */
function submitEmailReport(e) {
  e.preventDefault();
  var name   = (document.getElementById('report-name')  || {}).value || '';
  var email  = (document.getElementById('report-email') || {}).value || '';
  var btn    = document.getElementById('email-report-btn');
  var msgEl  = document.getElementById('email-report-msg');
  if (!email || !name) return;

  /* Build scan summary to pass as hidden fields */
  var domain    = _lastScan.domain    || 'Unknown site';
  var results   = _lastScan.results   || {};
  var timestamp = _lastScan.timestamp || '';

  var aiCatIds = ['seo','geo','eeat','ai','video'];
  var aiLines  = aiCatIds.map(function(id) {
    var checks = results[id] || [];
    var score  = calculateScore(checks);
    var grade  = gradeFromScore(score);
    var labels = { seo:'SEO', geo:'GEO', eeat:'E-E-A-T', ai:'AI Crawlers', video:'Video Assets' };
    return labels[id] + ': ' + grade + ' (' + score + '/100)';
  });
  var dScore = calculateScore(results.design || []);
  var dGrade = gradeFromScore(dScore);
  var aiTotal = Math.round(
    aiCatIds.reduce(function(s,id){ return s + calculateScore(results[id]||[]); }, 0) / aiCatIds.length
  );

  var summaryText =
    'Site: ' + domain + '  |  Scanned: ' + timestamp + '\n\n' +
    'AI READINESS: ' + gradeFromScore(aiTotal) + ' (' + aiTotal + '/100)\n' +
    aiLines.join('\n') + '\n\n' +
    'DESIGN SCORE: ' + dGrade + ' (' + dScore + '/100)';

  /* Populate hidden fields so Netlify email body contains full scan data */
  var domainField  = document.getElementById('report-domain');
  var aiField      = document.getElementById('report-ai-score');
  var designField  = document.getElementById('report-design-score');
  var summaryField = document.getElementById('report-summary');
  if (domainField)  domainField.value  = domain;
  if (aiField)      aiField.value      = gradeFromScore(aiTotal) + ' — ' + aiTotal + '/100';
  if (designField)  designField.value  = dGrade + ' — ' + dScore + '/100';
  if (summaryField) summaryField.value = summaryText;

  /* Disable button, show spinner */
  if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Sending\u2026'; }

  /* Submit to Netlify via fetch (AJAX — stays on page) */
  var formEl = document.getElementById('email-report-form');
  var formData = new FormData(formEl);

  fetch('/', {
    method: 'POST',
    headers: { 'Accept': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(formData).toString()
  })
  .then(function(r) {
    if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fas fa-paper-plane"></i> Send My Report'; }
    if (msgEl) {
      msgEl.style.display = 'block';
      if (r.ok) {
        msgEl.style.color = '#09b85a';
        msgEl.innerHTML = '<i class="fas fa-check-circle"></i> Got it! Check your inbox at ' + email;
        if (formEl) formEl.style.display = 'none';
      } else {
        msgEl.style.color = '#e02020';
        msgEl.innerHTML = '<i class="fas fa-times-circle"></i> Could not send — please try again.';
      }
    }
  })
  .catch(function() {
    if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fas fa-paper-plane"></i> Send My Report'; }
    if (msgEl) {
      msgEl.style.display = 'block';
      msgEl.style.color = '#e02020';
      msgEl.innerHTML = '<i class="fas fa-times-circle"></i> Network error — please try again.';
    }
  });
}

/* ----------------------------------------------------------------
   RESET
---------------------------------------------------------------- */
function resetScanner() {
  document.getElementById('results-section').style.display = 'none';
  document.getElementById('error-section').style.display = 'none';
  document.getElementById('loading-section').style.display = 'none';

  /* Revert nav CTA back to "Scan My Site" */
  var headerBtn = document.getElementById('header-cta-btn');
  var mobileBtn = document.getElementById('mobile-cta-btn');
  if (headerBtn) {
    headerBtn.href = '#score-bridge';
    headerBtn.innerHTML = 'Scan My Site <i class="fas fa-arrow-right" style="font-size:0.75rem"></i>';
  }
  if (mobileBtn) {
    mobileBtn.href = '#score-bridge';
    mobileBtn.textContent = 'Scan My Site →';
  }

  /* Restore the intro panel */
  var wc2 = document.getElementById('what-we-check');
  if (wc2) wc2.style.display = 'block';

  /* Clear scan inputs */
  var mi = document.getElementById('domain-input');
  if (mi) mi.value = '';
  var wi = document.getElementById('wwc-domain-input');
  if (wi) wi.value = '';
  var hi = document.getElementById('hero-domain-input');
  if (hi) hi.value = '';

  /* Reset email report form */
  var emailForm = document.getElementById('email-report-form');
  if (emailForm) { emailForm.reset(); emailForm.style.display = 'flex'; }
  var emailMsg = document.getElementById('email-report-msg');
  if (emailMsg) { emailMsg.style.display = 'none'; emailMsg.innerHTML = ''; }
  var emailBtn = document.getElementById('email-report-btn');
  if (emailBtn) { emailBtn.disabled = false; emailBtn.innerHTML = '<i class="fas fa-paper-plane"></i> Send My Report'; }
  /* Hide design CTA until next scan */
  var dCta = document.getElementById('design-cta-card');
  if (dCta) dCta.style.display = 'none';

  /* Remove demo notice if present */
  var notice = document.getElementById('demo-notice');
  if (notice) notice.parentNode.removeChild(notice);
  /* Remove partial-scan banner if present */
  var pb = document.getElementById('partial-scan-banner');
  if (pb) pb.parentNode.removeChild(pb);

  /* Scroll to scanner section and focus the input */
  var section = document.getElementById('score-bridge');
  if (section) {
    var offset = 80;
    var top = section.getBoundingClientRect().top + window.scrollY - offset;
    window.scrollTo({ top: top, behavior: 'smooth' });
    setTimeout(function() {
      var focusTarget = document.getElementById('wwc-domain-input');
      if (focusTarget) focusTarget.focus();
    }, 400);
  }
}

/* ----------------------------------------------------------------
   DEMO MODE — Realistic sample scan for a fictitious medical practice
   Showcases a typical mix of pass / warn / fail results
---------------------------------------------------------------- */
function loadDemo() {
  var demoResults = {
    seo: [
      { name:'Page Title Tag',                       status:'warn', detail:'Title found but too short (28 chars): "Dr. Emily Carter MD - Home". Ideally 50-60 characters.', fix:'Expand title to: "Dr. Emily Carter, MD | Functional Medicine | Austin, TX" to include specialty and location.' },
      { name:'Meta Description',                     status:'fail', detail:'No meta description found on the homepage. Search engines and AI tools use this as a page summary.', fix:'Write a compelling 150-160 character meta description: "Austin functional medicine physician Dr. Emily Carter helps patients resolve chronic illness naturally. Book a free 15-minute consult today."' },
      { name:'H1 Heading',                           status:'pass', detail:'Single H1 found: "Welcome to Carter Functional Medicine"' },
      { name:'H2 Sub-Headings',                      status:'warn', detail:'Only 1 H2 heading found. More structured sections help AI engines understand your page topics.', fix:'Add H2 headings for key sections: Our Services, About Dr. Carter, Patient Testimonials, Location & Hours.' },
      { name:'HTTPS / SSL Security',                 status:'pass', detail:'Site is served over HTTPS — secure connection confirmed.' },
      { name:'Canonical Tag',                        status:'fail', detail:'No canonical tag found. Duplicate content issues may arise if the site is accessible at multiple URLs.', fix:'Add <link rel="canonical" href="https://carterfunctionalmedicine.com/"> to the <head> of every page.' },
      { name:'Mobile Viewport Tag',                  status:'pass', detail:'Mobile viewport meta tag present — mobile-friendly display configured.' },
      { name:'Image Alt Text',                       status:'warn', detail:'6 of 14 images are missing alt text, including the hero photo and team photo.', fix:'Add descriptive alt text to all images. Example: alt="Dr. Emily Carter MD smiling in her Austin medical office"' },
      { name:'Internal Link Structure',              status:'pass', detail:'18 internal links found across the homepage — good site connectivity.' },
      { name:'Page Size (HTML)',                     status:'pass', detail:'Homepage HTML is 84KB — well within optimal range.' },
      { name:'Title Keyword Relevance',              status:'warn', detail:'Title "Dr. Emily Carter MD - Home" contains "MD" but no specialty keyword. AI cannot categorize your practice type from the title alone.', fix:'Include your specialty in the title: "Dr. Emily Carter, MD | Functional Medicine Austin TX".' },
      { name:'Location Signal in Title/Description', status:'fail', detail:'No city or state found in the title or meta description. Local search AI cannot associate your practice with Austin, TX without an explicit location signal.', fix:'Add "Austin, TX" to both your title tag and meta description. This is one of the fastest local ranking wins available.' },
      { name:'HTML Language Declaration',            status:'pass', detail:'HTML lang="en" attribute present — language correctly declared for AI crawlers and screen readers.' },
      { name:'Page Speed Signals',                    status:'warn', detail:'8 render-blocking <script> tags detected without async/defer. This delays page load and Core Web Vitals scores.', fix:'Add async or defer to non-critical scripts (analytics, chat widgets, maps). Keep only critical scripts blocking the initial render.' },
      { name:'Mobile-Friendly CSS Signals',           status:'warn', detail:'Responsive CSS media queries detected but 9 of 14 images lack lazy-loading. On mobile, this delays the initial paint significantly.', fix:'Add loading="lazy" to all images below the fold. Keep only the hero image eager-loaded. This is a quick Core Web Vitals win.' },
      { name:'Heading Hierarchy (H1→H2)',            status:'warn', detail:'Only 1 H2 heading detected alongside the H1. AI engines map page topics through heading structure — a flat structure limits topic indexing.', fix:'Add H2 headings for each major section: services, about, testimonials, FAQ, location. Each H2 becomes an indexable topic for AI.' }
    ],
    geo: [
      { name:'Structured Data (Schema.org)',             status:'fail', detail:'No JSON-LD structured data found on the homepage. This is the single most impactful missing signal for AI search engines.', fix:'Add Schema.org JSON-LD markup immediately. Start with Physician + LocalBusiness schemas. This is the highest-impact GEO fix available.' },
      { name:'Medical / Physician Schema',               status:'fail', detail:'No MedicalBusiness, Physician, or MedicalClinic schema type detected.', fix:'Add a Physician schema block with name, specialty, address, telephone, and url. ChatGPT and Perplexity use this to identify and cite medical professionals.' },
      { name:'Local Business Schema',                    status:'fail', detail:'No LocalBusiness schema with address and geo coordinates found.', fix:'Add LocalBusiness schema with full NAP (Name, Address, Phone), geo coordinates, and openingHoursSpecification. Critical for local AI search.' },
      { name:'FAQ Schema / Content',                     status:'warn', detail:'An FAQ section exists on the page but no FAQPage JSON-LD schema markup is present.', fix:'Wrap your existing FAQ content in FAQPage schema. This alone can generate featured snippets in Google and citations in Perplexity AI answers.' },
      { name:'Open Graph / Social Tags',                 status:'warn', detail:'2/3 core OG tags found (missing: og:image). Title and description are present.', fix:'Add an og:image tag pointing to a professional 1200x630px photo. This controls how your site appears in AI link previews and social shares.' },
      { name:'Twitter/X Card Tags',                      status:'fail', detail:'No Twitter Card meta tags found.', fix:'Add twitter:card, twitter:title, twitter:description, and twitter:image tags.' },
      { name:'Author Attribution',                       status:'warn', detail:'No meta author tag found. Doctor name appears in body text but is not marked up for machine readability.', fix:'Add <meta name="author" content="Dr. Emily Carter, MD"> and structured bylines on all content pages.' },
      { name:'Sitemap Reference',                        status:'pass', detail:'Sitemap.xml referenced in robots.txt and accessible at /sitemap.xml.' },
      { name:'Geo Coordinates in Schema',                status:'fail', detail:'No GeoCoordinates (latitude/longitude) found in any structured data. AI local-search engines cannot pin your practice to a geographic location without this.', fix:'Add a GeoCoordinates block to your LocalBusiness schema with exact latitude and longitude. Without it, AI cannot resolve "functional medicine near me" queries to your practice.' },
      { name:'Service Area (areaServed) in Schema',      status:'fail', detail:'No areaServed property found in structured data. AI cannot determine which geographic areas you serve.', fix:'Add "areaServed": ["Austin, TX", "Travis County", "Texas"] to your LocalBusiness schema.' },
      { name:'Review / AggregateRating Schema',          status:'fail', detail:'No AggregateRating or Review schema found. Your 4.9-star Google rating is invisible to search engines and AI without structured markup.', fix:'Add an AggregateRating schema block with your review count and average rating. This adds visible star ratings in search results and builds AI trust signals.' },
      { name:'Content Authority Schema (HowTo/Article)', status:'fail', detail:'No HowTo, Article, or BlogPosting schema detected. AI citation engines like Perplexity preferentially cite structured, schema-marked content.', fix:'Add Article or HowTo schema to your FAQ and any educational content. Mark up your blog posts with BlogPosting schema.' },
      { name:'SpeakableSpecification (Voice/AI)',        status:'fail', detail:'No SpeakableSpecification markup found. Voice assistants and AI chatbots do not know which text to read when answering patient queries about your practice.', fix:'Add SpeakableSpecification to your WebPage schema pointing to your headline and service description sections.' },
      { name:'Google Business Profile Link',          status:'fail', detail:'No Google Maps or Google Business Profile link detected on the page. GBP is the most powerful local AI signal — Google AI Overviews pull directly from it for near-me queries.', fix:'Add a link to your GBP listing in the Contact or footer section. Also add it as a sameAs property in your LocalBusiness schema. Verify your GBP listing and keep it fully updated with photos, hours, and posts.' },
      { name:'Schema Implementation Depth',           status:'fail', detail:'0 schema types detected. Thin or absent schema means AI engines have no structured anchors to understand your practice type, location, or reputation.', fix:'Implement at minimum: LocalBusiness, Physician, FAQPage, AggregateRating, and GeoCoordinates. Each schema type is a direct pathway to AI citation visibility.' },
      { name:'Schema Markup Validity',                status:'warn', detail:'No JSON-LD schema blocks found to validate. Once schema is added, validate it at search.google.com/test/rich-results before publishing.', fix:'After implementing JSON-LD, always run it through the Rich Results Test to catch syntax errors before AI crawlers encounter them.' },
      { name:'Business Hours / OpeningHours Schema',  status:'warn', detail:'Office hours text found on the page (Monday-Friday 9am-5pm) but not structured in schema markup. AI cannot reliably answer hour-related patient queries without OpeningHoursSpecification.', fix:'Add OpeningHoursSpecification to your LocalBusiness schema with dayOfWeek, opens, and closes for each operating day.' }
    ],
    eeat: [
      { name:'About Us Page',                        status:'pass', detail:'Link to an About page found in main navigation — key for establishing practice authority.' },
      { name:'Physician Credentials',                status:'pass', detail:'MD credential, board certification, and fellowship training mentioned on the homepage.' },
      { name:'Contact Information (NAP)',            status:'pass', detail:'Phone number (512-555-0192) and physical address (Austin, TX) both found — good NAP visibility.' },
      { name:'Privacy Policy',                       status:'pass', detail:'Privacy Policy link found in footer — important for HIPAA trust signals.' },
      { name:'Medical Disclaimer',                   status:'fail', detail:'No medical disclaimer language found anywhere on the site. Google medical quality evaluators flag this as a trust deficiency on YMYL sites.', fix:'Add to your footer: "Content on this site is for informational purposes only and is not a substitute for professional medical advice, diagnosis, or treatment."' },
      { name:'Terms of Service',                     status:'warn', detail:'No Terms of Service page found — only a Privacy Policy.', fix:'Create a Terms of Service page and link it in the footer alongside your Privacy Policy.' },
      { name:'Patient Reviews / Testimonials',       status:'pass', detail:'Patient testimonials section found on the homepage with 4 quoted reviews.' },
      { name:'Credentials & Associations',           status:'warn', detail:'Board certification mentioned in text but no official badge images or association logos displayed.', fix:'Add logo badges for your board certification body, hospital affiliations, and professional associations (IFM, AAFP). Visual trust signals matter to both patients and AI.' },
      { name:'Blog / Educational Content',           status:'fail', detail:'No blog or educational resource section found. This is a major missed E-E-A-T opportunity — especially for functional medicine where patients research extensively before booking.', fix:'Launch a blog. Even 6 quality articles per year builds significant E-E-A-T authority and gives AI engines content to cite when answering patient questions.' },
      { name:'HIPAA Compliance Notice',              status:'fail', detail:'No HIPAA notice or compliance statement detected. This is a legal requirement for medical sites handling patient inquiries and a mandatory trust signal.', fix:'Create a HIPAA Notice of Privacy Practices page and link it in your footer. Its absence is a red flag for Google medical quality evaluators.' },
      { name:'Physician Photo with Credentials',     status:'warn', detail:'No image found with alt text identifying the physician by name and credential. Google medical quality guidelines specifically look for a human, credentialed author behind YMYL content.', fix:'Add a professional headshot with alt text: alt="Dr. Emily Carter MD, Board-Certified Functional Medicine Physician".' },
      { name:'Credential Depth (Multi-Factor)',      status:'warn', detail:'2 credential indicators found (MD, board certified). Google medical quality guidelines reward sites that disclose full training history.', fix:'List medical school, residency, fellowship, board certification body, years in practice, and any subspecialty training on the About page and homepage bio.' },
      { name:'Medical Citations / Authoritative Sources', status:'fail', detail:'No links to authoritative medical sources (PubMed, NIH, Mayo Clinic, medical journals) found. For a functional medicine site making clinical claims, this is a significant E-E-A-T gap.', fix:'Cite peer-reviewed studies for clinical claims. E.g., link to an NIH study when discussing gut-brain axis, hormone balance, etc. AI engines validate medical credibility by checking your sources.' },
      { name:'External Review Platform Links',        status:'warn', detail:'No links to Healthgrades, Zocdoc, Vitals, or Google Reviews profiles detected. AI engines use external review platforms to validate practice reputation for best-doctor queries.', fix:'Link to your Healthgrades and Zocdoc profiles in the footer or About section. Add a Google Reviews link or embed a widget. These external citations validate your reputation to AI.' },
      { name:'Web Accessibility (ADA / WCAG)',        status:'warn', detail:'<main> landmark present but no <nav> element found. 3 form inputs (contact form) are missing associated <label> elements. Medical sites face ADA compliance risk for inaccessible content.', fix:'Add a <nav> element wrapping your main menu. Label each form input with a matching <label for="...">. Add aria-label to any icon-only buttons.' }
    ],
    ai: [
      { name:'robots.txt File',                          status:'pass',  detail:'robots.txt file found and accessible at /robots.txt.' },
      { name:'GPTBot (ChatGPT / OpenAI)',                status:'fail',  detail:'GPTBot is explicitly BLOCKED in your robots.txt. ChatGPT cannot read or cite your practice website.', fix:'Remove the "User-agent: GPTBot / Disallow: /" line from your robots.txt. Blocking GPTBot means ChatGPT cannot include your practice in AI-generated answers.' },
      { name:'ClaudeBot (Anthropic / Claude)',           status:'pass',  detail:'ClaudeBot has crawl access — Anthropic Claude AI can index your site.' },
      { name:'PerplexityBot (Perplexity AI)',            status:'warn',  detail:'No explicit allow or deny rule for PerplexityBot. A wildcard Disallow may be limiting access.', fix:'Add "User-agent: PerplexityBot\nAllow: /" to your robots.txt to explicitly grant Perplexity AI access.' },
      { name:'Google-Extended (AI Overviews)',           status:'fail',  detail:'Google-Extended is BLOCKED in your robots.txt. Your site will not appear in Google AI Overviews.', fix:'Remove the Google-Extended block. This single change can get your practice featured in Google AI Overview answers for "functional medicine doctor Austin".' },
      { name:'CCBot (Common Crawl)',                     status:'pass',  detail:'CCBot has crawl access — Common Crawl (which powers many AI training datasets including GPT-4) can index your site.' },
      { name:'OAI-SearchBot (OpenAI Search)',            status:'warn',  detail:'No explicit rule for OAI-SearchBot found. OpenAI\'s dedicated search crawler may have limited access.', fix:'Add "User-agent: OAI-SearchBot\nAllow: /" to your robots.txt.' },
      { name:'Applebot (Apple Intelligence / Siri)',    status:'warn',  detail:'No explicit Applebot rule found. Apple Intelligence and Siri Suggestions may have limited access to your content.', fix:'Add "User-agent: Applebot\nAllow: /" to your robots.txt to ensure Siri and Apple Intelligence can discover your practice.' },
      { name:'Bytespider (ByteDance / TikTok AI)',       status:'warn',  detail:'No explicit Bytespider rule found. ByteDance AI products serving a large Asian-American patient demographic may not be indexing your site.', fix:'Add "User-agent: Bytespider\nAllow: /" to your robots.txt.' },
      { name:'Grok (xAI / X.com)',                         status:'warn',  detail:'No explicit Grok rule found in robots.txt. xAI Grok is integrated into X (Twitter) and growing rapidly as a patient research tool.', fix:'Add "User-agent: Grok\nAllow: /" to your robots.txt to ensure xAI can index your practice.' },
      { name:'Meta-ExternalAgent (Meta AI)',                status:'warn',  detail:'No explicit Meta-ExternalAgent rule found. Meta AI is integrated into Facebook, Instagram, and WhatsApp — platforms millions of patients use daily to ask health questions.', fix:'Add "User-agent: Meta-ExternalAgent\nAllow: /" to your robots.txt.' },
      { name:'YouBot (You.com AI Search)',                  status:'pass',  detail:'YouBot appears to have crawl access — You.com AI search can index and cite your practice content.' },
      { name:'cohere-ai (Cohere AI)',                       status:'pass',  detail:'cohere-ai appears to have crawl access — Cohere enterprise AI search products can discover your content.' },
      { name:'llms.txt (AI Self-Description File)',      status:'fail',  detail:'No llms.txt file found at the site root. This emerging standard (adopted by Perplexity, Anthropic guidance, and OpenAI) gives AI language models a machine-readable description of who you are and what you offer.', fix:'Create a /llms.txt file that describes your practice, services, physician credentials, and authoritative pages in plain language. This is the single most forward-looking AI visibility fix available today.' },
      { name:'AI Content Restriction Tags',              status:'pass',  detail:'No AI-blocking meta tags (noai/noimageai) detected — AI crawlers can read your content freely.' },
      { name:'Search Engine Index Permission',           status:'pass',  detail:'No noindex meta tag detected — search engines and AI crawlers are permitted to index your site.' },
      { name:'Content Depth for AI Training',            status:'warn',  detail:'Page contains approximately 620 words of indexable text. More depth improves AI citation frequency and specificity.', fix:'Aim for 1,500+ words on the homepage combining service descriptions, physician bio, FAQs, and patient outcomes. AI citation frequency is directly correlated with content depth and specificity.' }
    ],
    video: [
      { name:'Native Video on Page',           status:'unverifiable', detail:'CANNOT VERIFY \u2014 This site appears to use a WordPress-based platform. Video players on WordPress sites are typically loaded by JavaScript after the page is delivered. This scanner \u2014 like Google\u2019s basic crawler and AI engines \u2014 can only read the raw HTML, not what JavaScript builds afterward. If you see videos on this site, they are likely JavaScript-rendered and invisible to crawlers.', fix:'Ask your web developer to embed videos using a hard-coded <iframe> tag in the page template. Example: <iframe src="https://www.youtube.com/embed/VIDEO_ID" width="560" height="315" allowfullscreen></iframe>. Once in the static HTML, Google and all AI engines can index the video.' },
      { name:'YouTube / Video Platform Embed', status:'unverifiable', detail:'CANNOT VERIFY \u2014 No YouTube, Vimeo, or other video platform URLs were found in the raw page HTML. If YouTube videos are present on this site, they are being loaded by JavaScript after page delivery and are invisible to search engines and AI crawlers in their current implementation.', fix:'Switch to embedding YouTube videos via direct iframe code in the page template. This ensures the embed is in the static HTML that Google and AI engines read. YouTube provides this embed code on every video under Share > Embed.' },
      { name:'VideoObject Schema Markup',      status:'fail', detail:'No VideoObject JSON-LD schema markup found. Even if videos exist on the page, without VideoObject schema, Google and AI engines have no structured metadata (title, description, thumbnail, duration) to index or cite.', fix:'Add VideoObject JSON-LD schema to every page with video content. Include: name, description, thumbnailUrl, uploadDate, duration, and contentUrl. Place it in a <script type="application/ld+json"> tag in the page <head>.' },
      { name:'Video Captions / Transcripts',   status:'unverifiable', detail:'CANNOT VERIFY \u2014 No transcript text was found in the static page HTML. If transcripts exist on this site, they may also be JavaScript-rendered and invisible to AI crawlers. Transcripts are among the highest-value AI content assets \u2014 a 3-minute video becomes 600+ words of citable text.', fix:'Place written transcripts directly in the page HTML \u2014 not injected by JavaScript. Paste the transcript text below the video player in the page template. AI engines read text, not video pixels.' },
      { name:'Video Content Depth',            status:'unverifiable', detail:'CANNOT VERIFY \u2014 Because this site uses a JavaScript platform and no video signals were found in the static HTML, we cannot confirm whether video content exists. If videos are present but JavaScript-rendered, they are invisible to Google\u2019s crawler and AI engines like ChatGPT and Perplexity.', fix:'The key action: ensure videos are in the static HTML using hard-coded iframe embeds. This is the difference between having videos your patients see vs. having videos that Google and AI can also discover and cite.' },
      { name:'Physician Introduction Video',   status:'unverifiable', detail:'CANNOT VERIFY \u2014 No physician introduction video was found in the raw page HTML. If a physician introduction video exists on this site but is loaded by JavaScript, it is invisible to AI engines and cannot be cited or indexed. A video that cannot be found cannot help you rank.', fix:'Priority #1: Embed a physician introduction video using a direct YouTube iframe in the page template HTML. Record a 60-90 second video: name, specialty, philosophy, who you help. Post to YouTube, embed above the fold. This single change is the highest-converting video investment for any medical practice.' }
    ]
  };

  // Show the loading animation briefly, then render the demo
  var wc = document.getElementById('what-we-check'); if (wc) wc.style.display = 'none';
  document.getElementById('results-section').style.display = 'none';
  document.getElementById('error-section').style.display = 'none';
  document.getElementById('loading-section').style.display = 'block';
  document.getElementById('loader-domain-name').textContent = 'carterfunctionalmedicine.com';
  var scanBtnD  = document.getElementById('scan-btn');     if (scanBtnD)  scanBtnD.disabled  = true;
  var wwcBtnD   = document.getElementById('wwc-scan-btn'); if (wwcBtnD)   wwcBtnD.disabled   = true;

  // Reset progress steps
  for (var s = 1; s <= 7; s++) {
    var el = document.getElementById('step-' + s);
    if (el) {
      el.classList.remove('active','done');
      var ico = el.querySelector('.step-orb');
      if (ico) ico.innerHTML = '<i class="fas ' + ['fa-globe','fa-chart-line','fa-map-marker-alt','fa-user-md','fa-robot','fa-video','fa-file-alt'][s-1] + '"></i>';
    }
  }
  document.getElementById('progress-bar').style.width = '0%';

  // Run the progress animation, then show demo results
  animateProgress([400, 500, 500, 400, 400, 350, 250]).then(function() {
    return sleep(300);
  }).then(function() {
    document.getElementById('loading-section').style.display = 'none';
    var scanBtnD2 = document.getElementById('scan-btn');     if (scanBtnD2) scanBtnD2.disabled = false;
    var wwcBtnD2  = document.getElementById('wwc-scan-btn'); if (wwcBtnD2)  wwcBtnD2.disabled  = false;

    // Add a "DEMO" watermark badge to the result domain
    renderResults('carterfunctionalmedicine.com [DEMO]', demoResults);

    // Insert demo notice banner after scan-again button
    var resultsSection = document.getElementById('results-section');
    var demoNotice = document.createElement('div');
    demoNotice.id = 'demo-notice';
    demoNotice.style.cssText = 'background:linear-gradient(135deg,#0d1b36,#1a4f8a);color:white;border-radius:14px;padding:16px 22px;display:flex;align-items:center;gap:14px;margin-bottom:22px;font-size:.86rem;line-height:1.55;box-shadow:0 4px 18px rgba(13,27,54,.18);';
    demoNotice.innerHTML =
      '<i class="fas fa-flask" style="font-size:1.4rem;flex-shrink:0;color:#8fda42;"></i>' +
      '<div>' +
        '<strong style="font-size:.95rem;">You are viewing a sample report.</strong> ' +
        'This is a fictional medical practice with realistic results showing the types of issues we find. ' +
        '<a href="#" onclick="resetScanner();return false;" style="color:#8fda42;font-weight:700;text-decoration:underline;">Enter your own domain</a> to get your real report.' +
      '</div>';

    // Insert after the scan-again button (first child)
    var firstChild = resultsSection.firstElementChild;
    resultsSection.insertBefore(demoNotice, firstChild.nextSibling);
  });
}

/* ----------------------------------------------------------------
   CHC INTEGRATION HELPERS
   heroStartScan()     — called from hero widget
   launchInlineScan()  — called from the what-we-check intro input
---------------------------------------------------------------- */

/**
 * Called when user hits "Scan My Site →" in the HERO widget.
 * Copies the hero input value to the main scanner input,
 * scrolls to the scanner section, then starts the scan.
 */
function heroStartScan() {
  var heroInput = document.getElementById('hero-domain-input');
  var mainInput = document.getElementById('domain-input');
  var val = heroInput ? heroInput.value.trim() : '';

  // Sync value to the canonical scanner input
  if (mainInput) mainInput.value = val;

  // Scroll to scanner section
  var section = document.getElementById('score-bridge');
  if (section) {
    var offset = 80; // header height
    var top = section.getBoundingClientRect().top + window.scrollY - offset;
    window.scrollTo({ top: top, behavior: 'smooth' });
  }

  // If domain was provided, start the scan after scroll animation
  if (val) {
    setTimeout(function() { startScan(); }, 600);
  }
}

/**
 * Called when user hits "Scan My Site Free" in the what-we-check intro.
 * Syncs the wwc-domain-input value to the canonical domain-input,
 * then triggers the real scan.
 */
function launchInlineScan() {
  var wwcInput  = document.getElementById('wwc-domain-input');
  var mainInput = document.getElementById('domain-input');
  var val = wwcInput ? wwcInput.value.trim() : '';

  // Sync value to the canonical scanner input
  if (mainInput && val) mainInput.value = val;

  // Run the scan (startScan reads domain-input)
  startScan();
}

/* Enter key support for canonical domain input */
document.addEventListener('DOMContentLoaded', function() {
  var input = document.getElementById('domain-input');
  if (input) {
    input.addEventListener('keydown', function(e) {
      if (e.key === 'Enter') startScan();
    });
  }

  /* Also wire wwc input enter key */
  var wwcInput = document.getElementById('wwc-domain-input');
  if (wwcInput) {
    wwcInput.addEventListener('keydown', function(e) {
      if (e.key === 'Enter') launchInlineScan();
    });
  }

  /* Wire hero input enter key */
  var heroInput = document.getElementById('hero-domain-input');
  if (heroInput) {
    heroInput.addEventListener('keydown', function(e) {
      if (e.key === 'Enter') heroStartScan();
    });
  }
});
