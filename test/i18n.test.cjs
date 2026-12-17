const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
function load(languages) {
  const context = { window: {}, navigator: { languages }, MutationObserver: class {}, document: { addEventListener() {} } };
  vm.runInNewContext(fs.readFileSync(require.resolve('../src/i18n-extra.js'), 'utf8'), context);
  vm.runInNewContext(fs.readFileSync(require.resolve('../src/i18n.js'), 'utf8'), context);
  return context.window.KaraI18n;
}
test('system language matching and fallback', () => {
  const {resolve} = load(['pl-PL']);
  for (const [system, expected] of [['pl-PL','pl'],['en-GB','en-GB'],['en-US','en-US'],['de-AT','de'],['uk-UA','uk'],['it-IT','it'],['fr-FR','en-US']]) assert.equal(resolve('auto',[system]), expected);
  assert.equal(resolve('de',['pl-PL']), 'de');
});
test('all supported locales translate settings, US and UK use regional spelling', () => {
  for (const [system, expected] of [['pl-PL','Ustawienia'],['en-US','Settings'],['en-GB','Settings'],['de-DE','Einstellungen'],['uk-UA','Налаштування'],['it-IT','Impostazioni']]) assert.equal(load([system]).t('Ustawienia'), expected);
  assert.equal(load(['en-US']).t('Bez koloru'), 'No color');
  assert.equal(load(['en-GB']).t('Bez koloru'), 'No colour');
});

test('dynamic error details are preserved in translation', () => {
  assert.equal(load(['de']).t('Błąd biblioteki: /music/test.kj'), 'Bibliotheksfehler: /music/test.kj');
  assert.equal(load(['it']).t('Usuń'), 'Rimuovi');
});
