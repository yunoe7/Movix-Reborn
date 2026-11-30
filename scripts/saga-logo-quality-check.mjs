// Construit un index vérifié des logos officiels Sagas à partir des métadonnées
// TMDB déjà mises en cache par le contrôle de maintenance. Aucune image n'est
// téléversée ni remplacée dans le catalogue public.
import fs from 'node:fs/promises';
import path from 'node:path';

import { VERIFIED_SAGA_DEFINITIONS } from '../src/services/sagaAssociation.ts';
import {
  pickBestTmdbLogo,
  pickVerifiedLogo,
} from '../src/services/sagaQualityReviewService.ts';

const root = process.cwd();
const snapshotPath = path.join(root, 'docs/saga-universe/audit/saga-maintenance-snapshot.json');
const dumpPath = path.join(root, 'docs/saga-universe/audit/saga-audit-dump-after.json');
const afterPath = path.join(root, 'docs/saga-universe/audit/logos-after.json');
const outputPath = process.env.SAGA_LOGO_INDEX_OUTPUT
  || path.join(root, 'docs/saga-universe/audit/saga-logo-index.json');

const readJson = async (filePath) => JSON.parse(await fs.readFile(filePath, 'utf8'));
const snapshot = await readJson(snapshotPath);
const dump = await readJson(dumpPath);
const after = await readJson(afterPath).catch(() => []);
const groups = new Map(dump.cache.map((group) => [group.slug, group]));
const afterBySlug = new Map(after.map((entry) => [entry.slug, entry]));

const probePngAlpha = async (filePath) => {
  try {
    const response = await fetch(`https://image.tmdb.org/t/p/w300${filePath}`, {
      headers: { range: 'bytes=0-2047' },
      signal: AbortSignal.timeout(12_000),
    });
    if (!response.ok) return null;
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.subarray(1, 4).toString() !== 'PNG') return false;
    const colorType = buffer[25];
    if (colorType === 4 || colorType === 6) return true;
    return buffer.includes(Buffer.from('tRNS'));
  } catch {
    return null;
  }
};

const entries = [];
for (const definition of VERIFIED_SAGA_DEFINITIONS) {
  const group = groups.get(definition.slug);
  const works = [];
  const seen = new Set();
  for (const work of [
    ...definition.members.map((member) => ({ media_type: member.media_type, id: member.id })),
    ...(group?.items || []).map((item) => ({ media_type: item.media_type, id: item.id })),
  ]) {
    const key = `${work.media_type}:${work.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    works.push(work);
    if (works.length >= 5) break;
  }
  const candidates = [];
  for (const work of works) {
    const payload = snapshot.caches[`images:${work.media_type}:${work.id}`]?.value;
    for (const logo of payload?.logos || []) {
      if (!logo.file_path) continue;
      const isPng = /\.png$/i.test(logo.file_path);
      candidates.push({
        slug: definition.slug,
        file_path: logo.file_path,
        path: logo.file_path,
        work: `${work.media_type}:${work.id}`,
        language: logo.iso_639_1 || null,
        iso_639_1: logo.iso_639_1 || null,
        width: Number(logo.width) || 0,
        height: Number(logo.height) || 0,
        score: Number(logo.vote_average) || 0,
        vote_average: Number(logo.vote_average) || 0,
        source: `https://www.themoviedb.org/${work.media_type}/${work.id}/images`,
        transparent: isPng ? null : false,
        valid: isPng,
      });
    }
  }
  const ranked = pickBestTmdbLogo(candidates, 'fr');
  const best = ranked ? pickVerifiedLogo([ranked], definition.slug) : null;
  if (best) best.transparent = await probePngAlpha(best.path);
  entries.push({
    slug: definition.slug,
    status: best ? (best.transparent === false ? 'opaque' : 'verified') : 'unavailable',
    logo: best ? {
      path: best.path,
      work: best.work,
      language: best.language,
      width: best.width,
      height: best.height,
      voteAverage: best.score,
      vote_average: best.score,
      score: best.score,
      source: best.source,
      transparent: best.transparent,
    } : null,
    runtimePath: afterBySlug.get(definition.slug)?.logo || null,
    candidates: candidates.length,
  });
}

const verified = entries.filter((entry) => entry.status === 'verified').length;
await fs.writeFile(outputPath, `${JSON.stringify({
  generatedAt: new Date().toISOString(),
  source: 'TMDB images déjà mis en cache par saga-maintenance-check + sonde alpha PNG',
  catalogLanguage: 'fr',
  total: entries.length,
  verified,
  unavailable: entries.filter((entry) => entry.status === 'unavailable').length,
  opaque: entries.filter((entry) => entry.status === 'opaque').length,
  entries,
}, null, 2)}\n`, 'utf8');

process.stdout.write(`saga logo index: ${verified}/${entries.length} logos vérifiés, output=${outputPath}\n`);
