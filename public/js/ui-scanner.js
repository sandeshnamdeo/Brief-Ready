// public/js/ui-scanner.js -- Centered Live Verification Scanner during Analyze
import { escapeHtml } from './utils.js';

const SCAN_STEPS = [
  { title: 'Securing Request & Consent', detail: 'Validating payload and private workspace scope' },
  { title: 'Extracting Structured Specs', detail: 'Parsing deliverables, budget, timeline & category fields' },
  { title: 'Verifying Verbatim Quotes', detail: 'Matching every confirmed claim word-for-word against client text' },
  { title: 'Hybrid Contradiction Check', detail: 'Running numeric + semantic conflict detection (Statement A vs B)' },
  { title: 'Deterministic Risk Scoring', detail: 'Computing explainable 0-100 risk math & saving to MongoDB' }
];

const STEP_DELAYS_MS = [0, 850, 2000, 3300, 4700];
const STEP_PROGRESS_PCT = [16, 36, 56, 76, 90];

const CHECK_SVG = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>';

export function openAnalyzeScanner({ title = '', category = 'Project Brief', message = '' } = {}) {
  let root = document.getElementById('analyze-scan-root');
  if (!root) {
    root = document.createElement('div');
    root.id = 'analyze-scan-root';
    document.body.appendChild(root);
  }

  const trimmed = String(message || '').trim();
  const previewText = trimmed.length > 260 ? trimmed.slice(0, 260) + '...' : trimmed;
  const displayTitle = String(title || '').trim() || 'Client Request Analysis';

  root.innerHTML = `
    <div class="scan-overlay" role="dialog" aria-modal="true" aria-labelledby="scan-overlay-title" aria-live="polite">
      <div class="scan-card">
        <div class="scan-header">
          <div class="scan-live-pill" id="scan-live-pill">
            <span class="scan-live-dot" aria-hidden="true"></span>
            <span id="scan-live-label">Live AI Verification</span>
          </div>
          <span class="scan-timer mono" id="scan-timer">0.0s</span>
        </div>

        <h2 class="scan-title" id="scan-overlay-title">${escapeHtml(displayTitle)}</h2>
        <div class="scan-sub">
          <span class="badge badge-info">${escapeHtml(category)}</span>
          <span class="muted-note" style="font-size:12.5px">Quote-verified pipeline running server-side</span>
        </div>

        <div class="scan-viewport" aria-hidden="true">
          <div class="scan-beam" id="scan-beam"></div>
          <p class="scan-excerpt mono">${escapeHtml(previewText)}</p>
        </div>

        <div class="scan-progress-track" role="progressbar" id="scan-progressbar" aria-label="Analysis progress" aria-valuenow="16" aria-valuemin="0" aria-valuemax="100">
          <div class="scan-progress-fill" id="scan-progress-fill" style="width:16%"></div>
        </div>

        <ol class="scan-steps" id="scan-steps-list">
          ${SCAN_STEPS.map(
            (s, i) => `
              <li class="scan-step ${i === 0 ? 'is-active' : ''}" data-scan-step="${i}">
                <span class="scan-step-icon" aria-hidden="true">
                  ${i === 0 ? '<span class="scan-spinner"></span>' : '<span class="scan-dot"></span>'}
                </span>
                <div class="scan-step-copy">
                  <strong>${escapeHtml(s.title)}</strong>
                  <span>${escapeHtml(s.detail)}</span>
                </div>
              </li>
            `
          ).join('')}
        </ol>

        <div id="scan-coldstart-slot" class="hide"></div>
      </div>
    </div>
  `;

  const prevOverflow = document.body.style.overflow;
  document.body.style.overflow = 'hidden';

  const startedAt = performance.now();
  const timers = [];
  let closed = false;

  const timerEl = root.querySelector('#scan-timer');
  const progressBar = root.querySelector('#scan-progressbar');
  const progressFill = root.querySelector('#scan-progress-fill');
  const stepEls = Array.from(root.querySelectorAll('[data-scan-step]'));

  const tickInterval = setInterval(() => {
    if (closed || !timerEl) return;
    const elapsed = (performance.now() - startedAt) / 1000;
    timerEl.textContent = `${elapsed.toFixed(1)}s`;
  }, 100);

  function activateStep(activeIdx) {
    if (closed) return;
    stepEls.forEach((el, idx) => {
      const icon = el.querySelector('.scan-step-icon');
      el.classList.remove('is-active', 'is-done');
      if (idx < activeIdx) {
        el.classList.add('is-done');
        if (icon) icon.innerHTML = CHECK_SVG;
      } else if (idx === activeIdx) {
        el.classList.add('is-active');
        if (icon) icon.innerHTML = '<span class="scan-spinner"></span>';
      } else if (icon) {
        icon.innerHTML = '<span class="scan-dot"></span>';
      }
    });

    const pct = STEP_PROGRESS_PCT[activeIdx] || 90;
    if (progressFill) progressFill.style.width = `${pct}%`;
    if (progressBar) progressBar.setAttribute('aria-valuenow', String(pct));
  }

  STEP_DELAYS_MS.forEach((delay, idx) => {
    if (idx === 0) return;
    timers.push(setTimeout(() => activateStep(idx), delay));
  });

  function clearAllTimers() {
    clearInterval(tickInterval);
    timers.forEach((t) => clearTimeout(t));
    timers.length = 0;
  }

  function setColdStart() {
    if (closed) return;
    const slot = root.querySelector('#scan-coldstart-slot');
    if (!slot) return;
    slot.classList.remove('hide');
    slot.innerHTML = `
      <div class="inline-alert inline-alert--info" role="status" style="margin-top:14px;font-size:13px">
        Waking up BriefReady server on free hosting \u2014 first load takes ~30\u201350s. Your message is safe and scanning will finish automatically.
      </div>
    `;
  }

  async function complete() {
    if (closed) return;
    clearAllTimers();

    stepEls.forEach((el) => {
      el.classList.remove('is-active');
      el.classList.add('is-done');
      const icon = el.querySelector('.scan-step-icon');
      if (icon) icon.innerHTML = CHECK_SVG;
    });

    const pill = root.querySelector('#scan-live-pill');
    const label = root.querySelector('#scan-live-label');
    const beam = root.querySelector('#scan-beam');
    if (pill) pill.classList.add('is-complete');
    if (label) label.textContent = 'Verification Complete';
    if (beam) beam.classList.add('hide');
    if (progressFill) {
      progressFill.style.width = '100%';
      progressFill.classList.add('is-complete');
    }
    if (progressBar) progressBar.setAttribute('aria-valuenow', '100');

    await new Promise((r) => setTimeout(r, 380));
    close();
  }

  function close() {
    if (closed) return;
    closed = true;
    clearAllTimers();
    document.body.style.overflow = prevOverflow;
    root.innerHTML = '';
  }

  return { setColdStart, complete, close };
}