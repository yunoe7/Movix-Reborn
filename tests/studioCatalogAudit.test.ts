// Audit des libellés « Studios & univers » et de leurs relations réelles.
// Écrit avant l'ajout du référentiel d'identités et avant toute correction de données.
import assert from 'node:assert/strict';
import test from 'node:test';

import { VERIFIED_SAGA_DEFINITIONS } from '../src/services/sagaAssociation.ts';
import {
  STUDIO_IDENTITIES, getStudioIdentity,
  type StudioIdentity, type StudioKind,
} from '../src/services/studioIdentity.ts';
import { STUDIO_LOGOS } from '../src/services/sagaStudioIdentity.ts';

const publishedLabels = [...new Set(VERIFIED_SAGA_DEFINITIONS.flatMap((definition) => definition.studios))].sort();
const identityKinds = new Set<StudioKind>([
  'film studio', 'television studio', 'animation studio', 'production company',
  'parent/group', 'broadcaster/channel', 'franchise/universe', 'publisher/licensor',
  'distributor',
]);

function assertIdentity(identity: StudioIdentity): void {
  assert.ok(identity.name.trim(), 'libellé vide');
  assert.ok(identity.officialName.trim(), `${identity.name}: nom officiel manquant`);
  assert.ok(identityKinds.has(identity.kind), `${identity.name}: nature inconnue ${identity.kind}`);
  assert.ok(identity.activity.trim().length >= 10, `${identity.name}: activité non documentée`);
  assert.ok(identity.sources.length > 0, `${identity.name}: aucune source`);
  identity.sources.forEach((source) => {
    assert.match(source, /^https?:\/\//, `${identity.name}: source non vérifiable ${source}`);
  });
}

test('identités : tout libellé affiché possède une fiche officielle vérifiée', () => {
  for (const label of publishedLabels) {
    const identity = getStudioIdentity(label);
    assert.ok(identity, `identité absente pour ${label}`);
    assertIdentity(identity!);
    assert.equal(identity!.verified, true, `${label}: identité non vérifiée`);
    assert.equal(identity!.published, true, `${label}: libellé publié sans fiche publiée`);
  }
});

test('identités : les fiches publiées correspondent exactement aux libellés affichés', () => {
  const declared = STUDIO_IDENTITIES.filter((identity) => identity.published).map((identity) => identity.name).sort();
  assert.deepEqual(declared, publishedLabels);
});

test('identités : le filtre n’expose ni catégorie éditoriale ni entrée invalide', () => {
  const forbiddenKinds = new Set<StudioKind>(['editorial category', 'invalid']);
  for (const identity of STUDIO_IDENTITIES.filter((entry) => entry.published)) {
    assert.equal(forbiddenKinds.has(identity.kind), false, `${identity.name}: ${identity.kind} ne peut pas être un studio`);
    assert.notEqual(identity.name.toLowerCase(), 'anime', 'Anime est une catégorie, pas un studio');
  }
  assert.equal(getStudioIdentity('Anime'), undefined, 'le libellé générique Anime doit être retiré du filtre');
});

test('identités : les noms connus gardent leur identité distincte', () => {
  const cases: Array<[string, string, StudioKind]> = [
    ['20th Century Studios', '20th Century Studios', 'film studio'],
    ['20th Television', '20th Television', 'television studio'],
    ['8bit', 'Eightbit co., Ltd. (Animation Studio Eightbit)', 'animation studio'],
    ['A-1 Pictures', 'A-1 Pictures, Inc.', 'animation studio'],
    ['Bones', 'Bones Inc.', 'animation studio'],
    ['CloverWorks', 'CloverWorks Inc.', 'animation studio'],
    ['DC', 'DC Comics / DC Studios', 'franchise/universe'],
    ['Disney', 'The Walt Disney Company', 'parent/group'],
    ['Marvel', 'Marvel Entertainment', 'franchise/universe'],
    ['Marvel Studios', 'Marvel Studios, LLC', 'production company'],
    ['Pixar', 'Pixar Animation Studios', 'animation studio'],
    ['Star Wars', 'Star Wars', 'franchise/universe'],
    ['Wizarding World', 'Wizarding World', 'franchise/universe'],
  ];
  for (const [label, officialName, kind] of cases) {
    const identity = getStudioIdentity(label);
    if (!identity) continue; // les libellés non publiés sont vérifiés dans le rapport d'audit
    assert.equal(identity.officialName, officialName, `${label}: nom officiel incorrect`);
    assert.equal(identity.kind, kind, `${label}: nature incorrecte`);
  }
});

test('relations : une diffusion ou une distribution ne justifie pas une production', () => {
  for (const identity of STUDIO_IDENTITIES.filter((entry) => entry.published)) {
    const productionRoles = identity.relations.filter((relation) => ['production', 'co-production', 'franchise'].includes(relation.role));
    assert.ok(productionRoles.length > 0, `${identity.name}: aucune relation de production ou de franchise vérifiée`);
    for (const relation of identity.relations) {
      assert.ok(VERIFIED_SAGA_DEFINITIONS.some((definition) => definition.slug === relation.slug), `${identity.name}: saga inconnue ${relation.slug}`);
      if (['distributor', 'broadcaster', 'licensor', 'parent'].includes(relation.role)) {
        assert.ok(productionRoles.some((candidate) => candidate.slug === relation.slug), `${identity.name}: ${relation.slug} n’est justifié que par ${relation.role}`);
      }
    }
  }
});

test('logos : la table du filtre suit les identités publiées', () => {
  const logoNames = STUDIO_LOGOS.map((entry) => entry.name).sort();
  assert.deepEqual(logoNames, publishedLabels, 'le filtre et les identités doivent exposer les mêmes libellés');
});
