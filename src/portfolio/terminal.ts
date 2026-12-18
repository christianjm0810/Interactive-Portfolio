import { audioEngine } from './audio';
import { ACHIEVEMENTS, progressionEngine } from './progression';
import { SparkStreamEngine } from './sparkEngine';
import { recordTelemetryEvent } from './telemetry';

function appendLine(parent: HTMLElement, text: string, color = 'var(--text-secondary)', bold = false): HTMLDivElement {
  const div = document.createElement('div');
  div.style.color = color;
  if (bold) div.style.fontWeight = '700';
  div.textContent = text;
  parent.appendChild(div);
  return div;
}

export function createTerminalExecutor(
  sparkEngine: SparkStreamEngine,
  switchMainModule: (mod: 'SPARK' | 'SYSTEM' | 'DUAL') => void,
  onOpenBreach?: () => void
): (rawCmd: string) => void {
  let cmdPulseTimer: number | null = null;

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
    }, 480);
  }

  return function terminalExec(rawCmd: string): void {
    const cmd = rawCmd.trim();
    if (!cmd) return;

    audioEngine.playClick();
    recordTelemetryEvent('SYS_EXEC', cmd);
    triggerSystemChassisPulse();
    progressionEngine.recordTerminalCommand(cmd);

    const termOut = document.getElementById('terminal-output');
    if (!termOut) return;

    const userLine = document.createElement('div');
    userLine.style.marginTop = '8px';

    const promptSpan = document.createElement('span');
    promptSpan.style.color = 'var(--crimson-text)';
    promptSpan.style.fontWeight = '700';
    promptSpan.textContent = 'cj-machuca@noir-terminal:~$ ';

    const cmdSpan = document.createElement('span');
    cmdSpan.style.color = 'var(--hacker-green)';
    cmdSpan.style.fontWeight = '700';
    cmdSpan.textContent = cmd;

    userLine.appendChild(promptSpan);
    userLine.appendChild(cmdSpan);
    termOut.appendChild(userLine);

    const respLine = document.createElement('div');
    respLine.style.marginBottom = '8px';
    const clean = cmd.toLowerCase();

    switch (clean) {
      case 'help':
      case 'ayuda': {
        appendLine(respLine, '[!] COMANDOS DE CONSOLA DISPONIBLES:', 'var(--crimson-text)', true);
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
        cmds.forEach(([name, desc]) => {
          const row = document.createElement('div');
          const bullet = document.createTextNode('• ');
          const nameEl = document.createElement('strong');
          nameEl.style.color = 'var(--hacker-green)';
          nameEl.textContent = name;
          const descText = document.createTextNode(`: ${desc}`);
          row.append(bullet, nameEl, descText);
          respLine.appendChild(row);
        });
        break;
      }

      case 'bio':
      case 'about': {
        appendLine(respLine, '// CHRISTIAN JIMÉNEZ MACHUCA //', 'var(--crimson-text)', true);
        appendLine(
          respLine,
          'Recent graduate in Art and Design of Video Games with a major in Programming, eager to contribute technical ability in game development. Proven experience through internship work on special simulation projects, with strong foundations in C++, Unreal Engine 5, and full-stack web technologies.'
        );
        break;
      }

      case 'skills':
      case 'stack': {
        appendLine(respLine, '// TECHNICAL SKILLS //', 'var(--crimson-text)', true);
        appendLine(respLine, '• Programming Languages: C++ Programming, Blueprints Programming, HTML Programming, PHP with SQL Programming, Database Management using XAMPP ');
        appendLine(respLine, '• Game Engines: Unreal Engine 5, Unity.');
        appendLine(
          respLine,
          '• Specialties: AI Programming, Gameplay Mechanics.'
        );
        break;
      }

      case 'projects':
      case 'proyectos': {
        appendLine(respLine, '// Game Projects //', 'var(--crimson-text)', true);
        sparkEngine.sections.forEach((proj, idx) => {
          const row = document.createElement('div');
          const title = document.createElement('strong');
          title.style.color = 'var(--hacker-green)';
          title.textContent = `${idx + 1}. ${proj.title} (${proj.engine})`;
          row.append(title, document.createTextNode(`: ${proj.summary}`));
          respLine.appendChild(row);
        });
        break;
      }

      case 'matrix': {
        appendLine(respLine, '[!] INJECTING DIGITAL PHOSPHOR RAIN...', 'var(--hacker-green)', true);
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
        }
        break;
      }

      case 'nmap':
      case 'scan': {
        appendLine(respLine, 'ESTADO DE MÓDULOS DEL PORTAFOLIO:', 'var(--crimson-text)', true);
        appendLine(respLine, '• MODULE [MY VIDEOGAMES]  -> READY ! (3 SLOTS)');
        appendLine(respLine, '• MODULE [TERMINAL SYSTEM] -> ACTIVE (SANDBOX XSS-SAFE)');
        appendLine(respLine, '• AUDIO ENGINE            -> WEB AUDIO API');
        appendLine(respLine, 'SYSTEM INTEGRITY: 100% VERIFIED', 'var(--hacker-green)');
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
        appendLine(respLine, 'BENCHMARK COMPLETED:', 'var(--hacker-green)', true);
        appendLine(respLine, `• 200,000 trigonometric operations (checksum ${sum.toFixed(0)})`);
        appendLine(respLine, `• Time: ${(t1 - t0).toFixed(2)} ms`, 'var(--crimson-text)', true);
        break;
      }

      case 'spark':
      case 'spark 1':
        switchMainModule('SPARK');
        sparkEngine.setGame(0);
        appendLine(respLine, '[OK] Sent To My Videogames: Mission Ascend.', 'var(--hacker-green)');
        break;

      case 'spark 2':
        switchMainModule('SPARK');
        sparkEngine.setGame(1);
        appendLine(respLine, '[OK] Sent To My Videogames: Thalassophobia.', 'var(--hacker-green)');
        break;

      case 'spark 3':
        switchMainModule('SPARK');
        sparkEngine.setGame(2);
        appendLine(respLine, '[OK] Sent To My Videogames: Space Hunters.', 'var(--hacker-green)');
        break;

      case 'contact':
      case 'contacto': {
        appendLine(respLine, '// CANALES DE CONTACTO //', 'var(--crimson-text)', true);
        const emailRow = document.createElement('div');
        emailRow.appendChild(document.createTextNode('• Email: '));
        const mailLink = document.createElement('a');
        mailLink.href = 'mailto:christianjm0810@gmail.com';
        mailLink.style.color = 'var(--hacker-green)';
        mailLink.textContent = 'christianjm0810@gmail.com';
        emailRow.appendChild(mailLink);

        const ghRow = document.createElement('div');
        ghRow.appendChild(document.createTextNode('• GitHub: '));
        const ghLink = document.createElement('a');
        ghLink.href = 'https://github.com/christianjm0810';
        ghLink.target = '_blank';
        ghLink.rel = 'noopener noreferrer';
        ghLink.style.color = 'var(--hacker-green)';
        ghLink.textContent = 'github.com/christianjm0810';
        ghRow.appendChild(ghLink);

        respLine.append(emailRow, ghRow);
        appendLine(respLine, '• Availability: C++ and Blueprints Videogame Programming.');
        break;
      }

      case 'rank':
      case 'xp': {
        const snap = progressionEngine.getState();
        const rank = progressionEngine.getCurrentRank();
        appendLine(respLine, '// HACKER CLEARANCE STATUS //', 'var(--crimson-text)', true);
        appendLine(respLine, `• Rank: LVL ${rank.level} · ${rank.title}`, 'var(--hacker-green)', true);
        appendLine(
          respLine,
          `• XP: ${snap.xp}${rank.nextXp !== null ? ` / ${rank.nextXp} (next tier)` : ' (MAX CLEARANCE)'}`
        );
        appendLine(
          respLine,
          `• Entry Bio: ${snap.bioDecrypted ? 'DECRYPTED ✓' : 'ENCRYPTED (run "breach" to crack)'}`
        );
        appendLine(
          respLine,
          `• Achievements: ${snap.unlockedIds.length}/${ACHIEVEMENTS.length} unlocked`
        );
        break;
      }

      case 'achievements':
      case 'logros': {
        const snap = progressionEngine.getState();
        appendLine(respLine, `// ACHIEVEMENTS (${snap.unlockedIds.length}/${ACHIEVEMENTS.length}) //`, 'var(--crimson-text)', true);
        ACHIEVEMENTS.forEach((def) => {
          const unlocked = snap.unlockedIds.includes(def.id);
          appendLine(
            respLine,
            `${unlocked ? '[✓]' : '[ ]'} ${def.title} (+${def.xp} XP) — ${def.desc}`,
            unlocked ? 'var(--hacker-green)' : 'var(--text-muted)'
          );
        });
        break;
      }

      case 'breach':
      case 'hack': {
        appendLine(respLine, '[OK] Launching Breach Protocol Matrix...', 'var(--hacker-green)', true);
        onOpenBreach?.();
        break;
      }

      case 'clear':
      case 'cls':
        termOut.replaceChildren();
        return;

      default: {
        const err = document.createElement('span');
        err.style.color = 'var(--crimson-text)';
        err.textContent = `Command unrecognized: '${cmd}'. WRITE HELP TO SEE COMMAND LIST.`; 
        respLine.appendChild(err);
        break;
      }
    }

    termOut.appendChild(respLine);
    while (termOut.childElementCount > 200) {
      termOut.firstElementChild?.remove();
    }
    termOut.scrollTop = termOut.scrollHeight;
    const scrollRegion = document.getElementById('terminal-scroll-region');
    if (scrollRegion) {
      scrollRegion.scrollTop = scrollRegion.scrollHeight;
    }
  };
}
