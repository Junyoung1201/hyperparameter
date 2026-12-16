import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { recommend } from '../recommend.js';

const json = name => JSON.parse(readFileSync(new URL('../data/' + name + '.json', import.meta.url)));
const training = json('training');
const questions = json('questions');
const question = id => questions.find(q => q.id === id);
const options = id => question(id).options;
const models = training.models;

test('Questions have unique IDs, supported controls and valid defaults', () => {
  assert.equal(new Set(questions.map(q => q.id)).size, questions.length);
  for (const q of questions) {
    assert.ok(q.id && q.title);
    assert.ok(['choice', 'number', 'select'].includes(q.type));
    if (q.type === 'number') {
      for (const count of q.presets ?? []) assert.ok(q.min <= count && count <= q.max);
      continue;
    }
    const list = q.source ? training[q.source] : q.options;
    const ids = new Set(list.map(option => option.id));
    assert.ok(list.length && list.every(option => option.id && option.label));
    assert.equal(ids.size, list.length);
    if (q.default) assert.ok(ids.has(q.default));
  }
});

test('All model and purpose profiles work at VRAM, image count and resolution boundaries', () => {
  const counts = [1, 5, 9, 10, 25, 49, 50, 51, 100, 299, 300, 301, 1000, 5000, 10000, question('images').max];
  for (const model of models) {
    for (const goal of options('goal')) {
      for (const gpu of options('gpu')) {
        for (const size of options('size')) {
          for (const images of counts) {
            const result = recommend({ model, goal, gpu, size, images }, training);
            assert.ok(result.rank > 0 && result.alpha > 0 && result.lr > 0);
            assert.ok(result.resolution <= size.resolution && result.resolution > 0);
            assert.ok(result.epochs >= 1);
            assert.ok(result.saveEvery <= result.steps);
            assert.equal(result.batch * result.accumulation, result.effectiveBatch);
            for (const value of [result.batch, result.accumulation, result.steps, result.saveEvery]) {
              assert.ok(Number.isSafeInteger(value) && value >= 1);
            }
          }
        }
      }
    }
  }
});

test('A smaller GPU reduces the batch while preserving effective batch and training budget', () => {
  const base = {
    model: models.find(m => m.id === 'z-image'),
    goal: options('goal').find(g => g.id === 'identity'),
    images: 100, size: options('size').find(s => s.id === 'large')
  };
  const run = vram => recommend({ ...base, gpu: { vram } }, training);
  const small = run(8);
  const large = run(24);
  assert.equal(small.steps, large.steps);
  assert.equal(small.effectiveBatch, large.effectiveBatch);
  assert.ok(small.batch < large.batch && small.accumulation > large.accumulation);
  assert.ok(small.resolution < large.resolution);
  assert.ok(run(6).lowMemory && !small.lowMemory);
});
