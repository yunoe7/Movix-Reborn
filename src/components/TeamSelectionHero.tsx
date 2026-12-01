import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Info, Star, Play, X, Volume2, VolumeX } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { PrefetchLink as Link } from '@/routing/PrefetchLink';
import type { TeamSelectionSettings } from '@/services/heroPromoService';
import { getTeamSelectionTrailer } from '@/services/teamSelectionTrailerService';

type Phase = 'idle' | 'loading' | 'playing' | 'unavailable';

interface Props {
  selection: TeamSelectionSettings;
  mediaTitle: string;
  overview: string;
  language: string;
}

const HOVER_DELAY_MS = 700;

const TeamSelectionHero: React.FC<Props> = ({ selection, mediaTitle, overview, language }) => {
  const { t } = useTranslation();
  const [phase, setPhase] = useState<Phase>('idle');
  const [videoKey, setVideoKey] = useState<string | null>(null);
  const [iframeReady, setIframeReady] = useState(false);
  const [muted, setMuted] = useState(true);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestId = useRef(0);

  const stop = useCallback(() => {
    requestId.current += 1;
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setPhase('idle');
    setVideoKey(null);
    setIframeReady(false);
  }, []);

  const start = useCallback(async () => {
    if (phase === 'loading' || phase === 'playing') return;
    const current = ++requestId.current;
    setPhase('loading');
    const trailer = await getTeamSelectionTrailer(selection.mediaType, selection.tmdbId, language);
    if (current !== requestId.current) return;
    if (!trailer) {
      setPhase('unavailable');
      return;
    }
    setIframeReady(false);
    setVideoKey(trailer.key);
  }, [language, phase, selection.mediaType, selection.tmdbId]);

  const scheduleStart = useCallback(() => {
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = null;
      void start();
    }, HOVER_DELAY_MS);
  }, [start]);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
    requestId.current += 1;
  }, []);

  useEffect(() => {
    stop();
  }, [selection.tmdbId, selection.mediaType, language, stop]);

  const toggleTouch = () => {
    if (phase === 'playing' || phase === 'loading') stop();
    else void start();
  };

  const title = selection.title || mediaTitle;
  const description = selection.description || overview;
  const trailerLabel = phase === 'playing' || phase === 'loading' ? t('home.stopTrailer') : t('home.playTrailer');
  const trailerVisible = phase === 'playing' && iframeReady;

  return (
    <section
      className="w-full"
      onPointerEnter={(event) => {
        if (event.pointerType === 'mouse') scheduleStart();
      }}
      onPointerLeave={(event) => {
        if (event.pointerType === 'mouse') stop();
      }}
      aria-label={selection.badge || t('home.teamSelectionLabel')}
      aria-busy={phase === 'loading'}
    >
      <div className="relative isolate w-full min-h-[460px] h-[75svh] max-h-[820px] overflow-hidden rounded-3xl border border-white/10 bg-[#080808] shadow-2xl">
        <img src={selection.backdropUrl} alt="" aria-hidden="true" loading="lazy"
          className={`absolute inset-0 z-0 h-full w-full object-cover object-center transition-opacity duration-700 ease-in-out motion-reduce:transition-none ${trailerVisible ? 'opacity-0' : 'opacity-100'}`} />
        {videoKey && (phase === 'loading' || phase === 'playing') && (
          <iframe
            key={videoKey}
            ref={iframeRef}
            onLoad={() => {
              setIframeReady(true);
              setPhase('playing');
            }}
            onError={() => {
              setVideoKey(null);
              setIframeReady(false);
              setPhase('unavailable');
            }}
            title={t('home.trailerFrameTitle', { title })}
            src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoKey)}?autoplay=1&mute=1&enablejsapi=1&playsinline=1&controls=0&disablekb=1&fs=0&iv_load_policy=3&cc_load_policy=0&rel=0&modestbranding=1&loop=1&playlist=${encodeURIComponent(videoKey)}`}
            className="absolute inset-0 z-[1] h-full w-full pointer-events-none"
            allow="autoplay; encrypted-media"
            referrerPolicy="strict-origin-when-cross-origin"
          />
        )}
        {trailerVisible && (
          <button
            type="button"
            onClick={() => {
              const nextMuted = !muted;
              setMuted(nextMuted);
              iframeRef.current?.contentWindow?.postMessage(
                JSON.stringify({ event: 'command', func: nextMuted ? 'mute' : 'unMute', args: [] }),
                'https://www.youtube-nocookie.com',
              );
            }}
            className="absolute bottom-5 right-5 z-20 inline-flex h-11 w-11 items-center justify-center rounded-full border border-white/20 bg-black/65 text-white shadow-lg backdrop-blur transition-colors hover:bg-black/85 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
            aria-label={muted ? t('home.unmuteTrailer') : t('home.muteTrailer')}
            title={muted ? t('home.unmuteTrailer') : t('home.muteTrailer')}
          >
            {muted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
          </button>
        )}
        <div
          className={`absolute inset-0 z-[2] pointer-events-none bg-gradient-to-b from-black/55 via-black/15 to-black/90 transition-opacity duration-700 ease-in-out motion-reduce:transition-none ${trailerVisible ? 'opacity-0' : 'opacity-100'}`}
          aria-hidden="true"
        />
        <div
          className={`absolute inset-0 z-[3] pointer-events-none transition-opacity duration-700 ease-in-out motion-reduce:transition-none ${trailerVisible ? 'opacity-0' : 'opacity-100'}`}
          style={{ backgroundImage: 'linear-gradient(to right,rgba(15,23,42,.92) 0%,rgba(15,23,42,.58) 28%,rgba(15,23,42,.10) 56%,rgba(15,23,42,.40) 78%,rgba(15,23,42,.84) 100%)' }}
          aria-hidden="true"
        />
        <div
          className={`relative z-10 flex h-full flex-col items-start justify-center gap-5 px-6 py-10 transition-opacity duration-700 ease-in-out motion-reduce:transition-none ${trailerVisible ? 'pointer-events-none opacity-0' : 'opacity-100'}`}
          aria-hidden={trailerVisible}
        >
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3.5 py-1.5 text-xs font-bold uppercase tracking-wide text-white/95 shadow-sm backdrop-blur-md">{selection.badge}</span>
          <h2 className="max-w-4xl text-4xl font-bold leading-tight text-white sm:text-5xl">{title}</h2>
          <div className="flex flex-row flex-wrap items-center gap-2">
            {selection.ageRating && <span className="rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs text-white/90">{selection.ageRating}</span>}
            {selection.rating && <span className="inline-flex items-center gap-1.5 rounded-full border border-yellow-500/30 bg-yellow-500/15 px-3 py-1 text-xs font-semibold text-yellow-300"><Star className="h-3 w-3 fill-current" />{selection.rating}</span>}
            {selection.genres.split(',').map(g => g.trim()).filter(Boolean).map(g => <span key={g} className="rounded-full border border-white/10 bg-white/10 px-3 py-1 text-xs text-white/80">{g}</span>)}
            {selection.duration && <span className="rounded-full border border-white/10 bg-white/10 px-3 py-1 text-xs text-white/80">{selection.duration}</span>}
          </div>
          <p className="my-0 w-full line-clamp-4 leading-relaxed text-white/80 lg:w-2/3 xl:w-1/2">{description}</p>
          <div className="flex flex-wrap items-center gap-3">
            <Link to={selection.detailsUrl} className="inline-flex items-center gap-2 rounded-2xl bg-white px-6 py-3 font-semibold text-black shadow-lg transition-colors hover:bg-white/90">
              <Info className="h-5 w-5" />{t('home.viewDetails')}
            </Link>
            <button type="button" onClick={toggleTouch}
              className="hidden items-center gap-2 rounded-2xl border border-white/25 bg-black/40 px-5 py-3 font-semibold text-white backdrop-blur transition-colors hover:bg-white/15 [@media(hover:none)]:inline-flex [@media(any-pointer:coarse)]:inline-flex [@media(prefers-reduced-motion:reduce)]:inline-flex"
              aria-pressed={phase === 'playing' || phase === 'loading'}>
              {phase === 'playing' || phase === 'loading' ? <X className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              {trailerLabel}
            </button>
            {phase === 'loading' && <span role="status" className="text-sm text-white/80">{t('home.loadingTrailer')}</span>}
            {phase === 'unavailable' && <span className="text-sm text-white/70">{t('home.trailerUnavailable')}</span>}
          </div>
        </div>
      </div>
    </section>
  );
};

export default TeamSelectionHero;
