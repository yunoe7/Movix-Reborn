// Logos officiels des studios : écrits AVANT le remplacement des monogrammes générés.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { STUDIO_LOGOS, getStudioLogo } from '../src/services/sagaStudioIdentity.ts';

const logoRoot = path.resolve('public/logos/studios');

test('logos : aucun monogramme généré ni URL distante', () => {
  assert.ok(STUDIO_LOGOS.length > 0, 'la table des studios doit exister');
  for (const entry of STUDIO_LOGOS) {
    assert.ok(!/^data:/.test(entry.src), `${entry.name}: logo généré interdit`);
    assert.ok(!/^https?:/.test(entry.src), `${entry.name}: logo distant interdit`);
    if (entry.verified) {
      assert.ok(entry.src.startsWith('/logos/studios/'), `${entry.name}: chemin local attendu`);
    }
  }
});

test('logos : chaque fichier vérifié existe localement et est unique', () => {
  const verified = STUDIO_LOGOS.filter((entry) => entry.verified);
  assert.ok(verified.length >= 15, 'au moins 15 logos officiels doivent être restaurés');
  const sources = verified.map((entry) => entry.src);
  assert.equal(new Set(sources).size, sources.length, 'un fichier ne peut pas représenter deux marques');
  sources.forEach((src) => {
    const file = path.join(logoRoot, path.basename(src));
    assert.equal(fs.existsSync(file), true, `fichier logo manquant : ${src}`);
  });
});

test('logos : une société mère ne reçoit pas le logo de sa filiale', () => {
  const pairs = [
    ['Warner Bros.', 'New Line Cinema'],
    ['Disney', 'Marvel Studios'],
    ['Universal Pictures', 'Illumination'],
    ['Sony Pictures', 'Sony Pictures Animation'],
    ['20th Century Studios', '20th Television'],
  ];
  pairs.forEach(([parent, subsidiary]) => {
    const left = getStudioLogo(parent);
    const right = getStudioLogo(subsidiary);
    if (left && right) assert.notEqual(left, right, `${parent} et ${subsidiary} ne partagent pas le même logo`);
  });
});

test('logos : les marques non vérifiées n’ont aucun logo officiel prétendu', () => {
  assert.equal(getStudioLogo('Studio inexistant pour test'), undefined);
  const unverified = STUDIO_LOGOS.filter((entry) => !entry.verified);
  unverified.forEach((entry) => {
    assert.equal(entry.src, '', `${entry.name}: aucun logo officiel vérifié`);
  });
});
