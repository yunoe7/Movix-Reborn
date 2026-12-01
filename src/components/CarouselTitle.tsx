import React from 'react';
import type { LucideIcon } from './icons/Icons8';

interface CarouselTitleProps {
  /** Kept for backwards compatibility with existing callers. */
  icon?: LucideIcon;
  /** Kept for backwards compatibility with existing callers. */
  iconClass?: string;
  label: string;
}

const CarouselTitle: React.FC<CarouselTitleProps> = ({ label }) => (
  <span data-seasonal-typography="categoryTitle" className="catalog-section-title inline-flex items-center">
    <span>{label}</span>
  </span>
);

export default React.memo(CarouselTitle);
