import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aLOrigine, erreurSansTexte, origineAttendueValide } from '../dist/shared/validate.js';

// `fill` saisit un secret : la page doit etre EXACTEMENT a l'origine attendue.

test("origine attendue : une origine https nue seulement", () => {
  assert.equal(origineAttendueValide('https://idmsa.apple.com'), true);
  assert.equal(origineAttendueValide('https://localhost:8443'), true);
  for (const mauvaise of [
    'http://idmsa.apple.com',
    'https://idmsa.apple.com/',
    'https://idmsa.apple.com/signin',
    'https://idmsa.apple.com?x=1',
    'https://user@idmsa.apple.com',
    'idmsa.apple.com',
    'HTTPS://IDMSA.APPLE.COM',
    '',
    42,
    null,
  ]) {
    assert.equal(origineAttendueValide(mauvaise), false, String(mauvaise));
  }
});

test("une page n'est a l'origine que si hote, schema et port sont les memes", () => {
  const o = 'https://idmsa.apple.com';
  assert.equal(aLOrigine('https://idmsa.apple.com/appleauth/auth/signin?x=1#y', o), true);
  for (const url of [
    'https://idmsa.apple.com.evil.test/',
    'https://evil.test/https://idmsa.apple.com/',
    'https://evil.test/?u=https://idmsa.apple.com',
    'http://idmsa.apple.com/',
    'https://idmsa.apple.com:8443/',
    'https://xidmsa.apple.com/',
    'about:blank',
    'pas une url',
  ]) {
    assert.equal(aLOrigine(url, o), false, url);
  }
});

test("une erreur de fill ne renvoie jamais le texte saisi", () => {
  // Forme reelle du message de Playwright (2026-12-08), journal d'appel compris.
  const vrai = [
    'locator.fill: Timeout 30000ms exceeded.',
    'Call log:',
    "  - waiting for locator('#email')",
    '    - fill("mdp-secret")',
    '',
  ].join('\n');
  assert.equal(erreurSansTexte(vrai, 'mdp-secret'), 'locator.fill: Timeout 30000ms exceeded.');
  assert.ok(!erreurSansTexte('Erreur mdp-secret ici', 'mdp-secret').includes('mdp-secret'));
  // Un texte qui demande un echappement JSON est masque sous les deux formes.
  const t = 'a"b\\c';
  const m = erreurSansTexte(`brut ${t} json ${JSON.stringify(t).slice(1, -1)}`, t);
  assert.ok(!m.includes(t) && !m.includes(JSON.stringify(t).slice(1, -1)), m);
  // Texte court : masque aussi (aucun seuil de longueur ici).
  assert.ok(!erreurSansTexte('code 42 refuse', '42').includes('42'));
});
