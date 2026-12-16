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
    assert.ok(['choice', 'number', 'select', 'gpu'].includes(q.type));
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
            const result = recommend({ model, goal, gpu: [gpu], size, images }, training);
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
  const run = vram => recommend({ ...base, gpu: [{ vram }] }, training);
  const small = run(8);
  const large = run(24);
  assert.equal(small.steps, large.steps);
  assert.equal(small.effectiveBatch, large.effectiveBatch);
  assert.ok(small.batch < large.batch && small.accumulation > large.accumulation);
  assert.ok(small.resolution < large.resolution);
  assert.ok(run(6).lowMemory && !small.lowMemory);
});

const parallelRun = (memory, images = 100, model = models[0]) => recommend({
  model, goal: options('goal')[0], size: options('size').find(s => s.id === 'large'),
  images, gpu: memory.map(vram => ({ vram }))
}, training);

test('16GB + 16GB retains the 16GB memory budget and shares the effective batch', () => {
  const single = parallelRun([16]);
  const pair = parallelRun([16, 16]);
  assert.equal(pair.minVram, 16);
  assert.equal(pair.batch, 1);
  assert.equal(pair.gpuCount, 2);
  assert.equal(pair.accumulation, 1);
  assert.equal(single.accumulation, 2);
  assert.equal(pair.steps, single.steps);
  assert.equal(pair.effectiveBatch, 2);
  assert.equal(parallelRun([32]).batch, 2);
  assert.equal(parallelRun([16, 16], 30).steps, Math.ceil(parallelRun([16], 30).steps / 2));
});

test('Mixed cards use the smallest VRAM tier in either order and preserve warnings', () => {
  for (const model of models) {
    assert.equal(parallelRun([24, 8], 100, model).resolution, parallelRun([8], 100, model).resolution);
    assert.equal(parallelRun([8, 24], 100, model).minVram, 8);
    assert.ok(parallelRun([32, 0], 100, model).lowMemory);
  }
});

test('Actual global batch and step count remain consistent for uneven device counts', () => {
  for (const count of [1, 2, 3, 4, 6, 8]) {
    for (const images of [1, 49, 50, 299, 300, 1024, 100000]) {
      const result = parallelRun(Array(count).fill(16), images);
      assert.equal(result.effectiveBatch, count * result.batch * result.accumulation);
      assert.equal(result.epochs, result.steps * result.effectiveBatch / images);
      assert.ok(Number.isInteger(result.accumulation) && result.accumulation >= 1);
      assert.ok(result.epochs >= 1 && result.saveEvery >= 1);
    }
  }
});

test('Model families refer to visible variants and each preset has a trainer and full VRAM table', () => {
  const families = training[question('model').families];
  const familyIds = new Set(families.map(family => family.id));
  assert.equal(familyIds.size, families.length);
  for (const family of families) {
    assert.ok(family.label && models.some(model => model.family === family.id));
  }
  for (const model of models) {
    if (model.family) assert.ok(familyIds.has(model.family), model.id);
    assert.ok(model.trainer && model.target && model.sampling);
    assert.equal(new URL(model.url).protocol, 'https:');
    assert.equal(model.memory[0].from, 0);
    for (let i = 1; i < model.memory.length; i++) {
      assert.ok(model.memory[i].from > model.memory[i - 1].from);
    }
  }
});

test('New variants use independent presets and Qwen-Image checks per-device memory', () => {
  const byId = id => models.find(model => model.id === id);
  const run = (id, cards) => parallelRun(cards, 100, byId(id));
  assert.equal(byId('flux-dev').sampling, 'flux_shift');
  assert.equal(byId('flux-klein-4b').sampling, 'flux2_shift');
  assert.equal(run('sdxl', [16]).alpha, 16);
  assert.equal(run('illustrious', [16]).alpha, 8);
  assert.equal(run('qwen-image', [16, 12]).warning, '@qwen.warning');
  assert.equal(run('qwen-image', [16, 16]).warning, '');
  assert.equal(run('qwen-image', [16, 16]).resolution, 768);
  assert.equal(run('qwen-image', [32]).resolution, 1024);
});
