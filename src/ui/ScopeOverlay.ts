import { i18n } from '../i18n/I18nManager';
import { clamp } from '../utils/MathUtils';
import type { ScopeReticleStyle } from '../weapons/WeaponData';

export interface ScopeOverlayState {
  scopeBlend: number; // 0..1 smooth transition
  weaponName: string;
  reticleStyle: ScopeReticleStyle;
  currentZoom: number;
  zoomLevels: readonly number[];
  rangeMeters: number | null;
  ammoInMagazine: number;
  magazineSize: number;
  equippedOpticLabel: string | null;
  isBoltCycling?: boolean;
  boltCycleProgress?: number;
  unlimitedAmmo?: boolean;
  enemyTargeted?: boolean;
}

export class ScopeOverlay {
  readonly element: HTMLElement;

  private readonly lensEl: HTMLElement;
  private readonly reticleSvgEl: SVGSVGElement;
  private readonly zoomBtnEl: HTMLButtonElement;
  private centerDotEl: SVGCircleElement | null = null;

  private lastStyle: ScopeReticleStyle | null = null;
  private lastZoomLevelsKey = '';
  private lastVisible = false;
  private lastAlphaStr = '';
  private lastScaleStr = '';
  private lastEnemyTargeted: boolean | null = null;
  private lastState: ScopeOverlayState | null = null;
  private unsubI18n: (() => void) | null = null;

  constructor(private readonly onCycleZoom: () => void) {
    this.element = document.createElement('div');
    this.element.className =
      'pointer-events-none fixed inset-0 z-[9] hidden items-center justify-center overflow-hidden select-none';

    this.element.innerHTML = `
      <div
        data-role="scope-lens"
        data-ltr="true"
        dir="ltr"
        class="relative w-full h-full flex items-center justify-center"
      >
        <div
          data-role="scope-vignette"
          class="pointer-events-none absolute inset-0"
          style="background: radial-gradient(circle at center, transparent 42%, rgba(2, 6, 23, 0.34) 68%, rgba(2, 6, 23, 0.78) 100%);"
        ></div>

        <svg
          data-role="scope-reticle"
          viewBox="0 0 400 400"
          class="pointer-events-none relative z-10 overflow-visible"
          style="width: clamp(180px, min(46dvw, 46dvh), 380px); height: clamp(180px, min(46dvw, 46dvh), 380px); filter: drop-shadow(0 0 1.25px rgba(0, 0, 0, 0.92));"
          aria-hidden="true"
        ></svg>

        <button
          type="button"
          data-role="scope-zoom-btn"
          class="pointer-events-auto hidden fixed bottom-16 sm:bottom-20 left-1/2 -translate-x-1/2 z-20 px-2.5 py-1 rounded-sm bg-slate-950/70 border border-white/25 hover:border-sky-300/70 text-[10px] sm:text-[11px] font-black tracking-[0.12em] text-white uppercase tabular-nums min-h-[26px] touch-manipulation transition-colors"
        >
          ZOOM 4X ↻
        </button>
      </div>
    `;

    this.lensEl = this.element.querySelector('[data-role="scope-lens"]')!;
    this.reticleSvgEl = this.element.querySelector('[data-role="scope-reticle"]')!;
    this.zoomBtnEl = this.element.querySelector('[data-role="scope-zoom-btn"]')!;

    const stopDown = (e: Event) => {
      e.stopPropagation();
    };
    this.zoomBtnEl.addEventListener('pointerdown', stopDown);
    this.zoomBtnEl.addEventListener('click', (e) => {
      e.stopPropagation();
      this.onCycleZoom();
    });

    this.unsubI18n = i18n.subscribe(() => {
      this.lastZoomLevelsKey = '';
      if (this.lastVisible && this.lastState) {
        this.sync(this.lastState);
      }
    });
  }

  sync(state: ScopeOverlayState): void {
    this.lastState = state;
    const visualAlpha = clamp((state.scopeBlend - 0.24) / 0.46, 0, 1);
    const shouldShow = visualAlpha > 0.01;

    if (shouldShow !== this.lastVisible) {
      this.lastVisible = shouldShow;
      this.element.style.display = shouldShow ? 'flex' : 'none';
    }

    if (!shouldShow) {
      return;
    }

    const alphaStr = visualAlpha.toFixed(3);
    if (alphaStr !== this.lastAlphaStr) {
      this.lastAlphaStr = alphaStr;
      this.element.style.opacity = alphaStr;
      const lensScale = 1.04 - 0.04 * visualAlpha;
      const scaleStr = `scale(${lensScale.toFixed(4)})`;
      if (scaleStr !== this.lastScaleStr) {
        this.lastScaleStr = scaleStr;
        this.lensEl.style.transform = scaleStr;
      }
    }

    if (state.reticleStyle !== this.lastStyle) {
      this.lastStyle = state.reticleStyle;
      const vignetteEl = this.lensEl.querySelector<HTMLElement>('[data-role="scope-vignette"]');
      if (vignetteEl) {
        vignetteEl.style.background =
          state.reticleStyle === 'sniper' || state.reticleStyle === 'marksman'
            ? 'radial-gradient(circle at center, transparent 58%, rgba(2, 6, 23, 0.14) 82%, rgba(2, 6, 23, 0.36) 100%)'
            : 'radial-gradient(circle at center, transparent 64%, rgba(2, 6, 23, 0.06) 86%, rgba(2, 6, 23, 0.18) 100%)';
      }
      this.reticleSvgEl.innerHTML = this.buildReticleSvg(state.reticleStyle);
      this.centerDotEl = this.reticleSvgEl.querySelector('[data-role="scope-center-dot"]');
      this.lastEnemyTargeted = null;
    }

    const targeted = Boolean(state.enemyTargeted);
    if (this.centerDotEl && targeted !== this.lastEnemyTargeted) {
      this.lastEnemyTargeted = targeted;
      this.centerDotEl.setAttribute('fill', targeted ? '#ef4444' : '#ffffff');
    }

    const isVariableZoom = state.zoomLevels.length > 1;
    const zoomText = Number.isInteger(state.currentZoom)
      ? `${state.currentZoom}X`
      : `${state.currentZoom.toFixed(1)}X`;
    const zoomLevelsKey = isVariableZoom ? `${state.zoomLevels.join(',')}:${zoomText}` : 'fixed';
    if (zoomLevelsKey !== this.lastZoomLevelsKey) {
      this.lastZoomLevelsKey = zoomLevelsKey;
      this.zoomBtnEl.classList.toggle('hidden', !isVariableZoom);
      if (isVariableZoom) {
        this.zoomBtnEl.textContent = i18n.t('scope.zoomPill', { zoom: zoomText });
      }
    }
  }

  hideImmediate(): void {
    if (!this.lastVisible) return;
    this.lastVisible = false;
    this.lastAlphaStr = '0';
    this.element.style.display = 'none';
    this.element.style.opacity = '0';
  }

  dispose(): void {
    this.unsubI18n?.();
    this.unsubI18n = null;
  }

  private buildReticleSvg(style: ScopeReticleStyle): string {
    if (style === 'sniper' || style === 'marksman') {
      // Clear, unobstructed center with subtle peripheral stadia lines and ONE tiny center aiming dot
      return `
        <line x1="16" y1="200" x2="108" y2="200" stroke="#f8fafc" stroke-width="1.2" stroke-opacity="0.48" stroke-linecap="round"/>
        <line x1="292" y1="200" x2="384" y2="200" stroke="#f8fafc" stroke-width="1.2" stroke-opacity="0.48" stroke-linecap="round"/>
        <line x1="200" y1="16" x2="200" y2="108" stroke="#f8fafc" stroke-width="1.2" stroke-opacity="0.48" stroke-linecap="round"/>
        <line x1="200" y1="292" x2="200" y2="384" stroke="#f8fafc" stroke-width="1.2" stroke-opacity="0.48" stroke-linecap="round"/>

        <circle cx="200" cy="200" r="2.7" fill="rgba(0,0,0,0.68)"/>
        <circle data-role="scope-center-dot" cx="200" cy="200" r="1.8" fill="#ffffff"/>
      `;
    }

    // Tactical & Reflex ADS: completely clear view with ONLY ONE tiny precise aiming dot in exact center
    return `
      <circle cx="200" cy="200" r="2.7" fill="rgba(0,0,0,0.68)"/>
      <circle data-role="scope-center-dot" cx="200" cy="200" r="1.8" fill="#ffffff"/>
    `;
  }
}
