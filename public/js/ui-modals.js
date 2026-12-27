// public/js/ui-modals.js — WCAG 2.1 AA modals (focus trap, Escape close, ARIA dialog)
import { BriefAPI } from './api.js';
import { escapeHtml, copyToClipboard, trapModalFocus, showToast } from './utils.js';

let activeReleaseFocus = null;

function getModalRoot() {
  return document.getElementById('modal-root');
}

export function closeModal() {
  const root = getModalRoot();
  if (activeReleaseFocus) {
    activeReleaseFocus();
    activeReleaseFocus = null;
  }
  if (root) {
    root.innerHTML = '';
    root.classList.add('hide');
  }
}

function openDialog({ title, bodyHtml, footerHtml, onMount }) {
  closeModal();
  const root = getModalRoot();
  if (!root) return;

  root.classList.remove('hide');
  root.innerHTML = `
    <div class="modal-backdrop" data-modal-backdrop>
      <div
        class="modal-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
      >
        <div class="modal-header">
          <h2 id="modal-title">${escapeHtml(title)}</h2>
          <button type="button" class="icon-btn" id="modal-close-x" aria-label="Close dialog">
            <span aria-hidden="true">✕</span>
          </button>
        </div>
        <div class="modal-body">${bodyHtml}</div>
        <div class="modal-footer">${footerHtml}</div>
      </div>
    </div>
  `;

  const dialog = root.querySelector('.modal-dialog');
  const backdrop = root.querySelector('[data-modal-backdrop]');
  const closeX = root.querySelector('#modal-close-x');

  closeX.addEventListener('click', closeModal);
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) closeModal();
  });

  activeReleaseFocus = trapModalFocus(dialog, closeModal);
  if (typeof onMount === 'function') onMount(dialog);
}

export function openDeleteBriefModal({ id, title, onDeleted }) {
  openDialog({
    title: 'Delete Project Brief?',
    bodyHtml: `
      <p>You are about to permanently delete <strong>${escapeHtml(title || 'Untitled brief')}</strong> from MongoDB.</p>
      <p class="muted-note" style="margin-top:8px">Any active public client share link for this brief will also stop working immediately. This action cannot be undone.</p>
      <div id="modal-err" aria-live="assertive"></div>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary" id="modal-cancel-btn">Cancel</button>
      <button type="button" class="btn btn-danger" id="modal-confirm-delete-btn">Delete Permanently</button>
    `,
    onMount: (dialog) => {
      dialog.querySelector('#modal-cancel-btn').addEventListener('click', closeModal);
      const confirmBtn = dialog.querySelector('#modal-confirm-delete-btn');
      const errBox = dialog.querySelector('#modal-err');

      confirmBtn.addEventListener('click', async () => {
        confirmBtn.disabled = true;
        confirmBtn.textContent = 'Deleting...';
        errBox.innerHTML = '';
        try {
          await BriefAPI.remove(id);
          closeModal();
          showToast('Project brief deleted', 'confirmed');
          if (typeof onDeleted === 'function') await onDeleted(id);
        } catch (err) {
          errBox.innerHTML = `<div class="inline-alert inline-alert--danger" role="alert">${escapeHtml(err.message)}</div>`;
          confirmBtn.disabled = false;
          confirmBtn.textContent = 'Delete Permanently';
        }
      });
    }
  });
}

export function openClearWorkspaceModal({ count, onCleared }) {
  openDialog({
    title: 'Clear Entire Workspace?',
    bodyHtml: `
      <p>Delete all <strong>${escapeHtml(count)} saved brief${count === 1 ? '' : 's'}</strong> permanently from the workspace database?</p>
      <p class="muted-note" style="margin-top:8px">All shared client links will be invalidated immediately. This cannot be undone.</p>
      <div id="modal-err" aria-live="assertive"></div>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary" id="modal-cancel-btn">Cancel</button>
      <button type="button" class="btn btn-danger" id="modal-confirm-clear-btn">Delete All ${escapeHtml(count)} Briefs</button>
    `,
    onMount: (dialog) => {
      dialog.querySelector('#modal-cancel-btn').addEventListener('click', closeModal);
      const confirmBtn = dialog.querySelector('#modal-confirm-clear-btn');
      const errBox = dialog.querySelector('#modal-err');

      confirmBtn.addEventListener('click', async () => {
        confirmBtn.disabled = true;
        confirmBtn.textContent = 'Clearing...';
        errBox.innerHTML = '';
        try {
          const res = await BriefAPI.clearAll();
          closeModal();
          showToast(`Workspace cleared (${res.deletedCount ?? count} deleted)`, 'confirmed');
          if (typeof onCleared === 'function') await onCleared();
        } catch (err) {
          errBox.innerHTML = `<div class="inline-alert inline-alert--danger" role="alert">${escapeHtml(err.message)}</div>`;
          confirmBtn.disabled = false;
          confirmBtn.textContent = `Delete All ${count} Briefs`;
        }
      });
    }
  });
}

export async function openShareModal({ analysis, onShareChanged }) {
  if (!analysis) return;

  const currentUrl = analysis.shareToken
    ? `${window.location.origin}/share/${analysis.shareToken}`
    : '';

  function renderShareDialog(shareUrl) {
    openDialog({
      title: 'Share Read-Only Client Brief',
      bodyHtml: `
        <p>Clients can view verified requirements, open conflicts, and clarification questions—and print/save as PDF—without seeing raw chat logs or editing anything.</p>
        <div id="share-modal-body" style="margin-top:14px">
          ${
            shareUrl
              ? `
                <div class="badge badge-confirmed" style="margin-bottom:10px">
                  <span aria-hidden="true">✓</span><span>Active Public Read-Only Link</span>
                </div>
                <label for="share-url-field" class="sr-only">Public shareable URL</label>
                <div class="share-input-row">
                  <input id="share-url-field" class="mono" type="text" readonly value="${escapeHtml(shareUrl)}" />
                  <button type="button" class="btn btn-primary btn-sm" id="share-copy-btn">Copy Link</button>
                </div>
                <div class="acts" style="margin-top:12px">
                  <a class="btn btn-secondary btn-sm" href="${escapeHtml(shareUrl)}" target="_blank" rel="noopener">Open Client View ↗</a>
                  <button type="button" class="btn btn-secondary btn-sm" id="share-regen-btn">Regenerate Link</button>
                  <button type="button" class="btn btn-danger btn-sm" id="share-revoke-btn">Revoke Link</button>
                </div>
              `
              : `
                <p class="muted-note">Generating a secure tokenized share link...</p>
              `
          }
        </div>
        <div id="modal-err" aria-live="assertive"></div>
      `,
      footerHtml: `<button type="button" class="btn btn-secondary" id="modal-done-btn">Done</button>`,
      onMount: (dialog) => {
        dialog.querySelector('#modal-done-btn').addEventListener('click', closeModal);
        const errBox = dialog.querySelector('#modal-err');

        async function createOrRegen(regenerate) {
          errBox.innerHTML = '';
          try {
            const res = await BriefAPI.createShare(analysis.id, regenerate);
            const fullUrl = res.shareUrl || `${window.location.origin}${res.sharePath}`;
            analysis.shareToken = res.shareToken;
            analysis.shareCreatedAt = res.shareCreatedAt;
            if (typeof onShareChanged === 'function') onShareChanged(analysis);
            renderShareDialog(fullUrl);
            showToast(regenerate ? 'Share link regenerated' : 'Client share link ready', 'confirmed');
          } catch (err) {
            errBox.innerHTML = `<div class="inline-alert inline-alert--danger" role="alert">${escapeHtml(err.message)}</div>`;
          }
        }

        if (!shareUrl) {
          createOrRegen(false);
          return;
        }

        const input = dialog.querySelector('#share-url-field');
        input.addEventListener('click', () => input.select());

        dialog.querySelector('#share-copy-btn').addEventListener('click', () => {
          copyToClipboard(input.value, 'Share link copied');
        });

        dialog.querySelector('#share-regen-btn').addEventListener('click', () => {
          createOrRegen(true);
        });

        dialog.querySelector('#share-revoke-btn').addEventListener('click', async (e) => {
          const btn = e.currentTarget;
          btn.disabled = true;
          btn.textContent = 'Revoking...';
          errBox.innerHTML = '';
          try {
            await BriefAPI.revokeShare(analysis.id);
            delete analysis.shareToken;
            delete analysis.shareCreatedAt;
            if (typeof onShareChanged === 'function') onShareChanged(analysis);
            closeModal();
            showToast('Share link revoked — old link now returns 404', 'info');
          } catch (err) {
            errBox.innerHTML = `<div class="inline-alert inline-alert--danger" role="alert">${escapeHtml(err.message)}</div>`;
            btn.disabled = false;
            btn.textContent = 'Revoke Link';
          }
        });
      }
    });
  }

  renderShareDialog(currentUrl);
}