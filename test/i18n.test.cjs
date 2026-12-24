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

test('the idle queue hint is translated in the DJ screen and song artists are preserved', async () => {
  const html = fs.readFileSync(require.resolve('../src/index.html'), 'utf8');
  const source = 'Wybierz utwór z biblioteki i dodaj go do kolejki';
  const hint = html.match(/<p id="artist"><span>([^<]+)<\/span><\/p>/)?.[1];
  assert.equal(hint, source);
  const expected = new Map([
    ['pl', source],
    ['en-US', 'Choose a song from the library and add it to the queue'],
    ['en-GB', 'Choose a song from the library and add it to the queue'],
    ['de', 'Wähle einen Titel aus der Bibliothek und füge ihn zur Warteschlange hinzu'],
    ['uk', 'Виберіть пісню з бібліотеки й додайте її до черги'],
    ['it', 'Scegli un brano dalla libreria e aggiungilo alla coda'],
  ]);
  const text = { textContent: hint, parentElement: { id: '', closest: () => null } };
  const select = { dataset: {}, addEventListener(_type, fn) { this.change = fn; } };
  let ready, audience = false;
  let settingsReads = 0;
  const document = {
    body: { classList: { contains: (name) => audience && name === 'audience' } },
    documentElement: {},
    getElementById: () => select,
    addEventListener(_type, fn) { ready = fn; },
    createTreeWalker() {
      let visited = false;
      return { currentNode: text, nextNode() { if (visited) return false; visited = true; return true; } };
    },
    querySelectorAll: () => [],
  };
  const window = { kara: {
    settings: async () => {
      settingsReads++;
      return { language: 'pl' };
    },
    saveLanguage: async () => {},
  } };
  vm.runInNewContext(fs.readFileSync(require.resolve('../src/i18n.js'), 'utf8'), {
    window, document, navigator: { languages: ['pl'] }, NodeFilter: { SHOW_TEXT: 4 },
    location: { search: '?view=audience&language=de' }, URLSearchParams,
    MutationObserver: class { disconnect() {} observe() {} },
  });
  await ready();
  for (const [locale, translation] of expected) {
    select.value = locale;
    await select.change();
    assert.equal(text.textContent, translation);
  }
  text.parentElement.id = 'artist';
  text.textContent = 'Ustawienia';
  await select.change();
  assert.equal(text.textContent, 'Ustawienia');

  audience = true;
  await ready();
  assert.equal(document.documentElement.lang, 'de');
  assert.equal(settingsReads, 1);
});

test('dynamic error details are preserved in translation', () => {
  assert.equal(load(['de']).t('Błąd biblioteki: /music/test.kj'), 'Bibliotheksfehler: /music/test.kj');
  assert.equal(load(['it']).t('Usuń'), 'Rimuovi');
});

test('all animated ball labels and party mode have translations', () => {
  const html = fs.readFileSync(require.resolve('../src/index.html'), 'utf8');
  for (const label of ['Banan','Papier toaletowy','Skacząca żaba','Skacząca foka','Biegnący kot','Tryb szalonej imprezy']) {
    assert.ok(html.includes(label));
    for (const lang of ['en-US','en-GB','de','uk','it']) {
      const translated = load([lang]).t(label);
      assert.ok(translated && translated !== label);
    }
  }
});

test('bar position setting has localized labels', () => {
  const html = fs.readFileSync(require.resolve('../src/index.html'), 'utf8');
  assert.match(html, /id="lyric-bar-position"/);
  for (const label of ['Położenie paska', 'Na dole', 'Na górze'])
    for (const lang of ['en-US', 'en-GB', 'de', 'uk', 'it'])
      assert.notEqual(load([lang]).t(label), label);
});
