import './styles/tokens.css';
import './styles/terminal.css';

import { audioEngine } from './portfolio/audio';
import { exportSingleFileSelf } from './portfolio/exporter';
import { initGatekeeper } from './portfolio/gatekeeper';
import { progressionEngine } from './portfolio/progression';
import { SparkStreamEngine } from './portfolio/sparkEngine';
import { startTelemetryLoop, recordTelemetryEvent } from './portfolio/telemetry';
import { createTerminalExecutor } from './portfolio/terminal';

type MainModule = 'SPARK' | 'SYSTEM' | 'DUAL';

const sparkEngine = new SparkStreamEngine();

interface DualScreenWindow extends Window {
  getScreenDetails?: () => Promise<unknown>;
}

interface ExtendedScreen extends Screen {
  isExtended?: boolean;
}

interface PolicyDocument extends Document {
  featurePolicy?: { allowsFeature?: (name: string) => boolean };
  permissionsPolicy?: { allowsFeature?: (name: string) => boolean };
}

let workspaceNoticeTimer: number | null = null;
let dualScreenRestricted = false;

function showWorkspaceEmbedNotice(message: string, autoHideMs = 5200): void {
  const bar = document.getElementById('workspace-embed-notice');
  const txt = document.getElementById('workspace-embed-notice-text');
  if (!bar || !txt) return;
  txt.textContent = message;
  bar.hidden = false;
  if (workspaceNoticeTimer !== null) {
    window.clearTimeout(workspaceNoticeTimer);
    workspaceNoticeTimer = null;
  }
  if (autoHideMs > 0) {
    workspaceNoticeTimer = window.setTimeout(() => {
      bar.hidden = true;
      workspaceNoticeTimer = null;
    }, autoHideMs);
  }
}

function hideWorkspaceEmbedNotice(): void {
  const bar = document.getElementById('workspace-embed-notice');
  if (bar) bar.hidden = true;
  if (workspaceNoticeTimer !== null) {
    window.clearTimeout(workspaceNoticeTimer);
    workspaceNoticeTimer = null;
  }
}

function detectDualScreenCapability(): { restricted: boolean; reason: string } {
  let isEmbedded = false;
  try {
    isEmbedded = window.self !== window.top;
  } catch {
    isEmbedded = true;
  }

  let policyAllows = true;
  try {
    const doc = document as PolicyDocument;
    const policy = doc.permissionsPolicy ?? doc.featurePolicy;
    if (policy && typeof policy.allowsFeature === 'function') {
      policyAllows = policy.allowsFeature('window-management');
    }
  } catch {
    policyAllows = false;
  }

  let hasApi = false;
  try {
    hasApi = typeof (window as DualScreenWindow).getScreenDetails === 'function';
  } catch {
    hasApi = false;
  }

  let isExtended = false;
  try {
    isExtended = Boolean((window.screen as ExtendedScreen).isExtended);
  } catch {
    isExtended = false;
  }

  const isMobileCoarse = window.matchMedia('(max-width: 767px), (hover: none) and (pointer: coarse)').matches;
  if (isEmbedded || !policyAllows) {
    return {
      restricted: true,
      reason: 'DUAL_SCREEN: EMBED_RESTRICTED — Multi-pantalla bloqueada por iframe/policy; usando split-pane interno.'
    };
  }
  if (isMobileCoarse || (!hasApi && !isExtended)) {
    return {
      restricted: true,
      reason: 'DUAL_SCREEN: EMBED_RESTRICTED — Multi-pantalla no disponible en este dispositivo; usando split-pane interno.'
    };
  }
  return { restricted: false, reason: 'Modo Dual: Juegos y Consola simultáneos (split-pane)' };
}

function configureDualScreenButton(): void {
  const tabDual = document.getElementById('tab-dual');
  if (!tabDual) return;
  const probe = detectDualScreenCapability();
  dualScreenRestricted = probe.restricted;
  tabDual.dataset.dualState = probe.restricted ? 'restricted' : 'native';
  tabDual.title = probe.reason;
  tabDual.setAttribute('aria-description', probe.reason);
}

function syncSparkFocusReadout(): void {
  const sparkSec = document.getElementById('module-spark');
  const sparkState = document.getElementById('spark-chassis-state');
  if (!sparkSec || !sparkState) return;
  if (sparkEngine.isCurrentGameActive()) {
    sparkState.textContent = 'STREAMING';
    return;
  }
  const hasFocus = sparkSec.contains(document.activeElement);
  sparkState.textContent = hasFocus ? 'ACTIVE' : 'STANDBY';
}

function syncSystemFocusReadout(): void {
  const systemSec = document.getElementById('module-system');
  const systemState = document.getElementById('system-chassis-state');
  if (!systemSec || !systemState) return;
  if (systemSec.classList.contains('is-cmd-pulse')) return;
  const hasFocus = systemSec.contains(document.activeElement);
  systemState.textContent = hasFocus ? 'ACTIVE' : 'STANDBY';
}

function switchMainModule(mod: MainModule): void {
  audioEngine.playClick();
  recordTelemetryEvent('MOD_SWITCH', mod);

  const mainWorkspace = document.getElementById('main-workspace');
  const sparkSec = document.getElementById('module-spark');
  const systemSec = document.getElementById('module-system');
  const tabSpark = document.getElementById('tab-spark');
  const tabSystem = document.getElementById('tab-system');
  const tabDual = document.getElementById('tab-dual');

  if (!sparkSec || !systemSec || !tabSpark || !tabSystem) return;

  mainWorkspace?.classList.toggle('is-dual-view', mod === 'DUAL');

  tabSpark.classList.remove('active');
  tabSystem.classList.remove('active');
  tabDual?.classList.remove('active');

  tabSpark.setAttribute('aria-selected', 'false');
  tabSystem.setAttribute('aria-selected', 'false');
  tabDual?.setAttribute('aria-selected', 'false');

  if (mod === 'SPARK') {
    sparkSec.classList.remove('hidden');
    systemSec.classList.add('hidden');
    tabSpark.classList.add('active');
    tabSpark.setAttribute('aria-selected', 'true');
    sparkEngine.resize();
    sparkEngine.updateUIControls();
  } else if (mod === 'SYSTEM') {
    sparkSec.classList.add('hidden');
    systemSec.classList.remove('hidden');
    tabSystem.classList.add('active');
    tabSystem.setAttribute('aria-selected', 'true');
    sparkEngine.pauseAllGames();
    if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
      document.getElementById('terminal-input')?.focus();
    }
  } else if (mod === 'DUAL') {
    sparkSec.classList.remove('hidden');
    systemSec.classList.remove('hidden');
    tabDual?.classList.add('active');
    tabDual?.setAttribute('aria-selected', 'true');
    if (dualScreenRestricted) {
      showWorkspaceEmbedNotice(
        tabDual?.title || 'DUAL_SCREEN: EMBED_RESTRICTED — Usando split-pane interno.'
      );
    }
    sparkEngine.resize();
    sparkEngine.updateUIControls();
  }

  syncSparkFocusReadout();
  syncSystemFocusReadout();
}

const sparkModuleEl = document.getElementById('module-spark');
sparkModuleEl?.addEventListener('focusin', syncSparkFocusReadout);
sparkModuleEl?.addEventListener('focusout', () => window.setTimeout(syncSparkFocusReadout, 0));

const systemModuleEl = document.getElementById('module-system');
systemModuleEl?.addEventListener('focusin', syncSystemFocusReadout);
systemModuleEl?.addEventListener('focusout', () => window.setTimeout(syncSystemFocusReadout, 0));

let reopenBreachProtocol: (() => void) | null = null;
const terminalExec = createTerminalExecutor(sparkEngine, switchMainModule, () => reopenBreachProtocol?.());
const terminalHistory: string[] = [];
let terminalHistoryIdx = -1;
const TERMINAL_COMMANDS = [
  'help',
  'bio',
  'skills',
  'projects',
  'rank',
  'achievements',
  'breach',
  'matrix',
  'nmap',
  'benchmark',
  'spark 1',
  'spark 2',
  'spark 3',
  'contact',
  'clear'
];
let tabMatches: string[] = [];
let tabMatchIdx = -1;

function resetTabCompletion(): void {
  tabMatches = [];
  tabMatchIdx = -1;
}

function navigateTerminalHistory(direction: 'up' | 'down'): void {
  const input = document.getElementById('terminal-input') as HTMLInputElement | null;
  if (!input) return;
  audioEngine.playClick();
  if (terminalHistory.length === 0) {
    input.focus();
    return;
  }
  resetTabCompletion();
  if (direction === 'up') {
    terminalHistoryIdx = Math.max(0, terminalHistoryIdx === -1 ? terminalHistory.length - 1 : terminalHistoryIdx - 1);
    input.value = terminalHistory[terminalHistoryIdx] ?? '';
  } else {
    if (terminalHistoryIdx < terminalHistory.length - 1 && terminalHistoryIdx !== -1) {
      terminalHistoryIdx++;
      input.value = terminalHistory[terminalHistoryIdx] ?? '';
    } else {
      terminalHistoryIdx = terminalHistory.length;
      input.value = '';
    }
  }
  input.focus();
  const len = input.value.length;
  input.setSelectionRange(len, len);
}

function autocompleteTerminalInput(): void {
  const input = document.getElementById('terminal-input') as HTMLInputElement | null;
  if (!input) return;
  audioEngine.playClick();

  const fullVal = input.value;
  const lastAmp = fullVal.lastIndexOf('&&');
  const prefix = lastAmp >= 0 ? `${fullVal.slice(0, lastAmp + 2)} ` : '';
  const raw = (lastAmp >= 0 ? fullVal.slice(lastAmp + 2) : fullVal).trim().toLowerCase();

  if (tabMatches.length === 0) {
    tabMatches = raw
      ? TERMINAL_COMMANDS.filter((c) => c.startsWith(raw))
      : [...TERMINAL_COMMANDS];
    tabMatchIdx = 0;
  } else {
    tabMatchIdx = (tabMatchIdx + 1) % tabMatches.length;
  }

  if (tabMatches.length > 0) {
    input.value = `${prefix}${tabMatches[tabMatchIdx] ?? ''}`;
  }
  input.focus();
  const len = input.value.length;
  input.setSelectionRange(len, len);
}

function handleTerminalSubmit(e: SubmitEvent): void {
  e.preventDefault();
  const input = document.getElementById('terminal-input') as HTMLInputElement | null;
  if (!input) return;
  const val = input.value.trim();
  if (val) {
    if (terminalHistory[terminalHistory.length - 1] !== val) {
      terminalHistory.push(val);
      if (terminalHistory.length > 50) terminalHistory.shift();
    }
    terminalHistoryIdx = terminalHistory.length;
    resetTabCompletion();
    terminalExec(val);
    input.value = '';
  }
}

const terminalInputEl = document.getElementById('terminal-input') as HTMLInputElement | null;
terminalInputEl?.addEventListener('input', resetTabCompletion);
terminalInputEl?.addEventListener('keydown', (e) => {
  if (e.key === 'Tab') {
    e.preventDefault();
    autocompleteTerminalInput();
    return;
  }
  if (terminalHistory.length === 0) return;
  if (e.key === 'ArrowUp') {
    e.preventDefault();
    navigateTerminalHistory('up');
  } else if (e.key === 'ArrowDown') {
    e.preventDefault();
    navigateTerminalHistory('down');
  }
});

// Wire DOM events cleanly
document.getElementById('tab-spark')?.addEventListener('click', () => switchMainModule('SPARK'));
document.getElementById('tab-system')?.addEventListener('click', () => switchMainModule('SYSTEM'));
document.getElementById('tab-dual')?.addEventListener('click', () => switchMainModule('DUAL'));
document.getElementById('workspace-embed-notice-close')?.addEventListener('click', hideWorkspaceEmbedNotice);
document.getElementById('btn-audio-toggle')?.addEventListener('click', () => audioEngine.toggleMute());
document.getElementById('btn-export-html')?.addEventListener('click', () => void exportSingleFileSelf());
configureDualScreenButton();

// Mobile landscape collapsible Profile / Clearance drawer
const headerCrtEl = document.querySelector<HTMLElement>('.workspace-header-crt');
const toggleProfileBtn = document.getElementById('btn-toggle-profile');
function setProfileDrawerOpen(open: boolean): void {
  if (!headerCrtEl || !toggleProfileBtn) return;
  headerCrtEl.classList.toggle('is-profile-open', open);
  toggleProfileBtn.classList.toggle('active', open);
  toggleProfileBtn.setAttribute('aria-expanded', String(open));
}
toggleProfileBtn?.addEventListener('click', (e) => {
  e.stopPropagation();
  audioEngine.playClick();
  const next = !headerCrtEl?.classList.contains('is-profile-open');
  setProfileDrawerOpen(next);
});
document.addEventListener('click', (e) => {
  if (!headerCrtEl?.classList.contains('is-profile-open')) return;
  if (!headerCrtEl.contains(e.target as Node)) {
    setProfileDrawerOpen(false);
  }
});

document.getElementById('spark-btn-g1')?.addEventListener('click', () => sparkEngine.setGame(0));
document.getElementById('spark-btn-g2')?.addEventListener('click', () => sparkEngine.setGame(1));
document.getElementById('spark-btn-g3')?.addEventListener('click', () => sparkEngine.setGame(2));
document.getElementById('spark-prev-card')?.addEventListener('click', () => {
  const total = sparkEngine.sections.length;
  sparkEngine.setGame((sparkEngine.currentGame + total - 1) % total);
});
document.getElementById('spark-next-card')?.addEventListener('click', () => {
  const total = sparkEngine.sections.length;
  sparkEngine.setGame((sparkEngine.currentGame + 1) % total);
});
document.getElementById('spark-btn-start')?.addEventListener('click', () => sparkEngine.toggleCurrentGamePlay());
document.getElementById('spark-btn-reset')?.addEventListener('click', () => sparkEngine.restartCurrentGame());

[0, 1, 2].forEach((idx) => {
  document.getElementById(`spark-card-select-${idx}`)?.addEventListener('click', () => sparkEngine.setGame(idx));
  document.getElementById(`spark-card-play-${idx}`)?.addEventListener('click', () => sparkEngine.playGame(idx));
});

document.getElementById('spark-save-url-btn')?.addEventListener('click', () => sparkEngine.saveCurrentStreamUrl(false));
document.getElementById('spark-clear-url-btn')?.addEventListener('click', () => sparkEngine.clearCurrentStreamUrl());
document.getElementById('spark-stream-url-input')?.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    sparkEngine.saveCurrentStreamUrl(true);
  }
});

document.getElementById('stream-focus-btn')?.addEventListener('click', () => sparkEngine.focusStreamPlayer());
document.getElementById('stream-fullscreen-btn')?.addEventListener('click', () => sparkEngine.toggleStreamFullscreen());
document.getElementById('spark-btn-stop-session')?.addEventListener('click', () => sparkEngine.stopSession());
document.getElementById('game-stream-viewport')?.addEventListener('click', () => sparkEngine.focusStreamPlayer());
document.getElementById('stream-retry-btn')?.addEventListener('click', () => sparkEngine.retryCurrentStream());
document.getElementById('stream-local-fallback-btn')?.addEventListener('click', () => sparkEngine.fallbackToLocalReceptor());

document.querySelectorAll<HTMLButtonElement>('[data-term-cmd]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const cmd = btn.dataset.termCmd;
    if (cmd) terminalExec(cmd);
  });
});

document.querySelectorAll<HTMLButtonElement>('[data-term-key]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const action = btn.dataset.termKey;
    if (action === 'prev') navigateTerminalHistory('up');
    else if (action === 'next') navigateTerminalHistory('down');
    else if (action === 'tab') autocompleteTerminalInput();
  });
});

document.getElementById('terminal-form')?.addEventListener('submit', (e) => handleTerminalSubmit(e as SubmitEvent));

function scrollTerminalToLatestLog(): void {
  const termOut = document.getElementById('terminal-output');
  const scrollRegion = document.getElementById('terminal-scroll-region');
  if (termOut) termOut.scrollTop = termOut.scrollHeight;
  if (scrollRegion) scrollRegion.scrollTop = scrollRegion.scrollHeight;
}

let vvRafId: number | null = null;
let vvTimerIds: number[] = [];

function clearVvTimers(): void {
  for (const id of vvTimerIds) window.clearTimeout(id);
  vvTimerIds = [];
}

// Keep terminal input and command bar docked cleanly across Safari, Chrome (iOS/Android), and Google app
function syncVisualViewport(): void {
  const vv = window.visualViewport;
  const root = document.documentElement;
  if (!vv) {
    root.style.removeProperty('--vv-height');
    root.style.removeProperty('--vv-offset-top');
    return;
  }
  // Never fight intentional pinch-to-zoom
  if (vv.scale > 1.02) return;

  const isMobileViewport = window.matchMedia('(max-width: 960px), (hover: none) and (pointer: coarse)').matches;
  const kbInset = Math.max(0, window.innerHeight - (vv.height + vv.offsetTop));
  const chromeDelta = Math.abs(window.innerHeight - vv.height);
  const offsetTop = vv.offsetTop > 1 ? Math.round(vv.offsetTop) : 0;

  if (isMobileViewport && (chromeDelta > 1 || offsetTop > 0)) {
    root.style.setProperty('--vv-height', `${Math.round(vv.height)}px`);
    root.style.setProperty('--vv-offset-top', `${offsetTop}px`);
  } else if (kbInset > 80) {
    root.style.setProperty('--vv-height', `${Math.round(vv.height)}px`);
    root.style.setProperty('--vv-offset-top', `${offsetTop}px`);
  } else {
    root.style.removeProperty('--vv-height');
    root.style.removeProperty('--vv-offset-top');
  }

  if (isMobileViewport && document.activeElement?.id === 'terminal-input' && kbInset > 80) {
    scrollTerminalToLatestLog();
  }
}

function scheduleVisualViewportSync(): void {
  if (vvRafId !== null) return;
  vvRafId = window.requestAnimationFrame(() => {
    vvRafId = null;
    syncVisualViewport();
  });
}

if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', scheduleVisualViewportSync);
  window.visualViewport.addEventListener('scroll', scheduleVisualViewportSync);
  window.addEventListener('resize', scheduleVisualViewportSync);
  window.addEventListener('orientationchange', () => {
    clearVvTimers();
    vvTimerIds.push(
      window.setTimeout(syncVisualViewport, 120),
      window.setTimeout(syncVisualViewport, 360),
    );
  });
  window.addEventListener('pageshow', scheduleVisualViewportSync);
  syncVisualViewport();
}

// Keep focused text inputs cleanly docked across Safari, Chrome iOS, Google app, and Android Chrome
['terminal-input', 'spark-stream-url-input'].forEach((id) => {
  document.getElementById(id)?.addEventListener('focus', (e) => {
    const target = e.currentTarget as HTMLElement;
    if (window.matchMedia('(max-width: 960px), (hover: none) and (pointer: coarse)').matches) {
      clearVvTimers();
      const align = () => {
        syncVisualViewport();
        if (id === 'terminal-input') {
          const vv = window.visualViewport;
          if ((!vv || vv.scale <= 1.02) && (window.scrollY > 0 || window.scrollX > 0)) {
            window.scrollTo(0, 0);
          }
          scrollTerminalToLatestLog();
        } else {
          target.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        }
      };
      vvTimerIds.push(
        window.setTimeout(align, 160),
        window.setTimeout(align, 380),
      );
    }
  });
  document.getElementById(id)?.addEventListener('blur', () => {
    clearVvTimers();
    vvTimerIds.push(
      window.setTimeout(() => {
        const vv = window.visualViewport;
        if ((!vv || vv.scale <= 1.02) && (window.scrollY > 0 || window.scrollX > 0)) {
          window.scrollTo(0, 0);
        }
        syncVisualViewport();
      }, 120),
      window.setTimeout(syncVisualViewport, 340),
    );
  });
});

// Global keyboard shortcuts: M to mute/unmute, Escape to close modal/drawer or exit active game session
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && headerCrtEl?.classList.contains('is-profile-open')) {
    setProfileDrawerOpen(false);
    return;
  }
  const modal = document.getElementById('achievements-modal');
  if (e.key === 'Escape' && modal?.classList.contains('open')) {
    e.preventDefault();
    progressionEngine.closeAchievementsModal();
    return;
  }
  if (e.key === 'Escape' && sparkEngine.isTheaterFullscreen()) {
    e.preventDefault();
    sparkEngine.exitStreamFullscreen();
    return;
  }
  if (e.key === 'Escape' && sparkEngine.isCurrentGameActive() && !document.fullscreenElement) {
    e.preventDefault();
    sparkEngine.stopSession();
    return;
  }
  const tag = (document.activeElement as HTMLElement | null)?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') return;
  if (e.code === 'KeyM' && !e.ctrlKey && !e.metaKey && !e.altKey) {
    e.preventDefault();
    audioEngine.toggleMute();
  }
});

const gatekeeperController = initGatekeeper(sparkEngine, switchMainModule);
reopenBreachProtocol = gatekeeperController.reopenBreach;
const bootSystemGatekeeper = gatekeeperController.bootInstant;

// Wire Workspace Clearance Bar & Achievements Modal
const openAchBtn = document.getElementById('btn-open-achievements');
const closeAchBtn = document.getElementById('btn-close-achievements');
const achModal = document.getElementById('achievements-modal');
const bioStateBtn = document.getElementById('clearance-bio-state');
const modalBreachBtn = document.getElementById('btn-modal-breach');
const modalResetBtn = document.getElementById('btn-modal-reset-progress');
let resetConfirmArmed = false;
let resetConfirmTimer: number | null = null;

openAchBtn?.addEventListener('click', () => progressionEngine.openAchievementsModal(openAchBtn));
closeAchBtn?.addEventListener('click', () => progressionEngine.closeAchievementsModal());
achModal?.addEventListener('click', (e) => {
  if (e.target === achModal) {
    progressionEngine.closeAchievementsModal();
  }
});
bioStateBtn?.addEventListener('click', () => {
  audioEngine.playClick();
  gatekeeperController.reopenBreach();
});
modalBreachBtn?.addEventListener('click', () => {
  progressionEngine.closeAchievementsModal();
  gatekeeperController.reopenBreach();
});
modalResetBtn?.addEventListener('click', () => {
  if (!resetConfirmArmed) {
    resetConfirmArmed = true;
    modalResetBtn.textContent = 'Confirm Reset Progress?';
    if (resetConfirmTimer !== null) window.clearTimeout(resetConfirmTimer);
    resetConfirmTimer = window.setTimeout(() => {
      resetConfirmArmed = false;
      modalResetBtn.textContent = 'Reset Rank & Badges';
    }, 3500);
    return;
  }
  if (resetConfirmTimer !== null) {
    window.clearTimeout(resetConfirmTimer);
    resetConfirmTimer = null;
  }
  resetConfirmArmed = false;
  modalResetBtn.textContent = 'Reset Rank & Badges';
  progressionEngine.resetAllProgress();
});

progressionEngine.syncDom();
startTelemetryLoop();

// Expose compatibility globals
Object.assign(window, {
  audioEngine,
  sparkEngine,
  progressionEngine,
  terminalExec,
  handleTerminalSubmit,
  switchMainModule,
  bootSystemGatekeeper,
  exportSingleFileSelf
});
