// Enregistre dans le snapshot les décisions humaines de la revue qualité.
// Ce script n'écrit jamais les définitions curatées ni le cache public : il
// ajoute uniquement des statuts et des entrées d'historique auditables.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { applyMaintenanceDecision, validateMaintenanceDecision } = require(
  '../API/Mainapi/services/sagaMaintenanceDecisions.js',
);

const snapshotPath = process.env.SAGA_MAINTENANCE_SNAPSHOT_PATH
  || path.join(process.cwd(), 'docs/saga-universe/audit/saga-maintenance-snapshot.json');
const actor = 'quality-review';

const decisions = [
  {
    key: 'movie:1714034', slug: 'jurassic-world', status: 'review', scope: 'missingWorks',
    note: 'Relation de suite confirmée mais titre/date définitifs absents : publication différée. Sources : TMDB collection 328, Deadline 2026-08.',
  },
  {
    key: 'movie:1184696', slug: 'james-bond', status: 'review', scope: 'missingWorks',
    note: 'Bond 26 annoncé par Amazon MGM, mais fiche placeholder sans date : publication différée. Sources : TMDB 1184696, aboutamazon.com.',
  },
  {
    key: 'movie:1509671', slug: 'saw', status: 'review', scope: 'missingWorks',
    note: 'Nouveau film Saw annoncé par Lionsgate, mais titre générique et date absents : publication différée. Sources : TMDB collection 656, Deadline 2026-09.',
  },
  {
    key: 'movie:1650066', slug: 'scream', status: 'review', scope: 'missingWorks',
    note: 'Scream 8 développé par Spyglass, mais date TMDB absente : publication différée. Sources : TMDB collection 2602, Deadline 2026-03.',
  },
  {
    key: 'movie:1205983', slug: 'frozen', status: 'review', scope: 'missingWorks',
    note: 'Frozen IV confirmé par Disney, mais date TMDB absente : publication différée. Sources : TMDB collection 386382, Disney Q4 FY23.',
  },
  {
    key: 'movie:54270', slug: 'evangelion', status: 'confirmed', scope: 'missingWorks',
    note: 'Remontage 1998 DEATH(TRUE)²/Air de la collection TMDB 96850, ja et genre animation : relation confirmée. Ajout manuel ultérieur.',
  },
  {
    key: 'movie:857862', slug: 'evangelion', status: 'confirmed', scope: 'missingWorks',
    note: 'EVANGELION:DEATH(TRUE)², intégré à Revival of Evangelion, même collection vérifiée : relation confirmée. Ajout manuel ultérieur.',
  },
  {
    key: 'movie:1096749', slug: 'sailor-moon', status: 'confirmed', scope: 'missingWorks',
    note: 'Récap saison 1 (1998-08-07) de la collection TMDB 1096766 : relation confirmée. Ajout manuel ultérieur.',
  },
  {
    key: 'movie:1096753', slug: 'sailor-moon', status: 'confirmed', scope: 'missingWorks',
    note: 'Récap saison 2 (1998-10-21) de la collection TMDB 1096766 : relation confirmée. Ajout manuel ultérieur.',
  },
  {
    key: 'movie:1096754', slug: 'sailor-moon', status: 'confirmed', scope: 'missingWorks',
    note: 'Récap saison 3 (1999-01-21) de la collection TMDB 1096766 : relation confirmée. Ajout manuel ultérieur.',
  },
  {
    key: 'movie:1096757', slug: 'sailor-moon', status: 'confirmed', scope: 'missingWorks',
    note: 'Récap saison 4 (1999-03-21) de la collection TMDB 1096766 : relation confirmée. Ajout manuel ultérieur.',
  },
  {
    key: 'movie:1096759', slug: 'sailor-moon', status: 'confirmed', scope: 'missingWorks',
    note: 'Récap saison 5 (1999-05-21) de la collection TMDB 1096766 : relation confirmée. Ajout manuel ultérieur.',
  },
  {
    key: 'movie:1714034', slug: 'jurassic-world', status: 'review', scope: 'suggestions',
    note: 'Conserver review : 1714034 est une suite réelle de Rebirth, distincte de 1234821 ; aucune fusion.',
  },
  {
    key: 'movie:1509671', slug: 'saw', status: 'review', scope: 'suggestions',
    note: 'Conserver review : 1509671 est Saw XI annoncé par Lionsgate, distinct de Saw X (951491).',
  },
  {
    key: 'movie:1650066', slug: 'scream', status: 'review', scope: 'suggestions',
    note: 'Conserver review : 1650066 est Scream 8, distinct de Scream 7 (1159559).',
  },
  {
    key: 'movie:1205983', slug: 'frozen', status: 'review', scope: 'suggestions',
    note: 'Conserver review : 1205983 est Frozen IV, distinct de Frozen III (1024604) et de la captation 1327872.',
  },
  {
    key: 'movie:1327872', slug: 'frozen', status: 'rejected', scope: 'suggestions',
    note: 'Rejeter : captation du Broadway Musical, hors canon des films d’animation. Source Disney+ entity-ad67768d.',
  },
  {
    key: 'movie:1327821', slug: 'the-incredibles', status: 'review', scope: 'suggestions',
    note: 'Conserver review : Incredibles 3 officiel Pixar ; corriger la date TMDB 2028-06-14 vers 2028-06-16 avant intégration.',
  },
];

const snapshot = JSON.parse(await fs.readFile(snapshotPath, 'utf8'));
let next = snapshot;
let applied = 0;

for (const decision of decisions) {
  const candidate = { ...decision, actor };
  const errors = validateMaintenanceDecision(next, candidate);
  if (errors.length) throw new Error(`${decision.slug} ${decision.key} : ${errors.join(' ; ')}`);
  const marker = `Décision ${decision.status} enregistrée par ${actor} pour ${decision.key}`;
  if (next.history.some((entry) => entry.message.startsWith(marker) && entry.message.includes(decision.scope))) continue;
  next = applyMaintenanceDecision(next, candidate);
  applied += 1;
}

if (applied) {
  const temporary = `${snapshotPath}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(temporary, `${JSON.stringify(next, null, 2)}\n`, 'utf8');
  await fs.rename(temporary, snapshotPath);
}

process.stdout.write(`${JSON.stringify({
  snapshotPath,
  decisions: decisions.length,
  applied,
  historyEntries: next.history.filter((entry) => entry.kind === 'validation').length,
}, null, 2)}\n`);
