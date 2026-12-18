import { audioEngine } from './audio';
import { progressionEngine } from './progression';
import { SparkStreamEngine } from './sparkEngine';
import { markSessionStart, recordTelemetryEvent } from './telemetry';

export const DECODED_BIO_TEXT =
  'Recent graduate in Art and Design of Video Games with a major in Programming, eager to contribute technical ability in game development. Proven experience through internship work on special simulation projects, with strong foundations in C++ and Unreal Engine 5.';

const HEX_POOL = ['1C', '55', 'BD', 'E9', '7A'] as const;
const CIPHER_GLYPHS = 'XFKQZ#%&@!*+=[]{}<>?/|~01∆⟦⟧';
const MATRIX_SIZE = 4;
const BUFFER_CAPACITY = 4;

type BreachPhase = 'PLAYING' | 'FAILED' | 'DECRYPTED';
type TargetModule = 'SPARK' | 'SYSTEM' | 'KEEP';

interface BreachPuzzle {
  matrix: string[][];
  target: string[];
}

export interface GatekeeperController {
  bootInstant: () => void;
  reopenBreach: () => void;
}

function pickRandom<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function generateSolvablePuzzle(): BreachPuzzle {
  const shuffled = [...HEX_POOL].sort(() => Math.random() - 0.5);
  const target = [shuffled[0], shuffled[1], shuffled[2]];

  const c0 = Math.floor(Math.random() * MATRIX_SIZE);
  const r1 = 1 + Math.floor(Math.random() * (MATRIX_SIZE - 1));
  const cChoices = [0, 1, 2, 3].filter((c) => c !== c0);
  const c2 = pickRandom(cChoices);

  const matrix: string[][] = Array.from({ length: MATRIX_SIZE }, () =>
    Array.from({ length: MATRIX_SIZE }, () => pickRandom(HEX_POOL))
  );

  // Ensure Row 0 doesn't create a false-start trap with target[0]
  for (let c = 0; c < MATRIX_SIZE; c++) {
    if (c !== c0 && matrix[0][c] === target[0]) {
      matrix[0][c] = pickRandom(HEX_POOL.filter((h) => h !== target[0]));
    }
  }

  // Ensure Column c0 doesn't create a false-step trap with target[1]
  for (let r = 0; r < MATRIX_SIZE; r++) {
    if (r !== r1 && matrix[r][c0] === target[1]) {
      matrix[r][c0] = pickRandom(HEX_POOL.filter((h) => h !== target[1]));
    }
  }

  matrix[0][c0] = target[0];
  matrix[r1][c0] = target[1];
  matrix[r1][c2] = target[2];

  return { matrix, target };
}

function buildCipherMask(length: number): string {
  let out = '';
  for (let i = 0; i < length; i++) {
    const ch = DECODED_BIO_TEXT[i];
    if (ch === ' ') {
      out += i % 7 === 0 ? ' ' : CIPHER_GLYPHS[(i * 7 + 3) % CIPHER_GLYPHS.length];
    } else {
      out += CIPHER_GLYPHS[(i * 13 + 5) % CIPHER_GLYPHS.length];
    }
  }
  return out;
}

const STATIC_CIPHER_MASK = buildCipherMask(DECODED_BIO_TEXT.length);

function computeSequenceMatchCount(buffer: string[], target: string[]): number {
  if (buffer.length === 0) return 0;

  // Full contiguous match anywhere in buffer = 100% (3/3)
  for (let start = 0; start <= buffer.length - target.length; start++) {
    let allMatch = true;
    for (let k = 0; k < target.length; k++) {
      if (buffer[start + k] !== target[k]) {
        allMatch = false;
        break;
      }
    }
    if (allMatch) return target.length;
  }

  // Longest active suffix of buffer matching a prefix of target
  const maxPrefix = Math.min(buffer.length, target.length - 1);
  for (let len = maxPrefix; len >= 1; len--) {
    let matches = true;
    const offset = buffer.length - len;
    for (let k = 0; k < len; k++) {
      if (buffer[offset + k] !== target[k]) {
        matches = false;
        break;
      }
    }
    if (matches) return len;
  }

  return 0;
}

export function initGatekeeper(
  sparkEngine: SparkStreamEngine,
  switchMainModule: (mod: 'SPARK' | 'SYSTEM' | 'DUAL') => void
): GatekeeperController {
  let puzzle = generateSolvablePuzzle();
  let buffer: string[] = [];
  let usedCells = new Set<string>();
  let activeAxis: 'ROW' | 'COL' = 'ROW';
  let activeIndex = 0;
  let phase: BreachPhase = 'PLAYING';
  let hasEnteredWorkspace = false;
  let isExitingGatekeeper = false;
  let transitionTimers: number[] = [];
  let decodeRafIds: number[] = [];
  let transitionToken = 0;

  const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isDesktopRestoredLayout = () =>
    window.matchMedia('(min-width: 1181px) and (min-height: 721px) and (hover: hover) and (pointer: fine)').matches;
  const SCRAMBLE_CHARS = '0123456789ABCDEF#%$*+=';

  function clearGateTransitions(): void {
    transitionToken += 1;
    for (const id of transitionTimers) window.clearTimeout(id);
    transitionTimers = [];
    for (const id of decodeRafIds) window.cancelAnimationFrame(id);
    decodeRafIds = [];
  }

  function scheduleGateTimer(fn: () => void, ms: number): void {
    const id = window.setTimeout(() => {
      transitionTimers = transitionTimers.filter((t) => t !== id);
      fn();
    }, ms);
    transitionTimers.push(id);
  }

  function decodeElementText(el: HTMLElement | null, finalText: string, durationMs = 420): void {
    if (!el) return;
    if (prefersReducedMotion() || finalText.length === 0) {
      el.textContent = finalText;
      return;
    }
    const token = transitionToken;
    const start = performance.now();
    const len = finalText.length;

    const tick = (now: number) => {
      if (token !== transitionToken || !el.isConnected) return;
      const progress = Math.min(1, (now - start) / durationMs);
      if (progress >= 1) {
        el.textContent = finalText;
        return;
      }
      const eased = 1 - Math.pow(1 - progress, 1.35);
      const resolved = Math.floor(eased * len);
      const step = Math.floor(now / 78);
      let out = '';
      for (let i = 0; i < len; i++) {
        const ch = finalText[i];
        if (i < resolved || ch === ' ') {
          out += ch;
        } else {
          out += SCRAMBLE_CHARS[(step + i * 7) % SCRAMBLE_CHARS.length];
        }
      }
      el.textContent = out;
      const rafId = window.requestAnimationFrame(tick);
      decodeRafIds.push(rafId);
    };

    const first = window.requestAnimationFrame(tick);
    decodeRafIds.push(first);
  }

  const gate = document.getElementById('layer-3-gatekeeper');
  document.body.classList.toggle('gatekeeper-open', Boolean(gate && !gate.classList.contains('dismissed')));
  const chassis = document.getElementById('gatekeeper-chassis');
  const card = document.querySelector('#layer-3-gatekeeper .gatekeeper-box') as HTMLElement | null;
  const terminalWindow = document.querySelector('#layer-3-gatekeeper .gatekeeper-terminal-window') as HTMLElement | null;
  const phosphorGlow = document.getElementById('gatekeeper-phosphor-glow');
  const headingEl = document.getElementById('gatekeeper-heading');
  const subtitleEl = document.getElementById('gatekeeper-subtitle');
  const bioLabelEl = document.getElementById('gatekeeper-bio-label-text');
  const bioBoxEl = document.querySelector('#layer-3-gatekeeper .gatekeeper-bio') as HTMLElement | null;
  const cipherDisplay = document.getElementById('gatekeeper-cipher-display');

  const breachConsole = document.getElementById('breach-console');
  const axisBadge = document.getElementById('breach-axis-badge');
  const targetSeqEl = document.getElementById('breach-target-seq');
  const bufferSlotsEl = document.getElementById('breach-buffer-slots');
  const matrixGridEl = document.getElementById('breach-matrix-grid');
  const resetBtn = document.getElementById('breach-reset-btn');

  const unlockedPanel = document.getElementById('breach-unlocked-panel');
  const enterPortfolioBtn = document.getElementById('btn-enter-portfolio');
  const enterGamesBtn = document.getElementById('btn-enter-games');
  const enterTerminalBtn = document.getElementById('btn-enter-terminal');
  const replayBreachBtn = document.getElementById('btn-replay-breach');
  const skipBtn = document.getElementById('btn-gatekeeper-skip');

  const pctTxt = document.getElementById('charge-percent-txt');
  const statusTxt = document.getElementById('charge-status-txt');
  const chassisBusTxt = document.getElementById('chassis-bus-state');

  function renderBioCipher(matchedCount: number): void {
    if (!cipherDisplay) return;
    cipherDisplay.replaceChildren();

    if (matchedCount >= puzzle.target.length) {
      const fullSpan = document.createElement('span');
      fullSpan.className = 'cipher-decoded-full';
      fullSpan.textContent = DECODED_BIO_TEXT;
      cipherDisplay.appendChild(fullSpan);
      return;
    }

    const ratio = matchedCount / puzzle.target.length;
    const revealLen = Math.floor(DECODED_BIO_TEXT.length * ratio);

    if (revealLen > 0) {
      const decodedSpan = document.createElement('span');
      decodedSpan.className = 'cipher-decoded-chunk';
      decodedSpan.textContent = DECODED_BIO_TEXT.slice(0, revealLen);
      cipherDisplay.appendChild(decodedSpan);
    }

    const lockedSpan = document.createElement('span');
    lockedSpan.className = 'cipher-locked-chunk';
    lockedSpan.textContent = STATIC_CIPHER_MASK.slice(revealLen);
    cipherDisplay.appendChild(lockedSpan);
  }

  function renderTargetSequence(matchedCount: number): void {
    if (!targetSeqEl) return;
    targetSeqEl.replaceChildren();
    puzzle.target.forEach((byte, idx) => {
      const chip = document.createElement('span');
      const isMatched = idx < matchedCount;
      chip.className = `breach-daemon-chip${isMatched ? ' matched' : ''}`;
      chip.textContent = isMatched ? `${byte} ✓` : byte;
      targetSeqEl.appendChild(chip);
    });
  }

  function renderBufferSlots(): void {
    if (!bufferSlotsEl) return;
    bufferSlotsEl.replaceChildren();
    for (let i = 0; i < BUFFER_CAPACITY; i++) {
      const slot = document.createElement('span');
      const val = buffer[i];
      slot.className = `breach-buffer-slot${val ? ' filled' : ''}${phase === 'FAILED' ? ' overflow' : ''}`;
      slot.textContent = val ?? '__';
      bufferSlotsEl.appendChild(slot);
    }
  }

  function isCellSelectable(r: number, c: number): boolean {
    if (phase !== 'PLAYING') return false;
    if (usedCells.has(`${r},${c}`)) return false;
    return activeAxis === 'ROW' ? r === activeIndex : c === activeIndex;
  }

  function renderMatrix(): void {
    if (!matrixGridEl) return;
    matrixGridEl.replaceChildren();

    // Column index header corner + C1..C4
    const corner = document.createElement('span');
    corner.className = 'breach-axis-corner';
    corner.setAttribute('aria-hidden', 'true');
    corner.textContent = activeAxis === 'ROW' ? `R${activeIndex + 1}` : `C${activeIndex + 1}`;
    matrixGridEl.appendChild(corner);

    for (let c = 0; c < MATRIX_SIZE; c++) {
      const colHead = document.createElement('span');
      const colActive = phase === 'PLAYING' && activeAxis === 'COL' && activeIndex === c;
      colHead.className = `breach-axis-head${colActive ? ' active' : ''}`;
      colHead.setAttribute('aria-hidden', 'true');
      colHead.textContent = `C${c + 1}`;
      matrixGridEl.appendChild(colHead);
    }

    for (let r = 0; r < MATRIX_SIZE; r++) {
      const rowHead = document.createElement('span');
      const rowActive = phase === 'PLAYING' && activeAxis === 'ROW' && activeIndex === r;
      rowHead.className = `breach-axis-head${rowActive ? ' active' : ''}`;
      rowHead.setAttribute('aria-hidden', 'true');
      rowHead.textContent = `R${r + 1}`;
      matrixGridEl.appendChild(rowHead);

      for (let c = 0; c < MATRIX_SIZE; c++) {
        const val = puzzle.matrix[r][c];
        const key = `${r},${c}`;
        const used = usedCells.has(key);
        const selectable = isCellSelectable(r, c);

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'breach-cell';
        if (selectable) btn.classList.add('is-selectable');
        if (used) btn.classList.add('is-used');
        if (phase === 'FAILED') btn.classList.add('is-failed');

        btn.dataset.row = String(r);
        btn.dataset.col = String(c);
        btn.setAttribute('aria-disabled', String(!selectable));
        btn.setAttribute(
          'aria-label',
          `Row ${r + 1} Column ${c + 1}, byte ${val}${used ? ', already used' : selectable ? ', selectable' : ', locked'}`
        );
        btn.textContent = used ? '--' : val;

        btn.addEventListener('click', () => handleCellActivate(r, c, btn));
        btn.addEventListener('keydown', (e) => handleCellKeydown(e, r, c));

        matrixGridEl.appendChild(btn);
      }
    }
  }

  function handleCellKeydown(e: KeyboardEvent, r: number, c: number): void {
    let nr = r;
    let nc = c;
    if (e.key === 'ArrowUp') nr = (r + MATRIX_SIZE - 1) % MATRIX_SIZE;
    else if (e.key === 'ArrowDown') nr = (r + 1) % MATRIX_SIZE;
    else if (e.key === 'ArrowLeft') nc = (c + MATRIX_SIZE - 1) % MATRIX_SIZE;
    else if (e.key === 'ArrowRight') nc = (c + 1) % MATRIX_SIZE;
    else return;

    e.preventDefault();
    const targetBtn = matrixGridEl?.querySelector<HTMLButtonElement>(
      `.breach-cell[data-row="${nr}"][data-col="${nc}"]`
    );
    targetBtn?.focus();
  }

  function restartClass(el: HTMLElement | null, className: string): void {
    if (!el || prefersReducedMotion()) return;
    el.classList.remove(className);
    void el.offsetWidth;
    el.classList.add(className);
  }

  function syncUiState(animateUnlock = false): void {
    const matched = computeSequenceMatchCount(buffer, puzzle.target);
    const pct = phase === 'DECRYPTED' ? 100 : Math.round((matched / puzzle.target.length) * 100);

    renderBioCipher(phase === 'DECRYPTED' ? puzzle.target.length : matched);
    renderTargetSequence(phase === 'DECRYPTED' ? puzzle.target.length : matched);
    renderBufferSlots();
    renderMatrix();

    chassis?.classList.toggle('is-overcharging', phase === 'PLAYING' && matched > 0);
    chassis?.classList.toggle('is-unlocked', phase === 'DECRYPTED');
    chassis?.classList.toggle('is-breach-failed', phase === 'FAILED');
    card?.classList.toggle('is-overcharging', phase === 'PLAYING' && matched > 0);
    card?.classList.toggle('is-unlocked', phase === 'DECRYPTED');

    if (phosphorGlow) {
      phosphorGlow.style.opacity = phase === 'DECRYPTED' ? '0.95' : matched > 0 ? String(0.35 + matched * 0.2) : '0.25';
    }

    if (pctTxt) pctTxt.textContent = `${pct}%`;

    if (phase === 'PLAYING') {
      if (headingEl) headingEl.textContent = 'IDENTITY: UNKNOWN';
      if (subtitleEl) subtitleEl.textContent = '// BREACH PROTOCOL · DECRYPT BIO //';
      if (bioLabelEl) bioLabelEl.textContent = 'ENCRYPTED_STREAM // MATCH 3-BYTE DAEMON TO DECODE';
      if (axisBadge) {
        axisBadge.textContent = activeAxis === 'ROW' ? `SELECT FROM ROW ${activeIndex + 1}` : `SELECT FROM COL ${activeIndex + 1}`;
        axisBadge.style.color = 'var(--hacker-green)';
        axisBadge.style.borderColor = 'var(--border-green)';
      }
      if (statusTxt) {
        statusTxt.textContent =
          matched > 0
            ? `STATUS: DECRYPTING [${matched}/${puzzle.target.length}]`
            : `STATUS: WAITING (ROW ${activeIndex + 1})`;
        statusTxt.style.color = matched > 0 ? 'var(--hacker-green)' : 'var(--crimson-text)';
      }
      if (chassisBusTxt) chassisBusTxt.textContent = matched > 0 ? 'BREACHING' : 'LOCKED';

      breachConsole?.classList.remove('hidden', 'is-exiting');
      unlockedPanel?.classList.add('hidden');
      unlockedPanel?.classList.remove('is-revealing');
      bioBoxEl?.classList.remove('is-unlock-reveal');
      headingEl?.classList.remove('is-unlock-text-fade');
      subtitleEl?.classList.remove('is-unlock-text-fade');
      terminalWindow?.style.removeProperty('--breach-locked-height');
      skipBtn?.classList.remove('hidden');
    } else if (phase === 'FAILED') {
      if (axisBadge) {
        axisBadge.textContent = 'BUFFER OVERFLOW · RESET MATRIX';
        axisBadge.style.color = 'var(--crimson-text)';
        axisBadge.style.borderColor = 'var(--crimson-red)';
      }
      if (statusTxt) {
        statusTxt.textContent = 'STATUS: BUFFER OVERFLOW · PRESS RESET';
        statusTxt.style.color = 'var(--crimson-text)';
      }
      if (chassisBusTxt) chassisBusTxt.textContent = 'FAULT';

      breachConsole?.classList.remove('hidden', 'is-exiting');
      unlockedPanel?.classList.add('hidden');
      unlockedPanel?.classList.remove('is-revealing');
      skipBtn?.classList.remove('hidden');
    } else {
      const targetHeading = 'IDENTITY: CHRISTIAN JIMÉNEZ MACHUCA';
      const targetSubtitle = '// DECRYPTION COMPLETE · CLEARANCE GRANTED //';
      const targetBioLabel = 'DECRYPTED_PROFILE // READ AT YOUR PACE';

      if (animateUnlock && !prefersReducedMotion()) {
        const token = transitionToken;
        if (headingEl) {
          headingEl.textContent = targetHeading;
          restartClass(headingEl, 'is-unlock-text-fade');
        }
        if (subtitleEl) {
          subtitleEl.textContent = targetSubtitle;
          restartClass(subtitleEl, 'is-unlock-text-fade');
        }
        decodeElementText(bioLabelEl, targetBioLabel, 900);
        restartClass(bioBoxEl, 'is-unlock-reveal');

        if (statusTxt) {
          statusTxt.textContent = 'STATUS: DECRYPTED ✓';
          statusTxt.style.color = 'var(--hacker-green)';
          decodeElementText(statusTxt, 'STATUS: DECRYPTED ✓', 860);
        }
        if (chassisBusTxt) chassisBusTxt.textContent = 'ACTIVE';

        // Quietly fade out matrix inside the locked card height before revealing unlocked actions
        breachConsole?.classList.add('is-exiting');
        skipBtn?.classList.add('hidden');

        scheduleGateTimer(() => {
          if (token !== transitionToken || phase !== 'DECRYPTED') return;
          breachConsole?.classList.add('hidden');
          breachConsole?.classList.remove('is-exiting');
          unlockedPanel?.classList.remove('hidden');
          restartClass(unlockedPanel, 'is-revealing');
          enterPortfolioBtn?.focus({ preventScroll: true });
        }, 720);
      } else {
        if (headingEl) headingEl.textContent = targetHeading;
        if (subtitleEl) subtitleEl.textContent = targetSubtitle;
        if (bioLabelEl) bioLabelEl.textContent = targetBioLabel;
        if (statusTxt) {
          statusTxt.textContent = 'STATUS: DECRYPTED ✓';
          statusTxt.style.color = 'var(--hacker-green)';
        }
        if (chassisBusTxt) chassisBusTxt.textContent = 'ACTIVE';

        breachConsole?.classList.add('hidden');
        breachConsole?.classList.remove('is-exiting');
        unlockedPanel?.classList.remove('hidden');
        skipBtn?.classList.add('hidden');
        if (animateUnlock) {
          enterPortfolioBtn?.focus({ preventScroll: true });
        }
      }
    }
  }

  function handleCellActivate(r: number, c: number, cellBtn: HTMLButtonElement): void {
    if (phase !== 'PLAYING') return;

    if (!isCellSelectable(r, c)) {
      audioEngine.playBreachError();
      if (statusTxt) {
        statusTxt.textContent =
          activeAxis === 'ROW'
            ? `LOCKED: PICK FROM ROW ${activeIndex + 1}`
            : `LOCKED: PICK FROM COL ${activeIndex + 1}`;
        statusTxt.style.color = 'var(--crimson-text)';
      }
      cellBtn.classList.add('cell-shake');
      window.setTimeout(() => cellBtn.classList.remove('cell-shake'), 220);
      return;
    }

    const val = puzzle.matrix[r][c];
    const prevMatch = computeSequenceMatchCount(buffer, puzzle.target);

    usedCells.add(`${r},${c}`);
    buffer.push(val);

    // Alternate axis: Row -> Column (c), Column -> Row (r)
    if (activeAxis === 'ROW') {
      activeAxis = 'COL';
      activeIndex = c;
    } else {
      activeAxis = 'ROW';
      activeIndex = r;
    }

    const newMatch = computeSequenceMatchCount(buffer, puzzle.target);

    if (newMatch >= puzzle.target.length) {
      clearGateTransitions();
      if (isDesktopRestoredLayout() && terminalWindow) {
        const lockedHeight = Math.round(terminalWindow.getBoundingClientRect().height);
        if (lockedHeight > 0) {
          terminalWindow.style.setProperty('--breach-locked-height', `${lockedHeight}px`);
        }
      }
      phase = 'DECRYPTED';
      audioEngine.playBoot();
      recordTelemetryEvent('BIO_DECRYPTED', `Breach solved in ${buffer.length} moves`);
      progressionEngine.recordBioDecrypted(buffer.length);
      syncUiState(true);
      return;
    }

    if (buffer.length >= BUFFER_CAPACITY) {
      phase = 'FAILED';
      audioEngine.playBreachError();
      recordTelemetryEvent('BREACH_OVERFLOW', 'Buffer overflow on entry matrix');
      syncUiState();
      resetBtn?.focus({ preventScroll: true });
      return;
    }

    audioEngine.playHexSelect(newMatch > prevMatch);
    syncUiState();

    // Keep keyboard focus smooth inside the newly unlocked axis
    const nextCell = matrixGridEl?.querySelector<HTMLButtonElement>('.breach-cell.is-selectable');
    if (document.activeElement && matrixGridEl?.contains(document.activeElement)) {
      nextCell?.focus({ preventScroll: true });
    }
  }

  function resetPuzzle(keepFocus = true): void {
    clearGateTransitions();
    isExitingGatekeeper = false;
    puzzle = generateSolvablePuzzle();
    buffer = [];
    usedCells = new Set<string>();
    activeAxis = 'ROW';
    activeIndex = 0;
    phase = 'PLAYING';
    audioEngine.playClick();
    syncUiState(false);
    if (keepFocus) {
      matrixGridEl?.querySelector<HTMLButtonElement>('.breach-cell.is-selectable')?.focus({ preventScroll: true });
    }
  }

  function finalizeWorkspaceEntry(target: TargetModule, animateWorkspace: boolean): void {
    const workspace = document.getElementById('layer-1-matrix');
    document.body.classList.remove('gatekeeper-open');

    if (animateWorkspace && workspace && !prefersReducedMotion()) {
      restartClass(workspace, 'workspace-entering');
      scheduleGateTimer(() => workspace.classList.remove('workspace-entering'), 1120);
    }

    sparkEngine.unlockAndStart();

    if (target === 'SPARK') {
      switchMainModule('SPARK');
      document.getElementById('tab-spark')?.focus({ preventScroll: true });
    } else if (target === 'SYSTEM') {
      switchMainModule('SYSTEM');
      document.getElementById('terminal-input')?.focus({ preventScroll: true });
    } else {
      document.getElementById('tab-spark')?.focus({ preventScroll: true });
    }
  }

  function enterWorkspace(target: TargetModule, bypassed = false, instant = false): void {
    if (isExitingGatekeeper && !instant) return;

    audioEngine.initContext();
    audioEngine.playClick();

    if (bypassed) {
      progressionEngine.recordBioBypassed();
      recordTelemetryEvent('FAST_ENTRY', 'Direct visitor bypass used');
    } else {
      recordTelemetryEvent('PORTFOLIO_ENTER', `Entered workspace (${target})`);
    }

    if (!hasEnteredWorkspace) {
      hasEnteredWorkspace = true;
      markSessionStart();
    }

    clearGateTransitions();

    if (instant || prefersReducedMotion() || !gate || gate.classList.contains('dismissed')) {
      isExitingGatekeeper = false;
      if (gate) {
        gate.classList.remove('is-exiting');
        gate.classList.add('dismissed');
        gate.setAttribute('aria-hidden', 'true');
      }
      finalizeWorkspaceEntry(target, false);
      return;
    }

    isExitingGatekeeper = true;
    const token = transitionToken;
    gate.classList.add('is-exiting');

    // Softly cross-dissolve into the workspace while the gatekeeper fades away
    scheduleGateTimer(() => {
      if (token !== transitionToken) return;
      finalizeWorkspaceEntry(target, true);
    }, 460);

    scheduleGateTimer(() => {
      if (token !== transitionToken) return;
      isExitingGatekeeper = false;
      gate.classList.add('dismissed');
      gate.classList.remove('is-exiting');
      gate.setAttribute('aria-hidden', 'true');
    }, 960);
  }

  function reopenBreach(): void {
    if (!gate) return;
    clearGateTransitions();
    isExitingGatekeeper = false;
    sparkEngine.pauseAllGames();
    resetPuzzle(false);
    gate.classList.remove('dismissed', 'is-exiting');
    gate.setAttribute('aria-hidden', 'false');
    document.body.classList.add('gatekeeper-open');
    document.getElementById('layer-1-matrix')?.classList.remove('workspace-entering');
    matrixGridEl?.querySelector<HTMLButtonElement>('.breach-cell.is-selectable')?.focus({ preventScroll: true });
  }

  resetBtn?.addEventListener('click', () => resetPuzzle(true));
  replayBreachBtn?.addEventListener('click', () => resetPuzzle(true));
  enterPortfolioBtn?.addEventListener('click', () => enterWorkspace('KEEP', false));
  enterGamesBtn?.addEventListener('click', () => enterWorkspace('SPARK', false));
  enterTerminalBtn?.addEventListener('click', () => enterWorkspace('SYSTEM', false));
  skipBtn?.addEventListener('click', () => enterWorkspace('KEEP', true));

  window.addEventListener('keydown', (e) => {
    if (!gate || gate.classList.contains('dismissed')) return;
    if ((e.key === 'r' || e.key === 'R') && phase !== 'DECRYPTED' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      resetPuzzle(true);
    }
  });

  // Initial render
  syncUiState(false);

  return {
    bootInstant: () => enterWorkspace('KEEP', true, true),
    reopenBreach
  };
}
