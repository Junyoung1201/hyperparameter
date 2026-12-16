import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { interpolate, localize, matchLanguage, translator } from '../i18n.js';
import { recommend } from '../recommend.js';

const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const catalog = JSON.parse(read('data/langs.json'));
const languages = catalog.languages;
const source = {
  questions: JSON.parse(read('data/questions.json')),
  training: JSON.parse(read('data/training.json'))
};

test('Browser preference order, regional variants and unsupported languages', () => {
  for (const [tags, expected] of [
    [['ko-KR'], 'ko'], [['EN_us'], 'en'], [['ja-JP', 'en'], 'ja'],
    [['zh-Hans-CN'], 'zh'], [['de', 'en-GB'], 'en'], [['xx', ''], '']
  ]) {
    assert.equal(matchLanguage(languages, tags), expected);
  }
  assert.equal(matchLanguage({ en: {}, 'en-GB': {} }, ['en-GB']), 'en-GB');
  assert.equal(matchLanguage({ ...languages, fr: {} }, ['fr-CA']), 'fr');
  assert.equal(interpolate('{n} × {n}', { n: 0 }), '0 × 0');
});

test('Every language covers the UI, question and training keys with matching placeholders', () => {
  const base = languages[catalog.default].messages;
  const keys = Object.keys(base).sort();
  const fields = text => (text.match(/\{\w+\}/g) || []).sort();
  for (const [code, locale] of Object.entries(languages)) {
    assert.ok(locale.name);
    assert.deepEqual(Object.keys(locale.messages).sort(), keys, code);
    for (const key of keys) {
      const text = locale.messages[key];
      assert.ok(text.trim(), code + ': ' + key);
      assert.deepEqual(fields(text), fields(base[key]), code + ': ' + key);
    }
  }
  const references = [
    ...JSON.stringify(source).matchAll(/"@([\w.]+)"/g),
    ...read('index.html').matchAll(/data-i18n="([\w.]+)"/g),
    ...read('index.js').matchAll(/'((?:app|result|gpu|setting|value)\.[\w.]+)'/g)
  ];
  for (const [, key] of references) assert.ok(keys.includes(key), key);
});

test('Switching languages preserves device IDs and all calculated values', () => {
  let baseline;
  for (const code of Object.keys(languages)) {
    const { questions, training } = localize(source, translator(catalog, code));
    const options = id => questions.find(q => q.id === id).options;
    const gpu = options('gpu').filter(option => [8, 16].includes(option.vram));
    const results = [];
    assert.equal(gpu.length, 2);
    for (const model of training.models) {
      const result = recommend({
        model, goal: options('goal')[0], gpu, images: 100, size: options('size')[2]
      }, training);
      assert.ok(result.tips.every(tip => !tip.startsWith('@') && !tip.includes('{')));
      results.push([model.id, result.minVram, result.gpuCount, result.rank, result.lr,
        result.resolution, result.steps, result.epochs, result.accumulation, result.batch]);
    }
    baseline ??= results;
    assert.deepEqual(results, baseline);
  }
  assert.equal(source.questions[0].title, '@model.title');
});
