import { type RefObject, useCallback, useEffect, useLayoutEffect, useRef } from 'react';

interface UseElasticPillOptions {
  activeKey: string;
  containerRef: RefObject<HTMLElement | null>;
  itemRefs: RefObject<Record<string, HTMLElement | null>>;
  pillRef: RefObject<HTMLElement | null>;
}

const LEAD_TIMING = '170ms cubic-bezier(0.22, 1, 0.36, 1) 0ms';
const TRAIL_TIMING = '320ms cubic-bezier(0.34, 1.4, 0.64, 1) 65ms';
const SQUASH_MS = 130;
const SQUASH_TRANSITION = `transform ${SQUASH_MS}ms cubic-bezier(0.22, 1, 0.36, 1)`;
const SPRING_BACK_TRANSITION = 'transform 220ms cubic-bezier(0.34, 1.4, 0.64, 1)';

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

export function useElasticPill({
  activeKey,
  containerRef,
  itemRefs,
  pillRef,
}: UseElasticPillOptions): void {
  const initializedRef = useRef(false);
  const prevKeyRef = useRef<string>(activeKey);
  const prevLeftRef = useRef<number | null>(null);
  const prevTopRef = useRef<number | null>(null);
  const lastSizeRef = useRef<{ width: number; height: number } | null>(null);
  const squashTimerRef = useRef<number | null>(null);
  const observedNodeRef = useRef<HTMLElement | null>(null);
  const observerRef = useRef<ResizeObserver | null>(null);
  const activeKeyRef = useRef<string>(activeKey);

  activeKeyRef.current = activeKey;

  const clearSquashTimer = useCallback(() => {
    if (squashTimerRef.current !== null) {
      window.clearTimeout(squashTimerRef.current);
      squashTimerRef.current = null;
    }
  }, []);

  const placeImmediately = useCallback(
    (key: string) => {
      const container = containerRef.current;
      const pill = pillRef.current;
      const activeBtn = itemRefs.current?.[key];
      if (!container || !pill || !activeBtn) return false;
      if (container.clientWidth === 0 || activeBtn.offsetWidth === 0) return false;

      const left = activeBtn.offsetLeft;
      const right = Math.max(
        0,
        container.clientWidth - (activeBtn.offsetLeft + activeBtn.offsetWidth)
      );

      pill.style.transition = 'none';
      pill.style.left = `${left}px`;
      pill.style.right = `${right}px`;
      pill.style.top = `${activeBtn.offsetTop}px`;
      pill.style.height = `${activeBtn.offsetHeight}px`;
      pill.style.transform = 'scaleY(1)';
      pill.style.opacity = '1';

      prevLeftRef.current = left;
      prevTopRef.current = activeBtn.offsetTop;
      prevKeyRef.current = key;
      lastSizeRef.current = { width: container.clientWidth, height: container.clientHeight };
      initializedRef.current = true;
      return true;
    },
    [containerRef, itemRefs, pillRef]
  );

  // Sync ResizeObserver only when the container DOM node itself mounts, swaps, or unmounts
  const syncObserver = useCallback(() => {
    const container = containerRef.current;
    if (observedNodeRef.current === container) return;

    observerRef.current?.disconnect();
    observerRef.current = null;
    observedNodeRef.current = container;

    if (!container) {
      initializedRef.current = false;
      prevLeftRef.current = null;
      prevTopRef.current = null;
      lastSizeRef.current = null;
      return;
    }

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(() => {
        const node = containerRef.current;
        if (!node) return;
        const nextW = node.clientWidth;
        const nextH = node.clientHeight;
        const prev = lastSizeRef.current;

        // Ignore the initial observer fire when size hasn't changed, so active animations aren't cancelled
        if (
          initializedRef.current &&
          prev &&
          Math.abs(prev.width - nextW) <= 0.5 &&
          Math.abs(prev.height - nextH) <= 0.5
        ) {
          return;
        }

        clearSquashTimer();
        placeImmediately(activeKeyRef.current);
      });
      observer.observe(container);
      observerRef.current = observer;
    }
  }, [containerRef, clearSquashTimer, placeImmediately]);

  useLayoutEffect(() => {
    syncObserver();

    const container = containerRef.current;
    const pill = pillRef.current;
    const activeBtn = itemRefs.current?.[activeKey];
    if (!container || !pill || !activeBtn) return;
    if (container.clientWidth === 0 || activeBtn.offsetWidth === 0) return;

    const nextLeft = activeBtn.offsetLeft;
    const nextRight = Math.max(
      0,
      container.clientWidth - (activeBtn.offsetLeft + activeBtn.offsetWidth)
    );
    const nextTop = activeBtn.offsetTop;
    const nextHeight = activeBtn.offsetHeight;

    // Skip animation on initial mount, when reduced motion is preferred, or when a wrapped row changes
    const rowChanged = prevTopRef.current !== null && Math.abs(prevTopRef.current - nextTop) > 2;
    if (
      !initializedRef.current ||
      prevLeftRef.current === null ||
      prefersReducedMotion() ||
      rowChanged
    ) {
      clearSquashTimer();
      placeImmediately(activeKey);
      return;
    }

    if (prevKeyRef.current === activeKey) {
      placeImmediately(activeKey);
      return;
    }

    const movingRight = nextLeft > prevLeftRef.current;
    const leftTransition = movingRight ? `left ${TRAIL_TIMING}` : `left ${LEAD_TIMING}`;
    const rightTransition = movingRight ? `right ${LEAD_TIMING}` : `right ${TRAIL_TIMING}`;
    const edgeTransitions = `${leftTransition}, ${rightTransition}`;

    clearSquashTimer();

    // Ensure the browser starts from the committed resting layout before applying the elastic transition
    void pill.offsetWidth;

    pill.style.top = `${nextTop}px`;
    pill.style.height = `${nextHeight}px`;
    pill.style.opacity = '1';
    pill.style.transition = `${edgeTransitions}, ${SQUASH_TRANSITION}`;
    pill.style.left = `${nextLeft}px`;
    pill.style.right = `${nextRight}px`;
    pill.style.transform = 'scaleY(0.88)';

    squashTimerRef.current = window.setTimeout(() => {
      const currentPill = pillRef.current;
      if (currentPill) {
        currentPill.style.transition = `${edgeTransitions}, ${SPRING_BACK_TRANSITION}`;
        currentPill.style.transform = 'scaleY(1)';
      }
      squashTimerRef.current = null;
    }, SQUASH_MS);

    prevLeftRef.current = nextLeft;
    prevTopRef.current = nextTop;
    prevKeyRef.current = activeKey;
    lastSizeRef.current = { width: container.clientWidth, height: container.clientHeight };
  }, [activeKey, containerRef, itemRefs, pillRef, syncObserver, clearSquashTimer, placeImmediately]);

  useEffect(() => {
    const handleWindowResize = () => {
      const node = containerRef.current;
      if (!node) return;
      const prev = lastSizeRef.current;
      if (
        prev &&
        Math.abs(prev.width - node.clientWidth) <= 0.5 &&
        Math.abs(prev.height - node.clientHeight) <= 0.5
      ) {
        return;
      }
      clearSquashTimer();
      placeImmediately(activeKeyRef.current);
    };

    window.addEventListener('resize', handleWindowResize);
    return () => {
      window.removeEventListener('resize', handleWindowResize);
      observerRef.current?.disconnect();
      observerRef.current = null;
      observedNodeRef.current = null;
      clearSquashTimer();
    };
  }, [containerRef, clearSquashTimer, placeImmediately]);
}
