const MAX_TERMINAL_NODES = 200;
let telemetryEventsCount = 0;
let sessionStartTime: number | null = null;
let frameCount = 0;
let lastFpsUpdate = performance.now();
let rafId: number | null = null;

function isTelemetryDisplayVisible(): boolean {
  if (document.hidden) return false;
  const sys = document.getElementById('module-system');
  const gate = document.getElementById('layer-3-gatekeeper');
  const gateDismissed = !gate || gate.classList.contains('dismissed');
  return gateDismissed && Boolean(sys && !sys.classList.contains('hidden'));
}

export function markSessionStart(): void {
  if (sessionStartTime === null) {
    sessionStartTime = performance.now();
  }
}

function updateSessionClock(now: number): void {
  const timeEl = document.getElementById('sys-metric-time');
  if (!timeEl) return;
  if (sessionStartTime !== null) {
    const elapsedSec = Math.floor((now - sessionStartTime) / 1000);
    const hrs = String(Math.floor(elapsedSec / 3600)).padStart(2, '0');
    const mins = String(Math.floor((elapsedSec % 3600) / 60)).padStart(2, '0');
    const secs = String(elapsedSec % 60).padStart(2, '0');
    timeEl.textContent = `${hrs}:${mins}:${secs}`;
  } else {
    timeEl.textContent = '00:00:00';
  }
}

export function recordTelemetryEvent(category: string, message: string): void {
  telemetryEventsCount++;
  const countEl = document.getElementById('sys-metric-events');
  if (countEl) {
    countEl.textContent = String(telemetryEventsCount);
  }

  const termOut = document.getElementById('terminal-output');
  if (termOut && telemetryEventsCount % 4 === 0) {
    const line = document.createElement('div');
    line.style.fontSize = '12px';
    line.style.color = 'var(--text-muted)';

    const tag = document.createElement('span');
    tag.style.color = 'var(--crimson-text)';
    tag.textContent = '[KERNEL_LOG] ';

    const catSpan = document.createElement('span');
    catSpan.style.color = 'var(--hacker-green)';
    catSpan.textContent = category;

    const msgText = document.createTextNode(`: ${message}`);

    line.appendChild(tag);
    line.appendChild(catSpan);
    line.appendChild(msgText);
    termOut.appendChild(line);
    while (termOut.childElementCount > MAX_TERMINAL_NODES) {
      termOut.firstElementChild?.remove();
    }
    termOut.scrollTop = termOut.scrollHeight;
  }
}

function tickTelemetry(now: number): void {
  if (!isTelemetryDisplayVisible()) {
    rafId = null;
    return;
  }

  frameCount++;
  if (now - lastFpsUpdate >= 1000) {
    const fps = frameCount;
    frameCount = 0;
    lastFpsUpdate = now;

    const fpsEl = document.getElementById('sys-metric-fps');
    if (fpsEl) {
      fpsEl.textContent = fps.toFixed(1);
    }

    updateSessionClock(now);
  }

  rafId = requestAnimationFrame(tickTelemetry);
}

function syncTelemetryLoop(): void {
  if (isTelemetryDisplayVisible()) {
    updateSessionClock(performance.now());
    if (rafId === null) {
      lastFpsUpdate = performance.now();
      frameCount = 0;
      rafId = requestAnimationFrame(tickTelemetry);
    }
  } else if (rafId !== null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
}

export function startTelemetryLoop(): void {
  syncTelemetryLoop();

  document.addEventListener('visibilitychange', syncTelemetryLoop);

  const observer = new MutationObserver(syncTelemetryLoop);
  const sys = document.getElementById('module-system');
  const gate = document.getElementById('layer-3-gatekeeper');
  if (sys) observer.observe(sys, { attributes: true, attributeFilter: ['class'] });
  if (gate) observer.observe(gate, { attributes: true, attributeFilter: ['class'] });
}
