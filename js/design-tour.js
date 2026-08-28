/* ============================================================
   CHC DESIGN TOUR — Annotated full-page site walkthrough
   ============================================================ */
'use strict';

const CHC_TOUR_SITES = [
  {
    id: 'sc-wound',
    title: 'Carolina Wound Care',
    specialty: 'Advanced Wound Care',
    image: 'images/sc-wound-hires.jpg',
    score: '89/100',
    grade: 'A',
    // Annotations: { top: % from top of image, label, description, side: 'left'|'right' }
    annotations: [
      {
        top: 3,
        side: 'right',
        icon: 'fa-code',
        color: '#3b82f6',
        label: 'Schema Markup',
        desc: 'MedicalBusiness + Physician JSON-LD schema embedded in the <head> — tells Google and AI engines exactly who you are, what you treat, and where you\'re located.'
      },
      {
        top: 12,
        side: 'left',
        icon: 'fa-star',
        color: '#9FC90E',
        label: 'Hero: E-E-A-T Signals',
        desc: 'Experience, Expertise, Authoritativeness, Trust built into the headline copy. "Advanced Wound Care That Comes to You" positions Jeff\'s client as the expert authority — exactly what AI engines look for.'
      },
      {
        top: 22,
        side: 'right',
        icon: 'fa-phone',
        color: '#10b981',
        label: 'Click-to-Call + Booking CTAs',
        desc: 'Prominent "Schedule Consultation" and direct phone number above the fold. AI-referred patients expect instant access — no hunting for contact info.'
      },
      {
        top: 32,
        side: 'left',
        icon: 'fa-shield-check',
        color: '#f59e0b',
        label: 'Trust Badges (Insurance & Accreditation)',
        desc: '"Medicare Accepted · Most PPO Plans Accepted · We Come to You" — these are E-E-A-T trust signals that AI engines parse. They answer the patient\'s #1 concern before they even ask.'
      },
      {
        top: 44,
        side: 'right',
        icon: 'fa-chart-bar',
        color: '#8b5cf6',
        label: 'Social Proof Metrics',
        desc: '"462+ Patients Treated · 11 SC Counties Served · 5-Star Rated" — quantifiable proof of authority. AI engines weight pages with real numbers far above vague claims.'
      },
      {
        top: 57,
        side: 'left',
        icon: 'fa-search',
        color: '#ef4444',
        label: 'GEO-Optimized Section Headers',
        desc: '"Specialized Care That Comes to You" is written to match exactly how patients phrase questions to ChatGPT. This section gets cited in AI answers for wound care queries in South Carolina.'
      },
      {
        top: 70,
        side: 'right',
        icon: 'fa-robot',
        color: '#3b82f6',
        label: 'AI Crawler Access',
        desc: 'robots.txt and sitemap configured to welcome GPTBot, ClaudeBot, PerplexityBot, and Google-Extended — the bots that train AI answer engines. Most sites block them by accident.'
      },
      {
        top: 82,
        side: 'left',
        icon: 'fa-pen-nib',
        color: '#10b981',
        label: 'Monthly AI-Optimized Blog Content',
        desc: '2 practice-approved posts/month targeting long-tail AI queries like "mobile wound care near me" and "does Medicare cover wound care at home." This is what earns ChatGPT citations.'
      },
      {
        top: 93,
        side: 'right',
        icon: 'fa-map-marker-alt',
        color: '#f59e0b',
        label: 'Local GEO Targeting',
        desc: 'Every service area (Aiken, Charleston, All of South Carolina) is schema-marked and content-mapped. When someone asks Perplexity "wound care in Aiken SC" — this site shows up.'
      }
    ]
  }
];

/* ── TOUR STATE ──────────────────────────────────────────── */
let tourSite = null;
let tourStep = 0;

/* ── OPEN / CLOSE ────────────────────────────────────────── */
window.openDesignTour = function(siteId) {
  tourSite = CHC_TOUR_SITES.find(s => s.id === siteId) || CHC_TOUR_SITES[0];
  tourStep = 0;
  buildTourModal();
  const modal = document.getElementById('design-tour-modal');
  modal.hidden = false;
  document.body.style.overflow = 'hidden';
  renderTourStep();
};

window.closeDesignTour = function() {
  const modal = document.getElementById('design-tour-modal');
  if (modal) modal.hidden = true;
  document.body.style.overflow = '';
  clearPulse();
};

window.tourNext = function() {
  if (!tourSite) return;
  tourStep = Math.min(tourStep + 1, tourSite.annotations.length - 1);
  renderTourStep();
};

window.tourPrev = function() {
  if (!tourSite) return;
  tourStep = Math.max(tourStep - 1, 0);
  renderTourStep();
};

window.tourJump = function(idx) {
  tourStep = idx;
  renderTourStep();
};

/* ── BUILD MODAL DOM (once) ─────────────────────────────── */
function buildTourModal() {
  if (document.getElementById('design-tour-modal')) return; // already built

  const modal = document.createElement('div');
  modal.id = 'design-tour-modal';
  modal.className = 'dt-modal';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-label', 'Design Tour');
  modal.hidden = true;

  modal.innerHTML = `
    <div class="dt-backdrop" onclick="closeDesignTour()"></div>
    <div class="dt-panel">

      <!-- Header -->
      <div class="dt-header">
        <div class="dt-header-meta">
          <span class="dt-header-badge">Design Tour</span>
          <span class="dt-header-title" id="dt-site-title"></span>
          <span class="dt-header-score" id="dt-site-score"></span>
        </div>
        <button class="dt-close" onclick="closeDesignTour()" aria-label="Close tour">
          <i class="fas fa-times"></i>
        </button>
      </div>

      <!-- Body: image + annotation card -->
      <div class="dt-body">

        <!-- Left: scrollable annotated image -->
        <div class="dt-img-col" id="dt-img-col">
          <div class="dt-img-wrap" id="dt-img-wrap">
            <img id="dt-img" src="" alt="Full website screenshot" class="dt-img" draggable="false" />
            <!-- Annotation pins injected here by JS -->
            <div id="dt-pins"></div>
            <!-- CHC watermark -->
            <div class="dt-watermark">CHC · chealthconnections.com</div>
          </div>
        </div>

        <!-- Right: annotation details panel -->
        <div class="dt-annotation-col">
          <div class="dt-annotation-card" id="dt-annotation-card">
            <div class="dt-ann-icon-wrap" id="dt-ann-icon-wrap">
              <i id="dt-ann-icon" class="fas"></i>
            </div>
            <div class="dt-ann-step" id="dt-ann-step"></div>
            <div class="dt-ann-label" id="dt-ann-label"></div>
            <div class="dt-ann-desc" id="dt-ann-desc"></div>

            <!-- Progress dots -->
            <div class="dt-dots" id="dt-dots"></div>

            <!-- Nav -->
            <div class="dt-nav">
              <button class="dt-nav-btn dt-nav-prev" onclick="tourPrev()" id="dt-btn-prev">
                <i class="fas fa-arrow-left"></i> Previous
              </button>
              <button class="dt-nav-btn dt-nav-next" onclick="tourNext()" id="dt-btn-next">
                Next <i class="fas fa-arrow-right"></i>
              </button>
            </div>

            <!-- CTA at bottom -->
            <div class="dt-ann-cta" id="dt-ann-cta" style="display:none">
              <p class="dt-cta-msg">Want all 9 of these optimizations working for your practice?</p>
              <a href="#enrollment-section" class="dt-cta-btn" onclick="closeDesignTour()">
                Get My AI-Optimized Site <i class="fas fa-arrow-right"></i>
              </a>
            </div>
          </div>
        </div>

      </div><!-- /dt-body -->

      <!-- Footer progress bar -->
      <div class="dt-footer">
        <div class="dt-progress-track">
          <div class="dt-progress-fill" id="dt-progress-fill"></div>
        </div>
        <span class="dt-footer-counter" id="dt-footer-counter"></span>
      </div>

    </div><!-- /dt-panel -->
  `;

  document.body.appendChild(modal);

  // Keyboard nav
  document.addEventListener('keydown', function(e) {
    const m = document.getElementById('design-tour-modal');
    if (!m || m.hidden) return;
    if (e.key === 'Escape')     closeDesignTour();
    if (e.key === 'ArrowRight') tourNext();
    if (e.key === 'ArrowLeft')  tourPrev();
  });
}

/* ── RENDER STEP ─────────────────────────────────────────── */
function renderTourStep() {
  if (!tourSite) return;
  const ann  = tourSite.annotations[tourStep];
  const total = tourSite.annotations.length;
  const isLast = tourStep === total - 1;

  // Header
  document.getElementById('dt-site-title').textContent = tourSite.title;
  document.getElementById('dt-site-score').textContent = `IgoeScan ${tourSite.score}`;

  // Image
  const img = document.getElementById('dt-img');
  if (!img.src || !img.src.includes(tourSite.image)) {
    img.src = tourSite.image;
    img.alt = tourSite.title + ' full-page screenshot';
  }

  // Annotation card
  const iconEl = document.getElementById('dt-ann-icon');
  iconEl.className = 'fas ' + ann.icon;
  iconEl.parentElement.style.background = ann.color + '22';
  iconEl.parentElement.style.borderColor = ann.color + '55';
  iconEl.style.color = ann.color;

  document.getElementById('dt-ann-step').textContent  = `Step ${tourStep + 1} of ${total}`;
  document.getElementById('dt-ann-label').textContent = ann.label;
  document.getElementById('dt-ann-desc').textContent  = ann.desc;

  // Dots
  const dotsEl = document.getElementById('dt-dots');
  dotsEl.innerHTML = tourSite.annotations.map((a, i) =>
    `<button class="dt-dot${i === tourStep ? ' active' : ''}"
      style="${i === tourStep ? 'background:' + ann.color : ''}"
      onclick="tourJump(${i})"
      aria-label="Go to step ${i+1}"></button>`
  ).join('');

  // Nav buttons
  document.getElementById('dt-btn-prev').disabled = tourStep === 0;
  const nextBtn = document.getElementById('dt-btn-next');
  if (isLast) {
    nextBtn.innerHTML = 'Start Over <i class="fas fa-redo"></i>';
    nextBtn.onclick = function() { tourStep = 0; renderTourStep(); };
  } else {
    nextBtn.innerHTML = 'Next <i class="fas fa-arrow-right"></i>';
    nextBtn.onclick = tourNext;
  }
  nextBtn.style.background = ann.color;

  // CTA on last step
  document.getElementById('dt-ann-cta').style.display = isLast ? 'block' : 'none';

  // Progress bar
  const pct = ((tourStep + 1) / total) * 100;
  const fill = document.getElementById('dt-progress-fill');
  fill.style.width = pct + '%';
  fill.style.background = ann.color;
  document.getElementById('dt-footer-counter').textContent = `${tourStep + 1} / ${total} checkpoints`;

  // Pins
  renderPins();

  // Scroll image to show active annotation
  scrollImageToAnnotation(ann);
}

/* ── PINS ────────────────────────────────────────────────── */
function clearPulse() {
  document.querySelectorAll('.dt-pin').forEach(p => p.classList.remove('active'));
}

function renderPins() {
  const pinsEl = document.getElementById('dt-pins');
  if (!pinsEl) return;
  pinsEl.innerHTML = '';

  tourSite.annotations.forEach((ann, i) => {
    const pin = document.createElement('button');
    pin.className = 'dt-pin' + (i === tourStep ? ' active' : '');
    pin.style.top       = ann.top + '%';
    pin.style.left      = ann.side === 'left' ? '4%' : 'auto';
    pin.style.right     = ann.side === 'right' ? '4%' : 'auto';
    pin.style.setProperty('--pin-color', ann.color);
    pin.setAttribute('aria-label', ann.label);
    pin.setAttribute('title', ann.label);
    pin.innerHTML = `<i class="fas ${ann.icon}"></i>`;
    pin.onclick = () => { tourStep = i; renderTourStep(); };
    pinsEl.appendChild(pin);
  });
}

/* ── SCROLL IMAGE TO ANNOTATION ─────────────────────────── */
function scrollImageToAnnotation(ann) {
  const col = document.getElementById('dt-img-col');
  if (!col) return;
  const img = document.getElementById('dt-img');
  if (!img.complete || img.naturalHeight === 0) {
    img.onload = () => scrollImageToAnnotation(ann);
    return;
  }
  const imgHeight    = img.offsetHeight;
  const colHeight    = col.offsetHeight;
  const targetPx     = (ann.top / 100) * imgHeight;
  const scrollTarget = targetPx - colHeight * 0.35;
  col.scrollTo({ top: Math.max(0, scrollTarget), behavior: 'smooth' });
}
