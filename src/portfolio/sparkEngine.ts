import { audioEngine } from './audio';
import { GameProject, INITIAL_GAME_PROJECTS } from './projects';
import { progressionEngine } from './progression';
import { recordTelemetryEvent } from './telemetry';

const STORAGE_KEY = 'cj_game_stream_urls_v1';
const STREAM_LOAD_TIMEOUT_MS = 9000;

export class SparkStreamEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D | null;
  public currentGame = 0;
  public sections: GameProject[];
  public isUnlocked = false;
  public isPlaying: boolean[] = [false, false, false];
  private loadTimer: number | null = null;
  private isLoadingStream = false;
  private carouselSyncTimer: number | null = null;
  private ignoreCarouselSyncUntil = 0;
  private theaterFullscreenActive = false;
  private embedNoticeTimer: number | null = null;

  constructor() {
    const canvas = document.getElementById('spark-canvas');
    if (!(canvas instanceof HTMLCanvasElement)) {
      throw new Error('Missing #spark-canvas element');
    }
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.sections = INITIAL_GAME_PROJECTS.map((item) => ({ ...item, techHighlights: [...item.techHighlights] }));
    this.loadSavedStreamUrls();
    this.init();
  }

  private loadSavedStreamUrls(): void {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        this.sections.forEach((sec, idx) => {
          const safe = this.sanitizeStreamUrl(String(parsed[idx] ?? ''));
          if (safe) sec.streamUrl = safe;
        });
      }
    } catch {
      // Ignore storage parsing errors
    }
  }

  private persistStreamUrls(): void {
    try {
      const urls = this.sections.map((s) => s.streamUrl || '');
      localStorage.setItem(STORAGE_KEY, JSON.stringify(urls));
    } catch {
      // Ignore storage quota errors
    }
  }

  public sanitizeStreamUrl(rawUrl: string): string | null {
    const trimmed = String(rawUrl || '').trim();
    if (!trimmed) return '';
    const lower = trimmed.toLowerCase();
    if (lower.startsWith('javascript:') || lower.startsWith('data:') || lower.startsWith('vbscript:')) {
      return null;
    }
    if (trimmed.startsWith('/') || trimmed.startsWith('./') || trimmed.startsWith('../')) {
      return trimmed;
    }
    const candidate =
      !/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) && !/\s/.test(trimmed) && (trimmed.includes('.') || lower.startsWith('localhost'))
        ? `https://${trimmed}`
        : trimmed;
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.toString();
      }
    } catch {
      return null;
    }
    return null;
  }

  public saveCurrentStreamUrl(autoPlay = false): void {
    const input = document.getElementById('spark-stream-url-input') as HTMLInputElement | null;
    const feedback = document.getElementById('spark-url-feedback');
    if (!input) return;

    const sanitized = this.sanitizeStreamUrl(input.value.trim());
    if (sanitized === null) {
      input.setAttribute('aria-invalid', 'true');
      input.classList.add('is-invalid');
      if (feedback) {
        feedback.textContent = '[!] URL inválida. Usa https://..., http://... o una ruta local (/...).';
        feedback.style.color = 'var(--crimson-text)';
      }
      audioEngine.playClick();
      return;
    }

    input.removeAttribute('aria-invalid');
    input.classList.remove('is-invalid');
    this.sections[this.currentGame].streamUrl = sanitized;
    this.persistStreamUrls();
    audioEngine.playClick();
    recordTelemetryEvent('STREAM_URL_SET', `Juego #${this.currentGame + 1} URL actualizada`);

    if (feedback) {
      feedback.textContent = sanitized
        ? `[OK] URL guardada para ${this.sections[this.currentGame].title}.`
        : 'URL limpiada. Se usará el receptor interactivo local al iniciar.';
      feedback.style.color = 'var(--hacker-green)';
    }

    this.updateUIControls();
    if (autoPlay) {
      this.startCurrentGame();
    }
  }

  public clearCurrentStreamUrl(): void {
    this.sections[this.currentGame].streamUrl = '';
    this.persistStreamUrls();
    const input = document.getElementById('spark-stream-url-input') as HTMLInputElement | null;
    const feedback = document.getElementById('spark-url-feedback');
    if (input) {
      input.value = '';
      input.removeAttribute('aria-invalid');
      input.classList.remove('is-invalid');
    }
    if (feedback) {
      feedback.textContent = 'URL removida. Puedes asignar una nueva URL en cualquier momento.';
      feedback.style.color = 'var(--text-muted)';
    }
    audioEngine.playClick();
    this.updateUIControls();
  }

  private buildStandbyStreamDoc(sec: GameProject): string {
    const escapeHtml = (s: string) =>
      s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const safeTitle = escapeHtml(sec.title);
    const safeCode = escapeHtml(sec.code);
    const safeEngine = escapeHtml(sec.engine);
    const safeSummary = escapeHtml(sec.summary);
    const highlightsHtml = sec.techHighlights.map((item) => `<li>${escapeHtml(item)}</li>`).join('');

    return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 100%; height: 100%; background: #0B0B0E; color: #cbd5e1;
    font-family: 'JetBrains Mono', ui-monospace, monospace, sans-serif;
    display: flex; align-items: center; justify-content: center;
    padding: 16px; overflow-y: auto; user-select: none;
    touch-action: manipulation; -webkit-tap-highlight-color: transparent;
    background-image:
      linear-gradient(rgba(112,255,0,0.06) 1px, transparent 1px),
      linear-gradient(90deg, rgba(112,255,0,0.06) 1px, transparent 1px);
    background-size: 36px 36px;
  }
  .panel {
    max-width: 580px; width: 100%; padding: 24px;
    background: rgba(16, 16, 22, 0.94);
    border: 1px solid rgba(112, 255, 0, 0.5);
    box-shadow: 0 0 32px rgba(112, 255, 0, 0.12);
    border-radius: 6px; text-align: left;
    display: flex; flex-direction: column; gap: 12px;
  }
  .tag { color: #ff6b6b; font-size: 11px; letter-spacing: 0.12em; font-weight: 700; }
  h1 { color: #70FF00; font-size: 20px; letter-spacing: 0.08em; }
  .engine { color: #f1f5f9; font-size: 12px; font-weight: 700; }
  p { color: #cbd5e1; font-size: 12px; line-height: 1.6; }
  ul { padding-left: 18px; color: #94a3b8; font-size: 12px; line-height: 1.6; }
  .io-box {
    background: #0B0B0E; border: 1px solid rgba(204,0,0,0.48);
    border-radius: 4px; padding: 10px 12px; font-size: 12px; color: #cbd5e1;
  }
  #io-log { color: #70FF00; font-weight: 700; margin-top: 4px; }
</style>
</head>
<body tabindex="0">
  <div class="panel">
    <div class="tag">${safeCode} · MODO RECEPTOR INTERACTIVO</div>
    <h1>${safeTitle}</h1>
    <div class="engine">${safeEngine}</div>
    <p>${safeSummary}</p>
    <ul>${highlightsHtml}</ul>
    <div class="io-box">
      <div>PRUEBA DE CAPTURA DE INPUT (TÁCTIL / TECLADO / RATÓN):</div>
      <div id="io-log">Foco activo: toca aquí o pulsa cualquier tecla</div>
    </div>
  </div>
  <script>
    const log = document.getElementById('io-log');
    window.addEventListener('keydown', (e) => {
      if (log) log.textContent = 'KEY_DOWN: ' + e.code + ' (' + e.key + ')';
    });
    window.addEventListener('pointerdown', (e) => {
      document.body.focus();
      const kind = e.pointerType === 'touch' ? 'TOUCH_TAP' : 'MOUSE_CLICK';
      if (log) log.textContent = kind + ': (' + Math.round(e.clientX) + ', ' + Math.round(e.clientY) + ')';
    });
    window.addEventListener('load', () => document.body.focus());
  <\/script>
</body>
</html>`;
  }

  public unlockAndStart(): void {
    this.isUnlocked = true;
    this.resize();
    this.updateUIControls();
    recordTelemetryEvent('SPARK_READY', 'Reproductor de streaming listo en espera');
  }

  public isGameCategoryVisible(): boolean {
    const sparkSec = document.getElementById('module-spark');
    if (!sparkSec) return false;
    return !sparkSec.classList.contains('hidden');
  }

  public isCurrentGameActive(): boolean {
    return this.isUnlocked && Boolean(this.isPlaying[this.currentGame]) && this.isGameCategoryVisible();
  }

  public playGame(index: number): void {
    if (!this.isUnlocked) return;
    if (!this.isGameCategoryVisible()) {
      const switchFn = (window as unknown as { switchMainModule?: (mod: string) => void }).switchMainModule;
      switchFn?.('SPARK');
    }
    if (this.currentGame !== index) {
      this.setGame(index);
    }
    this.startCurrentGame();
  }

  public startCurrentGame(): void {
    if (!this.isUnlocked) return;
    if (!this.isGameCategoryVisible()) {
      recordTelemetryEvent('GAME_BLOCKED', 'Inicio denegado: Primero accede a My Videogames');
      return;
    }

    const urlInput = document.getElementById('spark-stream-url-input') as HTMLInputElement | null;
    if (urlInput) {
      const sanitized = this.sanitizeStreamUrl(urlInput.value);
      if (sanitized !== null) {
        this.sections[this.currentGame].streamUrl = sanitized;
        this.persistStreamUrls();
      }
    }

    for (let i = 0; i < this.isPlaying.length; i++) {
      if (i !== this.currentGame) this.isPlaying[i] = false;
    }

    const sec = this.sections[this.currentGame];
    this.isPlaying[this.currentGame] = true;

    this.mountStreamPlayer(sec);
    audioEngine.playClick();
    recordTelemetryEvent('STREAM_START', `Sesión iniciada: ${sec.title}`);
    progressionEngine.recordGameLaunched(this.currentGame);
    this.updateUIControls();
    this.focusStreamPlayer();
  }

  private clearLoadTimer(): void {
    if (this.loadTimer !== null) {
      window.clearTimeout(this.loadTimer);
      this.loadTimer = null;
    }
  }

  private setStreamOverlayState(mode: 'hidden' | 'loading' | 'error', detailText = '', externalUrl = ''): void {
    const overlay = document.getElementById('stream-status-overlay');
    const title = document.getElementById('stream-status-title');
    const desc = document.getElementById('stream-status-desc');
    const actions = document.getElementById('stream-status-actions');
    const openExt = document.getElementById('stream-open-external') as HTMLAnchorElement | null;

    if (!overlay || !title || !desc || !actions) return;

    if (mode === 'hidden') {
      overlay.classList.remove('visible');
      return;
    }

    overlay.classList.add('visible');
    if (mode === 'loading') {
      title.textContent = 'CONECTANDO CON EL STREAM...';
      title.style.color = 'var(--hacker-green)';
      desc.textContent = detailText || 'Cargando sesión remota e inicializando captura de teclado/ratón.';
      actions.style.display = 'none';
    } else {
      title.textContent = 'NO SE PUDO CARGAR EL STREAM EMBEBIDO';
      title.style.color = 'var(--crimson-text)';
      desc.textContent =
        detailText ||
        'El servidor no respondió a tiempo o bloquea la carga dentro de un iframe (X-Frame-Options / CSP).';
      actions.style.display = 'flex';
      if (openExt) {
        if (externalUrl) {
          openExt.href = externalUrl;
          openExt.style.display = 'inline-flex';
        } else {
          openExt.style.display = 'none';
        }
      }
    }
  }

  public mountStreamPlayer(sec: GameProject): void {
    const player = document.getElementById('game-stream-player');
    const iframe = document.getElementById('game-stream-iframe') as HTMLIFrameElement | null;
    const titleEl = document.getElementById('stream-active-title');
    const urlBadge = document.getElementById('stream-active-url-badge');

    if (!player || !iframe) return;

    this.clearLoadTimer();
    this.isLoadingStream = false;

    if (titleEl) titleEl.textContent = `[${sec.id}] ${sec.title}`;
    if (urlBadge) {
      urlBadge.textContent = sec.streamUrl ? `STREAM: ${sec.streamUrl}` : 'RECEPTOR LOCAL + FICHA TÉCNICA';
    }

    iframe.setAttribute(
      'allow',
      'autoplay; fullscreen; pointer-lock; gamepad; keyboard-map; microphone; camera; clipboard-read; clipboard-write'
    );
    iframe.setAttribute('allowfullscreen', '');

    if (sec.streamUrl) {
      this.isLoadingStream = true;
      this.setStreamOverlayState('loading', `Conectando con ${sec.streamUrl}...`, sec.streamUrl);

      this.loadTimer = window.setTimeout(() => {
        if (this.isLoadingStream) {
          this.isLoadingStream = false;
          this.setStreamOverlayState(
            'error',
            'Tiempo de espera agotado o bloqueo de iframe por el servidor remoto. Puedes reintentar, abrir el enlace en otra pestaña o usar el receptor local.',
            sec.streamUrl
          );
          recordTelemetryEvent('STREAM_TIMEOUT', `Timeout cargando ${sec.title}`);
        }
      }, STREAM_LOAD_TIMEOUT_MS);

      iframe.onload = () => {
        this.clearLoadTimer();
        this.isLoadingStream = false;
        this.setStreamOverlayState('hidden');
        this.focusStreamPlayer();
      };

      iframe.onerror = () => {
        this.clearLoadTimer();
        this.isLoadingStream = false;
        this.setStreamOverlayState(
          'error',
          'Error de red al intentar cargar la URL de streaming.',
          sec.streamUrl
        );
      };

      iframe.removeAttribute('srcdoc');
      iframe.src = sec.streamUrl;
    } else {
      this.setStreamOverlayState('hidden');
      iframe.onload = () => {
        this.focusStreamPlayer();
      };
      iframe.onerror = null;
      iframe.removeAttribute('src');
      iframe.srcdoc = this.buildStandbyStreamDoc(sec);
    }

    player.style.display = 'flex';
  }

  public fallbackToLocalReceptor(): void {
    const sec = this.sections[this.currentGame];
    if (!sec) return;
    this.clearLoadTimer();
    this.isLoadingStream = false;
    this.setStreamOverlayState('hidden');
    const iframe = document.getElementById('game-stream-iframe') as HTMLIFrameElement | null;
    const urlBadge = document.getElementById('stream-active-url-badge');
    if (urlBadge) urlBadge.textContent = 'RECEPTOR LOCAL + FICHA TÉCNICA';
    if (iframe) {
      iframe.onload = () => this.focusStreamPlayer();
      iframe.removeAttribute('src');
      iframe.srcdoc = this.buildStandbyStreamDoc(sec);
    }
    audioEngine.playClick();
  }

  public retryCurrentStream(): void {
    const sec = this.sections[this.currentGame];
    if (!sec) return;
    audioEngine.playClick();
    this.mountStreamPlayer(sec);
  }

  public focusStreamPlayer(): void {
    const player = document.getElementById('game-stream-player');
    const viewport = document.getElementById('game-stream-viewport');
    const iframe = document.getElementById('game-stream-iframe') as HTMLIFrameElement | null;
    const focusBadge = document.getElementById('stream-focus-badge');

    if (player && player.style.display !== 'none') {
      try {
        player.focus({ preventScroll: true });
        viewport?.focus({ preventScroll: true });
        if (iframe) {
          iframe.focus({ preventScroll: true });
          try {
            iframe.contentWindow?.focus();
          } catch {
            // Cross-origin iframe focus is handled at the iframe element level
          }
        }
      } catch {
        // Ignore focus errors
      }
    }

    if (focusBadge) {
      focusBadge.textContent = 'FOCO: TECLADO/RATÓN ACTIVO';
      focusBadge.style.color = 'var(--hacker-green)';
      focusBadge.style.borderColor = 'var(--border-green)';
    }
  }

  private checkNativeFullscreenAllowed(target: HTMLElement): boolean {
    try {
      const doc = document as Document & {
        webkitFullscreenEnabled?: boolean;
        featurePolicy?: { allowsFeature?: (name: string) => boolean };
        permissionsPolicy?: { allowsFeature?: (name: string) => boolean };
      };
      const policy = doc.permissionsPolicy ?? doc.featurePolicy;
      if (policy && typeof policy.allowsFeature === 'function' && !policy.allowsFeature('fullscreen')) {
        return false;
      }
      const enabled = Boolean(doc.fullscreenEnabled ?? doc.webkitFullscreenEnabled);
      return enabled && typeof target.requestFullscreen === 'function';
    } catch {
      return false;
    }
  }

  private showStreamEmbedNotice(message: string, autoHideMs = 5200): void {
    const bar = document.getElementById('stream-embed-notice');
    const txt = document.getElementById('stream-embed-notice-text');
    if (!bar || !txt) return;
    txt.textContent = message;
    bar.hidden = false;
    if (this.embedNoticeTimer !== null) {
      window.clearTimeout(this.embedNoticeTimer);
      this.embedNoticeTimer = null;
    }
    if (autoHideMs > 0) {
      this.embedNoticeTimer = window.setTimeout(() => {
        bar.hidden = true;
        this.embedNoticeTimer = null;
      }, autoHideMs);
    }
  }

  public hideStreamEmbedNotice(): void {
    const bar = document.getElementById('stream-embed-notice');
    if (bar) bar.hidden = true;
    if (this.embedNoticeTimer !== null) {
      window.clearTimeout(this.embedNoticeTimer);
      this.embedNoticeTimer = null;
    }
  }

  private syncFullscreenButton(): void {
    const btn = document.getElementById('stream-fullscreen-btn');
    if (!btn) return;
    const isFull = Boolean(document.fullscreenElement) || this.theaterFullscreenActive;
    btn.textContent = isFull ? '✕ Salir Pantalla Completa' : '⛶ Pantalla Completa';
    btn.setAttribute('aria-pressed', String(isFull));
    btn.title = isFull
      ? 'Salir de pantalla completa (Tecla ESC)'
      : 'Pantalla completa (usa modo Teatro automáticamente si el iframe restringe fullscreen)';
  }

  private setTheaterFullscreen(active: boolean, noticeText?: string): void {
    const player = document.getElementById('game-stream-player');
    const sparkSec = document.getElementById('module-spark');
    this.theaterFullscreenActive = active;
    player?.classList.toggle('is-theater-fullscreen', active);
    sparkSec?.classList.toggle('has-theater-fullscreen', active);
    this.syncFullscreenButton();
    if (active) {
      if (noticeText) this.showStreamEmbedNotice(noticeText);
      this.focusStreamPlayer();
    } else {
      this.hideStreamEmbedNotice();
    }
  }

  public isTheaterFullscreen(): boolean {
    return this.theaterFullscreenActive;
  }

  public exitStreamFullscreen(): void {
    if (this.theaterFullscreenActive) {
      this.setTheaterFullscreen(false);
    }
    if (document.fullscreenElement) {
      try {
        void document.exitFullscreen?.().catch(() => undefined);
      } catch {
        // Ignore fullscreen exit errors inside restricted iframes
      }
    }
    this.syncFullscreenButton();
  }

  public toggleStreamFullscreen(): void {
    const player = document.getElementById('game-stream-player');
    if (!player) return;
    audioEngine.playClick();

    if (this.theaterFullscreenActive || document.fullscreenElement) {
      this.exitStreamFullscreen();
      return;
    }

    if (!this.checkNativeFullscreenAllowed(player)) {
      this.setTheaterFullscreen(
        true,
        'FULLSCREEN: EMBED_RESTRICTED — Modo Teatro activo dentro del embed (ESC para salir).'
      );
      return;
    }

    try {
      const req = player.requestFullscreen();
      if (req && typeof req.then === 'function') {
        void req
          .then(() => {
            if (document.fullscreenElement) {
              this.hideStreamEmbedNotice();
              this.syncFullscreenButton();
              this.focusStreamPlayer();
            } else {
              this.setTheaterFullscreen(
                true,
                'FULLSCREEN: EMBED_RESTRICTED — Modo Teatro activo dentro del embed (ESC para salir).'
              );
            }
          })
          .catch(() => {
            this.setTheaterFullscreen(
              true,
              'FULLSCREEN: EMBED_RESTRICTED — Navegador o iframe bloqueó fullscreen nativo; modo Teatro activo (ESC para salir).'
            );
          });
      } else {
        this.syncFullscreenButton();
      }
    } catch {
      this.setTheaterFullscreen(
        true,
        'FULLSCREEN: EMBED_RESTRICTED — Modo Teatro activo dentro del embed (ESC para salir).'
      );
    }
  }

  public stopSession(targetIndex = this.currentGame, silent = false): void {
    const player = document.getElementById('game-stream-player');
    const iframe = document.getElementById('game-stream-iframe') as HTMLIFrameElement | null;

    this.clearLoadTimer();
    this.isLoadingStream = false;
    this.setStreamOverlayState('hidden');
    this.setTheaterFullscreen(false);

    if (document.fullscreenElement === player) {
      try {
        void document.exitFullscreen?.().catch(() => undefined);
      } catch {
        // Ignore fullscreen exit errors
      }
    }
    this.syncFullscreenButton();

    if (iframe) {
      iframe.onload = null;
      iframe.onerror = null;
      iframe.removeAttribute('srcdoc');
      iframe.src = 'about:blank';
    }
    if (player) {
      player.style.display = 'none';
    }

    this.isPlaying[targetIndex] = false;

    if (!silent) {
      audioEngine.playClick();
      recordTelemetryEvent('STREAM_STOP', `Sesión detenida: ${this.sections[targetIndex]?.title ?? ''}`);
    }

    this.updateUIControls();
  }

  public pauseAllGames(): void {
    for (let i = 0; i < this.isPlaying.length; i++) {
      this.isPlaying[i] = false;
    }
    this.stopSession(this.currentGame, true);
  }

  public toggleCurrentGamePlay(): void {
    if (!this.isGameCategoryVisible()) {
      const switchFn = (window as unknown as { switchMainModule?: (mod: string) => void }).switchMainModule;
      switchFn?.('SPARK');
      return;
    }
    if (this.isCurrentGameActive()) {
      this.stopSession();
    } else {
      this.startCurrentGame();
    }
  }

  public restartCurrentGame(): void {
    audioEngine.playClick();
    this.stopSession(this.currentGame, true);
    this.updateUIControls();
  }

  public setGame(index: number, options?: { skipCarouselScroll?: boolean }): void {
    if (index < 0 || index >= this.sections.length) return;
    if (this.currentGame === index) {
      this.updateUIControls();
      if (!options?.skipCarouselScroll) {
        this.scrollActiveCardIntoView(index);
      }
      return;
    }
    audioEngine.playClick();
    const prevGame = this.currentGame;
    recordTelemetryEvent('SECTION_SWITCH', `Cambio de juego: #${prevGame + 1} -> #${index + 1}`);

    this.stopSession(prevGame, true);
    this.currentGame = index;
    this.isPlaying[index] = false;
    progressionEngine.recordGameVisited(index);

    this.updateUIControls();
    if (!options?.skipCarouselScroll) {
      this.scrollActiveCardIntoView(index);
    }
  }

  private scrollActiveCardIntoView(index: number): void {
    const grid = document.querySelector<HTMLElement>('.stream-games-grid');
    const card = document.getElementById(`spark-card-${index}`);
    if (!grid || !card) return;
    if (grid.scrollWidth <= grid.clientWidth + 4) return;

    this.ignoreCarouselSyncUntil = performance.now() + 480;
    const gridRect = grid.getBoundingClientRect();
    const cardRect = card.getBoundingClientRect();
    const targetLeft = Math.max(0, grid.scrollLeft + (cardRect.left - gridRect.left));
    grid.scrollTo({ left: targetLeft, behavior: 'smooth' });
  }

  public updateUIControls(): void {
    const active = this.isCurrentGameActive();
    const sec = this.sections[this.currentGame];
    const startBtn = document.getElementById('spark-btn-start');
    const overlay = document.getElementById('spark-start-overlay');
    const overlayTitle = document.getElementById('spark-overlay-title');
    const overlayCode = document.getElementById('spark-overlay-code');
    const overlayDesc = document.getElementById('spark-overlay-desc');
    const titleEl = document.getElementById('spark-active-game-title');
    const hintEl = document.getElementById('spark-game-hint');
    const configTargetEl = document.getElementById('stream-config-target');
    const urlInput = document.getElementById('spark-stream-url-input') as HTMLInputElement | null;

    if (titleEl && sec) titleEl.textContent = sec.title.toUpperCase();
    if (hintEl && sec) hintEl.textContent = sec.hint;
    if (configTargetEl && sec) configTargetEl.textContent = `Juego activo: ${sec.title}`;

    const pagerReadout = document.getElementById('spark-pager-readout');
    if (pagerReadout && sec) {
      pagerReadout.textContent = `SLOT 0${this.currentGame + 1} / 0${this.sections.length} · ${sec.title.toUpperCase()}`;
    }

    ['spark-btn-g1', 'spark-btn-g2', 'spark-btn-g3'].forEach((id, i) => {
      const btn = document.getElementById(id);
      if (btn) {
        const isCurrent = i === this.currentGame;
        btn.classList.toggle('active', isCurrent);
        btn.setAttribute('aria-pressed', String(isCurrent));
      }
    });

    if (startBtn) {
      if (active) {
        startBtn.textContent = '■ Detener sesión';
        startBtn.style.color = 'var(--crimson-text)';
        startBtn.style.borderColor = 'var(--crimson-red)';
      } else {
        startBtn.textContent = '▶ Jugar';
        startBtn.style.color = 'var(--hacker-green)';
        startBtn.style.borderColor = 'var(--border-green)';
      }
    }

    this.sections.forEach((item, i) => {
      const card = document.getElementById(`spark-card-${i}`);
      const urlTag = document.getElementById(`spark-card-url-${i}`);
      const selectBtn = document.getElementById(`spark-card-select-${i}`);
      if (card) card.classList.toggle('active', i === this.currentGame);
      if (selectBtn) selectBtn.setAttribute('aria-pressed', String(i === this.currentGame));
      if (urlTag) {
        urlTag.textContent = item.streamUrl
          ? `Stream configurado: ${item.streamUrl}`
          : 'Modo disponible: Receptor local y ficha C++';
        urlTag.style.color = item.streamUrl ? 'var(--hacker-green)' : 'var(--text-muted)';
      }
    });

    if (overlay) {
      if (active || !this.isUnlocked) {
        overlay.style.display = 'none';
      } else {
        overlay.style.display = 'flex';
        if (overlayTitle && sec) overlayTitle.textContent = sec.title.toUpperCase();
        if (overlayCode && sec) overlayCode.textContent = sec.code;
        if (overlayDesc && sec) overlayDesc.textContent = sec.desc;
        if (urlInput && document.activeElement !== urlInput && sec) {
          urlInput.value = sec.streamUrl || '';
        }
      }
    }

    const sparkChassis = document.getElementById('module-spark');
    const workstation = document.getElementById('layer-1-matrix');
    const sparkSlot = document.getElementById('spark-chassis-slot');
    const sparkState = document.getElementById('spark-chassis-state');
    const systemChassis = document.getElementById('module-system');

    sparkChassis?.classList.toggle('is-session-active', active);
    workstation?.classList.toggle(
      'is-workstation-active',
      active || Boolean(systemChassis?.classList.contains('is-cmd-pulse'))
    );
    if (sparkSlot) {
      sparkSlot.textContent = `SLOT 0${this.currentGame + 1}`;
    }
    if (sparkState) {
      if (active) {
        sparkState.textContent = 'STREAMING';
      } else {
        sparkState.textContent = sparkChassis?.contains(document.activeElement) ? 'ACTIVE' : 'STANDBY';
      }
    }

    this.renderBackdropIfVisible();
  }

  private renderBackdropIfVisible(): void {
    if (!this.ctx || !this.isGameCategoryVisible() || this.isCurrentGameActive()) return;
    const w = this.canvas.width;
    const h = this.canvas.height;
    if (w <= 0 || h <= 0) return;

    this.ctx.fillStyle = '#0B0B0E';
    this.ctx.fillRect(0, 0, w, h);

    const step = 36;
    this.ctx.strokeStyle = this.isUnlocked ? 'rgba(112, 255, 0, 0.08)' : 'rgba(204, 0, 0, 0.1)';
    this.ctx.lineWidth = 1;

    for (let x = 0; x < w; x += step) {
      this.ctx.beginPath();
      this.ctx.moveTo(x, 0);
      this.ctx.lineTo(x, h);
      this.ctx.stroke();
    }
    for (let y = 0; y < h; y += step) {
      this.ctx.beginPath();
      this.ctx.moveTo(0, y);
      this.ctx.lineTo(w, y);
      this.ctx.stroke();
    }
  }

  public resize(): void {
    const wrapper = document.getElementById('spark-canvas-wrapper');
    if (!wrapper) return;
    this.canvas.width = wrapper.clientWidth;
    this.canvas.height = wrapper.clientHeight;
    this.renderBackdropIfVisible();

    const grid = document.querySelector<HTMLElement>('.stream-games-grid');
    const card = document.getElementById(`spark-card-${this.currentGame}`);
    if (grid && card && grid.scrollWidth > grid.clientWidth + 4) {
      this.ignoreCarouselSyncUntil = performance.now() + 200;
      const targetLeft = Math.max(0, grid.scrollLeft + (card.getBoundingClientRect().left - grid.getBoundingClientRect().left));
      grid.scrollTo({ left: targetLeft, behavior: 'auto' });
    }
  }

  private hydrateGameCards(): void {
    this.sections.forEach((sec, idx) => {
      const card = document.getElementById(`spark-card-${idx}`);
      if (!card) return;
      const metaEl = card.querySelector('.card-meta-line');
      const titleEl = card.querySelector('.card-title');
      const summaryEl = card.querySelector('.card-summary');
      const techEl = card.querySelector('.card-tech-list');
      const playBtn = document.getElementById(`spark-card-play-${idx}`);

      const domMeta = metaEl?.textContent?.trim();
      const domTitle = titleEl?.textContent?.trim();
      const domSummary = summaryEl?.textContent?.trim();
      const domTech = techEl?.textContent?.trim();

      if (domMeta) sec.metaLine = domMeta;
      else if (metaEl) metaEl.textContent = sec.metaLine;

      if (domTitle) sec.title = domTitle;
      else if (titleEl) titleEl.textContent = sec.title;

      if (domSummary) sec.summary = domSummary;
      else if (summaryEl) summaryEl.textContent = sec.summary;

      if (domTech) sec.techLine = domTech;
      else if (techEl) techEl.textContent = sec.techLine;

      if (playBtn && !playBtn.textContent?.trim()) {
        playBtn.textContent = `▶ Jugar ${sec.title}`;
      }
    });
  }

  private init(): void {
    this.hydrateGameCards();
    this.resize();
    window.addEventListener('resize', () => this.resize());

    const wrapper = document.getElementById('spark-canvas-wrapper');
    if (wrapper && typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => this.resize());
      ro.observe(wrapper);
    }

    const cardsGrid = document.querySelector<HTMLElement>('.stream-games-grid');
    if (cardsGrid) {
      cardsGrid.addEventListener(
        'scroll',
        () => {
          if (performance.now() < this.ignoreCarouselSyncUntil) return;
          if (cardsGrid.scrollWidth <= cardsGrid.clientWidth + 4) return;
          if (this.carouselSyncTimer !== null) {
            window.clearTimeout(this.carouselSyncTimer);
          }
          this.carouselSyncTimer = window.setTimeout(() => {
            this.carouselSyncTimer = null;
            if (cardsGrid.scrollWidth <= cardsGrid.clientWidth + 4) return;
            const gridLeft = cardsGrid.getBoundingClientRect().left;
            let nearestIdx = this.currentGame;
            let bestDist = Number.POSITIVE_INFINITY;
            this.sections.forEach((_, idx) => {
              const cardEl = document.getElementById(`spark-card-${idx}`);
              if (!cardEl) return;
              const dist = Math.abs(cardEl.getBoundingClientRect().left - gridLeft);
              if (dist < bestDist) {
                bestDist = dist;
                nearestIdx = idx;
              }
            });
            if (nearestIdx !== this.currentGame) {
              this.setGame(nearestIdx, { skipCarouselScroll: true });
            }
          }, 95);
        },
        { passive: true }
      );
    }

    const urlInput = document.getElementById('spark-stream-url-input') as HTMLInputElement | null;
    urlInput?.addEventListener('input', () => {
      urlInput.removeAttribute('aria-invalid');
      urlInput.classList.remove('is-invalid');
    });

    const player = document.getElementById('game-stream-player');
    const focusBadge = document.getElementById('stream-focus-badge');
    if (player) {
      player.addEventListener('focusin', () => {
        if (focusBadge) {
          focusBadge.textContent = 'FOCO: TECLADO/RATÓN ACTIVO';
          focusBadge.style.color = 'var(--hacker-green)';
          focusBadge.style.borderColor = 'var(--border-green)';
        }
      });
      player.addEventListener('focusout', () => {
        window.setTimeout(() => {
          if (!this.isCurrentGameActive() || !focusBadge) return;
          const activeEl = document.activeElement;
          const iframe = document.getElementById('game-stream-iframe');
          const hasFocus = activeEl === iframe || player.contains(activeEl);
          if (!hasFocus) {
            focusBadge.textContent = 'CLIC EN EL RECEPTOR PARA ENFOCAR';
            focusBadge.style.color = 'var(--crimson-text)';
            focusBadge.style.borderColor = 'var(--border-crimson)';
          }
        }, 60);
      });
    }

    document.addEventListener('fullscreenchange', () => {
      this.syncFullscreenButton();
      if (document.fullscreenElement === player) {
        this.setTheaterFullscreen(false);
        this.focusStreamPlayer();
      }
    });
    document.addEventListener('fullscreenerror', () => {
      if (this.isCurrentGameActive()) {
        this.setTheaterFullscreen(
          true,
          'FULLSCREEN: EMBED_RESTRICTED — Error de fullscreen nativo; modo Teatro activo (ESC para salir).'
        );
      }
    });
    document.getElementById('stream-embed-notice-close')?.addEventListener('click', () => {
      this.hideStreamEmbedNotice();
    });
    this.syncFullscreenButton();
  }
}
