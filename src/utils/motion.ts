import type { Transition } from 'framer-motion';

/**
 * Pendant CSS de `src/styles/motion-tokens.css`.
 * Durées en secondes pour Framer Motion, en millisecondes côté CSS.
 */
export const MOTION = {
  quick: 0.12,
  base: 0.2,
  slow: 0.32,
  easeOut: [0.22, 1, 0.36, 1] as const,
  easeStandard: [0.4, 0, 0.2, 1] as const,
  easeEmphasized: [0.2, 0.8, 0.2, 1] as const,
} as const;

export const routeEnter: Transition = {
  duration: MOTION.base,
  ease: MOTION.easeOut,
};

export const routeExit: Transition = {
  duration: MOTION.quick,
  ease: MOTION.easeStandard,
};

export const surfaceEnter: Transition = {
  duration: MOTION.base,
  ease: MOTION.easeOut,
};

export const cardHover: Transition = {
  duration: MOTION.base,
  ease: MOTION.easeOut,
};

export const pressFeedback: Transition = {
  duration: MOTION.quick,
  ease: MOTION.easeOut,
};

export const instantTransition: Transition = { duration: 0 };
