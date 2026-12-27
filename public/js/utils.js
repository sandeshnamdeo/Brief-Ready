// public/js/utils.js — XSS protection, formatting, accessible toasts, clipboard & focus trap
export const LABELS = {
  projectType: 'Project Type',
  goals: 'Project Goals',
  features: 'Required Features',
  pages: 'Number of Pages / Screens',
  design: 'Design Preferences',
  audience: 'Target Audience',
  functional: 'Functional Requirements',
  deliverables: 'Deliverables',
  deadline: 'Deadline / Timeline',
  budget: 'Budget',
  content: 'Content Requirements',
  technical: 'Technical Preferences'
};

export const TEMPLATES = {
  'Website Development': [
    'Number of pages',
    'Design style & references',
    'Hosting & domain',
    'CMS / platform',
    'Content provided by',
    'Integrations (forms, payments)',
    'SEO & responsive needs'
  ],
  'Mobile Application': [
    'Platforms (iOS/Android)',
    'Core features',
    'User login & roles',
    'Backend / API',
    'Push notifications',
    'App store publishing',
    'Design assets'
  ],
  'Graphic Design': [
    'Deliverable type',
    'Brand colors & fonts',
    'Style references',
    'Dimensions & formats',
    'Number of revisions',
    'Print or digital use',
    'Source files'
  ],
  'Digital Marketing': [
    'Campaign goals & KPIs',
    'Target audience',
    'Channels (SEO, Ads, Social)',
    'Monthly budget',
    'Campaign duration',
    'Existing brand assets',
    'Reporting frequency'
  ],
  Other: []
};

export function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function normalizeValue(v) {
  if (Array.isArray(v)) v = v.join(', ');
  if (v === null || v === undefined) return null;
  const trimmed = String(v).trim();
  if (!trimmed || /^not specified$/i.test(trimmed)) return null;
  return trimmed;
}

export function extractAllFields(data) {
  const e = data?.extraction || {};
  const t = data?.templateFields || {};
  return [
    ...Object.keys(LABELS).map((key) => ({
      key,
      scope: 'extraction',
      label: LABELS[key],
      value: normalizeValue(e[key])
    })),
    ...Object.entries(t).map(([key, v]) => ({
      key,
      scope: 'templateFields',
      label: `${key} ★`,
      cleanLabel: key,
      value: normalizeValue(v)
    }))
  ];
}

export function computeCompleteness(data) {
  const list = extractAllFields(data);
  if (!list.length) return { filled: 0, total: 0, pct: 0 };
  const filled = list.filter((f) => Boolean(f.value)).length;
  return { filled, total: list.length, pct: Math.round((filled / list.length) * 100) };
}

export function formatDateTime(isoOrMs) {
  if (!isoOrMs) return 'Just now';
  const d = new Date(isoOrMs);
  if (Number.isNaN(d.getTime())) return 'Just now';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

export function formatShortDate(isoOrMs) {
  if (!isoOrMs) return '';
  const d = new Date(isoOrMs);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function riskMeta(level) {
  const low = String(level || 'Low').toLowerCase();
  if (low === 'high') return { cls: 'danger', icon: '✕', label: 'High Risk', color: 'var(--status-danger-accent)' };
  if (low === 'medium') return { cls: 'unclear', icon: '!', label: 'Medium Risk', color: 'var(--status-unclear-accent)' };
  return { cls: 'confirmed', icon: '✓', label: 'Low Risk', color: 'var(--status-confirmed-accent)' };
}

export function showToast(message, type = 'info') {
  const region = document.getElementById('toast-region');
  if (!region) return;
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.setAttribute('role', type === 'danger' ? 'alert' : 'status');
  toast.textContent = message;
  region.appendChild(toast);
  setTimeout(() => {
    toast.classList.add('toast-exit');
    setTimeout(() => toast.remove(), 260);
  }, 3400);
}

export async function copyToClipboard(text, successMsg = 'Copied to clipboard') {
  try {
    await navigator.clipboard.writeText(text);
    showToast(successMsg, 'confirmed');
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    showToast(successMsg, 'confirmed');
    return true;
  }
}

export function trapModalFocus(modalEl, onClose) {
  const sel =
    'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
  const prev = document.activeElement;
  const nodes = Array.from(modalEl.querySelectorAll(sel));
  if (nodes.length) nodes[0].focus();

  function onKey(e) {
    if (e.key === 'Escape') {
      e.preventDefault();
      if (typeof onClose === 'function') onClose();
      return;
    }
    if (e.key !== 'Tab' || !nodes.length) return;
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  modalEl.addEventListener('keydown', onKey);
  return function releaseFocus() {
    modalEl.removeEventListener('keydown', onKey);
    if (prev && typeof prev.focus === 'function') prev.focus();
  };
}