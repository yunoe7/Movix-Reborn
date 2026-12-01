import type { ReactNode } from 'react';
import { ArrowLeft, Star } from '../icons/Icons8';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { PrefetchLink as Link } from '@/routing/PrefetchLink';
import CompleteImage from '@/components/media/CompleteImage';
import './details.css';

type HeroGenre = {
  id?: number;
  name: string;
};

export type DetailHeroProps = {
  title: string;
  year?: number | string | null;
  rating?: number | null;
  runtime?: string | null;
  classification?: string | null;
  seasons?: number | null;
  episodes?: number | null;
  seasonLabel?: string;
  episodeLabel?: string;
  genres?: HeroGenre[];
  synopsis?: string | null;
  imageUrl?: string | null;
  imagePosition?: string;
  fallbackImageUrl?: string | null;
  posterUrl?: string | null;
  badges?: ReactNode;
  actions?: ReactNode;
  note?: ReactNode;
  genreHref?: (genreId: number) => string;
};

/** Single cinematic banner shared by films, series and anime. */
const DetailHero: React.FC<DetailHeroProps> = ({
  title,
  year,
  rating,
  runtime,
  classification,
  seasons,
  episodes,
  seasonLabel = 'Seasons',
  episodeLabel = 'Episodes',
  genres = [],
  synopsis,
  imageUrl,
  imagePosition = 'center 30%',
  fallbackImageUrl,
  posterUrl,
  badges,
  actions,
  note,
  genreHref,
}) => {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const background = imageUrl || fallbackImageUrl || undefined;
  const hasMeta = Boolean(
    (typeof rating === 'number' && rating > 0) || year || runtime || classification
    || (seasons && seasons > 0) || (episodes && episodes > 0)
    || (posterUrl && genres.length > 0),
  );

  return (
    <section
      aria-label={title}
      className={`detail-hero full-bleed-media -mt-6 mb-0 px-5 pb-10 pt-28 sm:px-8 sm:pb-12 md:px-10 md:pb-14 md:pt-32 lg:px-14 ${posterUrl ? "detail-hero--with-poster" : ""}`}
    >
      <button
        type="button"
        onClick={() => navigate(-1)}
        className="detail-hero__back"
        aria-label={t('details.goBack')}
      >
        <ArrowLeft className="h-5 w-5" aria-hidden="true" />
        <span className="hidden sm:inline">{t('details.goBack')}</span>
      </button>

      <div className="detail-hero__image">
        <CompleteImage
          src={background}
          alt=""
          fit="cover"
          position={imagePosition}
          ambient={false}
          loading="eager"
          fetchPriority="high"
          className="detail-hero__picture"
          imageClassName="detail-hero__picture-img"
        />
      </div>
      <div className="detail-hero__gradient" aria-hidden="true" />

      <div className="detail-hero__content">
        {posterUrl && <div className="detail-hero__poster"><CompleteImage src={posterUrl} alt={`${title} — affiche`} fit="cover" ambient={false} loading="eager" fetchPriority="high" className="h-full w-full" imageClassName="h-full w-full object-cover" /></div>}
        <div className="detail-hero__details max-w-2xl">
          {!posterUrl && badges && <div className="mb-4 flex flex-wrap items-center gap-2">{badges}</div>}

          <h1 className="detail-hero__title mb-4 text-3xl font-black leading-[1.06] tracking-tight text-white drop-shadow-[0_3px_18px_rgba(0,0,0,0.85)] sm:text-4xl md:text-[2.75rem] lg:text-5xl">
            {title}
          </h1>

          {posterUrl ? (
            <div className="detail-hero__meta detail-hero__meta--streaming mb-5 flex flex-wrap items-center gap-2 text-sm font-semibold text-white/90">
              {typeof rating === 'number' && rating > 0 && (
                <span className="detail-hero__meta-item detail-hero__rating inline-flex items-center gap-1.5">
                  <Star className="h-4 w-4 fill-amber-400 text-amber-400" aria-hidden="true" />
                  {rating.toFixed(1)}/10
                </span>
              )}
              {genres.map((genre) => {
                const href = typeof genre.id === 'number' ? genreHref?.(genre.id) : undefined;
                const className = 'detail-hero__genre rounded-full border border-white/20 bg-black/40 px-3 py-1.5 text-xs font-semibold text-white/90 transition-colors hover:bg-white/15';
                return href ? (
                  <Link key={genre.id ?? genre.name} to={href} className={className}>{genre.name}</Link>
                ) : (
                  <span key={genre.id ?? genre.name} className={className}>{genre.name}</span>
                );
              })}
              {year && <span className="detail-hero__meta-item">{year}</span>}
              {seasons && seasons > 0 && <span className="detail-hero__meta-item">{seasons} {seasonLabel.toLowerCase()}</span>}
              {runtime && <span className="detail-hero__meta-item">{runtime}</span>}
            </div>
          ) : hasMeta && (
            <div className="detail-hero__meta mb-5 flex flex-wrap items-center gap-2 text-sm font-semibold text-white/90">
              {typeof rating === 'number' && rating > 0 && (
                <span className="detail-hero__meta-item detail-hero__rating inline-flex items-center gap-1.5">
                  <Star className="h-4 w-4 fill-amber-400 text-amber-400" aria-hidden="true" />
                  {rating.toFixed(1)}/10
                </span>
              )}
              {year && <span className="detail-hero__meta-item">{year}</span>}
              {runtime && <span className="detail-hero__meta-item">{runtime}</span>}
              {classification && <span className="detail-hero__meta-item detail-hero__classification">{classification}</span>}
              {seasons && seasons > 0 && <span className="detail-hero__meta-item">{seasons} {seasonLabel.toLowerCase()}</span>}
              {episodes && episodes > 0 && <span className="detail-hero__meta-item">{episodes} {episodeLabel.toLowerCase()}</span>}
            </div>
          )}

          {!posterUrl && genres.length > 0 && (
            <div className="mb-5 flex flex-wrap gap-2">
              {genres.map((genre) => {
                const href = typeof genre.id === 'number' ? genreHref?.(genre.id) : undefined;
                const className = 'detail-hero__genre rounded-full border border-white/20 bg-black/40 px-3 py-1.5 text-xs font-semibold text-white/90 transition-colors hover:bg-white/15';
                return href ? (
                  <Link key={genre.id ?? genre.name} to={href} className={className}>{genre.name}</Link>
                ) : (
                  <span key={genre.id ?? genre.name} className={className}>{genre.name}</span>
                );
              })}
            </div>
          )}

          {synopsis && (
            <p className="detail-hero__synopsis mb-6 max-w-xl text-sm leading-6 text-white/85 drop-shadow-md sm:text-[15px] sm:leading-7" title={synopsis}>
              {synopsis}
            </p>
          )}

          {!posterUrl && note && <div className="mb-4 max-w-xl text-xs leading-relaxed text-white/65">{note}</div>}

          {actions && <div className="detail-hero__actions">{actions}</div>}
        </div>
      </div>

      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-b from-transparent to-black" />
    </section>
  );
};

export default DetailHero;
