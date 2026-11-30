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

// Dimensions optiques par fournisseur : les wordmarks horizontaux et les
// symboles carrés/verticaux occupent une surface visuelle cohérente sans être étirés.
const logoFallbacks: Record<number, string> = {
  8: '/platforms/logos/netflix.svg',
  119: '/platforms/logos/prime-video.svg',
  531: '/platforms/logos/paramount-plus.svg',
  337: '/platforms/logos/disney-plus.svg',
  1899: '/platforms/logos/hbo-max.svg',
  338: '/platforms/logos/marvel-studios.svg',
  350: '/platforms/logos/apple-tv-plus.svg',
  355: '/platforms/logos/warner-bros.svg',
  356: '/platforms/logos/dc-comics.svg',
};

const logoBounds: Record<number, React.CSSProperties> = {
  8: { maxWidth: '84%', maxHeight: '76%' }, // Netflix : wordmark rouge
  119: { maxWidth: '94%', maxHeight: '64%' }, // Prime Video : wordmark
  531: { maxWidth: '94%', maxHeight: '64%' }, // Paramount+ : wordmark
  337: { maxWidth: '94%', maxHeight: '68%' }, // Disney+ : wordmark et arc
  1899: { maxWidth: '94%', maxHeight: '68%' }, // HBO Max : wordmark
  338: { maxWidth: '91%', maxHeight: '62%' }, // Marvel : wordmark
  350: { maxWidth: '88%', maxHeight: '88%' }, // Apple TV : symbole carré
  355: { maxWidth: '84%', maxHeight: '84%' }, // Warner Bros : écusson
  356: { maxWidth: '88%', maxHeight: '88%' }, // DC : symbole carré
};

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
        /* Les marques dont le fichier officiel est bleu foncé sont passées en blanc
           sur les tuiles noires pour conserver un contraste AA visuel. */
        .movix-platform-tile[data-platform-id="531"] img,
        .movix-platform-tile[data-platform-id="355"] img {
          filter: brightness(0) invert(1) drop-shadow(0 1px 5px rgba(255,255,255,.16));
        }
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
              onError={(event) => {
                const fallback = logoFallbacks[platform.id];
                if (fallback && event.currentTarget.src !== new URL(fallback, window.location.origin).href) {
                  event.currentTarget.onerror = null;
                  event.currentTarget.src = fallback;
                }
              }}
              alt={platform.name}
              draggable={false}
              decoding="async"
              className="block w-full h-full object-contain select-none"
              style={logoBounds[platform.id]}
            />
          </button>
        );
      })}
      </div>
    </>
  );
}
