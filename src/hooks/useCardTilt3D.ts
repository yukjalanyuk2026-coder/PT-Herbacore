import { useEffect } from 'react';

const TILT_SELECTOR = '.report-card-3d, .report-card-3d-subtle';

/**
 * Global GPU-composited 3D mouse-tilt, directional shadow, inner parallax,
 * and click/press depth recoil controller for all stat & report cards.
 * Uses event delegation + requestAnimationFrame + CSS custom properties so
 * pointer motion causes ZERO React re-renders. Automatically skipped on
 * touch-only gestures and when prefers-reduced-motion is enabled.
 */
export function useCardTilt3D() {
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    let activeCard: HTMLElement | null = null;
    let pressingCard: HTMLElement | null = null;
    let rafId = 0;
    let latestEvent: PointerEvent | null = null;
    const rippleTimers = new WeakMap<HTMLElement, number>();

    const clearPress = (card: HTMLElement) => {
      card.style.setProperty('--press-scale', '1');
      card.style.setProperty('--press-lift', '0px');
      card.removeAttribute('data-pressing');
    };

    const resetCard = (card: HTMLElement) => {
      card.style.setProperty('--tilt-rx', '0deg');
      card.style.setProperty('--tilt-ry', '0deg');
      card.style.setProperty('--tilt-scale', '1');
      card.style.setProperty('--tilt-lift', '0px');
      card.style.setProperty('--tilt-z', '0px');
      card.style.setProperty('--tilt-sx', '0px');
      card.style.setProperty('--tilt-sy', '16px');
      card.style.setProperty('--tilt-px', '0px');
      card.style.setProperty('--tilt-py', '0px');
      card.style.setProperty('--tilt-glare', '0');
      card.removeAttribute('data-tilting');
      clearPress(card);
    };

    const triggerRipple = (card: HTMLElement, clientX?: number, clientY?: number) => {
      const rect = card.getBoundingClientRect();
      const px =
        clientX !== undefined && rect.width > 0
          ? Math.max(0, Math.min(1, (clientX - rect.left) / rect.width))
          : 0.5;
      const py =
        clientY !== undefined && rect.height > 0
          ? Math.max(0, Math.min(1, (clientY - rect.top) / rect.height))
          : 0.5;

      card.style.setProperty('--press-x', `${(px * 100).toFixed(1)}%`);
      card.style.setProperty('--press-y', `${(py * 100).toFixed(1)}%`);

      const prevTimer = rippleTimers.get(card);
      if (prevTimer) window.clearTimeout(prevTimer);

      // Restart CSS keyframe reliably on rapid consecutive clicks
      card.removeAttribute('data-ripple');
      void card.offsetWidth;
      card.setAttribute('data-ripple', 'true');

      const timer = window.setTimeout(() => {
        card.removeAttribute('data-ripple');
        rippleTimers.delete(card);
      }, 620);
      rippleTimers.set(card, timer);
    };

    const applyTilt = () => {
      rafId = 0;
      const e = latestEvent;
      if (!e || !activeCard) return;

      const rect = activeCard.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const px = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      const py = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
      const dx = px - 0.5; // -0.5 .. +0.5
      const dy = py - 0.5; // -0.5 .. +0.5

      const isSubtle = activeCard.classList.contains('report-card-3d-subtle');
      const area = rect.width * rect.height;

      // Richer adaptive 3D angles: compact stat cards feel sculpted and deep,
      // wide hero banners tilt gracefully so dense numbers stay crisp to read.
      const maxAngle = isSubtle ? 2.8 : area > 220000 ? 4.8 : area > 95000 ? 8.2 : 11.5;
      const scale = isSubtle ? 1.008 : area > 120000 ? 1.022 : 1.036;
      const lift = isSubtle ? -3 : area > 120000 ? -5 : -8;
      const zLift = isSubtle ? 8 : area > 120000 ? 14 : 22;

      const rx = -dy * maxAngle * 2;
      const ry = dx * maxAngle * 2;

      // Directional shadow shifts opposite the lifted corner for physical depth
      const shadowSpread = isSubtle ? 16 : 22;
      const sx = (-dx * shadowSpread).toFixed(1);
      const sy = (18 - dy * 14).toFixed(1);

      // Subtle inner parallax offset for .stat-val-3d figures
      const parallaxStrength = isSubtle ? 3 : 5.5;
      const innerX = (dx * parallaxStrength).toFixed(2);
      const innerY = (dy * parallaxStrength).toFixed(2);

      activeCard.style.setProperty('--tilt-rx', `${rx.toFixed(2)}deg`);
      activeCard.style.setProperty('--tilt-ry', `${ry.toFixed(2)}deg`);
      activeCard.style.setProperty('--tilt-scale', String(scale));
      activeCard.style.setProperty('--tilt-lift', `${lift}px`);
      activeCard.style.setProperty('--tilt-z', `${zLift}px`);
      activeCard.style.setProperty('--tilt-sx', `${sx}px`);
      activeCard.style.setProperty('--tilt-sy', `${sy}px`);
      activeCard.style.setProperty('--tilt-px', `${innerX}px`);
      activeCard.style.setProperty('--tilt-py', `${innerY}px`);
      activeCard.style.setProperty('--tilt-gx', `${(px * 100).toFixed(1)}%`);
      activeCard.style.setProperty('--tilt-gy', `${(py * 100).toFixed(1)}%`);
      activeCard.style.setProperty('--tilt-glare', isSubtle ? '0.26' : '0.62');
      activeCard.setAttribute('data-tilting', 'true');
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      const target = e.target as HTMLElement | null;
      const card = target?.closest?.(TILT_SELECTOR) as HTMLElement | null;

      if (card !== activeCard) {
        if (activeCard) resetCard(activeCard);
        activeCard = card;
      }

      if (!activeCard) return;
      if (target?.tagName === 'CANVAS') {
        resetCard(activeCard);
        return;
      }

      latestEvent = e;
      if (!rafId) {
        rafId = requestAnimationFrame(applyTilt);
      }
    };

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      const card = target?.closest?.(TILT_SELECTOR) as HTMLElement | null;
      if (!card) return;
      if (target?.tagName === 'CANVAS' || target?.tagName === 'INPUT' || target?.tagName === 'SELECT') {
        return;
      }

      pressingCard = card;
      const isSubtle = card.classList.contains('report-card-3d-subtle');
      card.style.setProperty('--press-scale', isSubtle ? '0.985' : '0.962');
      card.style.setProperty('--press-lift', isSubtle ? '2px' : '5px');
      card.setAttribute('data-pressing', 'true');
      triggerRipple(card, e.clientX, e.clientY);
    };

    const handlePointerRelease = () => {
      if (pressingCard) {
        clearPress(pressingCard);
        pressingCard = null;
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const target = e.target as HTMLElement | null;
      const card = target?.closest?.(TILT_SELECTOR) as HTMLElement | null;
      if (!card) return;
      if (card.tagName === 'BUTTON' || card.getAttribute('role') === 'button') {
        card.style.setProperty('--press-scale', '0.968');
        card.style.setProperty('--press-lift', '4px');
        card.setAttribute('data-pressing', 'true');
        triggerRipple(card);
        window.setTimeout(() => clearPress(card), 160);
      }
    };

    const handlePointerLeaveWindow = () => {
      if (pressingCard) {
        clearPress(pressingCard);
        pressingCard = null;
      }
      if (activeCard) {
        resetCard(activeCard);
        activeCard = null;
      }
    };

    document.addEventListener('pointermove', handlePointerMove, { passive: true });
    document.addEventListener('pointerdown', handlePointerDown, { passive: true });
    document.addEventListener('pointerup', handlePointerRelease, { passive: true });
    document.addEventListener('pointercancel', handlePointerRelease, { passive: true });
    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('pointerleave', handlePointerLeaveWindow, { passive: true });
    window.addEventListener('blur', handlePointerLeaveWindow);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      if (pressingCard) clearPress(pressingCard);
      if (activeCard) resetCard(activeCard);
      document.removeEventListener('pointermove', handlePointerMove);
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('pointerup', handlePointerRelease);
      document.removeEventListener('pointercancel', handlePointerRelease);
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('pointerleave', handlePointerLeaveWindow);
      window.removeEventListener('blur', handlePointerLeaveWindow);
    };
  }, []);
}
