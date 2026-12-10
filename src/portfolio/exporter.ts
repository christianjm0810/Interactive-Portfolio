import { audioEngine } from './audio';
import { recordTelemetryEvent } from './telemetry';

let exportFeedbackTimer: number | null = null;

function setExportButtonLabel(btn: HTMLElement, glyph: string, text: string): void {
  const icon = document.createElement('span');
  icon.setAttribute('aria-hidden', 'true');
  icon.textContent = glyph;
  const label = document.createElement('span');
  label.textContent = text;
  btn.replaceChildren(icon, label);
}

function showExportConfirmation(): void {
  const btn = document.getElementById('btn-export-html');
  if (!btn) return;
  if (exportFeedbackTimer !== null) {
    window.clearTimeout(exportFeedbackTimer);
    exportFeedbackTimer = null;
  }
  btn.classList.add('active');
  setExportButtonLabel(btn, '✓', 'HTML Exportado');
  exportFeedbackTimer = window.setTimeout(() => {
    exportFeedbackTimer = null;
    btn.classList.remove('active');
    setExportButtonLabel(btn, '⤓', 'Exportar HTML');
  }, 2200);
}

export async function exportSingleFileSelf(): Promise<void> {
  audioEngine.playClick();
  recordTelemetryEvent('EXPORT', 'Generando snapshot HTML descargable');

  const clone = document.documentElement.cloneNode(true) as HTMLElement;

  // Remove dismissed gatekeeper overlay and transient runtime states from static snapshot
  const clonedGate = clone.querySelector('#layer-3-gatekeeper');
  if (clonedGate?.classList.contains('dismissed')) {
    clonedGate.remove();
    clone.querySelector('body')?.classList.remove('gatekeeper-open');
  }
  clone.querySelectorAll('.is-cmd-pulse, .overcharging-shake').forEach((el) => {
    el.classList.remove('is-cmd-pulse', 'overcharging-shake');
  });
  const clonedModal = clone.querySelector('#achievements-modal');
  clonedModal?.classList.remove('open');
  clonedModal?.setAttribute('aria-hidden', 'true');
  const clonedToast = clone.querySelector('#achievement-toast');
  clonedToast?.classList.remove('visible');
  const clonedHeaderCrt = clone.querySelector('.workspace-header-crt');
  clonedHeaderCrt?.classList.remove('is-profile-open');
  const clonedProfileBtn = clone.querySelector('#btn-toggle-profile');
  clonedProfileBtn?.classList.remove('active');
  clonedProfileBtn?.setAttribute('aria-expanded', 'false');

  // Remove Vite module script tags that cannot resolve when opened via file://
  clone.querySelectorAll('script[type="module"]').forEach((script) => script.remove());

  // Inline loaded stylesheets so exported HTML keeps full styling offline
  const styleLinks = Array.from(clone.querySelectorAll('link[rel="stylesheet"]'));
  for (const link of styleLinks) {
    const href = link.getAttribute('href');
    if (!href || href.startsWith('http')) continue;
    try {
      const res = await fetch(href);
      if (res.ok) {
        const css = await res.text();
        const styleEl = document.createElement('style');
        styleEl.textContent = css;
        link.replaceWith(styleEl);
      }
    } catch {
      // Keep original link if fetch fails
    }
  }

  const htmlContent = `<!DOCTYPE html>\n${clone.outerHTML}`;
  const blob = new Blob([htmlContent], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'christian-jimenez-machuca-cyber-noir-terminal.html';
  a.click();
  URL.revokeObjectURL(url);
  showExportConfirmation();
}
