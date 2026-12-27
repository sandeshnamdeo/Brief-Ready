// public/js/ui-risk.js — Explainable Scope Risk gauge & Side-by-Side Contradiction cards
import { escapeHtml, riskMeta, copyToClipboard } from './utils.js';

function severityMeta(severity) {
  const s = String(severity || 'High').toLowerCase();
  if (s === 'low') return { cls: 'confirmed', icon: '✓', label: 'Low Severity' };
  if (s === 'medium') return { cls: 'unclear', icon: '!', label: 'Medium Severity' };
  return { cls: 'danger', icon: '✕', label: 'High Severity' };
}

function buildClarificationPrompt(conflict) {
  const topic = conflict.topic || 'this requirement';
  const a = conflict.quoteA ? `"${conflict.quoteA}"` : 'one option';
  const b = conflict.quoteB ? `"${conflict.quoteB}"` : 'another option';
  return `Quick clarification on ${topic}: earlier you mentioned ${a}, and also ${b}. Which one should we lock in for the final scope and quote?`;
}

export function renderRiskSection(container, analysis) {
  if (!container) return;
  const risk = analysis?.data?.scopeRisk;

  if (!risk) {
    container.innerHTML = '';
    container.classList.add('hide');
    return;
  }

  container.classList.remove('hide');
  const score = Math.max(0, Math.min(100, Number(risk.score) || 0));
  const meta = riskMeta(risk.level);
  const breakdown = Array.isArray(risk.breakdown) ? risk.breakdown : [];
  const verdict =
    risk.summary ||
    (meta.cls === 'danger'
      ? 'High scope ambiguity or contradictions detected. Do not quote a fixed price before resolving conflicts.'
      : meta.cls === 'unclear'
        ? 'Moderate gaps remain. Confirm missing specs and vague terms before starting work.'
        : 'Scope is well-defined with minimal risk factors.');

  container.innerHTML = `
    <div class="card risk-card risk-card--${meta.cls}">
      <div class="risk-header">
        <div class="risk-title-group">
          <span class="badge badge-${meta.cls}">
            <span aria-hidden="true">${meta.icon}</span>
            <span>${escapeHtml(meta.label)}</span>
          </span>
          <h3 class="card-heading">Explainable Scope Risk</h3>
        </div>
        <div class="risk-score-pill mono" aria-label="Scope risk score ${score} out of 100">
          <strong>${score}</strong><span>/ 100</span>
        </div>
      </div>

      <div
        class="progress-track"
        role="progressbar"
        aria-label="Scope Risk Score"
        aria-valuenow="${score}"
        aria-valuemin="0"
        aria-valuemax="100"
      >
        <div class="progress-fill progress-fill--${meta.cls}" style="width: ${score}%"></div>
      </div>

      <p class="risk-verdict">${escapeHtml(verdict)}</p>

      <details class="risk-details" ${score >= 30 ? 'open' : ''}>
        <summary>
          <span>Deterministic Risk Math (${breakdown.length} factor${breakdown.length === 1 ? '' : 's'})</span>
        </summary>
        ${
          breakdown.length
            ? `<ul class="risk-breakdown-list">
                ${breakdown
                  .map((b) => {
                    const label = b.label || b.factor || 'Risk factor';
                    const detail = b.detail || b.reason || '';
                    const pts = Number(b.points ?? 0);
                    return `
                      <li class="risk-breakdown-row">
                        <div class="risk-breakdown-text">
                          <strong>${escapeHtml(label)}</strong>
                          ${detail ? `<span> — ${escapeHtml(detail)}</span>` : ''}
                        </div>
                        <span class="badge badge-${meta.cls} mono">+${escapeHtml(pts)} pts</span>
                      </li>
                    `;
                  })
                  .join('')}
              </ul>`
            : `<p class="muted-note">✓ Zero risk penalty points detected across contradictions, missing core specs, and scope creep.</p>`
        }
      </details>
    </div>
  `;
}

export function renderConflictsSection(container, analysis) {
  if (!container) return;
  const conflicts = Array.isArray(analysis?.data?.contradictions)
    ? analysis.data.contradictions
    : [];

  if (!conflicts.length) {
    container.innerHTML = `
      <div class="card status-banner status-banner--confirmed" role="status">
        <span class="badge badge-confirmed"><span aria-hidden="true">✓</span><span>0 Contradictions Detected</span></span>
        <p>No conflicting budget, timeline, page count, or technical scope statements were found in the client message.</p>
      </div>
    `;
    return;
  }

  container.innerHTML = `
    <div class="card conflicts-wrap">
      <div class="section-header-row">
        <div>
          <h3 class="card-heading danger-text">
            <span aria-hidden="true">✕</span> Conflicting Requirements Detected (${conflicts.length})
          </h3>
          <p class="sub-inline">Exact verbatim statements from the client directly contradict each other. Resolve before quoting.</p>
        </div>
        <span class="badge badge-danger"><span aria-hidden="true">✕</span><span>Conflict · Resolve First</span></span>
      </div>

      <div class="conflict-list">
        ${conflicts
          .map((c, idx) => {
            const sev = severityMeta(c.severity);
            return `
              <article class="conflict-card" aria-label="Conflict ${idx + 1}: ${escapeHtml(c.topic || 'Requirement Conflict')}">
                <div class="conflict-card-head">
                  <div class="conflict-topic">
                    <span class="badge badge-${sev.cls}">
                      <span aria-hidden="true">${sev.icon}</span>
                      <span>${escapeHtml(sev.label)}</span>
                    </span>
                    <h4>${escapeHtml(c.topic || 'Requirement Conflict')}</h4>
                  </div>
                  <button
                    type="button"
                    class="btn btn-secondary btn-sm"
                    data-copy-conflict="${idx}"
                    aria-label="Copy clarification question for ${escapeHtml(c.topic || 'conflict')}"
                  >
                    Copy Clarification Question
                  </button>
                </div>

                ${c.explanation ? `<p class="conflict-explain">${escapeHtml(c.explanation)}</p>` : ''}

                <div class="conflict-quotes-grid">
                  <div class="quote-card">
                    <span class="quote-label">Statement A</span>
                    <blockquote class="mono">“${escapeHtml(c.quoteA || 'Not provided')}”</blockquote>
                  </div>
                  <div class="conflict-vs" aria-hidden="true">VS</div>
                  <div class="quote-card">
                    <span class="quote-label">Statement B</span>
                    <blockquote class="mono">“${escapeHtml(c.quoteB || 'Not provided')}”</blockquote>
                  </div>
                </div>
              </article>
            `;
          })
          .join('')}
      </div>
    </div>
  `;

  container.querySelectorAll('[data-copy-conflict]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.getAttribute('data-copy-conflict'));
      const item = conflicts[idx];
      if (item) {
        copyToClipboard(buildClarificationPrompt(item), 'Clarification question copied');
      }
    });
  });
}

export function renderRiskAndConflicts(riskContainer, conflictsContainer, analysis) {
  renderRiskSection(riskContainer, analysis);
  renderConflictsSection(conflictsContainer, analysis);
}