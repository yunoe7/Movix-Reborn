import React from 'react';

export type DetailSectionTab = {
  id: string;
  label: string;
};

type Props = {
  items: DetailSectionTab[];
};

const DetailSectionNav: React.FC<Props> = ({ items }) => (
  <nav className="detail-tabs mx-auto w-full max-w-[1720px]" aria-label="Sections de la fiche">
    <div className="detail-tabs__scroller">
      {items.map((item) => (
        <a key={item.id} href={`#${item.id}`} className="detail-tabs__link">
          {item.label}
        </a>
      ))}
    </div>
  </nav>
);

export default DetailSectionNav;
