import { motion, useScroll, useSpring } from 'motion/react';
import { type PointerEvent, type ReactNode, useRef } from 'react';

interface GlossySurfaceProps {
  children: ReactNode;
  className?: string;
  dark?: boolean;
  lift?: boolean;
}

/**
 * Pointer-reactive glossy glass surface.
 * Updates CSS custom properties directly on the DOM node (zero React re-renders)
 * so moving a mouse or finger glides a refined specular sheen across the surface.
 */
export function GlossySurface({
  children,
  className = '',
  dark = false,
  lift = false,
}: GlossySurfaceProps) {
  const surfaceRef = useRef<HTMLDivElement | null>(null);

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const el = surfaceRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    el.style.setProperty('--gloss-x', `${x}px`);
    el.style.setProperty('--gloss-y', `${y}px`);
    el.style.setProperty('--gloss-opacity', '1');
  };

  const handlePointerLeave = () => {
    const el = surfaceRef.current;
    if (!el) return;
    el.style.setProperty('--gloss-opacity', '0');
  };

  return (
    <div
      ref={surfaceRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      onPointerCancel={handlePointerLeave}
      className={`${dark ? 'gloss-card-dark' : 'gloss-card'} ${
        lift
          ? 'transition-[transform,box-shadow,border-color] duration-250 ease-[cubic-bezier(0.16,1,0.3,1)] hover:-translate-y-1 hover:shadow-lg'
          : ''
      } ${className}`}
    >
      {children}
    </div>
  );
}

interface GlossyViewTransitionProps {
  children: ReactNode;
  className?: string;
  sweep?: boolean;
}

/**
 * Smooth GPU-composited view & tab transition wrapper with an optional
 * diagonal specular light glaze sweep whenever navigating between sections.
 */
export function GlossyViewTransition({
  children,
  className = '',
  sweep = true,
}: GlossyViewTransitionProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
      className={`relative overflow-x-clip ${className}`}
    >
      {sweep && <div aria-hidden="true" className="gloss-enter-sweep" />}
      {children}
    </motion.div>
  );
}

/**
 * Ultra-fine glossy scroll sheen indicator docked to the bottom edge of the navbar.
 * Glides smoothly as the user scrolls across desktop, tablet, or mobile.
 */
export function GlossyScrollSheen() {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 240,
    damping: 32,
    restDelta: 0.001,
  });

  return (
    <motion.div
      aria-hidden="true"
      style={{ scaleX }}
      className="h-[2px] w-full origin-left bg-gradient-to-r from-[#9E1B32] via-[#E8D5B0] to-[#9E1B32] opacity-85"
    />
  );
}
