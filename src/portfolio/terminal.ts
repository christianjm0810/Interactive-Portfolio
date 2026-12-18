import { audioEngine } from './audio';
import { ACHIEVEMENTS, progressionEngine } from './progression';
import { SparkStreamEngine } from './sparkEngine';
import { recordTelemetryEvent } from './telemetry';

const DECODE_GLYPHS = '0123456789ABCDEF#%@$*+!';
const MAX_CHAIN_STEPS = 5;
const CHAIN_STEP_DELAY_MS = 380;
const NAV_TRANSITION_DELAY_MS = 460;
const HEADER_DECODE_MS = 460;
const BODY_DECODE_MS = 420;
const LINE_STAGGER_MS = 45;
const MAX_LINE_STAGGER_MS = 420;

function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function appendLine(parent: HTMLElement, text: string, color = 'var(--text-secondary)', bold = false): HTMLDivElement {
  const div = document.createElement('div');
  div.style.color = color;
  if (bold) div.style.fontWeight = '700';
  div.textContent = text;
  parent.appendChild(div);
  return div;
}

function scrollTerminalBottom(): void {
  const termOut = document.getElementById('terminal-output');
  if (termOut) {
    termOut.scrollTop = termOut.scrollHeight;
  }
  const scrollRegion = document.getElementById('terminal-scroll-region');
  if (scrollRegion) {
    scrollRegion.scrollTop = scrollRegion.scrollHeight;
  }
}

function getNextGuidedHint(): string {
  const snap = progressionEngine.getState();
  const has = (id: string) => snap.unlockedIds.includes(id);

  if (!has('shell_explorer')) {
    const remaining = Math.max(1, 3 - snap.commandsRun.length);
    return remaining > 1
      ? 'Hint: chain commands with && (e.g. "nmap && bio && skills") to unlock Shell Explorer.'
      : 'Hint: run 1 more distinct command (e.g. "skills" or "projects") to unlock Shell Explorer.';
  }
  if (!has('bench_overclock')) {
    return 'Hint: run "benchmark" (or "rank && benchmark") to unlock Benchmark Overclock.';
  }
  if (!snap.bioDecrypted) {
    return 'Hint: run "breach" to decrypt the entry bio matrix and claim Cipher Cracker.';
  }
  if (!has('playtester')) {
    return 'Hint: run "spark 1" to transition into My Videogames and unlock Playtester.';
  }
  if (!has('full_arsenal')) {
    const missing = [0, 1, 2].find((idx) => !snap.gamesVisited.includes(idx));
    return `Hint: inspect slot ${missing !== undefined ? missing + 1 : 2} with "spark ${missing !== undefined ? missing + 1 : 2}" to unlock Full Arsenal.`;
  }
  if (!has('zero_trace')) {
    return 'Hint: run "breach" and solve the daemon in 3 exact moves for Zero-Trace Operator.';
  }
  return 'All 6 clearances verified. Chain any commands with &&.';
}

export function createTerminalExecutor(
  sparkEngine: SparkStreamEngine,
  switchMainModule: (mod: 'SPARK' | 'SYSTEM' | 'DUAL') => void,
  onOpenBreach?: () => void
): (rawCmd: string) => void {
  let cmdPulseTimer: number | null = null;
  let activeChainToken = 0;
  let pendingTimers: number[] = [];
  let activeRafIds: number[] = [];

  function cancelPendingEffects(): void {
    activeChainToken += 1;
    for (const id of pendingTimers) window.clearTimeout(id);
    pendingTimers = [];
    for (const id of activeRafIds) window.cancelAnimationFrame(id);
    activeRafIds = [];
  }

  function scheduleTimer(fn: () => void, delayMs: number): void {
    const id = window.setTimeout(() => {
      pendingTimers = pendingTimers.filter((t) => t !== id);
      fn();
    }, delayMs);
    pendingTimers.push(id);
  }

  function scrambleString(finalText: string, resolvedCount: number, now: number, seed: number): string {
    const len = finalText.length;
    const tick = Math.floor(now / 42);
    let out = '';
    for (let i = 0; i < len; i++) {
      const ch = finalText[i];
      if (i < resolvedCount || ch === ' ' || ch === '\t' || ch === '\n') {
        out += ch;
      } else {
        out += DECODE_GLYPHS[(tick + i * 7 + seed) % DECODE_GLYPHS.length];
      }
    }
    return out;
  }

  // Fixed-length text scramble via text node (XSS-safe, preserves clickable links & zero reflow)
  function decodeTextNode(
    node: Text,
    finalText: string,
    durationMs = BODY_DECODE_MS,
    delayMs = 0
  ): void {
    if (prefersReducedMotion() || finalText.length === 0) {
      node.nodeValue = finalText;
      return;
    }

    const tokenAtStart = activeChainToken;
    const len = finalText.length;
    const seed = Math.floor(Math.random() * DECODE_GLYPHS.length);
    const startTime = performance.now() + delayMs;

    node.nodeValue = scrambleString(finalText, 0, performance.now(), seed);

    const frame = (now: number) => {
      if (tokenAtStart !== activeChainToken || !node.isConnected) {
        return;
      }
      if (now < startTime) {
        node.nodeValue = scrambleString(finalText, 0, now, seed);
        const rafId = window.requestAnimationFrame(frame);
        activeRafIds.push(rafId);
        return;
      }
      const progress = Math.min(1, (now - startTime) / durationMs);
      if (progress >= 1) {
        node.nodeValue = finalText;
        return;
      }
      const resolvedCount = Math.floor(progress * len);
      node.nodeValue = scrambleString(finalText, resolvedCount, now, seed);
      const rafId = window.requestAnimationFrame(frame);
      activeRafIds.push(rafId);
    };

    const firstId = window.requestAnimationFrame(frame);
    activeRafIds.push(firstId);
  }

  // Decodes all text nodes inside an element (headers, structured rows, links, and body copy)
  function decodeElementTree(
    el: HTMLElement,
    durationMs = BODY_DECODE_MS,
    delayMs = 0
  ): void {
    if (prefersReducedMotion()) return;
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const textNodes: Text[] = [];
    let current = walker.nextNode();
    while (current) {
      if (current.nodeType === Node.TEXT_NODE && current.nodeValue && current.nodeValue.trim().length > 0) {
        textNodes.push(current as Text);
      }
      current = walker.nextNode();
    }
    textNodes.forEach((node) => {
      decodeTextNode(node, node.nodeValue ?? '', durationMs, delayMs);
    });
  }

  function appendDecodedLine(
    parent: HTMLElement,
    text: string,
    color = 'var(--text-secondary)',
    bold = false,
    durationMs = HEADER_DECODE_MS,
    delayMs = 0
  ): HTMLDivElement {
    const div = appendLine(parent, text, color, bold);
    decodeElementTree(div, durationMs, delayMs);
    return div;
  }

  function lineDelay(index: number): number {
    return Math.min(MAX_LINE_STAGGER_MS, index * LINE_STAGGER_MS);
  }

  function triggerModuleEnterPulse(moduleId: string): void {
    if (prefersReducedMotion()) return;
    const el = document.getElementById(moduleId);
    if (!el) return;
    el.classList.remove('terminal-module-enter');
    void el.offsetWidth;
    el.classList.add('terminal-module-enter');
    scheduleTimer(() => el.classList.remove('terminal-module-enter'), 480);
  }

  function triggerSystemChassisPulse(): void {
    const systemChassis = document.getElementById('module-system');
    const systemState = document.getElementById('system-chassis-state');
    const sparkChassis = document.getElementById('module-spark');
    const workstation = document.getElementById('layer-1-matrix');
    if (!systemChassis) return;

    if (cmdPulseTimer !== null) {
      window.clearTimeout(cmdPulseTimer);
      cmdPulseTimer = null;
    }

    systemChassis.classList.add('is-cmd-pulse');
    workstation?.classList.add('is-workstation-active');
    if (systemState) systemState.textContent = 'EXEC';

    cmdPulseTimer = window.setTimeout(() => {
      cmdPulseTimer = null;
      systemChassis.classList.remove('is-cmd-pulse');
      const sparkActive = Boolean(sparkChassis?.classList.contains('is-session-active'));
      if (!sparkActive) {
        workstation?.classList.remove('is-workstation-active');
      }
      if (systemState) {
        systemState.textContent = systemChassis.contains(document.activeElement) ? 'ACTIVE' : 'STANDBY';
      }
    }, 640);
  }

  function runSingleCommand(
    stepCmd: string,
    termOut: HTMLElement,
    token: number,
    stepMeta?: { index: number; total: number }
  ): { ok: boolean; cleared?: boolean; deferredNav?: boolean } {
    recordTelemetryEvent('SYS_EXEC', stepCmd);
    triggerSystemChassisPulse();
    progressionEngine.recordTerminalCommand(stepCmd);

    const clean = stepCmd.toLowerCase();

    if (clean === 'clear' || clean === 'cls') {
      cancelPendingEffects();
      termOut.replaceChildren();
      return { ok: true, cleared: true };
    }

    const respLine = document.createElement('div');
    respLine.className = 'terminal-resp-block';
    respLine.style.marginBottom = '8px';

    let baseDelay = 0;
    if (stepMeta && stepMeta.total > 1) {
      const stepTag = document.createElement('div');
      stepTag.className = 'terminal-step-tag';
      stepTag.textContent = `[STEP ${stepMeta.index}/${stepMeta.total}] ${stepCmd}`;
      respLine.appendChild(stepTag);
      decodeElementTree(stepTag, 360, 0);
      baseDelay = 40;
    }

    let ok = true;
    let deferredNav = false;

    switch (clean) {
      case 'help':
      case 'ayuda': {
        appendDecodedLine(respLine, '[!] COMANDOS DE CONSOLA DISPONIBLES:', 'var(--crimson-text)', true, HEADER_DECODE_MS, baseDelay);
        const cmds: Array<[string, string]> = [
          ['bio', 'Información biográfica y credenciales de Christian Jiménez Machuca.'],
          ['skills', 'Stack técnico (C++20, Unreal Engine, WebGL, GLSL, físicas deterministas).'],
          ['projects', 'Desglose de arquitectura de juegos y proyectos de simulación.'],
          ['rank', 'Shows your current Hacker Rank, XP, and Clearance status.'],
          ['achievements', 'Lists unlocked and locked hacker achievements.'],
          ['breach', 'Re-opens the Breach Protocol hex matrix minigame.'],
          ['matrix', 'Ejecuta lluvia digital verde en consola.'],
          ['nmap', 'Escaneo de módulos y estado de sesión local.'],
          ['benchmark', 'Test de cálculo vectorial (200k operaciones).'],
          ['spark [1|2|3]', 'Cambia al juego solicitado en My Videogames.'],
          ['contact', 'Enlaces de correo y GitHub.'],
          ['clear', 'Limpia el historial de la terminal.']
        ];
        cmds.forEach(([name, desc], i) => {
          const row = document.createElement('div');
          const bullet = document.createTextNode('• ');
          const nameEl = document.createElement('strong');
          nameEl.style.color = 'var(--hacker-green)';
          nameEl.textContent = name;
          const descText = document.createTextNode(`: ${desc}`);
          row.append(bullet, nameEl, descText);
          respLine.appendChild(row);
          decodeElementTree(row, BODY_DECODE_MS, baseDelay + lineDelay(i + 1));
        });
        appendDecodedLine(
          respLine,
          '• Tip: encadena hasta 5 comandos con && (ej: nmap && bio && skills).',
          'var(--text-muted)',
          false,
          BODY_DECODE_MS,
          baseDelay + MAX_LINE_STAGGER_MS
        );
        break;
      }

      case 'bio':
      case 'about': {
        appendDecodedLine(respLine, '// CHRISTIAN JIMÉNEZ MACHUCA //', 'var(--crimson-text)', true, HEADER_DECODE_MS, baseDelay);
        appendDecodedLine(
          respLine,
          'Recent graduate in Art and Design of Video Games with a major in Programming, eager to contribute technical ability in game development. Proven experience through internship work on special simulation projects, with strong foundations in C++, Unreal Engine 5, and full-stack web technologies.',
          'var(--text-secondary)',
          false,
          560,
          baseDelay + lineDelay(1)
        );
        break;
      }

      case 'skills':
      case 'stack': {
        appendDecodedLine(respLine, '// TECHNICAL SKILLS //', 'var(--crimson-text)', true, HEADER_DECODE_MS, baseDelay);
        appendDecodedLine(
          respLine,
          '• Programming Languages: C++ Programming, Blueprints Programming, HTML Programming, PHP with SQL Programming, Database Management using XAMPP ',
          'var(--text-secondary)',
          false,
          500,
          baseDelay + lineDelay(1)
        );
        appendDecodedLine(respLine, '• Game Engines: Unreal Engine 5, Unity.', 'var(--text-secondary)', false, BODY_DECODE_MS, baseDelay + lineDelay(2));
        appendDecodedLine(
          respLine,
          '• Specialties: AI Programming, Gameplay Mechanics.',
          'var(--text-secondary)',
          false,
          BODY_DECODE_MS,
          baseDelay + lineDelay(3)
        );
        break;
      }

      case 'projects':
      case 'proyectos': {
        appendDecodedLine(respLine, '// Game Projects //', 'var(--crimson-text)', true, HEADER_DECODE_MS, baseDelay);
        sparkEngine.sections.forEach((proj, idx) => {
          const row = document.createElement('div');
          const title = document.createElement('strong');
          title.style.color = 'var(--hacker-green)';
          title.textContent = `${idx + 1}. ${proj.title} (${proj.engine})`;
          row.append(title, document.createTextNode(`: ${proj.summary}`));
          respLine.appendChild(row);
          decodeElementTree(row, 500, baseDelay + lineDelay(idx + 1));
        });
        break;
      }

      case 'matrix': {
        appendDecodedLine(respLine, '[!] INJECTING DIGITAL PHOSPHOR RAIN...', 'var(--hacker-green)', true, HEADER_DECODE_MS, baseDelay);
        for (let m = 0; m < 5; m++) {
          const drop = document.createElement('div');
          drop.style.color = 'var(--hacker-green)';
          drop.style.fontSize = '11px';
          let str = '';
          for (let c = 0; c < 48; c++) {
            str += String.fromCharCode(33 + Math.floor(Math.random() * 90));
          }
          drop.textContent = str;
          respLine.appendChild(drop);
          decodeElementTree(drop, 440 + m * 60, baseDelay + lineDelay(m + 1));
        }
        break;
      }

      case 'nmap':
      case 'scan': {
        appendDecodedLine(respLine, 'ESTADO DE MÓDULOS DEL PORTAFOLIO:', 'var(--crimson-text)', true, HEADER_DECODE_MS, baseDelay);
        appendDecodedLine(respLine, '• MODULE [MY VIDEOGAMES]  -> READY ! (3 SLOTS)', 'var(--text-secondary)', false, BODY_DECODE_MS, baseDelay + lineDelay(1));
        appendDecodedLine(respLine, '• MODULE [TERMINAL SYSTEM] -> ACTIVE (SANDBOX XSS-SAFE)', 'var(--text-secondary)', false, BODY_DECODE_MS, baseDelay + lineDelay(2));
        appendDecodedLine(respLine, '• AUDIO ENGINE            -> WEB AUDIO API', 'var(--text-secondary)', false, BODY_DECODE_MS, baseDelay + lineDelay(3));
        appendDecodedLine(respLine, 'SYSTEM INTEGRITY: 100% VERIFIED', 'var(--hacker-green)', true, 500, baseDelay + lineDelay(4));
        break;
      }

      case 'benchmark':
      case 'bench': {
        const t0 = performance.now();
        let sum = 0;
        for (let i = 0; i < 200000; i++) {
          sum += Math.hypot(Math.sin(i), Math.cos(i));
        }
        const t1 = performance.now();
        appendDecodedLine(respLine, 'BENCHMARK COMPLETED:', 'var(--hacker-green)', true, HEADER_DECODE_MS, baseDelay);
        appendDecodedLine(
          respLine,
          `• 200,000 trigonometric operations (checksum ${sum.toFixed(0)})`,
          'var(--text-secondary)',
          false,
          BODY_DECODE_MS,
          baseDelay + lineDelay(1)
        );
        appendDecodedLine(respLine, `• Time: ${(t1 - t0).toFixed(2)} ms`, 'var(--crimson-text)', true, 460, baseDelay + lineDelay(2));
        break;
      }

      case 'spark':
      case 'spark 1':
      case 'spark 2':
      case 'spark 3': {
        const slotIndex = clean === 'spark 2' ? 1 : clean === 'spark 3' ? 2 : 0;
        const slotName =
          slotIndex === 1 ? 'Thalassophobia' : slotIndex === 2 ? 'Space Hunters' : 'Mission Ascend';
        appendDecodedLine(respLine, `[OK] Sent To My Videogames: ${slotName}.`, 'var(--hacker-green)', true, 420, baseDelay);
        deferredNav = true;
        const navigate = () => {
          if (token !== activeChainToken) return;
          switchMainModule('SPARK');
          sparkEngine.setGame(slotIndex);
          triggerModuleEnterPulse('module-spark');
        };
        if (prefersReducedMotion()) {
          navigate();
        } else {
          scheduleTimer(navigate, NAV_TRANSITION_DELAY_MS);
        }
        break;
      }

      case 'contact':
      case 'contacto': {
        appendDecodedLine(respLine, '// CANALES DE CONTACTO //', 'var(--crimson-text)', true, HEADER_DECODE_MS, baseDelay);
        const emailRow = document.createElement('div');
        emailRow.appendChild(document.createTextNode('• Email: '));
        const mailLink = document.createElement('a');
        mailLink.href = 'mailto:christianjm0810@gmail.com';
        mailLink.style.color = 'var(--hacker-green)';
        mailLink.textContent = 'christianjm0810@gmail.com';
        emailRow.appendChild(mailLink);
        decodeElementTree(emailRow, BODY_DECODE_MS, baseDelay + lineDelay(1));

        const ghRow = document.createElement('div');
        ghRow.appendChild(document.createTextNode('• GitHub: '));
        const ghLink = document.createElement('a');
        ghLink.href = 'https://github.com/christianjm0810';
        ghLink.target = '_blank';
        ghLink.rel = 'noopener noreferrer';
        ghLink.style.color = 'var(--hacker-green)';
        ghLink.textContent = 'github.com/christianjm0810';
        ghRow.appendChild(ghLink);
        decodeElementTree(ghRow, BODY_DECODE_MS, baseDelay + lineDelay(2));

        respLine.append(emailRow, ghRow);
        appendDecodedLine(respLine, '• Availability: C++ and Blueprints Videogame Programming.', 'var(--text-secondary)', false, BODY_DECODE_MS, baseDelay + lineDelay(3));
        break;
      }

      case 'rank':
      case 'xp': {
        const snap = progressionEngine.getState();
        const rank = progressionEngine.getCurrentRank();
        appendDecodedLine(respLine, '// HACKER CLEARANCE STATUS //', 'var(--crimson-text)', true, HEADER_DECODE_MS, baseDelay);
        appendDecodedLine(respLine, `• Rank: LVL ${rank.level} · ${rank.title}`, 'var(--hacker-green)', true, 460, baseDelay + lineDelay(1));
        appendDecodedLine(
          respLine,
          `• XP: ${snap.xp}${rank.nextXp !== null ? ` / ${rank.nextXp} (next tier)` : ' (MAX CLEARANCE)'}`,
          'var(--text-secondary)',
          false,
          BODY_DECODE_MS,
          baseDelay + lineDelay(2)
        );
        appendDecodedLine(
          respLine,
          `• Entry Bio: ${snap.bioDecrypted ? 'DECRYPTED ✓' : 'ENCRYPTED (run "breach" to crack)'}`,
          'var(--text-secondary)',
          false,
          BODY_DECODE_MS,
          baseDelay + lineDelay(3)
        );
        appendDecodedLine(
          respLine,
          `• Achievements: ${snap.unlockedIds.length}/${ACHIEVEMENTS.length} unlocked`,
          'var(--text-secondary)',
          false,
          BODY_DECODE_MS,
          baseDelay + lineDelay(4)
        );
        break;
      }

      case 'achievements':
      case 'logros': {
        const snap = progressionEngine.getState();
        appendDecodedLine(respLine, `// ACHIEVEMENTS (${snap.unlockedIds.length}/${ACHIEVEMENTS.length}) //`, 'var(--crimson-text)', true, HEADER_DECODE_MS, baseDelay);
        ACHIEVEMENTS.forEach((def, idx) => {
          const unlocked = snap.unlockedIds.includes(def.id);
          appendDecodedLine(
            respLine,
            `${unlocked ? '[✓]' : '[ ]'} ${def.title} (+${def.xp} XP) — ${def.desc}`,
            unlocked ? 'var(--hacker-green)' : 'var(--text-muted)',
            false,
            BODY_DECODE_MS,
            baseDelay + lineDelay(idx + 1)
          );
        });
        break;
      }

      case 'breach':
      case 'hack': {
        appendDecodedLine(respLine, '[OK] Launching Breach Protocol Matrix...', 'var(--hacker-green)', true, 420, baseDelay);
        deferredNav = true;
        const launch = () => {
          if (token !== activeChainToken) return;
          onOpenBreach?.();
        };
        if (prefersReducedMotion()) {
          launch();
        } else {
          scheduleTimer(launch, NAV_TRANSITION_DELAY_MS);
        }
        break;
      }

      default: {
        ok = false;
        const err = document.createElement('span');
        err.style.color = 'var(--crimson-text)';
        err.textContent = `Command unrecognized: '${stepCmd}'. WRITE HELP TO SEE COMMAND LIST.`;
        respLine.appendChild(err);
        decodeElementTree(err, 420, baseDelay);
        break;
      }
    }

    termOut.appendChild(respLine);
    while (termOut.childElementCount > 200) {
      termOut.firstElementChild?.remove();
    }
    scrollTerminalBottom();
    return { ok, deferredNav };
  }

  return function terminalExec(rawCmd: string): void {
    const cmd = rawCmd.trim();
    if (!cmd) return;

    const termOut = document.getElementById('terminal-output');
    if (!termOut) return;

    cancelPendingEffects();
    const token = activeChainToken;

    audioEngine.playClick();

    const parts = cmd
      .split('&&')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

    if (parts.length === 0) return;

    if (parts.length === 1 && (parts[0].toLowerCase() === 'clear' || parts[0].toLowerCase() === 'cls')) {
      recordTelemetryEvent('SYS_EXEC', parts[0]);
      triggerSystemChassisPulse();
      termOut.replaceChildren();
      return;
    }

    const truncated = parts.length > MAX_CHAIN_STEPS;
    const steps = parts.slice(0, MAX_CHAIN_STEPS);

    const userLine = document.createElement('div');
    userLine.className = 'terminal-cmd-echo';
    userLine.style.marginTop = '8px';

    const promptSpan = document.createElement('span');
    promptSpan.style.color = 'var(--crimson-text)';
    promptSpan.style.fontWeight = '700';
    promptSpan.textContent = 'cj-machuca@noir-terminal:~$ ';

    const cmdSpan = document.createElement('span');
    cmdSpan.style.color = 'var(--hacker-green)';
    cmdSpan.style.fontWeight = '700';
    cmdSpan.textContent = cmd;

    userLine.append(promptSpan, cmdSpan);
    termOut.appendChild(userLine);
    decodeElementTree(cmdSpan, 300, 0);
    scrollTerminalBottom();

    const appendHint = (customText?: string) => {
      const hintEl = document.createElement('div');
      hintEl.className = 'terminal-hint-line';
      hintEl.textContent = customText ?? getNextGuidedHint();
      termOut.appendChild(hintEl);
      decodeElementTree(hintEl, 380, 120);
      while (termOut.childElementCount > 200) {
        termOut.firstElementChild?.remove();
      }
      scrollTerminalBottom();
    };

    const runStepAt = (idx: number) => {
      if (token !== activeChainToken) return;
      const stepCmd = steps[idx];
      const result = runSingleCommand(
        stepCmd,
        termOut,
        token,
        steps.length > 1 ? { index: idx + 1, total: steps.length } : undefined
      );

      if (result.cleared) return;

      if (!result.ok) {
        if (steps.length > 1 && idx < steps.length - 1) {
          const haltLine = document.createElement('div');
          haltLine.className = 'terminal-hint-line';
          haltLine.style.color = 'var(--crimson-text)';
          haltLine.textContent = '[CHAIN HALTED] Sequence stopped on unrecognized command. Try: help';
          termOut.appendChild(haltLine);
          decodeElementTree(haltLine, 380, 80);
          scrollTerminalBottom();
        }
        return;
      }

      if (result.deferredNav) {
        return;
      }

      if (idx + 1 < steps.length) {
        const delay = prefersReducedMotion() ? 0 : CHAIN_STEP_DELAY_MS;
        if (delay === 0) {
          runStepAt(idx + 1);
        } else {
          scheduleTimer(() => runStepAt(idx + 1), delay);
        }
      } else {
        if (truncated) {
          appendHint(`[CHAIN LIMIT] Executed first ${MAX_CHAIN_STEPS} commands. ${getNextGuidedHint()}`);
        } else {
          appendHint();
        }
      }
    };

    runStepAt(0);
  };
}
