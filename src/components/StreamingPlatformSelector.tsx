import React from 'react';

export type StreamingPlatform = {
  id: number;
  name: string;
  logo: string;
  label?: string;
};

type StreamingPlatformSelectorProps = {
  platforms: StreamingPlatform[];
  selectedId: number | null;
  onSelect: (id: number) => void;
  className?: string;
};

// Chaque logo garde ses proportions natives ; ces bornes évitent qu'un tracé
// très large ou très haut colonise toute la tuile et déséquilibre la rangée.
const logoBounds: Record<string, React.CSSProperties> = {
  netflix: { maxWidth: '78%', maxHeight: '92%' },
  'prime-video': { maxWidth: '92%', maxHeight: '60%' },
  'paramount-plus': { maxWidth: '94%', maxHeight: '52%' },
  'disney-plus': { maxWidth: '86%', maxHeight: '68%' },
  'hbo-max': { maxWidth: '86%', maxHeight: '86%' },
  'marvel-studios': { maxWidth: '92%', maxHeight: '64%' },
  'apple-tv-plus': { maxWidth: '92%', maxHeight: '58%' },
  'warner-bros': { maxWidth: '82%', maxHeight: '84%' },
  'dc-comics': { maxWidth: '80%', maxHeight: '80%' },
};

const logoKey = (logo: string) => logo.split('/').pop()?.replace(/\.svg$/i, '') || '';

export default function StreamingPlatformSelector({
  platforms,
  selectedId,
  onSelect,
  className = '',
}: StreamingPlatformSelectorProps) {
  return (
    <>
      <style>{`
        .movix-platform-strip { scrollbar-width: none; -ms-overflow-style: none; }
        .movix-platform-strip::-webkit-scrollbar { display: none; }
        .movix-platform-tile { position: relative; isolation: isolate; overflow: hidden; }
        .movix-platform-tile::before {
          content: ''; position: absolute; inset: 0; z-index: -1; pointer-events: none;
          background: linear-gradient(145deg, rgba(255,255,255,.075), rgba(255,255,255,.012) 62%, rgba(255,255,255,.035));
          opacity: .8; transition: opacity .2s ease;
        }
        .movix-platform-tile::after {
          content: ''; position: absolute; left: 22%; right: 22%; bottom: 5px; height: 2px;
          border-radius: 999px; background: linear-gradient(90deg, transparent, rgba(255,255,255,.9), transparent);
          opacity: 0; transform: scaleX(.55); transition: opacity .2s ease, transform .2s ease;
        }
        .movix-platform-tile:hover::before { opacity: 1; }
        .movix-platform-tile[aria-pressed="true"]::after { opacity: .8; transform: scaleX(1); }
        .movix-platform-tile img { transition: transform .22s ease, filter .22s ease; }
        .movix-platform-tile:hover img { transform: scale(1.055); }
        .movix-platform-tile:active { transform: scale(.96); }
        @media (prefers-reduced-motion: reduce) {
          .movix-platform-tile, .movix-platform-tile::before, .movix-platform-tile::after,
          .movix-platform-tile img { transition: none !important; }
        }
      `}</style>
      <div role="group" aria-label="Plateformes de streaming"
        className={`movix-platform-strip flex w-full flex-nowrap items-center gap-2.5 sm:gap-3.5 overflow-x-auto overscroll-x-contain py-2.5 pb-3 pr-1 ${className}`}>
      {platforms.map((platform) => {
        const selected = selectedId === platform.id;
        return (
          <button
            key={platform.id}
            type="button"
            data-testid="platform-logo-button"
            data-platform-id={platform.id}
            onClick={() => onSelect(platform.id)}
            aria-label={`Afficher les contenus ${platform.name}`}
            aria-pressed={selected}
            title={platform.name}
            className={`movix-platform-tile group flex-none w-[58px] h-[58px] sm:w-[68px] sm:h-[68px] rounded-[1.15rem] border backdrop-blur-xl transition-all duration-200 flex items-center justify-center p-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/75 focus-visible:ring-offset-2 focus-visible:ring-offset-black
              ${selected
                ? 'border-white/75 bg-white/[0.075] ring-1 ring-white/10 shadow-[inset_0_1px_0_rgba(255,255,255,.2),0_8px_24px_rgba(0,0,0,.38),0_0_18px_rgba(255,255,255,.07)]'
                : 'border-white/[0.13] bg-white/[0.025] shadow-[inset_0_1px_0_rgba(255,255,255,.06),0_5px_16px_rgba(0,0,0,.24)] hover:border-white/35 hover:bg-white/[0.07] hover:-translate-y-0.5 hover:shadow-[inset_0_1px_0_rgba(255,255,255,.12),0_10px_24px_rgba(0,0,0,.34)]'}`}
          >
            <img
              data-testid="platform-logo"
              data-platform-id={platform.id}
              src={platform.logo}
              alt={platform.name}
              draggable={false}
              decoding="async"
              className="block w-full h-full object-contain select-none"
              style={logoBounds[logoKey(platform.logo)]}
            />
          </button>
        );
      })}
      </div>
    </>
  );
}
