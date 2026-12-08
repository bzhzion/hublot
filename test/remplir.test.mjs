import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aLOrigine, origineAttendueValide } from '../dist/shared/validate.js';

// `remplir` saisit un secret : la page doit etre EXACTEMENT a l'origine attendue.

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
