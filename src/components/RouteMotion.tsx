import type { ReactNode } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useLightMode } from '@/context/LightModeContext';
import { routeEnter, routeExit, instantTransition } from '@/utils/motion';

interface RouteMotionProps {
  routeKey: string;
  children: ReactNode;
}

/**
 * Transition de route discrète : le contenu entrant prend immédiatement sa
 * place dans le layout, l'ancien se fond au-dessus pendant 120 ms. Le mode
 * `popLayout` évite d'attendre la sortie avant de monter la nouvelle page.
 *
 * `MotionConfig` et `LightModeContext` coupent déjà les animations quand
 * l'utilisateur les désactive ; le garde local évite aussi un fondu résiduel.
 */
export const RouteMotion = ({ routeKey, children }: RouteMotionProps) => {
  const reducedMotion = useReducedMotion();
  const { effectivePrefs } = useLightMode();
  const animated = effectivePrefs.transitions && !reducedMotion;

  return (
    <AnimatePresence mode="popLayout" initial={false}>
      <motion.div
        key={routeKey}
        className="route-motion-layer"
        initial={animated ? { opacity: 0, y: 6 } : false}
        animate={{ opacity: 1, y: 0, transition: animated ? routeEnter : instantTransition }}
        exit={{ opacity: 0, y: -4, transition: animated ? routeExit : instantTransition }}
        style={{ willChange: animated ? 'opacity, transform' : 'auto' }}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
};
