// public/js/ui-reconcile.js — Multi-turn reply reconciliation, scope creep alerts & v1->v2 diff viewer
import { BriefAPI } from './api.js';
import { SAMPLE_CLIENT_REPLY } from './presets.js';
import { escapeHtml, formatDateTime, riskMeta, copyToClipboard, showToast } from './utils.js';

const MAX_REPLY_CHARS = 8000;

function buildScopeCreepNotice(alerts) {
  const lines = alerts.map((a, i) => `${i + 1}. ${a.item}${a.evidence ? ` (from your note: "${a.evidence}")` : ''}`);
  return [
    'Hi! Thanks for confirming the project details. I noticed the following new addition(s) that were not part of the original brief:',
    ...lines,
    '',
    'I would be happy to include these — would you like me to send a revised timeline & estimate covering these additions, or keep them for Phase 2?'
  ].join('\n');
}

export function renderScopeCreepBanner(container, analysis) {
  if (!container) return;
  const alerts = Array.isArray(analysis?.data?.scopeCreepAlerts)
    ? analysis.data.scopeCreepAlerts
    : [];

  if (!alerts.length) {
    container.innerHTML = '';
    container.classList.add('hide');
    return;
  }

  container.classList.remove('hide');
  container.innerHTML = `
    <div class="card creep-banner" role="region" aria-label="Scope Creep Alerts">
      <div class="section-header-row">
        <div>
          <span class="badge badge-creep"><span aria-hidden="true">▲</span><span>New Scope Creep Detected (${alerts.length})</span></span>
          <h3 class="card-heading" style="margin-top:8px">Unquoted Requirements Added After Initial Brief</h3>
        </div>
        <button
          type="button"
          class="btn btn-secondary btn-sm"
          id="copy-scope-creep-notice-btn"
        >
          Copy Scope-Change Notice
        </button>
      </div>

      <ul class="creep-list">
        ${alerts
          .map(
            (s) => `
          <li class="creep-item">
            <div class="creep-item-head">
              <strong>${escapeHtml(s.item)}</strong>
              <span class="creep-pills">
                <span class="badge badge-unclear"><span aria-hidden="true">▲</span><span>${escapeHtml(s.severity || 'Medium')}</span></span>
                ${s.detectedAtVersion ? `<span class="badge badge-info mono">v${escapeHtml(s.detectedAtVersion)}</span>` : ''}
              </span>
            </div>
            ${s.evidence ? `<blockquote class="quote-inline mono">Client reply: “${escapeHtml(s.evidence)}”</blockquote>` : ''}
          </li>
        `
          )
          .join('')}
      </ul>
    </div>
  `;

  const copyBtn = container.querySelector('#copy-scope-creep-notice-btn');
  if (copyBtn) {
    copyBtn.addEventListener('click', () => {
      copyToClipboard(buildScopeCreepNotice(alerts), 'Scope-change notice copied');
    });
  }
}

export function renderReconcilePanel(container, { analysis, lastDiff, onReconciled }) {
  if (!container || !analysis) return;

  const version = analysis.version || 1;
  const questions = Array.isArray(analysis?.data?.questions) ? analysis.data.questions : [];
  const pendingQuestions = questions.filter((q) => String(q.status || 'Pending') === 'Pending');
  const history = Array.isArray(analysis.versionHistory) ? analysis.versionHistory : [];

  const activeDiff =
    lastDiff ||
    ([...history].reverse().find((h) => h && h.diff)?.diff ?? null);

  container.innerHTML = `
    <div class="card reconcile-card">
      <div class="section-header-row">
        <div>
          <h3 class="card-heading">Multi-Turn Client Reply Reconciliation</h3>
          <p class="sub-inline">
            Paste your client’s reply to automatically update brief fields, resolve questions with verbatim proof, and flag scope creep.
          </p>
        </div>
        <div class="reconcile-meta-pills">
          <span class="badge badge-info mono">Active: v${escapeHtml(version)}</span>
          <span class="badge ${pendingQuestions.length ? 'badge-unclear' : 'badge-confirmed'}">
            <span aria-hidden="true">${pendingQuestions.length ? '⚠' : '✓'}</span>
            <span>${pendingQuestions.length} Pending Question${pendingQuestions.length === 1 ? '' : 's'}</span>
          </span>
        </div>
      </div>

      <div class="reconcile-toolbar">
        <button type="button" class="btn btn-secondary btn-sm" id="copy-pending-qs-btn" ${pendingQuestions.length ? '' : 'disabled'}>
          Copy All Pending Questions (${pendingQuestions.length})
        </button>
        <button type="button" class="btn btn-secondary btn-sm" id="load-sample-reply-btn">
          Load Sample Client Reply (Demo)
        </button>
      </div>

      <div class="form-field" style="margin-top:12px">
        <div class="label-row">
          <label for="reconcile-reply-input">Client Follow-Up Reply</label>
          <span id="reconcile-char-counter" class="char-counter mono">0 / ${MAX_REPLY_CHARS.toLocaleString()}</span>
        </div>
        <textarea
          id="reconcile-reply-input"
          rows="5"
          maxlength="${MAX_REPLY_CHARS + 500}"
          aria-describedby="reconcile-char-counter reconcile-status-box"
          placeholder="Paste the client's WhatsApp, Slack, or email reply answering your clarification questions..."
        ></textarea>
      </div>

      <div class="acts" style="margin-top:12px">
        <button type="button" class="btn btn-primary" id="reconcile-submit-btn">
          Verify Reply & Update Brief
        </button>
      </div>

      <div id="reconcile-status-box" aria-live="polite"></div>

      ${renderDiffMarkup(activeDiff, version)}
      ${renderVersionHistoryMarkup(history)}
    </div>
  `;

  const textarea = container.querySelector('#reconcile-reply-input');
  const counter = container.querySelector('#reconcile-char-counter');
  const statusBox = container.querySelector('#reconcile-status-box');
  const submitBtn = container.querySelector('#reconcile-submit-btn');
  const copyPendingBtn = container.querySelector('#copy-pending-qs-btn');
  const sampleBtn = container.querySelector('#load-sample-reply-btn');

  function updateCounter() {
    const len = textarea.value.length;
    counter.textContent = `${len.toLocaleString()} / ${MAX_REPLY_CHARS.toLocaleString()}`;
    counter.classList.toggle('is-over', len > MAX_REPLY_CHARS);
    textarea.setAttribute('aria-invalid', len > MAX_REPLY_CHARS ? 'true' : 'false');
  }

  textarea.addEventListener('input', updateCounter);

  if (copyPendingBtn) {
    copyPendingBtn.addEventListener('click', () => {
      const text = pendingQuestions
        .map((q, i) => `${i + 1}. [${q.priority || 'Medium'}] ${q.text}`)
        .join('\n');
      copyToClipboard(text, `Copied ${pendingQuestions.length} pending questions`);
    });
  }

  sampleBtn.addEventListener('click', () => {
    textarea.value = SAMPLE_CLIENT_REPLY;
    updateCounter();
    textarea.focus();
    showToast('Sample client reply loaded — click Verify Reply & Update Brief', 'info');
  });

  async function runReconcile() {
    const reply = textarea.value.trim();
    statusBox.innerHTML = '';

    if (reply.length < 5) {
      textarea.setAttribute('aria-invalid', 'true');
      statusBox.innerHTML = `<div class="inline-alert inline-alert--danger" role="alert">Please paste a client reply (at least 5 characters) before reconciling.</div>`;
      textarea.focus();
      return;
    }

    if (reply.length > MAX_REPLY_CHARS) {
      textarea.setAttribute('aria-invalid', 'true');
      statusBox.innerHTML = `<div class="inline-alert inline-alert--danger" role="alert">Reply exceeds the ${MAX_REPLY_CHARS.toLocaleString()}-character limit. Please trim it slightly and try again.</div>`;
      textarea.focus();
      return;
    }

    textarea.setAttribute('aria-invalid', 'false');
    submitBtn.disabled = true;
    submitBtn.textContent = 'Verifying & Reconciling...';

    try {
      const updated = await BriefAPI.reconcile(analysis.id, reply, {
        onSlowServer: () => {
          statusBox.innerHTML = `
            <div class="inline-alert inline-alert--info" role="status">
              Waking up BriefReady server & verifying quotes — first request on free hosting can take ~30–50s...
            </div>
          `;
        }
      });

      textarea.value = '';
      updateCounter();
      showToast(`Brief updated to v${updated.version}`, 'confirmed');
      if (typeof onReconciled === 'function') {
        await onReconciled(updated, updated.lastDiff || null);
      }
    } catch (err) {
      statusBox.innerHTML = `
        <div class="inline-alert inline-alert--danger" role="alert">
          <span>${escapeHtml(err.message)}</span>
          <button type="button" class="btn btn-secondary btn-sm" id="reconcile-retry-btn">Retry</button>
        </div>
      `;
      const retryBtn = statusBox.querySelector('#reconcile-retry-btn');
      if (retryBtn) retryBtn.addEventListener('click', runReconcile);
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Verify Reply & Update Brief';
    }
  }

  submitBtn.addEventListener('click', runReconcile);
}

function renderDiffMarkup(diff, currentVersion) {
  if (!diff) return '';

  const updatedFields = Array.isArray(diff.updatedFields) ? diff.updatedFields : [];
  const resolved = Array.isArray(diff.resolvedQuestions) ? diff.resolvedQuestions : [];
  const creep = Array.isArray(diff.scopeCreepAlerts) ? diff.scopeCreepAlerts : [];
  const newConflicts = Array.isArray(diff.newContradictions) ? diff.newContradictions : [];
  const rd = diff.riskDelta || null;
  const cd = diff.completenessDelta || null;
  const ver = diff.version || currentVersion;
  const prevVer = Math.max(1, ver - 1);

  const afterRiskMeta = rd ? riskMeta(rd.afterLevel) : null;

  return `
    <div class="diff-panel" role="region" aria-label="Version Diff v${prevVer} to v${ver}">
      <div class="section-header-row">
        <div class="diff-title-row">
          <span class="badge badge-info mono">v${escapeHtml(prevVer)} → v${escapeHtml(ver)} Diff</span>
          <h4>Latest Brief Changes</h4>
        </div>
        <div class="diff-deltas">
          ${
            cd && cd.beforePct != null
              ? `<span class="badge badge-confirmed mono">Completeness: ${escapeHtml(cd.beforePct)}% → ${escapeHtml(cd.afterPct)}%</span>`
              : ''
          }
          ${
            rd && rd.beforeScore != null
              ? `<span class="badge badge-${afterRiskMeta.cls} mono">Risk: ${escapeHtml(rd.beforeScore)} → ${escapeHtml(rd.afterScore)}</span>`
              : ''
          }
        </div>
      </div>

      ${diff.summary ? `<p class="diff-summary">${escapeHtml(diff.summary)}</p>` : ''}

      ${
        updatedFields.length
          ? `
        <div class="table-scroll">
          <table class="diff-table">
            <thead>
              <tr>
                <th scope="col">Brief Field</th>
                <th scope="col">Previous (v${escapeHtml(prevVer)})</th>
                <th scope="col">Updated (v${escapeHtml(ver)})</th>
              </tr>
            </thead>
            <tbody>
              ${updatedFields
                .map(
                  (f) => `
                <tr>
                  <td><strong>${escapeHtml(f.field)}</strong></td>
                  <td class="diff-before"><span aria-hidden="true">− </span><s>${escapeHtml(f.before || 'Not Specified')}</s></td>
                  <td class="diff-after"><span aria-hidden="true">+ </span>${escapeHtml(f.after || 'Not Specified')}</td>
                </tr>
              `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      `
          : ''
      }

      ${
        resolved.length
          ? `
        <div class="diff-subsection">
          <h5>Auto-Resolved Questions (${resolved.length})</h5>
          <ul class="diff-resolved-list">
            ${resolved
              .map(
                (q) => `
              <li>
                <div class="diff-resolved-head">
                  <span class="badge badge-confirmed"><span aria-hidden="true">✓</span><span>Pending → ${escapeHtml(q.status || 'Confirmed')}</span></span>
                  <strong>${escapeHtml(q.text)}</strong>
                </div>
                ${q.evidence ? `<blockquote class="quote-inline mono">Client quote: “${escapeHtml(q.evidence)}”</blockquote>` : ''}
              </li>
            `
              )
              .join('')}
          </ul>
        </div>
      `
          : ''
      }

      ${
        creep.length
          ? `<div class="diff-subsection">
               <h5>Scope Creep Added in v${escapeHtml(ver)} (${creep.length})</h5>
               <p class="sub-inline">${creep.map((c) => `▲ ${escapeHtml(c.item)}`).join(' · ')}</p>
             </div>`
          : ''
      }

      ${
        newConflicts.length
          ? `<div class="diff-subsection">
               <h5 class="danger-text">New Contradictions Introduced (${newConflicts.length})</h5>
               <p class="sub-inline">${newConflicts.map((c) => `✕ ${escapeHtml(c.topic)}`).join(' · ')}</p>
             </div>`
          : ''
      }
    </div>
  `;
}

function renderVersionHistoryMarkup(history) {
  if (!Array.isArray(history) || history.length <= 1) return '';
  const sourceLabel = {
    initial: 'Initial analysis',
    manual_edit: 'Manual edit',
    client_reconcile: 'Client reply reconciled'
  };

  return `
    <details class="version-history">
      <summary>Version History (${history.length} revision${history.length === 1 ? '' : 's'})</summary>
      <ol class="version-list">
        ${[...history]
          .reverse()
          .map(
            (v) => `
          <li class="version-row">
            <div>
              <span class="badge badge-info mono">v${escapeHtml(v.version)}</span>
              <strong>${escapeHtml(sourceLabel[v.source] || v.source || 'Update')}</strong>
              ${v.diff?.summary ? `<span class="version-summary"> — ${escapeHtml(v.diff.summary)}</span>` : ''}
            </div>
            <span class="version-time mono">${escapeHtml(formatDateTime(v.timestamp))}</span>
          </li>
        `
          )
          .join('')}
      </ol>
    </details>
  `;
}