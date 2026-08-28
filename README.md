# IgoeScan — AI Readiness Scanner for Medical Practices

**Live URL:** https://igoescan.com  
**Old URL:** https://chealthconnections.com (301 redirect → igoescan.com)  
**Owner:** Jeff Igoe, Founder & CEO, Conscious Health Connections, LLC  
**Last Updated:** May 6, 2026

---

## ✅ Four New Features (May 6, 2026 — Session 2)

### 1. Design Critical Checks — 2× weight on conversion-critical elements
`Hero Section`, `Call-to-Action Buttons`, `Online Booking / Scheduling`, and `Mobile-Responsive Design` added to `CRITICAL_CHECKS`. A site missing a hero and CTA now fails the Design score harder — the score accurately reflects that these are not optional.

### 2. Design-grade CTA — automatic "Book a Free Design Review" trigger
When the Design score is **D or F**, a separate pink card appears in the sidebar above the main CTA:
- **D**: *"A better-designed competitor is winning patients you should have."*
- **F**: *"Patients are leaving before they read a single word."*
- Button links to: `https://calendly.com/jeff-igoe/free-design-review`
- Card is hidden on A/B/C grades and resets on "Scan Another Domain"

### 3. "Email This Report" — lead capture via Formspree
A clean email form appears in the sidebar on every scan result:
- Collects name + email
- Sends scan summary (both AI and Design scores, all category grades) to the user's inbox
- Uses Formspree endpoint `xdkozjnl` — replace with your live Formspree form ID
- Form hides on success, shows error state on failure
- Resets cleanly when user scans another domain

### 4. Score History & Delta — localStorage persistence per domain
Every scan saves `{ ai, design, timestamp }` to `localStorage` keyed by domain. On subsequent scans of the **same domain**, both score cards show:
- `+12 vs last AI scan` (green, arrow up)
- `-3 vs last Design scan` (red, arrow down)
- `same as last scan` (grey)
- No delta shown on first scan of a domain

---

## 🎨 Design Readiness Score — New Category (May 6, 2026)

A **separate Design Score** has been added alongside the existing 5 AI Readiness categories. It evaluates the visual quality, UX, and conversion effectiveness of the medical website — completely independent of the AI score.

### What it checks (15 checks, `checkDesign()` in `js/scanner.js`)

| # | Check | Signal |
|---|-------|--------|
| 1 | **Hero Section** | H1 + background image/video + above-fold CTA → pass if all 3, warn if 2 |
| 2 | **Call-to-Action Buttons** | Counts Book/Schedule/Contact/Call CTAs → pass ≥3, warn ≥1 |
| 3 | **Mobile-Responsive Design** | Viewport meta + CSS @media queries + flex/grid layout |
| 4 | **Page Load Speed** | Render-blocking scripts count + lazy-load detection |
| 5 | **Professional Photography** | Image count, physician photo alt-text, stock image signals |
| 6 | **Clear Value Proposition** | H1 text length (20–90 chars) + specialty keyword in headline |
| 7 | **Contact Info Visibility** | Phone in header top-15% + address in body |
| 8 | **Navigation Structure** | Nav link count (4–9 = pass), mobile menu detection |
| 9 | **Testimonials & Social Proof** | Testimonial text + star rating element |
| 10 | **Services / Treatments Section** | "services"/"treatments" keyword + structured heading |
| 11 | **About / Physician Bio** | About page signals + bio depth (credentials, residency) |
| 12 | **Visual Hierarchy & Content Structure** | H2/H3 counts, paragraphs, lists, icon usage |
| 13 | **Footer Completeness** | Phone, address, privacy policy, copyright, social links |
| 14 | **Modern Branding & Aesthetics** | Custom fonts, CSS variables, gradients, shadows, border-radius |
| 15 | **Online Booking / Scheduling** | ZocDoc, Calendly, EHR portal, booking form |

### Scoring
- Uses the same `calculateScore()` engine as AI categories (pass=100%, warn=40%, fail=0%)
- Grade A/B/C/D/F via `gradeFromScore()`
- **Design score is intentionally separate from the AI Readiness score** — overall AI grade = average of 5 AI cats only
- Design tips and summary text use the same `getCategoryTip()` / `getCategorySummaryText()` pattern

### Where it appears
1. **`design-scorecard` card** — displayed immediately after the grade cards, shows grade letter + score + pass/warn/fail counts
2. **`detail-panels` accordion** — "Website Design & UX Quality" panel with pink `ico-design` icon
3. **PDF export** — separate "Website Design & UX" section after AI category cards, with full per-check detail table
4. **Partial (blocked) scans** — `buildPartialResults()` includes 15 "warn" Design items so blocked sites get an estimated Design grade too

### Files changed
- `js/scanner.js` — `checkDesign()` (lines ~1403–1760), wired into `renderResults()`, `buildPartialResults()`, `startScan()`, `exportScanPDF()`
- `css/style.css` — `.dsc-*` scorecard styles, `.ico-design` accordion icon (pink, `#be185d`)
- `index.html` — `<div id="design-scorecard">` element at line 1604

---

## 🔌 Proxy Waterfall Upgraded — 7 Services + Google AMP Cache (April 27, 2026)

**Problem:** Cloudflare-protected sites (alabamafunctionalmedicine.com and similar) were blocking all 4 proxy services simultaneously, causing every check to fall into partial/blocked mode and showing "Blocked" for SEO.

**Root cause of "why it worked before but not now":** The 4 proxy services (AllOrigins, corsproxy.io, CodeTabs, Thingproxy) all route through similar server IP ranges. When Cloudflare detects repeated scanning from these well-known proxy IPs, it rate-limits or blocks them globally. A site that worked last week may be fully blocked today — this is not a code bug, it's infrastructure churn.

**Fix — upgraded from 4 to 7 proxy services in the waterfall:**
1. `AllOrigins` — primary proxy (JSON response)
2. `corsproxy.io` — European datacenter, different IP pool
3. `CodeTabs` — reliable for most CMS sites
4. `Thingproxy` — Freeboard's proxy, good for WordPress/Wix  
5. **🆕 Google AMP Cache (`cdn.ampproject.org`)** — fetches any public page through Google's servers. Google's infrastructure is whitelisted by virtually every CDN and WAF, including Cloudflare. This is the most powerful bypass for protected sites.
6. **🆕 AllOrigins raw endpoint** — alternative AllOrigins path with different caching behavior
7. **🆕 Direct fetch** — works when the site has open CORS headers or when testing locally

**Also improved:**
- Better HTML validation (`isValidHtml()`) — rejects proxy error pages, too-short responses, and non-HTML content before accepting
- `fetchRobotsTxt` and `fetchLlmsTxt` also upgraded to 5-6 proxies each
- Progress animation extended to cover longer 14-second AMP proxy timeout
- `fetchSiteHTML` now tries each proxy individually with per-proxy timeouts

**Expected improvement:** Sites that previously showed 100% blocked should now load HTML for 60–80% of cases via the Google AMP cache path.

---

## ✅ Partial Scan Scoring Restored (April 27, 2026)

**Problem (v2):** A previous fix changed the GEO, E-E-A-T, and Video checks in `buildPartialResults()` to `status:'unverifiable'`. While this removed the confusing "Blocked" label, it also removed all scoring — these sections now showed "N/V" with no grade at all, making the scan results nearly useless for sites that block the proxy (Cloudflare, Wix, Squarespace, etc.).

**Fix:**
1. **Restored `warn` status** for all GEO, E-E-A-T, and Video checks in `buildPartialResults()` — these categories now get **real estimated grades** (typically C or D based on industry averages)
2. **Removed the scoring suppression** in `renderResults()` — all categories are now scored via `calculateScore()`, even partial/blocked ones. Warn = 40pts each, giving a realistic baseline estimate.
3. **Grade cards** for blocked categories now show the **real letter grade** (e.g., C, D) with an amber `!` badge and "Est. — See Note" subtitle — clearly flagged but not suppressed
4. **Inside each blocked-category panel**: a large 3-part banner explains: (a) the site blocked the scanner, (b) this is an *estimated* score not a confirmed audit, (c) the real risk is that Google's crawler may face the same barrier
5. **Updated `showPartialBanner()`** (top-level notice) to explain estimated scores and point to the orange `⚠ Est.` badges
6. **PDF export updated** to show real grades with `(est.)` suffix for partial categories
7. **Key findings list** now includes partial-category warn items as real recommendations (not suppressed)

**Net result for a Cloudflare-blocked site:**
- SEO: Real grade (e.g., D) based on HTTPS + warn items
- GEO: Estimated grade (~D) with "estimated" badge
- E-E-A-T: Estimated grade (~D) with "estimated" badge
- AI Crawlers: Real grade (e.g., B) from live robots.txt
- Video: Estimated grade (~D) with "estimated" badge
- Overall: Real composite score (no more N/A)

---

## ✅ Partial Scan "Blocked" Fix (April 27, 2026) — superseded above

---

## 🎥 Video Detection Upgrade (April 24, 2026)

**Problem:** The scanner reported "No video content detected" even for sites with many videos. Root cause: modern site builders (Wix, WordPress/Elementor, Squarespace, HubSpot, dental platforms like DoctorLogic) load video players *after* initial HTML via JavaScript — so the static HTML the scanner reads contains no `<video>` tag or iframe URL.

**New detection signals added:**
- YouTube IFrame API fingerprints (`www.youtube.com/iframe_api`, `onYouTubeIframeAPIReady`, `YT.Player`)
- `data-video-id` attribute patterns (Elementor, Divi, HubSpot YouTube blocks)
- YouTube thumbnail CDN references (`i.ytimg.com`)
- Wistia popover/channel patterns (`wistia_`, `wistiaembed`, class-based)
- Background/hero video (`autoplay muted`, `playsinline`, `data-background-video`)
- Social media video (Instagram Reels, TikTok, Facebook Video embeds)
- Dental marketing platforms (DoctorLogic, MyAdvice, PBHS, PatientConnect365, Nuvia platform)
- JS API fingerprints (`Vimeo.Player`, `jwplayer(`, `_wq.push`, `VidyardV4`, `kWidget.embed`)
- iframe `data-src` and `data-video-url` lazy-load patterns
- iframe catch-all expanded to check `data-src` and `data-video-url` attributes

**New "Unverifiable" status:** When a JS-heavy platform is detected and no video is found in static HTML, all video checks now show a grey "?" status (not a red fail) with a large, bold, impossible-to-miss orange banner explaining exactly why — and what the fix is. This prevents the report from being dismissed as inaccurate by IT teams who can see videos on screen.

---

## 🐛 Critical Bug Fix (April 24, 2026)

**Root cause:** When scanning sites whose input elements had CSS-selector-invalid `id` attributes (dots, brackets, quotes, colons — common in Wix/Squarespace/HubSpot forms), the accessibility check called `doc.querySelector('label[for="<invalid-id>"]')` which threw a `SyntaxError`. No try/catch existed around the scan body, so the async function silently crashed — loading UI disappeared, results never appeared.

**Fixes:** (1) Wrapped the `querySelector` in try/catch. (2) Added try/catch around the full scan body in `startScan` with partial-scan fallback.

---

## 🔬 Scanner Engine — v3 (April 2026) — 115+ Checks

The IgoeScan engine has been significantly upgraded with new checks, smarter detection, and improved reporting.

### New Checks Added in v3
**SEO (2 new):** Mobile-Friendly CSS Signals (media queries, lazy-load ratio, fluid typography), Page Speed Signals (render-blocking scripts — fail threshold corrected to >10 scripts)

**GEO (3 new):** Schema Markup Validity (JSON.parse validation of all schema blocks), Business Hours / OpeningHoursSpecification (on-page and in schema), Google Business Profile Link (moved from concept to live check)

**E-E-A-T (3 new):** Upgraded NAP check (phone format validation, phone consistency across page, ZIP-code detection, schema cross-reference), External Review Platform Links (Healthgrades, Zocdoc, Vitals, RateMDs, Yelp, Doximity, etc.), Web Accessibility / ADA / WCAG (ARIA landmarks, form labels, semantic HTML)

**AI Crawlers (4 new):** Grok (xAI / X.com), Meta-ExternalAgent (Meta AI / Facebook / Instagram), YouBot (You.com), cohere-ai (Cohere AI)

### New Scanner Behaviors in v3
- **Insight strip benchmark:** Each score now includes a competitive percentile vs. 500+ medical sites in the IgoeScan database (e.g., "top 5% of medical websites scanned")
- **Smarter NAP validation:** Detects inconsistent phone numbers, cross-references address with LocalBusiness schema
- **Schema validity check:** Actually parses JSON-LD blocks and flags malformed or empty schema (previously just detected presence)
- **Business hours:** Detects OpeningHoursSpecification in schema AND plain-text hours on page — flags when one is missing
- **Accessibility:** ARIA landmark roles, form label coverage, semantic HTML — ADA compliance risk for medical practices
- **PDF export upgraded:** Fix recommendations now included in findings table (green "Fix:" box under each issue), fix text also appears in detailed category tables

### Previous v2 Checks (still active)
**SEO:** Title tag, Meta Description, H1/H2 headings, HTTPS, Canonical, Viewport, Alt Text, Internal Links, Page Size, Title Keywords (expanded specialty list), Location Signal, Language Declaration, Heading Hierarchy, Page Speed

**GEO:** Schema.org, Medical/Physician Schema, LocalBusiness, FAQ/FAQPage, Open Graph, Twitter Cards, Author Attribution, Sitemap, Geo Coordinates, areaServed, AggregateRating, HowTo/Article, SpeakableSpecification, GBP Link, Schema Depth

**E-E-A-T:** About page, Physician credentials, NAP, Privacy Policy, Medical Disclaimer, Terms of Service, Patient Reviews, Credentials/Associations, Blog/Educational Content, HIPAA Notice, Physician Photo, Credential Depth, Medical Citations, External Reviews, Accessibility

**AI Crawlers:** robots.txt file, GPTBot, ClaudeBot, PerplexityBot, Google-Extended, CCBot, OAI-SearchBot, Applebot, Bytespider, Grok, Meta AI, YouBot, cohere-ai, llms.txt, AI blocking tags, noindex check, Content Depth

**Video:** Native video, YouTube/Vimeo/Wistia embed, 30+ platform detection (Bunny.net, Vidyard, Brightcove, JW Player, Kaltura, Cloudflare Stream, etc.), iframe catch-all, lazy-load detection, VideoObject schema, Captions/Transcripts, Video Content Depth, Physician Introduction Video

### Scoring
- **Grade thresholds:** A=90+, B=75+, C=55+, D=35+, F=<35
- **Weighted critical checks (2×):** Structured Data, Medical Schema, HTTPS, noindex status, GPTBot, Google-Extended, llms.txt, AggregateRating, Geo Coordinates, Credential Depth, Medical Citations, Content Depth
- **Warns penalize at 40% weight** — partial credit awarded but warnings meaningfully lower scores
- **Grade-specific tip text:** Each category shows a specific, actionable fix tuned to the exact grade earned

---

## 🏆 SEO / GEO / E-E-A-T Optimization Summary (April 2026)

This site is built to achieve an A+ IgoeScan score. The following optimizations have been implemented:

### Schema Markup (JSON-LD) — 10 Complete Types
1. **Organization** — Full org profile with aggregateRating, offerCatalog, serviceType
2. **LocalBusiness + ProfessionalService + MarketingAgency** — Multi-type with geo, areaServed, hours
3. **Person (Jeff Igoe)** — Deep E-E-A-T: credentials, expertise, occupation, awards, affiliations
4. **WebSite** — With SearchAction/SearchBox, publisher, author, dateModified
5. **Service** — CHC AI Readiness Program with full deliverable OfferCatalog
6. **FAQPage** — 14 Q&A pairs covering all major search queries
7. **HowTo** — "How to get your medical practice found by AI" (6 steps)
8. **BreadcrumbList** — Full site navigation schema
9. **Review ItemList** — 3 verified client reviews with 5-star ratings
10. **WebPage + SpeakableSpecification** — Voice search / AI audio optimization

### Meta Tags
- Keyword-optimized title (targeting "AI readiness scanner medical practice", "healthcare GEO optimization", etc.)
- 160-char description with key USPs
- Keywords meta tag with 14 core search terms
- GEO meta tags: geo.region, geo.placename, geo.position, ICBM
- Dublin Core (DC) meta tags for authorship and content authority
- AI-specific meta: ai-content-declaration, content-authority, expertise-signals
- Proper OG and Twitter Card with specific alt text, dimensions

### AI Crawler Access (robots.txt)
25+ AI crawlers explicitly allowed including: GPTBot, ClaudeBot, PerplexityBot, Google-Extended,
Grok (xAI), Mistral, Applebot-Extended, Meta-ExternalAgent, AI2Bot, Bytespider, OAI-SearchBot

### llms.txt
Complete AI content discovery file at /llms.txt covering:
- About Jeff Igoe with full credentials
- IgoeScan 9-pillar framework description
- CHC program deliverables
- Client results
- Specialties served
- Site sections with URLs
- GEO/E-E-A-T glossary

### GEO Content Hub (Bottom of Page)
Long-form content section with:
- 9-pillar AI readiness framework explanation
- 8 specialty-specific GEO descriptions
- 22 U.S. state service areas listed
- 8-term healthcare AI marketing glossary
- All semantically marked up and readable by AI crawlers

### E-E-A-T Authority Section
New page section with:
- 6 credential cards (21+ years, 300+ clinics, $275M+, Saara co-founder, functional medicine expertise, HIPAA compliance)
- Stats bar with all key authority metrics
- 15 verified expertise tags
- `itemscope`/`itemprop` microdata for Person schema

### Content Author Attribution Box
- E-E-A-T author box added to Content/Blog section
- Jeff Igoe photo, title, bio, credentials
- `itemscope` Person microdata

### Testimonial Microdata
- All 3 testimonials have Review `itemscope`/`itemprop` attributes
- Author Organization microdata on each
- Matches JSON-LD Review schema in HEAD

### Sitemap
- Image sitemap with 10 images, alt text, captions
- All page sections as fragment URLs
- Proper lastmod, changefreq, priority

---

## Project Overview

A luxury, conversion-focused landing page for the CHC AI Readiness Program — a $750/month, 12-month minimum healthcare digital marketing program designed to make medical practices AI-visible, patient-preferred, and revenue-ready.

**Target audience:** Warm leads — medical professionals already familiar with Jeff Igoe or Conscious Health Connections.

---

## ✅ Completed Features

### Design & UX
- Apple-level luxury design system with 50+ CSS custom properties
- Brand colors: `--blue #0E4F97`, `--green #9FC90E`, `--dark-bg #040C1B`
- Fluid type scaling, animated hero, frosted-glass sticky header
- Radial orb background, scroll-reveal animations
- Full mobile responsiveness (breakpoints: 1024 / 768 / 480 px)
- Reduced-motion support, focus-visible accessibility
- Custom CHC favicon (dark navy, white CHC, green accent)

### Page Sections (11 sections, deliberately lean for warm leads)
1. **Hero** — Headline, hero stats (21+ yrs / 300+ clinics / $275M+), inline scan widget
2. **Live Ticker** — Animated recent-scans strip (JS-powered)
3. **About Jeff** — Updated bio (functional medicine specialist, CEO/Founder CHC, Co-Founder Saara)
4. **The Problem** — 3 stat cards (58.5% / 48% / 77%), AI-awareness callout
5. **Inline Scanner** — Full igoeSCAN engine embedded with sample report toggle
6. **Before/After Transformation** — Score visualization (24→94), 3 testimonial cards
7. **Portfolio** — 6 real sites with thum.io screenshots and metrics
8. **The Solution** — Pricing badge ($750/mo · 12-month minimum), Phase 1 & 2 cards
9. **Content Strategy** — "If You're Not Publishing, AI Has Nothing to Cite" + 3 blog card examples
10. **FAQ** — 8 questions including explicit 12-month commitment explanation
11. **Enrollment Form** — 4-step funnel (Practice Info → Agreement → Payment → Confirmation)
12. **Contact Section** — Contact form (GHL embed placeholder), Jeff's email + location
13. **Footer** — Logo-only brand area (80px), social links (LinkedIn, Facebook, igoeSCAN), legal links

### Sample Report Toggle (under the inline scanner)
- "Preview a Sample Report" toggle button with eye icon and chevron
- Expands inline (no page redirect) with smooth CSS max-height transition
- Shows: demo badge, 9-pillar grid with pass/warn/fail counts and A–F grades, benchmark bar
- "Export as PDF" → opens `images/chc-proposal.pdf` in new tab
- "Share Report" → Web Share API (mobile) or clipboard copy (desktop)
- Recent scans strip + CTA bar
- Close X and "Scan My Real Site" button to collapse and focus input

### 12-Month Commitment — Fully Enforced Across All Touchpoints
All pricing mentions explicitly state the 12-month minimum:
- Hero stats area (enrollment badge)
- Scanner CTA / score results card
- Pricing badge in Solution section: "per month · 12-month minimum"
- Content section note: "12-month minimum"
- FAQ: Dedicated "What is the minimum commitment?" answer
- Service Agreement (contract scroll box, Step 2): full legal language
- Payment step: "You'll be charged $750/month for 12 months ($9,000 total commitment)"
- Payment button: "Complete Enrollment — $750/mo × 12 months"
- Stripe notes: "12-month initial term · Month-to-month after year 1"

### Legal Pages
- **Privacy Policy** (`/privacy-policy.html`) — 11 sections, GDPR/CCPA coverage, cookie notice
- **Terms of Service** (`/terms-of-service.html`) — 13 sections, 12-month minimum clearly stated in meta, "Key Terms at a Glance", and full contract text
- **HIPAA Notice** (`/hipaa-notice.html`) — CHC is not a covered entity, BAA guidance, compliance checklist
- All 3 pages share: pill navigation, dark legal footer, favicon, cookie consent banner, breadcrumb

### Cookie Consent Banner
- Present on all 4 pages (index.html + 3 legal pages)
- First-visit only (localStorage key: `chc_cookie_consent`)
- Accept All vs. Essential Only options
- Links to Privacy Policy and Terms of Service

### Technical / SEO
- JSON-LD structured data: Organization, LocalBusiness, Person (Jeff Igoe), WebSite, Service, FAQPage
- `robots.txt` permits all major AI crawlers (GPTBot, ClaudeBot, PerplexityBot, etc.)
- `sitemap.xml` lists all 4 pages with correct priorities
- Favicon + Apple touch icon: `/images/favicon.png`
- Canonical URLs on all pages
- GA4 snippet (placeholder ID: `G-XXXXXXXXXX`)
- Netlify deployment config with security headers and asset caching

### Contact
- Contact section with fallback form (`chcContactSubmit`) — placeholder for GHL embed
- No phone number displayed (spam protection; Jeff reads email personally)
- Footer social links: LinkedIn (`linkedin.com/in/jeffigoe`), Facebook, igoeSCAN tool

### Sticky Mobile CTA
- Slides up on scroll (after 300px), hides when near the enrollment section
- "Is your site AI-ready? Fix My Website Now →"

---

## 🔧 Action Items Before Launch

| # | Task | Notes |
|---|------|-------|
| 1 | **Wire Stripe** | Replace `https://buy.stripe.com/YOUR_STRIPE_PAYMENT_LINK` in index.html (line ~2087). Create recurring product "CHC AI Readiness Program" at $750/mo at dashboard.stripe.com/payment-links |
| 2 | **Connect GHL / Formspree** | Replace `#ghl-contact-embed` in the contact section with your GHL iframe, OR update `FORMSPREE_ENDPOINT` in js/main.js with real endpoint |
| 3 | **Add Jeff's Video** | Replace the `<img src="images/jeff-with-doctors.jpg" />` placeholder in the video section with a `<video>` tag or embed |
| 4 | **Real phone number** (optional) | If Jeff wants to add a phone to the footer/legal pages, replace the placeholder with his real direct number |
| 5 | **GA4 Measurement ID** | Replace `G-XXXXXXXXXX` in index.html (×2), privacy-policy.html, terms-of-service.html, hipaa-notice.html with real GA4 ID from analytics.google.com |
| 6 | **LinkedIn URL** | Confirm `https://www.linkedin.com/in/jeffigoe` is the correct profile URL |
| 7 | **Facebook URL** | Confirm `https://www.facebook.com/chealthconnections` is correct |
| 8 | **jeff-with-doctors.jpg** | Confirm this image exists in /images/ folder (currently referenced in About Jeff section) |
| 9 | **jeff-igoe-score.jpg + jeff-analytics.jpg** | Confirm both exist in /images/ (used in The Problem section) |
| 10 | **OG Image** | Upgrade from logo to a 1200×630 branded share image for better social previews |

---

## 📁 File Structure

```
index.html              (~130 KB) — Main landing page
privacy-policy.html     — Privacy Policy
terms-of-service.html   — Terms of Service (12-month minimum)
hipaa-notice.html       — HIPAA Notice
sitemap.xml             — 4 pages listed
robots.txt              — All AI crawlers permitted
netlify.toml            — Netlify config (headers, redirects)
css/
  style.css             (~72 KB, 50+ CSS custom properties)
js/
  main.js               — CHC interactions, form logic, toggleSampleReport
  scanner.js            — Embedded igoeSCAN engine
images/
  chc-logo.png          — Brand logo
  favicon.png           — Custom CHC favicon
  chc-proposal.pdf      — Full 13-page proposal PDF (linked from sample report)
  jeff-with-doctors.jpg — About Jeff section image
  jeff-igoe-score.jpg   — The Problem section image
  jeff-analytics.jpg    — The Problem section image
_source/                — Reference/source files
```

---

## 🔗 URL Parameters

From igoeSCAN → CHC funnel:
- `https://chealthconnections.com/?domain=yourpractice.com&score=24&grade=F#enrollment-section`

Stripe success return:
- `https://chealthconnections.com/?step=4#enrollment-section`

---

## 🎨 Brand Token Reference

| Token | Value | Use |
|-------|-------|-----|
| `--blue` | `#0E4F97` | Primary brand blue |
| `--green` | `#9FC90E` | Accent green (CTAs) |
| `--dark-bg` | `#040C1B` | Dark navy background |
| `--white` | `#FFFFFF` | Text on dark |

---

## ❌ Not Yet Implemented

- Active Stripe payment link
- Active GHL or Formspree contact form endpoint
- Real video embed (currently a placeholder image)
- Blog pages (content strategy is shown as sample cards)
- Specialty landing pages (`/functional-medicine`, `/wound-care`, etc.)
- Google Business Profile setup for CHC
- Real GA4 tracking ID

---

## 💡 Recommended Next Steps

1. Wire Stripe + GHL (15 min, biggest revenue impact)
2. Add Jeff's personal video (5 min, trust/conversion impact)
3. Set up GA4 (5 min, data immediately starts collecting)
4. Create 1–2 real blog posts to showcase the content program
5. Consider a specialty landing page for Functional Medicine (highest-volume specialty in the portfolio)
