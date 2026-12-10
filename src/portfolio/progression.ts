import { audioEngine } from './audio';
import { recordTelemetryEvent } from './telemetry';

export interface AchievementDef {
  id: string;
  title: string;
  desc: string;
  xp: number;
}

export interface ProgressState {
  xp: number;
  bioDecrypted: boolean;
  bioBypassed: boolean;
  gamesVisited: number[];
  gamesLaunched: number[];
  commandsRun: string[];
  unlockedIds: string[];
}

export interface RankTier {
  level: number;
  title: string;
  minXp: number;
  nextXp: number | null;
}

const STORAGE_KEY = 'cj_hacker_progress_v1';

export const ACHIEVEMENTS: AchievementDef[] = [
  {
    id: 'cipher_cracker',
    title: 'Cipher Cracker',
    desc: 'Decrypt the entry bio using the Breach Protocol hex matrix.',
    xp: 60
  },
  {
    id: 'zero_trace',
    title: 'Zero-Trace Operator',
    desc: 'Crack the Breach Protocol sequence in 3 exact moves with zero buffer waste.',
    xp: 45
  },
  {
    id: 'playtester',
    title: 'Playtester',
    desc: 'Launch any game slot inside My Videogames.',
    xp: 40
  },
  {
    id: 'full_arsenal',
    title: 'Full Arsenal',
    desc: 'Inspect or launch all 3 Unreal Engine / C++ games.',
    xp: 55
  },
  {
    id: 'shell_explorer',
    title: 'Shell Explorer',
    desc: 'Run 3 or more distinct commands in Terminal System.',
    xp: 40
  },
  {
    id: 'bench_overclock',
    title: 'Benchmark Overclock',
    desc: 'Execute the trigonometric benchmark test in Terminal System.',
    xp: 35
  }
];

const RANK_TIERS: RankTier[] = [
  { level: 1, title: 'SCRIPT KIDDIE', minXp: 0, nextXp: 60 },
  { level: 2, title: 'NETRUNNER', minXp: 60, nextXp: 135 },
  { level: 3, title: 'CIPHER BREAKER', minXp: 135, nextXp: 210 },
  { level: 4, title: 'ROOT ARCHITECT', minXp: 210, nextXp: null }
];

type ProgressListener = (state: ProgressState) => void;

class ProgressionEngine {
  private state: ProgressState;
  private listeners: Set<ProgressListener> = new Set();
  private toastTimer: number | null = null;
  private toastQueue: AchievementDef[] = [];
  private isShowingToast = false;
  private lastFocusedBeforeModal: HTMLElement | null = null;

  constructor() {
    this.state = this.loadState();
  }

  private createDefaultState(): ProgressState {
    return {
      xp: 0,
      bioDecrypted: false,
      bioBypassed: false,
      gamesVisited: [0],
      gamesLaunched: [],
      commandsRun: [],
      unlockedIds: []
    };
  }

  private loadState(): ProgressState {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return this.createDefaultState();
      const parsed = JSON.parse(raw) as Partial<ProgressState> | null;
      if (!parsed || typeof parsed !== 'object') return this.createDefaultState();

      const validAchievementIds = new Set(ACHIEVEMENTS.map((a) => a.id));
      const unlockedIds = Array.isArray(parsed.unlockedIds)
        ? parsed.unlockedIds.filter((id): id is string => typeof id === 'string' && validAchievementIds.has(id))
        : [];
      const gamesVisited = Array.isArray(parsed.gamesVisited)
        ? parsed.gamesVisited.filter((n): n is number => typeof n === 'number' && n >= 0 && n <= 2)
        : [0];
      const gamesLaunched = Array.isArray(parsed.gamesLaunched)
        ? parsed.gamesLaunched.filter((n): n is number => typeof n === 'number' && n >= 0 && n <= 2)
        : [];
      const commandsRun = Array.isArray(parsed.commandsRun)
        ? parsed.commandsRun.filter((c): c is string => typeof c === 'string' && c.length > 0 && c.length <= 40)
        : [];

      const computedXp = ACHIEVEMENTS.reduce((sum, a) => sum + (unlockedIds.includes(a.id) ? a.xp : 0), 0);

      return {
        xp: Math.max(computedXp, typeof parsed.xp === 'number' && Number.isFinite(parsed.xp) ? parsed.xp : 0),
        bioDecrypted: Boolean(parsed.bioDecrypted),
        bioBypassed: Boolean(parsed.bioBypassed),
        gamesVisited: gamesVisited.length > 0 ? Array.from(new Set(gamesVisited)) : [0],
        gamesLaunched: Array.from(new Set(gamesLaunched)),
        commandsRun: Array.from(new Set(commandsRun)),
        unlockedIds: Array.from(new Set(unlockedIds))
      };
    } catch {
      return this.createDefaultState();
    }
  }

  private saveState(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch {
      // Ignore storage quota / private mode issues
    }
  }

  public getState(): ProgressState {
    return {
      ...this.state,
      gamesVisited: [...this.state.gamesVisited],
      gamesLaunched: [...this.state.gamesLaunched],
      commandsRun: [...this.state.commandsRun],
      unlockedIds: [...this.state.unlockedIds]
    };
  }

  public getCurrentRank(): RankTier {
    let active = RANK_TIERS[0];
    for (const tier of RANK_TIERS) {
      if (this.state.xp >= tier.minXp) {
        active = tier;
      }
    }
    return active;
  }

  public subscribe(listener: ProgressListener): () => void {
    this.listeners.add(listener);
    listener(this.getState());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    const snap = this.getState();
    this.listeners.forEach((cb) => cb(snap));
    this.syncDom();
  }

  private unlockAchievement(id: string): void {
    if (this.state.unlockedIds.includes(id)) return;
    const def = ACHIEVEMENTS.find((a) => a.id === id);
    if (!def) return;

    this.state.unlockedIds.push(id);
    this.state.xp += def.xp;
    this.saveState();

    recordTelemetryEvent('ACHIEVEMENT', `${def.title} (+${def.xp} XP)`);
    audioEngine.playAchievement();
    this.enqueueToast(def);
    this.emit();
  }

  private enqueueToast(def: AchievementDef): void {
    this.toastQueue.push(def);
    if (!this.isShowingToast) {
      this.drainToastQueue();
    }
  }

  private drainToastQueue(): void {
    const next = this.toastQueue.shift();
    const toast = document.getElementById('achievement-toast');
    const titleEl = document.getElementById('achievement-toast-title');
    const descEl = document.getElementById('achievement-toast-desc');
    const xpEl = document.getElementById('achievement-toast-xp');

    if (!next || !toast || !titleEl || !descEl || !xpEl) {
      this.isShowingToast = false;
      return;
    }

    this.isShowingToast = true;
    titleEl.textContent = next.title;
    descEl.textContent = next.desc;
    xpEl.textContent = `+${next.xp} XP`;
    toast.classList.add('visible');

    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
    }

    this.toastTimer = window.setTimeout(() => {
      toast.classList.remove('visible');
      this.toastTimer = window.setTimeout(() => {
        this.isShowingToast = false;
        this.drainToastQueue();
      }, 240);
    }, 3200);
  }

  public recordBioDecrypted(movesUsed: number): void {
    this.state.bioDecrypted = true;
    this.state.bioBypassed = false;
    this.saveState();
    this.unlockAchievement('cipher_cracker');
    if (movesUsed === 3) {
      this.unlockAchievement('zero_trace');
    }
    this.emit();
  }

  public recordBioBypassed(): void {
    if (!this.state.bioDecrypted) {
      this.state.bioBypassed = true;
      this.saveState();
      this.emit();
    }
  }

  public recordGameVisited(index: number): void {
    if (index < 0 || index > 2) return;
    if (!this.state.gamesVisited.includes(index)) {
      this.state.gamesVisited.push(index);
      this.saveState();
    }
    if (this.state.gamesVisited.length >= 3) {
      this.unlockAchievement('full_arsenal');
    } else {
      this.emit();
    }
  }

  public recordGameLaunched(index: number): void {
    if (index < 0 || index > 2) return;
    if (!this.state.gamesVisited.includes(index)) {
      this.state.gamesVisited.push(index);
    }
    if (!this.state.gamesLaunched.includes(index)) {
      this.state.gamesLaunched.push(index);
    }
    this.saveState();
    this.unlockAchievement('playtester');
    if (this.state.gamesVisited.length >= 3) {
      this.unlockAchievement('full_arsenal');
    } else {
      this.emit();
    }
  }

  public recordTerminalCommand(rawCmd: string): void {
    const clean = rawCmd.trim().toLowerCase().split(/\s+/)[0];
    if (!clean || clean === 'clear' || clean === 'cls') return;

    if (!this.state.commandsRun.includes(clean)) {
      this.state.commandsRun.push(clean);
      this.saveState();
    }

    if (clean === 'benchmark' || clean === 'bench') {
      this.unlockAchievement('bench_overclock');
    }
    if (this.state.commandsRun.length >= 3) {
      this.unlockAchievement('shell_explorer');
    } else {
      this.emit();
    }
  }

  public resetAllProgress(): void {
    this.state = this.createDefaultState();
    this.saveState();
    recordTelemetryEvent('PROGRESS_RESET', 'Hacker Rank & Achievements reset');
    this.emit();
  }

  public openAchievementsModal(triggerEl?: HTMLElement | null): void {
    const modal = document.getElementById('achievements-modal');
    if (!modal) return;
    this.lastFocusedBeforeModal = triggerEl ?? (document.activeElement as HTMLElement | null);
    this.syncDom();
    modal.classList.add('open');
    modal.setAttribute('aria-hidden', 'false');
    audioEngine.playClick();
    document.getElementById('btn-close-achievements')?.focus({ preventScroll: true });
  }

  public closeAchievementsModal(): void {
    const modal = document.getElementById('achievements-modal');
    if (!modal || !modal.classList.contains('open')) return;
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden', 'true');
    audioEngine.playClick();
    if (this.lastFocusedBeforeModal && document.contains(this.lastFocusedBeforeModal)) {
      this.lastFocusedBeforeModal.focus({ preventScroll: true });
    }
  }

  public syncDom(): void {
    const rank = this.getCurrentRank();
    const rankEl = document.getElementById('clearance-rank-title');
    const xpTextEl = document.getElementById('clearance-xp-text');
    const xpFillEl = document.getElementById('clearance-xp-fill');
    const achCountEl = document.getElementById('clearance-ach-count');
    const bioStateEl = document.getElementById('clearance-bio-state');
    const modalRankEl = document.getElementById('modal-rank-summary');
    const listEl = document.getElementById('achievements-list');

    if (rankEl) {
      rankEl.textContent = `LVL ${rank.level} · ${rank.title}`;
    }

    if (xpTextEl) {
      xpTextEl.textContent = rank.nextXp !== null ? `${this.state.xp} / ${rank.nextXp} XP` : `${this.state.xp} XP · MAX`;
    }

    if (xpFillEl) {
      const pct =
        rank.nextXp === null
          ? 100
          : Math.min(100, Math.max(4, Math.round(((this.state.xp - rank.minXp) / (rank.nextXp - rank.minXp)) * 100)));
      xpFillEl.style.transform = `scaleX(${pct / 100})`;
    }

    if (achCountEl) {
      achCountEl.textContent = `${this.state.unlockedIds.length}/${ACHIEVEMENTS.length}`;
    }

    if (bioStateEl) {
      if (this.state.bioDecrypted) {
        bioStateEl.textContent = 'BIO: DECRYPTED ✓';
        bioStateEl.style.color = 'var(--hacker-green)';
        bioStateEl.style.borderColor = 'var(--border-green)';
      } else {
        bioStateEl.textContent = 'BIO: ENCRYPTED · HACK';
        bioStateEl.style.color = 'var(--crimson-text)';
        bioStateEl.style.borderColor = 'var(--border-crimson)';
      }
    }

    if (modalRankEl) {
      modalRankEl.textContent = `LVL ${rank.level} ${rank.title} · ${this.state.xp} XP · ${this.state.unlockedIds.length}/${ACHIEVEMENTS.length} UNLOCKED`;
    }

    if (listEl) {
      listEl.replaceChildren();
      ACHIEVEMENTS.forEach((def) => {
        const unlocked = this.state.unlockedIds.includes(def.id);
        const card = document.createElement('div');
        card.className = `achievement-item${unlocked ? ' unlocked' : ''}`;

        const top = document.createElement('div');
        top.className = 'achievement-item-top';

        const title = document.createElement('strong');
        title.className = 'achievement-item-title';
        title.textContent = `${unlocked ? '✓ ' : '🔒 '}${def.title}`;

        const badge = document.createElement('span');
        badge.className = 'achievement-item-xp';
        badge.textContent = unlocked ? `+${def.xp} XP · UNLOCKED` : `+${def.xp} XP · LOCKED`;

        top.append(title, badge);

        const desc = document.createElement('p');
        desc.className = 'achievement-item-desc';
        desc.textContent = def.desc;

        card.append(top, desc);
        listEl.appendChild(card);
      });
    }
  }
}

export const progressionEngine = new ProgressionEngine();
