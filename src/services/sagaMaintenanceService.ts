// Couche pure de maintenance des Sagas : classification prudente, déduplication,
// reprise après interruption et contrôle qualité des médias.
// Aucune fonction de ce module ne modifie le catalogue public : elle produit
// uniquement des signaux et des suggestions destinés à un outil de maintenance.
import { normalizeText } from './sagaCatalogCore.ts';
import type { SagaCategory, SagaMediaType } from './sagaCatalogCore.ts';
import type { SagaAssociationDefinition } from './sagaAssociation.ts';
import {
  SAGA_MAINTENANCE_BASELINE,
  SAGA_MAINTENANCE_BASELINE_TOTAL,
} from './sagaMaintenanceBaseline.ts';

export type MaintenanceStatus = 'confirmed' | 'review' | 'rejected';
export type MaintenanceEvidenceKind = 'curated' | 'collection' | 'heuristic' | 'exclusion';
export type MaintenancePriority = 'high' | 'medium' | 'low';
export type MaintenanceRelationType =
  | 'sequel'
  | 'prequel'
  | 'spinoff'
  | 'adaptation'
  | 'season'
  | 'collection'
  | 'review';

export type MaintenanceSignals = {
  collection?: boolean;
  titleSimilarity?: boolean;
  actor?: boolean;
  director?: boolean;
  genre?: boolean;
  studio?: boolean;
};

export type MaintenanceExplicitEvidence = {
  source: string;
  relationType: MaintenanceRelationType;
  primary?: boolean;
};

export type SuggestionCandidate = {
  id: number;
  mediaType: SagaMediaType;
  title: string;
  slug: string;
  reason: string;
  relationType: MaintenanceRelationType;
  source: string;
  releaseDate?: string | null;
  belongsToCollectionId?: number | null;
  signals: MaintenanceSignals;
  explicitEvidence?: MaintenanceExplicitEvidence | null;
  originalLanguage?: string | null;
  originCountry?: string[] | null;
  genres?: string[] | null;
  posterPath?: string | null;
};

export type MaintenanceSuggestion = {
  key: string;
  slug: string;
  title: string;
  tmdbId: number;
  mediaType: SagaMediaType;
  reason: string;
  relationType: MaintenanceRelationType;
  source: string;
  confidence: number;
  status: MaintenanceStatus;
  evidenceKind: MaintenanceEvidenceKind;
  priority: MaintenancePriority;
  lastCheckedAt: string;
  isPrimary: boolean;
  releaseDate?: string | null;
  posterPath?: string | null;
};

export type MediaIssueKind =
  | 'poster-missing'
  | 'logo-missing'
  | 'broken-image'
  | 'poster-duplicate'
  | 'fallback-used'
  | 'logo-incorrect'
  | 'image-low-resolution'
  | 'image-wrong-language';

export type MediaIssue = {
  kind: MediaIssueKind;
  severity: MaintenancePriority;
  slug: string;
  key: string;
  message: string;
  checkedAt?: string;
  assetPath?: string | null;
};

export type MediaAssetInput = {
  slug: string;
  key: string;
  posterPath?: string | null;
  backdropPath?: string | null;
  logoPath?: string | null;
  knownLogoOwners?: Record<string, string>;
  duplicatePosterKeys?: string[];
  brokenPaths?: string[];
  poster?: {
    width?: number;
    height?: number;
    language?: string;
    /** Langues réellement disponibles pour cette œuvre, issues du cache TMDB. */
    availableLanguages?: string[];
  };
  expectedPosterLanguage?: string;
  /** Permet de contrôler le logo une seule fois par saga, pas une fois par œuvre. */
  checkLogo?: boolean;
  /** Permet de contrôler l'affiche une seule fois par œuvre, pas au niveau saga. */
  checkPoster?: boolean;
  checkedAt?: string;
};

export type MissingWork = {
  key: string;
  slug: string;
  title: string;
  mediaType: SagaMediaType;
  reason: string;
  source: string;
  relationType: MaintenanceRelationType;
  evidenceKind: 'collection' | 'curated';
  priority: MaintenancePriority;
  status: MaintenanceStatus;
  isPrimary: boolean;
  lastCheckedAt: string;
};

export type MaintenanceHistoryEntry = {
  at: string;
  message: string;
  slug?: string;
  kind?: 'scan' | 'resume' | 'error' | 'validation';
};

export type MaintenanceCacheEntry = {
  checkedAt: string;
  value: unknown;
};

export type MaintenanceSnapshot = {
  version: 1;
  startedAt: string;
  updatedAt: string;
  completedSlugs: string[];
  suggestions: MaintenanceSuggestion[];
  mediaIssues: MediaIssue[];
  missingWorks: MissingWork[];
  history: MaintenanceHistoryEntry[];
  caches: Record<string, MaintenanceCacheEntry>;
  errors?: Array<{ slug?: string; source: string; message: string; at: string }>;
};

export type MaintenanceContext = {
  slug: string;
  allowedMediaTypes: SagaMediaType[];
  collectionIds: number[];
  excludedIds: Array<{ id: number; media_type: SagaMediaType }>;
  excludedTitles: string[];
  members: Array<{ id: number; media_type: SagaMediaType }>;
  category: SagaCategory;
  aliases?: string[];
};

export type MaintenanceFilters = {
  slug?: string;
  mediaType?: SagaMediaType | 'all';
  priority?: MaintenancePriority | 'all';
  status?: MaintenanceStatus | 'all';
};

const VALID_RELATIONS = new Set<MaintenanceRelationType>([
  'sequel', 'prequel', 'spinoff', 'adaptation', 'season', 'collection',
]);

const normalized = (value: string | null | undefined): string => normalizeText(String(value || ''));

const isExcluded = (candidate: SuggestionCandidate, context: MaintenanceContext): boolean =>
  context.excludedIds.some((entry) => entry.id === candidate.id && entry.media_type === candidate.mediaType)
  || (Boolean(candidate.title)
    && context.excludedTitles.some((title) => normalized(title) === normalized(candidate.title)));

const isKnownMember = (candidate: SuggestionCandidate, context: MaintenanceContext): boolean =>
  context.members.some((member) => member.id === candidate.id && member.media_type === candidate.mediaType);

/** Une animation japonaise se reconnaît par langue, pays et genre, pas par titre. */
export function isJapaneseAnimationCandidate(input: {
  originalLanguage?: string | null;
  originCountry?: string[] | null;
  genres?: string[] | null;
}): boolean {
  const language = normalized(input.originalLanguage);
  const countries = (input.originCountry || []).map((country) => normalized(country));
  const genres = (input.genres || []).map((genre) => normalized(genre));
  return language === 'ja'
    && countries.includes('jp')
    && genres.some((genre) => genre.includes('animation'));
}

const priorityFor = (confidence: number): MaintenancePriority =>
  confidence >= 0.75 ? 'high' : confidence >= 0.4 ? 'medium' : 'low';

/**
 * Classe un candidat sans jamais le publier. Une relation officielle explicite
 * est requise pour « confirmé » ; collection et similarité restent « à vérifier ».
 */
export function classifySagaSuggestion(
  candidate: SuggestionCandidate,
  context: MaintenanceContext,
  now: string = new Date().toISOString(),
): MaintenanceSuggestion {
  const base = {
    key: `${candidate.mediaType}:${candidate.id}`,
    slug: candidate.slug,
    title: candidate.title,
    tmdbId: candidate.id,
    mediaType: candidate.mediaType,
    reason: candidate.reason,
    relationType: candidate.relationType,
    source: candidate.source,
    lastCheckedAt: now,
    releaseDate: candidate.releaseDate,
    posterPath: candidate.posterPath,
  };

  const finish = (
    status: MaintenanceStatus,
    confidence: number,
    evidenceKind: MaintenanceEvidenceKind,
    isPrimary: boolean,
    overrides: Partial<MaintenanceSuggestion> = {},
  ): MaintenanceSuggestion => ({
    ...base,
    confidence: Math.max(0, Math.min(1, Number(confidence.toFixed(2)))),
    status,
    evidenceKind,
    isPrimary,
    priority: priorityFor(confidence),
    ...overrides,
  });

  if (isExcluded(candidate, context)) {
    return finish('rejected', 0, 'exclusion', false, {
      reason: `${candidate.reason} — identité ou titre explicitement exclu de la saga`,
    });
  }
  if (!context.allowedMediaTypes.includes(candidate.mediaType)) {
    return finish('rejected', 0, 'heuristic', false, {
      reason: `${candidate.reason} — type ${candidate.mediaType} non autorisé pour cette saga`,
    });
  }
  if (isKnownMember(candidate, context)) {
    return finish('confirmed', 1, 'curated', true, {
      relationType: 'review',
      reason: 'Œuvre déjà validée dans la base de référence',
    });
  }

  const japanese = isJapaneseAnimationCandidate(candidate);
  if (context.category === 'anime') {
    if (!japanese) {
      return finish('rejected', 0, 'heuristic', false, {
        reason: `${candidate.reason} — animation occidentale dans une saga anime`,
      });
    }
  } else if (japanese) {
    return finish('rejected', 0, 'heuristic', false, {
      reason: `${candidate.reason} — anime japonais dans une saga non anime`,
    });
  }

  const evidence = candidate.explicitEvidence;
  if (evidence && normalized(evidence.source) && VALID_RELATIONS.has(evidence.relationType)) {
    return finish('confirmed', 0.94, 'curated', evidence.primary !== false, {
      relationType: evidence.relationType,
      reason: `${candidate.reason} — relation officiellement documentée`,
      source: evidence.source,
    });
  }

  const weakSignals = Boolean(
    candidate.signals.actor || candidate.signals.director
    || candidate.signals.genre || candidate.signals.studio
    || candidate.signals.titleSimilarity,
  );
  if (weakSignals && !candidate.signals.collection) {
    return finish('rejected', 0, 'heuristic', false, {
      reason: `${candidate.reason} — similarité seulement : acteur, réalisateur, genre, studio ou titre ne prouvent pas l’appartenance`,
    });
  }

  const collectionId = candidate.belongsToCollectionId;
  const trustedCollection = Boolean(
    candidate.signals.collection
    && collectionId
    && context.collectionIds.includes(collectionId),
  );
  if (trustedCollection) {
    return finish('review', candidate.releaseDate ? 0.62 : 0.52, 'collection', false, {
      relationType: 'collection',
      source: `${candidate.source} — collection curatée ${collectionId}`,
      reason: `${candidate.reason} — pièce de collection recoupée, validation humaine requise`,
    });
  }
  if (candidate.signals.collection) {
    return finish('review', 0.42, 'collection', false, {
      relationType: 'collection',
      reason: `${candidate.reason} — collection non curatée : piste insuffisante`,
    });
  }

  return finish('review', candidate.releaseDate ? 0.4 : 0.3, 'heuristic', false, {
    relationType: 'review',
    reason: `${candidate.reason} — anomalie temporelle ou recherche large, à vérifier manuellement`,
  });
}

/** Construit le contexte de sécurité d'une saga à partir de sa définition curatée. */
export function createMaintenanceContext(definition: SagaAssociationDefinition): MaintenanceContext {
  return {
    slug: definition.slug,
    allowedMediaTypes: [...definition.allowedMediaTypes],
    collectionIds: [...definition.collectionIds],
    excludedIds: definition.exclusions.map(({ id, media_type }) => ({ id, media_type })),
    excludedTitles: [...definition.excludedTitles],
    members: definition.members.map(({ id, media_type }) => ({ id, media_type })),
    category: definition.category,
    aliases: [...definition.aliases],
  };
}

/** Déduplication par saga + identité TMDB complète, sans fusionner movie:668 et tv:668. */
export function dedupeSuggestions(suggestions: MaintenanceSuggestion[]): MaintenanceSuggestion[] {
  const rank: Record<MaintenanceStatus, number> = { confirmed: 3, rejected: 2, review: 1 };
  const byKey = new Map<string, MaintenanceSuggestion>();
  const order: string[] = [];

  suggestions.forEach((item) => {
    const key = `${item.slug}|${item.key}`;
    const current = byKey.get(key);
    if (!current) {
      byKey.set(key, { ...item });
      order.push(key);
      return;
    }
    const best = rank[item.status] > rank[current.status]
      || (rank[item.status] === rank[current.status] && item.confidence > current.confidence)
      ? item
      : current;
    const latest = [current.lastCheckedAt, item.lastCheckedAt].sort().at(-1) || item.lastCheckedAt;
    byKey.set(key, { ...best, lastCheckedAt: latest });
  });

  return order.map((key) => byKey.get(key)!).filter(Boolean);
}

const dedupeBy = <T>(items: T[], keyOf: (item: T) => string): T[] => {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = keyOf(item);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

/** Fusionne deux rapports pour reprendre après interruption sans écraser les validations. */
export function mergeMaintenanceSnapshots(
  previous: MaintenanceSnapshot,
  next: MaintenanceSnapshot,
): MaintenanceSnapshot {
  const caches = { ...previous.caches };
  Object.entries(next.caches).forEach(([key, entry]) => {
    const existing = caches[key];
    if (!existing || String(entry.checkedAt) > String(existing.checkedAt)) caches[key] = entry;
  });

  return {
    version: 1,
    startedAt: previous.startedAt,
    updatedAt: next.updatedAt,
    completedSlugs: dedupeBy([...previous.completedSlugs, ...next.completedSlugs], (slug) => slug),
    suggestions: dedupeSuggestions([...previous.suggestions, ...next.suggestions]),
    // Une saga rescannée remplace ses anomalies : les signaux corrigés ne
    // doivent pas survivre indéfiniment au titre d'historique.
    mediaIssues: dedupeBy(
      [
        ...previous.mediaIssues.filter((issue) => !next.completedSlugs.includes(issue.slug)),
        ...next.mediaIssues,
      ],
      (issue) => `${issue.slug}|${issue.key}|${issue.kind}`,
    ),
    missingWorks: dedupeBy(
      [...previous.missingWorks, ...next.missingWorks],
      (work) => `${work.slug}|${work.key}`,
    ),
    history: dedupeBy(
      [...previous.history, ...next.history],
      (entry) => `${entry.at}|${entry.message}|${entry.slug || ''}`,
    ).sort((a, b) => a.at.localeCompare(b.at)),
    caches,
    errors: dedupeBy(
      [...(previous.errors || []), ...(next.errors || [])],
      (error) => `${error.at}|${error.source}|${error.slug || ''}`,
    ),
  };
}

/** Contrôle qualité pure des médias, sans remplacer aucune image. */
export function detectMediaIssues(input: MediaAssetInput): MediaIssue[] {
  const issues: MediaIssue[] = [];
  const add = (
    kind: MediaIssueKind,
    severity: MaintenancePriority,
    message: string,
    assetPath?: string | null,
  ) => {
    issues.push({
      kind, severity, slug: input.slug, key: input.key, message,
      checkedAt: input.checkedAt, assetPath: assetPath || undefined,
    });
  };
  const poster = input.posterPath || '';
  const backdrop = input.backdropPath || '';
  const logo = input.logoPath || '';
  const broken = new Set((input.brokenPaths || []).map((path) => normalized(path)));
  const checkPoster = input.checkPoster !== false;
  const checkLogo = input.checkLogo !== false;

  if (checkPoster && !poster) add('poster-missing', 'high', 'Affiche absente');
  if (checkLogo && !logo) add('logo-missing', 'medium', 'Logo absent');
  if (checkPoster && poster && broken.has(normalized(poster))) add('broken-image', 'high', 'Affiche cassée', poster);
  if (checkLogo && logo && broken.has(normalized(logo))) add('broken-image', 'high', 'Logo cassé', logo);
  if (checkPoster && poster && backdrop && normalized(poster) === normalized(backdrop)) {
    add('fallback-used', 'medium', 'Affiche identique au backdrop : fallback visuel probable', poster);
  }
  if (checkPoster && poster && (input.duplicatePosterKeys || []).some((key) => key !== input.key)) {
    add('poster-duplicate', 'medium', 'Affiche déjà utilisée par une autre œuvre de la saga', poster);
  }
  const owner = !checkLogo || !logo ? undefined : input.knownLogoOwners?.[logo];
  if (owner && owner !== input.slug) {
    add('logo-incorrect', 'high', `Logo attribué à une autre saga (${owner})`, logo);
  }
  const width = input.poster?.width ?? 0;
  const height = input.poster?.height ?? 0;
  if (checkPoster && poster && width > 0 && height > 0 && (width < 500 || height < 750)) {
    add('image-low-resolution', 'low', `Affiche trop petite (${width}×${height})`, poster);
  }
  const language = input.poster?.language;
  const expectedLanguage = input.expectedPosterLanguage
    ? normalized(input.expectedPosterLanguage)
    : '';
  const availableLanguages = (input.poster?.availableLanguages || [])
    .map((value) => normalized(value))
    .filter(Boolean);
  const expectedIsAvailable = availableLanguages.length === 0
    || availableLanguages.includes(expectedLanguage);
  if (checkPoster && poster && expectedLanguage && language
    && normalized(language) !== expectedLanguage
    && expectedIsAvailable) {
    add('image-wrong-language', 'medium', `Variante linguistique inattendue (${language})`, poster);
  }
  return issues;
}

/**
 * Compare les pièces de collection connues aux œuvres affichées.
 * Les écarts restent des suggestions « à vérifier » : une collection seule
 * ne justifie jamais une publication automatique.
 */
export function detectMissingWorks(input: {
  definitions: SagaAssociationDefinition[];
  groups: Array<{ slug: string; items: Array<{ id: number; media_type: SagaMediaType }> }>;
  collectionParts?: Record<string, Array<{
    id: number;
    title: string;
    mediaType: SagaMediaType;
    releaseDate?: string | null;
  }>>;
  now?: string;
}): MissingWork[] {
  const now = input.now || new Date().toISOString();
  const groups = new Map(input.groups.map((group) => [group.slug, new Set(group.items.map(
    (item) => `${item.media_type}:${item.id}`,
  ))]));
  const missing: MissingWork[] = [];

  input.definitions.forEach((definition) => {
    const present = groups.get(definition.slug) || new Set<string>();
    const parts = input.collectionParts?.[definition.slug] || [];
    parts.forEach((part) => {
      const key = `${part.mediaType}:${part.id}`;
      if (present.has(key)) return;
      if (definition.exclusions.some((entry) => entry.id === part.id && entry.media_type === part.mediaType)) return;
      if (definition.excludedTitles.some((title) => normalized(title) === normalized(part.title))) return;
      missing.push({
        key,
        slug: definition.slug,
        title: part.title,
        mediaType: part.mediaType,
        reason: 'Pièce d’une collection TMDB curatée absente du catalogue affiché',
        source: `https://www.themoviedb.org/collection/${definition.collectionIds[0] || ''}`,
        relationType: 'collection',
        evidenceKind: 'collection',
        priority: part.releaseDate ? 'medium' : 'low',
        status: 'review',
        isPrimary: false,
        lastCheckedAt: now,
      });
    });
  });
  return dedupeBy(missing, (work) => `${work.slug}|${work.key}`);
}

export function createEmptySnapshot(now: string = new Date().toISOString()): MaintenanceSnapshot {
  return {
    version: 1,
    startedAt: now,
    updatedAt: now,
    completedSlugs: [],
    suggestions: [],
    mediaIssues: [],
    missingWorks: [],
    history: [{ at: now, message: 'Rapport initialisé', kind: 'scan' }],
    caches: {},
  };
}

export function buildMaintenanceSummary(snapshot: MaintenanceSnapshot) {
  const byStatus = (status: MaintenanceStatus): number =>
    snapshot.suggestions.filter((suggestion) => suggestion.status === status).length;
  const issueKind = (kind: MediaIssueKind): number =>
    snapshot.mediaIssues.filter((issue) => issue.kind === kind).length;
  return {
    totalSagas: SAGA_MAINTENANCE_BASELINE.length,
    totalWorks: SAGA_MAINTENANCE_BASELINE_TOTAL,
    confirmed: byStatus('confirmed'),
    review: byStatus('review'),
    rejected: byStatus('rejected'),
    missing: snapshot.missingWorks.length,
    posterMissing: issueKind('poster-missing'),
    logoMissing: issueKind('logo-missing'),
    brokenImages: issueKind('broken-image'),
    lastCheckedAt: snapshot.updatedAt,
    historyEntries: snapshot.history.length,
    completedSlugs: snapshot.completedSlugs.length,
  };
}

export function filterMaintenanceSnapshot(
  snapshot: MaintenanceSnapshot,
  filters: MaintenanceFilters,
): Pick<MaintenanceSnapshot, 'suggestions' | 'mediaIssues' | 'missingWorks'> {
  const matches = (item: { slug: string; mediaType?: SagaMediaType; priority?: MaintenancePriority; status?: MaintenanceStatus }): boolean =>
    (!filters.slug || filters.slug === 'all' || item.slug === filters.slug)
    && (!filters.mediaType || filters.mediaType === 'all' || item.mediaType === filters.mediaType)
    && (!filters.priority || filters.priority === 'all' || item.priority === filters.priority)
    && (!filters.status || filters.status === 'all' || item.status === filters.status);

  return {
    suggestions: snapshot.suggestions.filter((item) => matches(item)),
    mediaIssues: snapshot.mediaIssues.filter((item) => matches({
      slug: item.slug,
      priority: item.severity,
    })),
    missingWorks: snapshot.missingWorks.filter((item) => matches(item)),
  };
}

/**
 * Garde-fou final : aucune suggestion, même « confirmée » par erreur, ne peut
 * modifier silencieusement les 63 sagas / 603 œuvres de référence.
 */
export function assertMaintenanceBaseline(input: {
  definitions: SagaAssociationDefinition[];
  groups: Array<{ slug: string; items: Array<{ id: number; media_type: SagaMediaType }> }>;
  suggestions: MaintenanceSuggestion[];
}): string[] {
  const issues: string[] = [];
  const baseline = new Map<string, Set<string>>(
    SAGA_MAINTENANCE_BASELINE.map(([slug, keys]) => [slug, new Set(keys)]),
  );

  if (input.definitions.length !== SAGA_MAINTENANCE_BASELINE.length) {
    issues.push(`baseline-definitions: attendu ${SAGA_MAINTENANCE_BASELINE.length}, obtenu ${input.definitions.length}`);
  }

  input.groups.forEach((group) => {
    const expected = baseline.get(group.slug);
    if (!expected) {
      issues.push(`baseline-unknown-group:${group.slug}`);
      return;
    }
    const actual = new Set(group.items.map((item) => `${item.media_type}:${item.id}`));
    if (actual.size !== expected.size || [...expected].some((key) => !actual.has(key))) {
      issues.push(`baseline-mismatch:${group.slug}: attendu ${expected.size}, obtenu ${actual.size}`);
    }
  });

  input.suggestions.forEach((suggestion) => {
    const expected = baseline.get(suggestion.slug);
    const inBaseline = Boolean(expected?.has(suggestion.key));
    if (suggestion.status === 'confirmed' && !inBaseline) {
      issues.push(`confirmed suggestion absente de la base de référence:${suggestion.slug}:${suggestion.key}`);
    }
    if (suggestion.status !== 'rejected') {
      const excluded = input.definitions.find((definition) => definition.slug === suggestion.slug)
        ?.exclusions.some((entry) => entry.id === suggestion.tmdbId && entry.media_type === suggestion.mediaType);
      if (excluded) issues.push(`suggestion réintroduisant une exclusion:${suggestion.slug}:${suggestion.key}`);
    }
  });

  return issues;
}

/** Convertit un résultat TMDB en candidat ; les signaux faibles ne suffisent jamais. */
export function candidateFromTmdb(
  raw: {
    id?: unknown;
    title?: unknown;
    name?: unknown;
    release_date?: unknown;
    first_air_date?: unknown;
    belongs_to_collection?: { id?: unknown; name?: unknown } | null;
    original_language?: unknown;
    origin_country?: unknown[];
    genre_ids?: unknown[];
    poster_path?: unknown;
    overview?: unknown;
  } | null | undefined,
  mediaType: SagaMediaType,
  context: MaintenanceContext,
  source: string,
  reason: string,
  signals: MaintenanceSignals = {},
): SuggestionCandidate | null {
  const id = Number(raw?.id);
  const title = String(raw?.title || raw?.name || '').trim();
  if (!Number.isInteger(id) || id <= 0 || !title) return null;
  const collectionId = Number(raw?.belongs_to_collection?.id);
  const belongsToCollectionId = Number.isInteger(collectionId) && collectionId > 0 ? collectionId : null;
  const aliases = context.aliases || [];
  const titleSimilarity = aliases.some((alias) => {
    const needle = normalized(alias);
    return needle.length >= 3 && normalized(title).includes(needle);
  });
  const release = String(raw?.release_date || raw?.first_air_date || '') || null;
  return {
    id,
    mediaType,
    title,
    slug: context.slug,
    reason,
    relationType: 'review',
    source,
    releaseDate: release,
    belongsToCollectionId,
    signals: {
      ...signals,
      collection: Boolean(signals.collection || context.collectionIds.includes(belongsToCollectionId || -1)),
      titleSimilarity: Boolean(signals.titleSimilarity || titleSimilarity),
    },
    originalLanguage: typeof raw?.original_language === 'string' ? raw.original_language : null,
    originCountry: Array.isArray(raw?.origin_country)
      ? raw.origin_country.filter((value): value is string => typeof value === 'string')
      : null,
    genres: [],
    posterPath: typeof raw?.poster_path === 'string' ? raw.poster_path : null,
  };
}
