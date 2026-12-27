// public/js/app.js — Main BriefReady Round 3 frontend controller
import { BriefAPI } from './api.js';
import { DEMO_PRESETS } from './presets.js';
import {
  LABELS,
  TEMPLATES,
  escapeHtml,
  normalizeValue,
  extractAllFields,
  computeCompleteness,
  formatShortDate,
  riskMeta,
  showToast,
  copyToClipboard
} from './utils.js';
import { renderRiskAndConflicts } from './ui-risk.js';
import { renderScopeCreepBanner, renderReconcilePanel } from './ui-reconcile.js';
import { openDeleteBriefModal, openClearWorkspaceModal, openShareModal } from './ui-modals.js';

const MAX_MESSAGE_CHARS = 12000;

const state = {
  items: [],
  activeAnalysis: null,
  lastDiff: null,
  view: 'dashboard'
};

const $ = (id) => document.getElementById(id);

function readLegacyLocal() {
  try {
    const parsed = JSON.parse(localStorage.getItem('br_hist') || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function setSidebarOpen(open) {
  const sb = $('sidebar-nav');
  const bd = $('sidebar-backdrop');
  const toggle = $('menu-toggle-btn');
  sb.classList.toggle('is-open', open);
  bd.classList.toggle('is-open', open);
  toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
}

async function checkHealth() {
  const pill = $('db-health-pill');
  const text = $('db-health-text');
  try {
    const res = await BriefAPI.health();
    const connected = Boolean(res?.db?.connected);
    pill.className = `db-health-pill ${connected ? 'is-ok' : 'is-warn'}`;
    text.textContent = connected ? 'DB Connected (MongoDB)' : 'Local Memory Mode';
  } catch {
    pill.className = 'db-health-pill is-err';
    text.textContent = 'Server Waking Up...';
  }
}

async function loadHistory() {
  try {
    const res = await BriefAPI.list();
    let items = Array.isArray(res?.items) ? res.items : [];
    const legacy = readLegacyLocal();

    if (!items.length && legacy.length) {
      await BriefAPI.importLocal(legacy).catch(() => null);
      const after = await BriefAPI.list();
      items = Array.isArray(after?.items) ? after.items : [];
    }

    state.items = items;
    try {
      localStorage.setItem('br_hist', JSON.stringify(items));
    } catch {
      // Ignore storage quota errors
    }
  } catch (err) {
    showToast(err.message, 'danger');
  }

  renderDashboard();
  renderHistoryView();
}

function setView(viewName) {
  const needsBrief = ['overview', 'detail', 'reconcile'].includes(viewName);
  if (needsBrief && !state.activeAnalysis) {
    if (state.items.length) {
      openBriefById(state.items[0].id, viewName);
      return;
    }
    viewName = 'analyzer';
    showToast('Analyze a client request first to view a brief', 'info');
  }

  state.view = viewName;
  document.querySelectorAll('[data-view-section]').forEach((sec) => {
    sec.classList.toggle('hide', sec.getAttribute('data-view-section') !== viewName);
  });

  const showBriefChrome = ['overview', 'detail', 'reconcile'].includes(viewName) && Boolean(state.activeAnalysis);
  $('brief-context-bar').classList.toggle('hide', !showBriefChrome);

  document.querySelectorAll('.nav-item[data-nav]').forEach((btn) => {
    const active = btn.getAttribute('data-nav') === viewName;
    if (active) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  });

  setSidebarOpen(false);

  if (viewName === 'dashboard') renderDashboard();
  if (viewName === 'history') renderHistoryView();
  if (showBriefChrome) renderActiveBrief();

  window.scrollTo({ top: 0, behavior: 'smooth' });
}

async function openBriefById(id, targetView = 'overview') {
  try {
    const record = await BriefAPI.get(id);
    state.activeAnalysis = record;
    const hist = Array.isArray(record.versionHistory) ? record.versionHistory : [];
    state.lastDiff = [...hist].reverse().find((h) => h && h.diff)?.diff ?? null;
    setView(targetView);
  } catch (err) {
    showToast(err.message, 'danger');
  }
}

/* --- Dashboard & History --- */
function renderHistoryRows(container, list, showEmptyCta = true) {
  if (!list.length) {
    container.innerHTML = `
      <div class="empty-state">
        <h3>No project briefs saved yet</h3>
        <p>Load one of the 3 curated judge demo presets or paste a real client message to get started.</p>
        ${showEmptyCta ? `<button type="button" class="btn btn-primary" data-goto-analyzer>Analyze New Client Request</button>` : ''}
      </div>
    `;
    const btn = container.querySelector('[data-goto-analyzer]');
    if (btn) btn.addEventListener('click', () => setView('analyzer'));
    return;
  }

  container.innerHTML = `<div class="history-list">${list
    .map((h) => {
      const comp = computeCompleteness(h.data);
      const risk = h.data?.scopeRisk;
      const rMeta = risk ? riskMeta(risk.level) : null;
      const conflicts = Array.isArray(h.data?.contradictions) ? h.data.contradictions.length : 0;
      const openGaps = (h.data?.missing?.length || 0) + (h.data?.unclear?.length || 0) + conflicts;

      return `
        <div class="history-row">
          <button type="button" class="history-open-btn" data-open-id="${escapeHtml(h.id)}">
            <strong>${escapeHtml(h.title || 'Untitled Brief')}</strong>
            <span>${escapeHtml(h.cat || 'Other')} · <span class="mono">v${escapeHtml(h.version || 1)}</span> · ${escapeHtml(formatShortDate(h.updatedAt || h.id))}</span>
          </button>
          <div class="history-meta">
            ${
              rMeta
                ? `<span class="badge badge-${rMeta.cls}"><span aria-hidden="true">${rMeta.icon}</span><span>${escapeHtml(rMeta.label)} (${escapeHtml(risk.score)})</span></span>`
                : ''
            }
            ${
              conflicts
                ? `<span class="badge badge-danger"><span aria-hidden="true">✕</span><span>${conflicts} Conflict${conflicts === 1 ? '' : 's'}</span></span>`
                : ''
            }
            <span class="badge badge-info mono">${comp.pct}%</span>
            <span class="badge ${openGaps ? 'badge-unclear' : 'badge-confirmed'}">
              <span aria-hidden="true">${openGaps ? '⚠' : '✓'}</span>
              <span>${openGaps ? 'Needs Clarification' : 'Ready'}</span>
            </span>
            <button
              type="button"
              class="icon-btn icon-btn--danger"
              data-del-id="${escapeHtml(h.id)}"
              data-del-title="${escapeHtml(h.title || 'Untitled Brief')}"
              aria-label="Delete brief: ${escapeHtml(h.title || 'Untitled Brief')}"
              title="Delete brief"
            >
              <span aria-hidden="true">🗑</span>
            </button>
          </div>
        </div>
      `;
    })
    .join('')}</div>`;

  container.querySelectorAll('[data-open-id]').forEach((btn) => {
    btn.addEventListener('click', () => openBriefById(btn.getAttribute('data-open-id'), 'overview'));
  });

  container.querySelectorAll('[data-del-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-del-id');
      const title = btn.getAttribute('data-del-title');
      openDeleteBriefModal({ id, title, onDeleted: handleBriefDeleted });
    });
  });
}

function renderDashboard() {
  const items = state.items;
  const needClar = items.filter(
    (x) =>
      (x.data?.missing?.length || 0) +
        (x.data?.unclear?.length || 0) +
        (x.data?.contradictions?.length || 0) >
      0
  ).length;
  const avgComp = items.length
    ? Math.round(items.reduce((acc, x) => acc + computeCompleteness(x.data).pct, 0) / items.length) + '%'
    : '—';

  $('stat-total').textContent = String(items.length);
  $('stat-clarify').textContent = String(needClar);
  $('stat-complete').textContent = String(items.length - needClar);
  $('stat-avg').textContent = avgComp;

  renderHistoryRows($('recent-list'), items.slice(0, 5), true);
}

function renderHistoryView() {
  $('history-count-label').textContent = `${state.items.length} saved brief${state.items.length === 1 ? '' : 's'} persisted in database`;
  const clearBtn = $('clear-workspace-btn');
  clearBtn.classList.toggle('hide', state.items.length === 0);
  renderHistoryRows($('all-history-list'), state.items, true);
}

async function handleBriefDeleted(deletedId) {
  if (state.activeAnalysis && String(state.activeAnalysis.id) === String(deletedId)) {
    state.activeAnalysis = null;
    state.lastDiff = null;
    if (['overview', 'detail', 'reconcile'].includes(state.view)) {
      setView('dashboard');
    }
  }
  await loadHistory();
}

/* --- Analyzer, Presets & Consent Gate --- */
function initAnalyzer() {
  const presetsEl = $('presets-grid');
  presetsEl.innerHTML = DEMO_PRESETS.map(
    (p) => `
      <button type="button" class="preset-btn" data-preset-id="${escapeHtml(p.id)}">
        <span class="badge badge-${escapeHtml(p.badgeClass)}">${escapeHtml(p.badge)}</span>
        <strong>${escapeHtml(p.label)}</strong>
      </button>
    `
  ).join('');

  presetsEl.querySelectorAll('[data-preset-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const preset = DEMO_PRESETS.find((p) => p.id === btn.getAttribute('data-preset-id'));
      if (!preset) return;
      $('input-title').value = preset.title;
      $('input-category').value = preset.category;
      $('input-message').value = preset.message;
      renderTemplateChips();
      updateMessageCounter();
      $('analyzer-status').innerHTML = '';
      showToast(`Loaded "${preset.label}" — tick AI Consent & click Analyze`, 'info');
    });
  });

  const catEl = $('input-category');
  const msgEl = $('input-message');
  const consentEl = $('ai-consent-checkbox');
  const submitBtn = $('analyze-submit-btn');

  function renderTemplateChips() {
    const list = TEMPLATES[catEl.value] || [];
    $('template-chips').innerHTML = list.length
      ? `<span class="muted-note" style="font-size:12px;width:100%">Category checks:</span>` +
        list.map((t) => `<span class="chip-item">${escapeHtml(t)}</span>`).join('')
      : '';
  }

  function updateMessageCounter() {
    const len = msgEl.value.length;
    const el = $('message-char-counter');
    el.textContent = `${len.toLocaleString()} / ${MAX_MESSAGE_CHARS.toLocaleString()}`;
    el.classList.toggle('is-over', len > MAX_MESSAGE_CHARS);
    msgEl.setAttribute('aria-invalid', len > MAX_MESSAGE_CHARS ? 'true' : 'false');
  }

  function syncConsentGate() {
    submitBtn.disabled = !consentEl.checked;
  }

  catEl.addEventListener('change', renderTemplateChips);
  msgEl.addEventListener('input', updateMessageCounter);
  consentEl.addEventListener('change', syncConsentGate);

  renderTemplateChips();
  updateMessageCounter();
  syncConsentGate();

  async function runAnalyze() {
    const statusBox = $('analyzer-status');
    statusBox.innerHTML = '';

    if (!consentEl.checked) {
      statusBox.innerHTML = `<div class="inline-alert inline-alert--danger" role="alert">Please tick the AI & Storage Disclosure checkbox before analyzing.</div>`;
      consentEl.focus();
      return;
    }

    const message = msgEl.value.trim();
    if (message.length < 5) {
      msgEl.setAttribute('aria-invalid', 'true');
      statusBox.innerHTML = `<div class="inline-alert inline-alert--danger" role="alert">Please paste a client message (at least 5 characters) or pick a Demo Preset above.</div>`;
      msgEl.focus();
      return;
    }

    if (message.length > MAX_MESSAGE_CHARS) {
      msgEl.setAttribute('aria-invalid', 'true');
      statusBox.innerHTML = `<div class="inline-alert inline-alert--danger" role="alert">Message exceeds the ${MAX_MESSAGE_CHARS.toLocaleString()}-character limit. Please shorten it slightly.</div>`;
      msgEl.focus();
      return;
    }

    msgEl.setAttribute('aria-invalid', 'false');
    submitBtn.disabled = true;
    submitBtn.textContent = 'Analyzing with Gemini...';

    try {
      const record = await BriefAPI.create(
        {
          title: $('input-title').value.trim(),
          category: catEl.value,
          message,
          consentAccepted: true
        },
        {
          onSlowServer: () => {
            statusBox.innerHTML = `
              <div class="inline-alert inline-alert--info" role="status">
                Waking up BriefReady server — first load takes ~30–50s on free hosting. Your message is safe...
              </div>
            `;
          }
        }
      );

      state.activeAnalysis = record;
      state.lastDiff = null;
      await loadHistory();
      showToast('Brief analyzed, verified & saved to MongoDB', 'confirmed');
      setView('overview');
    } catch (err) {
      statusBox.innerHTML = `
        <div class="inline-alert inline-alert--danger" role="alert">
          <span>${escapeHtml(err.message)}</span>
          <button type="button" class="btn btn-secondary btn-sm" id="analyze-retry-btn">Retry</button>
        </div>
      `;
      const retry = statusBox.querySelector('#analyze-retry-btn');
      if (retry) retry.addEventListener('click', runAnalyze);
    } finally {
      submitBtn.textContent = 'Analyze Client Request ↗';
      syncConsentGate();
    }
  }

  $('analyzer-form').addEventListener('submit', (e) => {
    e.preventDefault();
    runAnalyze();
  });
}

/* --- Active Brief Views (Overview, Detail, Reconcile) --- */
function renderActiveBrief() {
  const analysis = state.activeAnalysis;
  if (!analysis) return;

  const d = analysis.data || {};
  d.confirmed = Array.isArray(d.confirmed) ? d.confirmed : [];
  d.unclear = Array.isArray(d.unclear) ? d.unclear : [];
  d.missing = Array.isArray(d.missing) ? d.missing : [];
  d.alerts = Array.isArray(d.alerts) ? d.alerts : [];
  d.contradictions = Array.isArray(d.contradictions) ? d.contradictions : [];
  d.scopeCreepAlerts = Array.isArray(d.scopeCreepAlerts) ? d.scopeCreepAlerts : [];
  d.questions = Array.isArray(d.questions) ? d.questions : [];
  d.questions.forEach((q) => {
    q.priority = q.priority || 'Medium';
    q.status = q.status || 'Pending';
  });
  d.extraction = d.extraction || {};
  d.templateFields = d.templateFields || {};

  // Topbar status pill
  const openCount = d.unclear.length + d.missing.length + d.contradictions.length;
  const topPill = $('topbar-status-pill');
  topPill.className = `badge ${openCount ? 'badge-unclear' : 'badge-confirmed'}`;
  topPill.innerHTML = `<span aria-hidden="true">${openCount ? '⚠' : '✓'}</span><span>${openCount ? 'Needs Clarification' : 'Brief Ready'}</span>`;

  // Active brief header
  $('brief-context-title').textContent = analysis.title || 'Untitled Project Brief';
  $('brief-context-cat').textContent = analysis.cat || 'Other';
  $('brief-context-ver').textContent = `v${analysis.version || 1}`;

  const shareStatus = $('brief-context-share-pill');
  shareStatus.classList.toggle('hide', !analysis.shareToken);

  // Overview KPIs
  $('kpi-confirmed').textContent = String(d.confirmed.length).padStart(2, '0');
  $('kpi-unclear').textContent = String(d.unclear.length).padStart(2, '0');
  $('kpi-missing').textContent = String(d.missing.length).padStart(2, '0');

  // Risk, Conflicts & Scope Creep
  renderRiskAndConflicts($('risk-container'), $('conflicts-container'), analysis);
  renderScopeCreepBanner($('overview-creep-container'), analysis);
  renderScopeCreepBanner($('reconcile-creep-container'), analysis);

  // Quote Verification & Downgrades
  const totalClaims = d.confirmed.length + d.alerts.length;
  $('quote-verify-container').innerHTML =
    (totalClaims
      ? `<div class="card status-banner status-banner--confirmed">
           <span class="badge badge-confirmed"><span aria-hidden="true">✓</span><span>Quote Verification</span></span>
           <p><strong>${d.confirmed.length} of ${totalClaims}</strong> AI-confirmed claims matched the client’s exact verbatim wording.</p>
         </div>`
      : '') +
    d.alerts
      .map(
        (a) => `
      <div class="card downgrade-card stack-gap">
        <span class="badge badge-unverified"><span aria-hidden="true">⊘</span><span>Unverified Claim · Auto-Downgraded</span></span>
        <p style="margin-top:8px"><strong>Claim:</strong> ${escapeHtml(a.item)}</p>
        <p class="sub-inline">Could not be matched verbatim to the client message; automatically moved to Unclear for human review.</p>
      </div>
    `
      )
      .join('');

  // Focus tags & Suggestion
  const fields = extractAllFields(d);
  const missingNames = fields.filter((f) => !f.value).map((f) => f.cleanLabel || f.label);
  const focus =
    Array.isArray(d.focus) && d.focus.length
      ? d.focus
      : [normalizeValue(d.extraction.projectType) || analysis.cat, ...missingNames.slice(0, 3)];

  $('focus-tags').innerHTML = focus
    .slice(0, 6)
    .map((t) => `<span class="chip-item">${escapeHtml(t)}</span>`)
    .join('');

  $('ai-suggestion-text').textContent =
    d.suggestion ||
    `Confirm ${missingNames.slice(0, 3).join(', ') || 'all open items'} with the client before locking in the final quote.`;

  // Detailed Brief
  renderCompletenessCard(d);
  renderRequirementColumns(d);
  renderEditableTable(d);
  renderBeforeAfter(analysis.msg || '', d);
  renderQuestions(d);

  // Reconcile & Diff View
  renderReconcilePanel($('reconcile-panel-container'), {
    analysis,
    lastDiff: state.lastDiff,
    onReconciled: async (updated, diff) => {
      state.activeAnalysis = updated;
      state.lastDiff = diff;
      await loadHistory();
      renderActiveBrief();
    }
  });
}

function renderCompletenessCard(d) {
  const { filled, total, pct } = computeCompleteness(d);
  const missing = extractAllFields(d).filter((f) => !f.value);
  const color =
    pct >= 70
      ? 'var(--status-confirmed-accent)'
      : pct >= 40
        ? 'var(--status-unclear-accent)'
        : 'var(--status-danger-accent)';

  $('completeness-card').innerHTML = `
    <div class="score-row">
      <div class="ring" style="background: conic-gradient(${color} ${pct * 3.6}deg, var(--bg-subtle) 0)">
        <strong class="mono">${pct}%</strong>
      </div>
      <div style="flex:1;min-width:220px">
        <h2 class="card-heading">Brief Completeness Score</h2>
        <p class="sub-inline">${pct}% complete — ${filled} of ${total} structured fields populated.</p>
        <div class="chips" style="margin-top:10px">
          ${
            missing.length
              ? missing
                  .map(
                    (m) =>
                      `<span class="badge badge-missing"><span aria-hidden="true">○</span><span>${escapeHtml(m.cleanLabel || m.label)}</span></span>`
                  )
                  .join('')
              : `<span class="badge badge-confirmed"><span aria-hidden="true">✓</span><span>All structured fields completed</span></span>`
          }
        </div>
      </div>
    </div>
  `;
}

function renderRequirementColumns(d) {
  $('col-confirmed').innerHTML =
    d.confirmed
      .map(
        (c) => `
      <div class="req-item req-item--confirmed">
        <div><strong>${escapeHtml(c.item)}</strong></div>
        <span class="req-quote mono">“${escapeHtml(c.evidence)}”</span>
        <div style="margin-top:6px"><span class="badge badge-confirmed"><span aria-hidden="true">✓</span><span>Quote Verified</span></span></div>
      </div>
    `
      )
      .join('') || `<p class="muted-note" style="margin-top:8px">No confirmed items yet.</p>`;

  $('col-unclear').innerHTML =
    d.unclear
      .map(
        (u) => `
      <div class="req-item req-item--unclear">
        <div><strong>${escapeHtml(u.item)}</strong></div>
        ${u.reason ? `<span class="req-quote">${escapeHtml(u.reason)}</span>` : ''}
        <div style="margin-top:6px">
          ${
            u.flag
              ? `<span class="badge badge-unverified" title="AI claim did not match client message verbatim"><span aria-hidden="true">⊘</span><span>Unverified Claim</span></span>`
              : `<span class="badge badge-unclear"><span aria-hidden="true">⚠</span><span>Unclear</span></span>`
          }
        </div>
      </div>
    `
      )
      .join('') || `<p class="muted-note" style="margin-top:8px">No unclear terms detected.</p>`;

  $('col-missing').innerHTML =
    d.missing
      .map(
        (m) => `
      <div class="req-item req-item--missing">
        <span class="badge badge-missing" style="margin-bottom:5px"><span aria-hidden="true">○</span><span>Not Specified</span></span>
        <div>${escapeHtml(m.item)}</div>
      </div>
    `
      )
      .join('') || `<p class="muted-note" style="margin-top:8px">No missing specs flagged.</p>`;
}

function renderEditableTable(d) {
  const fields = extractAllFields(d);
  const tbody = $('editable-brief-tbody');

  tbody.innerHTML = fields
    .map(
      (f, idx) => `
    <tr>
      <td><label for="brief-field-${idx}">${escapeHtml(f.label)}</label></td>
      <td>
        <input
          id="brief-field-${idx}"
          type="text"
          value="${escapeHtml(f.value || '')}"
          placeholder="Not Specified"
          data-edit-scope="${escapeHtml(f.scope)}"
          data-edit-key="${escapeHtml(f.key)}"
        />
      </td>
    </tr>
  `
    )
    .join('');

  tbody.querySelectorAll('input[data-edit-key]').forEach((inp) => {
    inp.addEventListener('change', () => {
      const scope = inp.getAttribute('data-edit-scope');
      const key = inp.getAttribute('data-edit-key');
      const nextVal = inp.value.trim() || 'Not Specified';
      state.activeAnalysis.data[scope][key] = nextVal;
      persistEdits();
    });
  });
}

function renderBeforeAfter(rawMsg, d) {
  let highlighted = escapeHtml(rawMsg);
  d.confirmed.forEach((c) => {
    const ev = escapeHtml(c.evidence);
    if (ev && ev.length > 2) {
      highlighted = highlighted.split(ev).join(`<mark class="verified-hl">${ev}</mark>`);
    }
  });

  const fields = extractAllFields(d);
  const filled = fields.filter((f) => f.value);
  const missing = fields.filter((f) => !f.value);

  $('before-after-container').innerHTML = `
    <div class="ba-grid">
      <div>
        <h3 style="font-size:13px;text-transform:uppercase;letter-spacing:0.04em;color:var(--text-muted);margin-bottom:8px">Before · Original Client Message</h3>
        <div class="raw-box">${highlighted || '<span class="muted-note">No message stored.</span>'}</div>
        <p class="sub-inline" style="font-size:12px">Green highlights mark exact verbatim phrases verified as confirmed requirements.</p>
      </div>
      <div>
        <h3 style="font-size:13px;text-transform:uppercase;letter-spacing:0.04em;color:var(--text-muted);margin-bottom:8px">After · Structured Specification</h3>
        ${filled.map((f) => `<div class="after-row after-row--confirmed"><strong>✓ ${escapeHtml(f.label)}:</strong> ${escapeHtml(f.value)}</div>`).join('')}
        ${d.unclear.map((u) => `<div class="after-row after-row--unclear"><strong>⚠ Needs Detail:</strong> ${escapeHtml(u.item)}</div>`).join('')}
        ${missing.map((m) => `<div class="after-row after-row--missing"><strong>○ ${escapeHtml(m.cleanLabel || m.label)}:</strong> Not Specified</div>`).join('')}
      </div>
    </div>
  `;
}

function renderQuestions(d) {
  const qs = d.questions;
  const countStatus = (s) => qs.filter((q) => q.status === s).length;
  const total = qs.length || 1;
  const resolvedPct = Math.round(((qs.length - countStatus('Pending')) / total) * 100);

  $('questions-tracker').innerHTML = `
    <div style="margin:12px 0">
      <div class="acts" style="gap:8px;margin-bottom:8px">
        <strong style="font-size:13px">Client Approval Tracker:</strong>
        <span class="badge badge-unclear"><span aria-hidden="true">⚠</span><span>${countStatus('Pending')} Pending</span></span>
        <span class="badge badge-confirmed"><span aria-hidden="true">✓</span><span>${countStatus('Confirmed')} Confirmed</span></span>
        <span class="badge badge-danger"><span aria-hidden="true">✕</span><span>${countStatus('Rejected')} Rejected</span></span>
      </div>
      <div class="progress-track" role="progressbar" aria-label="Clarification approval progress" aria-valuenow="${resolvedPct}" aria-valuemin="0" aria-valuemax="100">
        <div class="progress-fill progress-fill--confirmed" style="width:${resolvedPct}%"></div>
      </div>
    </div>
  `;

  const priorities = ['High', 'Medium', 'Low'];
  const listEl = $('questions-list');

  if (!qs.length) {
    listEl.innerHTML = `<p class="muted-note">No clarification questions yet. Click "Add Question" to create one.</p>`;
    return;
  }

  listEl.innerHTML = priorities
    .map((p) => {
      const group = qs.map((q, idx) => ({ q, idx })).filter(({ q }) => q.priority === p);
      if (!group.length) return '';
      const cls = p === 'High' ? 'danger' : p === 'Medium' ? 'unclear' : 'confirmed';
      return `
        <div class="q-group-title">
          <span class="badge badge-${cls}">${escapeHtml(p)} Priority (${group.length})</span>
        </div>
        ${group
          .map(
            ({ q, idx }) => `
          <div class="q-row">
            <label for="q-text-${idx}" class="sr-only">Clarification question ${idx + 1}</label>
            <input id="q-text-${idx}" type="text" value="${escapeHtml(q.text)}" data-q-text="${idx}" placeholder="Enter clarification question..." />
            <span class="badge badge-info">${escapeHtml(q.category || 'General')}</span>
            <label for="q-status-${idx}" class="sr-only">Question status</label>
            <select id="q-status-${idx}" data-q-status="${idx}">
              ${['Pending', 'Confirmed', 'Rejected']
                .map((s) => `<option value="${s}" ${q.status === s ? 'selected' : ''}>${s}</option>`)
                .join('')}
            </select>
            <label for="q-prio-${idx}" class="sr-only">Question priority</label>
            <select id="q-prio-${idx}" data-q-prio="${idx}">
              ${priorities
                .map((pr) => `<option value="${pr}" ${q.priority === pr ? 'selected' : ''}>${pr}</option>`)
                .join('')}
            </select>
            <button type="button" class="icon-btn" data-q-copy="${idx}" aria-label="Copy question ${idx + 1}" title="Copy">📋</button>
            <button type="button" class="icon-btn icon-btn--danger" data-q-del="${idx}" aria-label="Delete question ${idx + 1}" title="Delete">🗑</button>
          </div>
          ${
            q.resolvedEvidence
              ? `<div class="q-resolved-proof mono">✓ Confirmed by client reply: “${escapeHtml(q.resolvedEvidence)}”</div>`
              : ''
          }
        `
          )
          .join('')}
      `;
    })
    .join('');

  listEl.querySelectorAll('[data-q-text]').forEach((inp) => {
    const idx = Number(inp.getAttribute('data-q-text'));
    inp.addEventListener('input', () => {
      state.activeAnalysis.data.questions[idx].text = inp.value;
    });
    inp.addEventListener('change', persistEdits);
  });

  listEl.querySelectorAll('[data-q-status]').forEach((sel) => {
    const idx = Number(sel.getAttribute('data-q-status'));
    sel.addEventListener('change', () => {
      state.activeAnalysis.data.questions[idx].status = sel.value;
      persistEdits();
    });
  });

  listEl.querySelectorAll('[data-q-prio]').forEach((sel) => {
    const idx = Number(sel.getAttribute('data-q-prio'));
    sel.addEventListener('change', () => {
      state.activeAnalysis.data.questions[idx].priority = sel.value;
      persistEdits();
    });
  });

  listEl.querySelectorAll('[data-q-copy]').forEach((btn) => {
    const idx = Number(btn.getAttribute('data-q-copy'));
    btn.addEventListener('click', () => copyToClipboard(state.activeAnalysis.data.questions[idx].text, 'Question copied'));
  });

  listEl.querySelectorAll('[data-q-del]').forEach((btn) => {
    const idx = Number(btn.getAttribute('data-q-del'));
    btn.addEventListener('click', () => {
      state.activeAnalysis.data.questions.splice(idx, 1);
      persistEdits();
    });
  });
}

async function persistEdits() {
  const analysis = state.activeAnalysis;
  if (!analysis) return;
  try {
    const updated = await BriefAPI.update(analysis.id, {
      extraction: analysis.data.extraction,
      templateFields: analysis.data.templateFields,
      questions: analysis.data.questions
    });
    state.activeAnalysis = updated;
    if (updated.lastDiff) state.lastDiff = updated.lastDiff;
    await loadHistory();
    renderActiveBrief();
    showToast(`Saved v${updated.version}`, 'confirmed');
  } catch (err) {
    showToast(err.message, 'danger');
  }
}

/* --- Export (PDF & TXT) --- */
function buildBriefExportText() {
  const a = state.activeAnalysis;
  const d = a?.data || {};
  const fields = extractAllFields(d);
  const comp = computeCompleteness(d);
  const risk = d.scopeRisk;

  return [
    `PROJECT BRIEF — ${a.title || 'Untitled'}`,
    `Category: ${a.cat || 'Other'} | Version: v${a.version || 1} | Completeness: ${comp.pct}%`,
    risk ? `Scope Risk: ${risk.level} (${risk.score}/100) — ${risk.summary || ''}` : '',
    '',
    'ORIGINAL CLIENT REQUEST',
    a.msg || '',
    ...(d.contradictions?.length
      ? [
          '',
          'CONFLICTING REQUIREMENTS',
          ...d.contradictions.map(
            (c) => `- [${c.severity || 'High'}] ${c.topic}: "${c.quoteA}" VS "${c.quoteB}"`
          )
        ]
      : []),
    ...(d.scopeCreepAlerts?.length
      ? [
          '',
          'SCOPE CREEP ALERTS',
          ...d.scopeCreepAlerts.map(
            (s) => `- [${s.severity || 'Medium'}] ${s.item} (v${s.detectedAtVersion || a.version}: "${s.evidence}")`
          )
        ]
      : []),
    '',
    'QUOTE-VERIFIED CONFIRMED REQUIREMENTS',
    ...(d.confirmed || []).map((c) => `- ${c.item} (client said: "${c.evidence}")`),
    '',
    'UNCLEAR / AMBIGUOUS ITEMS',
    ...(d.unclear || []).map((u) => `- ${u.item}${u.reason ? `: ${u.reason}` : ''}`),
    '',
    'MISSING DETAILS',
    ...(d.missing || []).map((m) => `- ${m.item}`),
    '',
    'STRUCTURED SPECIFICATION',
    ...fields.map((f) => `- ${f.cleanLabel || f.label}: ${f.value || 'Not Specified'}`),
    '',
    'CLARIFICATION QUESTIONS',
    ...['High', 'Medium', 'Low'].flatMap((p) =>
      (d.questions || [])
        .filter((q) => (q.priority || 'Medium') === p)
        .map((q) => `[${p}] ${q.text} (${q.status || 'Pending'})`)
    )
  ]
    .filter((line) => line !== null)
    .join('\n');
}

function downloadBrief(format) {
  if (!state.activeAnalysis) return;
  const text = buildBriefExportText();
  const baseName =
    (state.activeAnalysis.title || 'project')
      .replace(/\W+/g, '-')
      .replace(/^-|-$/g, '')
      .toLowerCase() + `-v${state.activeAnalysis.version || 1}-brief`;

  try {
    if (format === 'txt') {
      const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `${baseName}.txt`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('Brief downloaded as TXT', 'confirmed');
      return;
    }

    if (!window.jspdf?.jsPDF) {
      throw new Error('PDF library is still loading. Try Text export or refresh the page.');
    }

    const doc = new window.jspdf.jsPDF();
    const lines = doc.splitTextToSize(text, 180);
    let y = 15;
    lines.forEach((line) => {
      if (y > 282) {
        doc.addPage();
        y = 15;
      }
      doc.setFontSize(10);
      doc.text(line, 15, y);
      y += 6;
    });
    doc.save(`${baseName}.pdf`);
    showToast('Brief downloaded as PDF', 'confirmed');
  } catch (err) {
    showToast(err.message || 'Export failed', 'danger');
  }
}

/* --- Boot & Event Wiring --- */
function wireGlobalEvents() {
  document.querySelectorAll('.nav-item[data-nav]').forEach((btn) => {
    btn.addEventListener('click', () => setView(btn.getAttribute('data-nav')));
  });

  $('brand-home-btn').addEventListener('click', () => setView('dashboard'));
  $('hero-analyze-btn').addEventListener('click', () => setView('analyzer'));
  $('menu-toggle-btn').addEventListener('click', () => {
    const open = !$('sidebar-nav').classList.contains('is-open');
    setSidebarOpen(open);
  });
  $('sidebar-close-btn').addEventListener('click', () => setSidebarOpen(false));
  $('sidebar-backdrop').addEventListener('click', () => setSidebarOpen(false));

  $('overview-goto-reconcile').addEventListener('click', () => setView('reconcile'));
  $('overview-goto-detail').addEventListener('click', () => setView('detail'));

  $('brief-share-btn').addEventListener('click', () => {
    if (!state.activeAnalysis) return;
    openShareModal({
      analysis: state.activeAnalysis,
      onShareChanged: () => renderActiveBrief()
    });
  });

  $('brief-delete-btn').addEventListener('click', () => {
    if (!state.activeAnalysis) return;
    openDeleteBriefModal({
      id: state.activeAnalysis.id,
      title: state.activeAnalysis.title,
      onDeleted: handleBriefDeleted
    });
  });

  $('clear-workspace-btn').addEventListener('click', () => {
    openClearWorkspaceModal({
      count: state.items.length,
      onCleared: async () => {
        state.activeAnalysis = null;
        state.lastDiff = null;
        await loadHistory();
        setView('history');
      }
    });
  });

  $('add-question-btn').addEventListener('click', () => {
    if (!state.activeAnalysis) return;
    state.activeAnalysis.data.questions.push({
      category: 'Custom',
      priority: 'Medium',
      status: 'Pending',
      text: ''
    });
    persistEdits();
  });

  $('copy-all-questions-btn').addEventListener('click', () => {
    const qs = state.activeAnalysis?.data?.questions || [];
    if (!qs.length) return;
    const text = qs.map((q, i) => `${i + 1}. [${q.priority || 'Medium'}] ${q.text}`).join('\n');
    copyToClipboard(text, `Copied ${qs.length} questions`);
  });

  $('export-pdf-btn').addEventListener('click', () => downloadBrief('pdf'));
  $('export-txt-btn').addEventListener('click', () => downloadBrief('txt'));
}

async function boot() {
  wireGlobalEvents();
  initAnalyzer();
  checkHealth();
  await loadHistory();
  setView('dashboard');
}

boot();