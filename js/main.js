/* ============================================================
   CONSCIOUS HEALTH CONNECTIONS — Main JavaScript
   Luxury interactions, form logic, IgoeScan integration
   ============================================================ */

'use strict';

/* ── CONFIGURATION ──────────────────────────────────────────── */

// ╔═══ FORMSPREE CONFIGURATION ════════════════════════════════
// 1. Go to https://formspree.io and create a free account
// 2. Create a new form and copy the endpoint URL
// 3. Replace the placeholder below with your form endpoint
// Format: https://formspree.io/f/XXXXXXXXX
const FORMSPREE_ENDPOINT = 'https://formspree.io/f/YOUR_FORM_ID';
// ═══════════════════════════════════════════════════════════╝

// ╔═══ EMAILJS CONFIGURATION (Alternative to Formspree) ═══════
// 1. Go to https://www.emailjs.com and create account
// 2. Create a service (Gmail, Outlook, etc.)
// 3. Create a template with {{practice_name}}, {{email}}, etc.
// 4. Fill in the values below and call sendViaEmailJS()
const EMAILJS_CONFIG = {
  publicKey:  'YOUR_EMAILJS_PUBLIC_KEY',   // From EmailJS dashboard
  serviceId:  'YOUR_EMAILJS_SERVICE_ID',   // e.g. 'service_xxxxxxx'
  templateId: 'YOUR_EMAILJS_TEMPLATE_ID',  // e.g. 'template_xxxxxxx'
};
// ═══════════════════════════════════════════════════════════╝

// ╔═══ IGOESCAN INTEGRATION ════════════════════════════════════
const IGOESCAN_BASE = 'https://igoescan.com';
// ═══════════════════════════════════════════════════════════╝

/* ── LIVE TICKER DATA ───────────────────────────────────────── */
const TICKER_SCANS = [
  { domain: 'carterfunctionalmedicine.com', score: 24,  grade: 'F' },
  { domain: 'orionpainregen.com',           score: 94,  grade: 'A' },
  { domain: 'atlantamedicalvein.com',       score: 91,  grade: 'A' },
  { domain: 'scwound.com',                  score: 89,  grade: 'A' },
  { domain: 'alpineintegrative.com',        score: 38,  grade: 'F' },
  { domain: 'suncoastwellness.com',         score: 74,  grade: 'C' },
  { domain: 'mountainvieworthopedics.com',  score: 63,  grade: 'D' },
  { domain: 'drjenniferross.com',           score: 47,  grade: 'F' },
  { domain: 'premiumpaincare.com',          score: 88,  grade: 'A' },
  { domain: 'lakesidewoundcare.com',        score: 70,  grade: 'C' },
  { domain: 'bayclinicmd.com',              score: 31,  grade: 'F' },
  { domain: 'coastalfamily.health',         score: 56,  grade: 'D' },
  { domain: 'eliteregenmd.com',             score: 92,  grade: 'A' },
  { domain: 'advancedfunctionalmedicine.co',score: 19,  grade: 'F' },
  { domain: 'harmonyhealthcare.com',        score: 82,  grade: 'B' },
];

/* ── DOM READY ──────────────────────────────────────────────── */
document.addEventListener('DOMContentLoaded', () => {
  initHeader();
  initMobileNav();
  initScrollReveal();
  initCounters();
  initTicker();
  initScoreBars();
  initMockReportBars();
  initURLParams();
  initSmoothScroll();
  setFooterYear();
  initPortfolioImages();
});

/* ── HEADER ─────────────────────────────────────────────────── */
function initHeader() {
  const header = document.getElementById('site-header');
  if (!header) return;

  const updateHeader = () => {
    const scrolled = window.scrollY > 40;
    header.classList.toggle('scrolled', scrolled);
    header.classList.toggle('transparent', !scrolled);
    // Switch to light mode in light sections
    const lightSections = ['video-section', 'score-bridge', 'portfolio-section', 'solution-section', 'scorecard-section'];
    let inLight = false;
    lightSections.forEach(id => {
      const el = document.getElementById(id);
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.top <= 80 && rect.bottom > 80) inLight = true;
    });
    header.classList.toggle('light-mode', inLight && scrolled);
  };

  window.addEventListener('scroll', updateHeader, { passive: true });
  updateHeader();
}

/* ── MOBILE NAV ─────────────────────────────────────────────── */
function initMobileNav() {
  const hamburger = document.getElementById('hamburger');
  const mobileNav = document.getElementById('mobile-nav');
  if (!hamburger || !mobileNav) return;

  hamburger.addEventListener('click', () => {
    const isOpen = mobileNav.classList.toggle('open');
    hamburger.classList.toggle('active', isOpen);
    hamburger.setAttribute('aria-expanded', isOpen.toString());
    document.body.style.overflow = isOpen ? 'hidden' : '';
  });

  // Close on nav link click
  mobileNav.querySelectorAll('a').forEach(link => {
    link.addEventListener('click', () => {
      mobileNav.classList.remove('open');
      hamburger.classList.remove('active');
      hamburger.setAttribute('aria-expanded', 'false');
      document.body.style.overflow = '';
    });
  });

  // Close on outside click
  document.addEventListener('click', (e) => {
    if (!mobileNav.contains(e.target) && !hamburger.contains(e.target)) {
      mobileNav.classList.remove('open');
      hamburger.classList.remove('active');
      hamburger.setAttribute('aria-expanded', 'false');
      document.body.style.overflow = '';
    }
  });
}

/* ── SCROLL REVEAL ──────────────────────────────────────────── */
function initScrollReveal() {
  const els = document.querySelectorAll('.reveal');
  if (!els.length) return;

  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('visible');
        observer.unobserve(entry.target);
      }
    });
  }, {
    threshold: 0.1,
    rootMargin: '0px 0px -40px 0px'
  });

  els.forEach(el => observer.observe(el));
}

/* ── HERO COUNTERS ──────────────────────────────────────────── */
function initCounters() {
  const counters = document.querySelectorAll('[data-count]');
  if (!counters.length) return;

  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        animateCounter(entry.target);
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.5 });

  counters.forEach(el => observer.observe(el));
}

function animateCounter(el) {
  const target  = parseInt(el.getAttribute('data-count'), 10);
  const prefix  = el.getAttribute('data-prefix') || '';
  const suffix  = el.getAttribute('data-suffix') || '';
  const duration = 1400;
  const start   = performance.now();

  const tick = (now) => {
    const elapsed  = now - start;
    const progress = Math.min(elapsed / duration, 1);
    const ease     = 1 - Math.pow(1 - progress, 4); // ease-out quart
    const value    = Math.round(ease * target);
    el.textContent = `${prefix}${value}${suffix}`;
    if (progress < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/* ── LIVE TICKER ────────────────────────────────────────────── */
function initTicker() {
  const track = document.getElementById('ticker-track');
  if (!track) return;

  // Build two copies for seamless loop
  const all = [...TICKER_SCANS, ...TICKER_SCANS];
  const html = all.map(item => {
    const gradeClass = {
      'A': 'grade-a', 'B': 'grade-b', 'C': 'grade-c',
      'D': 'grade-c', 'F': 'grade-f'
    }[item.grade] || 'grade-c';

    return `
      <div class="ticker-item">
        <span class="ticker-domain">${item.domain}</span>
        <span class="ticker-score ${gradeClass}">${item.score}/100 ${item.grade}</span>
      </div>
      <span class="ticker-sep" aria-hidden="true">·</span>
    `;
  }).join('');

  track.innerHTML = html;
}

/* ── HERO SCORE BARS ────────────────────────────────────────── */
function initScoreBars() {
  const bars = document.querySelectorAll('.score-bar-fill[data-width]');
  if (!bars.length) return;

  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        const bar = entry.target;
        setTimeout(() => {
          bar.style.width = bar.getAttribute('data-width');
        }, 300);
        observer.unobserve(bar);
      }
    });
  }, { threshold: 0.3 });

  bars.forEach(bar => observer.observe(bar));
}

/* ── MOCK REPORT BARS ───────────────────────────────────────── */
function initMockReportBars() {
  const fills = document.querySelectorAll('.mock-cat-fill[data-w]');
  if (!fills.length) return;

  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        const el = entry.target;
        setTimeout(() => { el.style.width = el.getAttribute('data-w'); }, 200);
        observer.unobserve(el);
      }
    });
  }, { threshold: 0.2 });

  fills.forEach(el => observer.observe(el));
}

/* ── URL PARAMS (IgoeScan integration) ─────────────────────── */
function initURLParams() {
  const params  = new URLSearchParams(window.location.search);
  const domain  = params.get('domain');
  const score   = params.get('score');
  const grade   = params.get('grade');

  if (!domain && !score) return;

  const banner    = document.getElementById('scan-param-banner');
  const scoreEl   = document.getElementById('scan-param-score');
  const closeBtn  = document.getElementById('scan-param-close');
  const websiteInput = document.getElementById('f-website');

  if (banner && scoreEl) {
    let msg = '';
    if (domain && score && grade) {
      msg = `<strong>${domain}</strong> scored <strong>${score}/100 (Grade ${grade})</strong> on IgoeScan — CHC can fix all ${score < 50 ? 'critical' : ''} issues.`;
      scoreEl.innerHTML = msg;
    } else if (score && grade) {
      msg = `Your IgoeScan score: <strong>${score}/100 (Grade ${grade})</strong> — Here's exactly how CHC fixes every failure.`;
      scoreEl.innerHTML = msg;
    } else if (domain) {
      msg = `We found your scan results for <strong>${domain}</strong> — Enroll below to get everything fixed.`;
      scoreEl.innerHTML = msg;
    }
    banner.classList.add('visible');

    // Pre-fill website input
    if (domain && websiteInput) {
      websiteInput.value = domain.startsWith('http') ? domain : `https://${domain}`;
    }

    // Auto-scroll to hero after short delay
    setTimeout(() => {
      document.getElementById('hero-section')?.scrollIntoView({ behavior: 'smooth' });
    }, 600);
  }

  if (closeBtn) {
    closeBtn.addEventListener('click', () => {
      banner?.classList.remove('visible');
    });
  }
}

/* ── SCAN → ENROLL BRIDGE ───────────────────────────────────── */
// Called by the "Fix My Score — Enroll in CHC" button in scan results
window.chcEnrollFromScan = function() {
  // Grab domain and score from the rendered result DOM
  const domainEl = document.getElementById('result-domain');
  const scoreEl  = document.getElementById('overall-score-num');
  const gradeEl  = document.getElementById('overall-grade-letter');

  const domain = domainEl ? domainEl.textContent.trim() : '';
  const score  = scoreEl  ? scoreEl.textContent.replace('/100','').trim() : '';
  const grade  = gradeEl  ? gradeEl.textContent.trim() : '';

  // Pre-fill the website field in the enrollment form
  const websiteInput = document.getElementById('f-website');
  if (websiteInput && domain) {
    websiteInput.value = domain.startsWith('http') ? domain : 'https://' + domain;
  }

  // Show/update the scan param banner with their actual score
  const banner   = document.getElementById('scan-param-banner');
  const scoreSpan = document.getElementById('scan-param-score');
  if (banner && scoreSpan && score) {
    scoreSpan.innerHTML = `<strong>${domain}</strong> scored <strong>${score}/100 (Grade ${grade})</strong> — CHC fixes every issue.`;
    banner.classList.add('visible');
  }

  // Smooth scroll to enrollment
  const enrollSection = document.getElementById('enrollment-section');
  if (enrollSection) {
    const headerH = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--header-h')) || 72;
    const top = enrollSection.getBoundingClientRect().top + window.scrollY - headerH - 8;
    window.scrollTo({ top, behavior: 'smooth' });
  }
};

/* ── SMOOTH SCROLL ──────────────────────────────────────────── */
function initSmoothScroll() {
  document.querySelectorAll('a[href^="#"]').forEach(anchor => {
    anchor.addEventListener('click', (e) => {
      const href = anchor.getAttribute('href');
      if (href === '#') return;
      const target = document.querySelector(href);
      if (!target) return;
      e.preventDefault();
      const headerH = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--header-h')) || 72;
      const top = target.getBoundingClientRect().top + window.scrollY - headerH - 8;
      window.scrollTo({ top, behavior: 'smooth' });
    });
  });
}

/* ── MULTI-STEP FORM ────────────────────────────────────────── */
let currentStep = 1;
const TOTAL_STEPS = 4;

// Validation rules per step
const STEP_FIELDS = {
  1: [
    { id: 'f-first-name',    err: 'err-first-name',    validate: v => v.trim().length >= 2 },
    { id: 'f-last-name',     err: 'err-last-name',     validate: v => v.trim().length >= 2 },
    { id: 'f-practice-name', err: 'err-practice-name', validate: v => v.trim().length >= 2 },
    { id: 'f-email',         err: 'err-email',         validate: v => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) },
    { id: 'f-phone',         err: 'err-phone',         validate: v => v.replace(/\D/g, '').length >= 10 },
    { id: 'f-specialty',     err: 'err-specialty',     validate: v => v !== '' },
    { id: 'f-location',      err: 'err-location',      validate: v => v.trim().length >= 2 },
    { id: 'f-goals',         err: 'err-goals',         validate: v => v.trim().length >= 10 },
  ],
  2: [
    { id: 'chk-read',        err: null,                validate: (v, el) => el.checked, type: 'checkbox' },
    { id: 'chk-authorize',   err: null,                validate: (v, el) => el.checked, type: 'checkbox' },
    { id: 'chk-agree',       err: null,                validate: (v, el) => el.checked, type: 'checkbox' },
    { id: 'f-signature',     err: 'err-signature',     validate: v => v.trim().length >= 3 },
  ],
};

window.nextStep = function(from) {
  if (!validateStep(from)) return;

  // Submit form data on step 2 → 3
  if (from === 2) {
    submitFormData();
  }

  goToStep(from + 1);
};

window.prevStep = function(from) {
  goToStep(from - 1);
};

function goToStep(step) {
  if (step < 1 || step > TOTAL_STEPS) return;

  // Hide current, show new
  document.querySelectorAll('.form-step').forEach(el => el.classList.remove('active'));
  const newStep = document.getElementById(`form-step-${step}`);
  if (newStep) {
    newStep.classList.add('active');
    // Scroll form into view
    setTimeout(() => {
      document.getElementById('enrollment-form-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 100);
  }

  // Update progress indicators
  for (let i = 1; i <= TOTAL_STEPS; i++) {
    const ind = document.getElementById(`step-ind-${i}`);
    if (!ind) continue;
    ind.classList.remove('active', 'completed');
    if (i < step)       ind.classList.add('completed');
    else if (i === step) ind.classList.add('active');

    // Update circle content
    const circle = ind.querySelector('.step-circle');
    if (circle) {
      circle.textContent = i < step ? '✓' : i.toString();
    }

    // Update connectors
    const conn = document.getElementById(`conn-${i}`);
    if (conn) {
      conn.classList.toggle('completed', i < step);
    }
  }

  // Confirmation step: populate data
  if (step === 4) populateConfirmation();

  currentStep = step;
}

function validateStep(step) {
  const fields = STEP_FIELDS[step];
  if (!fields) return true;

  let valid = true;
  fields.forEach(field => {
    const el = document.getElementById(field.id);
    if (!el) return;

    const isValid = field.validate(el.value, el);

    if (field.type === 'checkbox') {
      // Visual feedback for checkboxes
      if (!isValid) {
        el.parentElement.style.outline = '2px solid #f87171';
        el.parentElement.style.borderRadius = '4px';
        valid = false;
      } else {
        el.parentElement.style.outline = '';
      }
    } else {
      el.classList.toggle('error', !isValid);
      if (field.err) {
        const errEl = document.getElementById(field.err);
        if (errEl) errEl.classList.toggle('visible', !isValid);
      }
      if (!isValid) valid = false;
    }

    // Live validation on input
    el.addEventListener('input', () => {
      const nowValid = field.validate(el.value, el);
      if (field.type !== 'checkbox') {
        el.classList.toggle('error', !nowValid);
        if (field.err) {
          const errEl = document.getElementById(field.err);
          if (errEl) errEl.classList.toggle('visible', !nowValid);
        }
      }
    }, { once: false });
  });

  if (!valid) {
    // Scroll to first error
    const firstErr = document.querySelector('.form-input.error, .form-select.error, .form-textarea.error');
    if (firstErr) {
      firstErr.scrollIntoView({ behavior: 'smooth', block: 'center' });
      firstErr.focus();
    }
  }

  return valid;
}

function populateConfirmation() {
  const firstName    = document.getElementById('f-first-name')?.value || '';
  const lastName     = document.getElementById('f-last-name')?.value  || '';
  const practiceName = document.getElementById('f-practice-name')?.value || '';

  const confName    = document.getElementById('conf-name');
  const confPractice = document.getElementById('conf-practice');
  const confDate    = document.getElementById('conf-date');

  if (confName)     confName.textContent = `${firstName} ${lastName}`.trim() || 'Doctor';
  if (confPractice) confPractice.textContent = practiceName || '—';
  if (confDate)     confDate.textContent = new Date().toLocaleDateString('en-US', {
    weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
  });
}

/* ── FORM SUBMISSION ────────────────────────────────────────── */
async function submitFormData() {
  const data = {
    first_name:    document.getElementById('f-first-name')?.value || '',
    last_name:     document.getElementById('f-last-name')?.value  || '',
    practice_name: document.getElementById('f-practice-name')?.value || '',
    email:         document.getElementById('f-email')?.value || '',
    phone:         document.getElementById('f-phone')?.value || '',
    specialty:     document.getElementById('f-specialty')?.value || '',
    website:       document.getElementById('f-website')?.value || '',
    location:      document.getElementById('f-location')?.value || '',
    goals:         document.getElementById('f-goals')?.value || '',
    signature:     document.getElementById('f-signature')?.value || '',
    enrolled_at:   new Date().toISOString(),
    source:        window.location.href,
  };

  // ╔═══ SEND VIA FORMSPREE ═════════════════════════════════════
  // Uncomment and configure to enable:
  /*
  try {
    const res = await fetch(FORMSPREE_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify({
        ...data,
        _subject: `New CHC Enrollment: ${data.practice_name}`,
        _replyto: data.email,
      })
    });
    if (!res.ok) console.error('Formspree error:', await res.text());
  } catch (err) {
    console.error('Submission error:', err);
  }
  */
  // ═══════════════════════════════════════════════════════════╝

  // ╔═══ SEND VIA EMAILJS ══════════════════════════════════════
  // Uncomment and configure to enable:
  /*
  try {
    // Make sure to load EmailJS SDK in <head>:
    // <script src="https://cdn.jsdelivr.net/npm/@emailjs/browser@4/dist/email.min.js"></script>
    // <script>emailjs.init(EMAILJS_CONFIG.publicKey);</script>
    
    await emailjs.send(EMAILJS_CONFIG.serviceId, EMAILJS_CONFIG.templateId, {
      to_email:      'jeff.igoe@chealthconnections.com',
      from_name:     `${data.first_name} ${data.last_name}`,
      from_email:    data.email,
      practice_name: data.practice_name,
      specialty:     data.specialty,
      phone:         data.phone,
      location:      data.location,
      website:       data.website,
      goals:         data.goals,
      signature:     data.signature,
      enrolled_at:   data.enrolled_at,
    });
  } catch (err) {
    console.error('EmailJS error:', err);
  }
  */
  // ═══════════════════════════════════════════════════════════╝

  console.log('[CHC] Enrollment data:', data);
}

/* ── STRIPE CLICK HANDLER ───────────────────────────────────── */
window.handleStripeClick = function(e) {

  const btn   = e.currentTarget;
  const href  = btn.getAttribute('href');

  // ── PLACEHOLDER: not yet configured ────────────────────────
  if (!href || href.includes('YOUR_STRIPE_PAYMENT_LINK')) {
    e.preventDefault();
    // Show a friendly in-page message instead of a jarring alert
    const note = document.getElementById('stripe-not-ready-msg');
    if (note) {
      note.style.display = 'flex';
      note.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    return;
  }

  // ── LIVE STRIPE LINK: prefill client name + email ──────────
  // Stripe Payment Links support ?prefilled_email= and &client_reference_id=
  try {
    const email    = (document.getElementById('f-email')?.value    || '').trim();
    const firstName = (document.getElementById('f-first-name')?.value || '').trim();
    const lastName  = (document.getElementById('f-last-name')?.value  || '').trim();
    const practice  = (document.getElementById('f-practice-name')?.value || '').trim();

    const url = new URL(href);
    if (email)    url.searchParams.set('prefilled_email', email);
    if (practice) url.searchParams.set('client_reference_id', encodeURIComponent(practice));
    // Pass name via metadata-friendly param (shown in Stripe dashboard)
    if (firstName || lastName) {
      url.searchParams.set('prefilled_promo_code', ''); // keep slot clean
    }
    btn.setAttribute('href', url.toString());
  } catch(err) {
    // If URL parsing fails just let Stripe open normally
  }

  // Advance to confirmation after short delay (Stripe opens in new tab)
  setTimeout(() => goToStep(4), 1800);
};

/* ── STRIPE SUCCESS RETURN ──────────────────────────────────── */
// In Stripe Dashboard → Payment Links → your link → After payment:
//   Set "Confirmation page" to: Redirect to your website
//   Success URL: https://chealthconnections.com/?payment=success#enrollment-section
// This function detects that redirect and jumps to Step 4 automatically.
function checkStripeReturn() {
  const params = new URLSearchParams(window.location.search);
  if (params.get('step') === '4' || params.get('payment') === 'success') {
    setTimeout(() => {
      document.getElementById('enrollment-section')?.scrollIntoView({ behavior: 'smooth' });
      goToStep(4);
    }, 800);
  }
}

/* ── PORTFOLIO IMAGES — Fallback ───────────────────────────── */
function initPortfolioImages() {
  // Handle live screenshot loading via thum.io
  document.querySelectorAll('.portfolio-card-img').forEach(img => {

    // On successful load: stop shimmer, fade image in
    img.addEventListener('load', () => {
      img.classList.add('loaded');
      const wrap = img.parentElement;
      if (wrap) wrap.style.setProperty('--shimmer', 'none');
    });

    // On error (thum.io also failed): show branded placeholder
    img.addEventListener('error', () => {
      const wrap = img.parentElement;
      const card = wrap?.closest('.portfolio-card');
      const name = card?.querySelector('.portfolio-card-name')?.textContent || 'Site';
      const tag  = card?.querySelector('.portfolio-tag')?.textContent || '';
      const domain = card?.querySelector('.portfolio-card-domain')?.textContent || '';

      wrap.style.background = 'linear-gradient(135deg, #0c1e38 0%, #1a2b4a 100%)';
      img.style.display = 'none';

      const placeholder = document.createElement('div');
      placeholder.style.cssText = `
        position: absolute; inset: 0;
        display: flex; flex-direction: column;
        align-items: center; justify-content: center;
        gap: 10px; padding: 24px; text-align: center;
      `;
      placeholder.innerHTML = `
        <div style="width:48px;height:48px;border-radius:12px;background:rgba(14,79,151,0.3);display:flex;align-items:center;justify-content:center;margin-bottom:4px">
          <i class="fas fa-globe" style="color:#4d9fff;font-size:1.4rem"></i>
        </div>
        <div style="font-size:0.875rem;font-weight:700;color:rgba(255,255,255,0.85);line-height:1.3">${name}</div>
        <div style="font-size:0.7rem;color:rgba(255,255,255,0.4);letter-spacing:0.06em">${domain}</div>
        <div style="font-size:0.65rem;font-weight:600;letter-spacing:0.1em;text-transform:uppercase;color:rgba(159,201,14,0.7);margin-top:2px">${tag}</div>
      `;
      wrap.appendChild(placeholder);
    });

    // If image was already cached (complete before listener), fire load manually
    if (img.complete && img.naturalWidth > 0) {
      img.classList.add('loaded');
    }
  });
}

/* ── STICKY MOBILE CTA BAR ───────────────────────────────────── */
(function() {
  var bar = document.getElementById('mobile-cta-bar');
  if (!bar) return;
  var heroSection = document.getElementById('hero-section');
  var enrollSection = document.getElementById('enrollment-section');
  var shown = false;

  function updateBar() {
    if (window.innerWidth > 768) { bar.classList.remove('mobile-cta-visible'); return; }
    var scrollY = window.scrollY || window.pageYOffset;
    var heroBottom = heroSection ? heroSection.offsetTop + heroSection.offsetHeight : 400;
    // Hide when user reaches enrollment form
    var enrollTop = enrollSection ? enrollSection.offsetTop - 80 : Infinity;
    if (scrollY > heroBottom && scrollY < enrollTop) {
      bar.classList.add('mobile-cta-visible');
      bar.setAttribute('aria-hidden', 'false');
      shown = true;
    } else {
      bar.classList.remove('mobile-cta-visible');
      bar.setAttribute('aria-hidden', 'true');
    }
  }

  window.addEventListener('scroll', updateBar, { passive: true });
  window.addEventListener('resize', updateBar, { passive: true });
})();

/* ── SAMPLE REPORT SHARE ─────────────────────────────────────── */
function chcShareSample() {
  const url  = window.location.origin + window.location.pathname + '#score-bridge';
  const text = 'See a sample IgoeScan AI Readiness Report — find out if your medical practice is invisible to AI search.';
  if (navigator.share) {
    navigator.share({ title: 'IgoeScan Sample Report', text: text, url: url }).catch(function(){});
  } else {
    // Fallback: copy link to clipboard
    navigator.clipboard.writeText(url).then(function() {
      const btn = document.querySelector('.sample-action-secondary');
      if (btn) {
        const orig = btn.innerHTML;
        btn.innerHTML = '<i class="fas fa-check"></i> Link Copied!';
        btn.style.borderColor = '#9FC90E';
        btn.style.color = '#9FC90E';
        setTimeout(function() {
          btn.innerHTML = orig;
          btn.style.borderColor = '';
          btn.style.color = '';
        }, 2200);
      }
    }).catch(function(){});
  }
}
window.chcShareSample = chcShareSample;

/* ══════════════════════════════════════════════════════════
   PORTFOLIO LIGHTBOX
══════════════════════════════════════════════════════════ */
(function() {
  // Collect all lightbox-enabled cards in order
  function getLightboxCards() {
    return Array.from(document.querySelectorAll('[data-lightbox]'));
  }

  let currentIndex = 0;

  function renderLightbox(cards, idx) {
    const card  = cards[idx];
    const img   = document.getElementById('pf-lightbox-img');
    const title = document.getElementById('pf-lightbox-title');
    const tag   = document.getElementById('pf-lightbox-tag');
    const ctr   = document.getElementById('pf-lightbox-counter');

    img.src = card.dataset.lightbox;
    img.alt = card.dataset.lightboxTitle || 'Website screenshot';
    title.textContent = card.dataset.lightboxTitle || '';
    tag.textContent   = card.dataset.lightboxTag   || '';
    ctr.textContent   = `${idx + 1} of ${cards.length}`;

    // Scroll image back to top when switching
    const wrap = document.querySelector('.pf-lightbox-img-wrap');
    if (wrap) wrap.scrollTop = 0;
  }

  window.openPortfolioLightbox = function(card) {
    const cards = getLightboxCards();
    currentIndex = cards.indexOf(card);
    if (currentIndex < 0) currentIndex = 0;
    renderLightbox(cards, currentIndex);
    const lb = document.getElementById('portfolio-lightbox');
    lb.hidden = false;
    document.body.style.overflow = 'hidden';
    lb.focus();
  };

  window.closePortfolioLightbox = function() {
    const lb = document.getElementById('portfolio-lightbox');
    lb.hidden = true;
    document.body.style.overflow = '';
  };

  window.shiftPortfolioLightbox = function(dir) {
    const cards = getLightboxCards();
    currentIndex = (currentIndex + dir + cards.length) % cards.length;
    renderLightbox(cards, currentIndex);
  };

  // Keyboard navigation
  document.addEventListener('keydown', function(e) {
    const lb = document.getElementById('portfolio-lightbox');
    if (!lb || lb.hidden) return;
    if (e.key === 'Escape')     window.closePortfolioLightbox();
    if (e.key === 'ArrowRight') window.shiftPortfolioLightbox(1);
    if (e.key === 'ArrowLeft')  window.shiftPortfolioLightbox(-1);
  });

  // Also open lightbox when clicking the card image directly
  document.addEventListener('DOMContentLoaded', function() {
    document.querySelectorAll('[data-lightbox] .portfolio-card-img-wrap').forEach(function(wrap) {
      wrap.style.cursor = 'zoom-in';
      wrap.addEventListener('click', function(e) {
        // Don't fire if button was clicked (button has its own handler)
        if (e.target.closest('.portfolio-overlay-btn')) return;
        window.openPortfolioLightbox(wrap.closest('[data-lightbox]'));
      });
    });
  });
})();

/* ── BLOG POST READER MODAL ───────────────────────────────────── */
(function() {
  var modal = null;

  function getModal() {
    if (!modal) modal = document.getElementById('blog-post-modal');
    return modal;
  }

  window.openBlogPost = function(slug) {
    var m = getModal();
    if (!m) return;

    // Hide all articles, show the right one
    m.querySelectorAll('.blog-modal-article').forEach(function(a) { a.style.display = 'none'; });
    var article = document.getElementById('blog-post-' + slug);
    if (article) article.style.display = 'block';

    // Reset scroll
    var scroll = document.getElementById('blog-modal-scroll');
    if (scroll) scroll.scrollTop = 0;

    // Show modal
    m.style.display = 'flex';
    document.body.style.overflow = 'hidden';
  };

  window.closeBlogPost = function() {
    var m = getModal();
    if (m) m.style.display = 'none';
    document.body.style.overflow = '';
  };

  // Keyboard close
  document.addEventListener('keydown', function(e) {
    if (e.key === 'Escape') window.closeBlogPost();
  });

  // Also allow Enter key on blog cards
  document.addEventListener('DOMContentLoaded', function() {
    document.querySelectorAll('.blog-card[onclick]').forEach(function(card) {
      card.addEventListener('keydown', function(e) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          card.click();
        }
      });
    });
  });
})();

/* ── CONTACT FORM (fallback — replace with GHL embed) ────────── */
async function chcContactSubmit(e) {
  e.preventDefault();
  const form    = document.getElementById('contact-form-fallback');
  const success = document.getElementById('cf-success');
  const btn     = form.querySelector('.cf-submit');

  // Collect field values
  const name     = (document.getElementById('cf-name')?.value     || '').trim();
  const email    = (document.getElementById('cf-email')?.value    || '').trim();
  const phone    = (document.getElementById('cf-phone')?.value    || '').trim();
  const practice = (document.getElementById('cf-practice')?.value || '').trim();
  const message  = (document.getElementById('cf-message')?.value  || '').trim();

  if (!name || !email || !message) {
    alert('Please fill in your name, email, and message.');
    return;
  }

  btn.disabled = true;
  btn.innerHTML = '<i class="fas fa-spinner fa-spin" style="margin-right:8px"></i>Sending…';

  // Grab last scan score if available (from scanner.js global)
  let scanScore = '';
  try {
    if (window._lastScan && window._lastScan.domain) {
      scanScore = window._lastScan.domain + ' — scanned this session';
    }
  } catch(_) {}

  try {
    const res = await fetch('tables/contacts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name,
        email,
        phone,
        practice,
        message,
        source:          'contact-form',
        igoe_scan_score: scanScore,
        status:          'new',
        notes:           ''
      })
    });

    if (!res.ok) throw new Error('API error ' + res.status);

    // Success
    form.style.display = 'none';
    success.style.display = 'block';

  } catch (err) {
    console.error('Contact form error:', err);
    btn.disabled = false;
    btn.innerHTML = '<i class="fas fa-paper-plane" style="margin-right:8px"></i>Send Message';
    alert('Sorry, something went wrong. Please email jeff.igoe@chealthconnections.com directly.');
  }
}
window.chcContactSubmit = chcContactSubmit;

/* ── FOOTER YEAR ────────────────────────────────────────────── */
function setFooterYear() {
  const el = document.getElementById('footer-year');
  if (el) el.textContent = new Date().getFullYear();
}

/* ── SAMPLE REPORT TOGGLE ────────────────────────────────────── */
function toggleSampleReport() {
  const panel   = document.getElementById('sample-report-panel');
  const btn     = document.getElementById('sample-report-btn');
  const btnText = document.getElementById('sample-btn-text');
  const chevron = document.getElementById('sample-btn-chevron');
  if (!panel) return;

  const isOpen = panel.classList.contains('sample-open');

  if (isOpen) {
    // Close
    panel.classList.remove('sample-open');
    panel.setAttribute('aria-hidden', 'true');
    btn.setAttribute('aria-expanded', 'false');
    btnText.textContent = 'Preview a Sample Report';
    chevron.style.transform = 'rotate(0deg)';
  } else {
    // Open
    panel.classList.add('sample-open');
    panel.setAttribute('aria-hidden', 'false');
    btn.setAttribute('aria-expanded', 'true');
    btnText.textContent = 'Hide Sample Report';
    chevron.style.transform = 'rotate(180deg)';
    // Smooth scroll to panel after brief delay
    setTimeout(() => {
      panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 80);
  }
}

/* ── INIT ───────────────────────────────────────────────────── */
// Also check for Stripe success return
document.addEventListener('DOMContentLoaded', checkStripeReturn);

// Phone formatting helper
document.addEventListener('DOMContentLoaded', () => {
  const phoneInput = document.getElementById('f-phone');
  if (!phoneInput) return;
  phoneInput.addEventListener('input', () => {
    let val = phoneInput.value.replace(/\D/g, '').substring(0, 10);
    if (val.length >= 6) {
      val = `(${val.substring(0,3)}) ${val.substring(3,6)}-${val.substring(6)}`;
    } else if (val.length >= 3) {
      val = `(${val.substring(0,3)}) ${val.substring(3)}`;
    }
    phoneInput.value = val;
  });
});
