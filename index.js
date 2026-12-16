import { limitingGPU, recommend } from './recommend.js';

import { interpolate, localize, matchLanguage, translator } from './i18n.js';

const $ = id => document.getElementById(id);
const format = value => value.toLocaleString(language, { maximumFractionDigits: 1 });
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let catalog, sourceData, language, t;
let questions, training;
let step = 0;
let answers = {};

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function message(id, text) {
  $(id).textContent = text || '';
  $(id).hidden = !text;
}

function appendOptionContent(container, option) {
  if (option.image) {
    const image = element('span', 'thumbnail');
    image.style.backgroundImage = `url("${option.image}")`;
    image.style.backgroundPosition = option.position || 'center';
    container.append(image);
  }
  const name = element('span', 'option-label', option.label);
  if (option.description) {
    name.append(element('span', 'description', option.description));
  }
  container.append(name);
}

function radioChoice(question, option, value) {
  const label = element('label', 'choice');
  const radio = element('input');
  Object.assign(radio, {
    type: 'radio', name: question.id, required: true,
    value: option.id, checked: value === option.id
  });
  label.append(radio);
  appendOptionContent(label, option);
  label.append(element('span', 'check'));
  return label;
}

// Animate the content, keeping the native summary keyboard behavior and open state.
function setExpanded(details, expanded) {
  const panel = details.lastElementChild;
  const start = details.open ? panel.getBoundingClientRect().height : 0;
  panel.getAnimations().forEach(animation => animation.cancel());
  if (reducedMotion.matches) {
    details.open = expanded;
    return;
  }
  details.open = true;
  details.classList.toggle('closing', !expanded);
  const motion = panel.animate([
    { height: start + 'px', opacity: expanded ? 0.25 : 1 },
    { height: (expanded ? panel.scrollHeight : 0) + 'px', opacity: expanded ? 1 : 0 }
  ], { duration: 210, easing: 'cubic-bezier(.22,.7,.22,1)' });
  motion.onfinish = () => {
    details.open = expanded;
    details.classList.remove('closing');
  };
}

function toggleDisclosure(event) {
  const summary = event.target.closest('summary');
  if (!summary) return;
  event.preventDefault();
  const details = summary.parentElement;
  const opening = !details.open || details.classList.contains('closing');
  if (opening && details.classList.contains('family')) {
    for (const sibling of details.parentElement.querySelectorAll('.family[open]')) {
      if (sibling !== details) setExpanded(sibling, false);
    }
  }
  setExpanded(details, opening);
}

function choices(question, value) {
  const group = element('div', 'options');
  group.setAttribute('role', 'radiogroup');
  group.setAttribute('aria-labelledby', 'question');
  group.setAttribute('aria-describedby', 'hint error');
  const families = new Map();
  if (question.families) group.classList.add('models');
  for (const option of question.options) {
    const choice = radioChoice(question, option, value);
    if (!option.family) {
      group.append(choice);
      continue;
    }

    let family = families.get(option.family);
    if (!family) {
      const metadata = question.families.find(item => item.id === option.family);
      family = element('details', 'family');
      family.dataset.family = metadata.id;
      const summary = element('summary');
      appendOptionContent(summary, metadata);
      summary.append(element('span', 'selected-model'));
      family.append(summary, element('div', 'variants'));
      families.set(metadata.id, family);
      group.append(family);
    }
    family.lastElementChild.append(choice);
  }

  function updateSelection() {
    for (const family of families.values()) {
      const checked = family.querySelector('input:checked');
      const selected = question.options.find(option => option.id === checked?.value);
      family.querySelector('.selected-model').textContent = selected?.label ?? '';
    }
  }
  if (families.size) {
    group.addEventListener('input', updateSelection);
    updateSelection();
  }
  return group;
}

function field(tag, question) {
  const control = element(tag);
  control.name = question.id;
  control.required = true;
  control.setAttribute('aria-labelledby', 'question');
  control.setAttribute('aria-describedby', 'hint error');
  return control;
}

function dropdown(question, value) {
  const wrap = element('div', 'select-wrap');
  const select = field('select', question);
  select.add(new Option(question.placeholder, ''));
  select.options[0].disabled = true;
  let group = select;
  for (const option of question.options) {
    if (option.vramLabel && option.vramLabel !== group.label) {
      group = element('optgroup');
      group.label = option.vramLabel;
      select.append(group);
    }
    group.append(new Option(option.label, option.id));
  }
  select.value = value ?? '';
  wrap.append(select);
  return wrap;
}

function gpuOptions(tiers) {
  return tiers.flatMap(({ id, devices, vram, label }) => [
    ...devices.map(name => ({
      id: `${id}/${name}`, label: `${name} · ${label}`, vram, vramLabel: label
    })),
    { id, label: `${t('gpu.other')} · ${label}`, vram, vramLabel: label }
  ]);
}

function gpuFields(question, values = ['']) {
  const group = element('div', 'gpu-fields');
  const rows = element('div', 'gpu-rows');
  const add = element('button', 'gpu-add', question.addLabel);
  add.type = 'button';
  const explanation = element('div', 'gpu-note');
  explanation.setAttribute('role', 'status');
  group.append(rows, add, explanation);

  function updateNote() {
    explanation.hidden = values.length < 2;
    const cards = values.map(id => question.options.find(o => o.id === id));
    const count = values.length;
    const limit = cards.every(Boolean)
      ? t('gpu.limit', { count, memory: limitingGPU(cards).vramLabel })
      : t('gpu.count', { count });
    explanation.replaceChildren(
      element('strong', '', limit),
      element('p', '', question.parallelHint)
    );
  }

  function draw(focusIndex) {
    rows.replaceChildren();
    values.forEach((value, i) => {
      const row = element('div', 'gpu-row');
      const wrap = dropdown(question, value);
      const select = wrap.querySelector('select');
      const label = element('label', '', t('gpu.index', { index: i + 1 }));
      select.id = label.htmlFor = `gpu-${i}`;
      select.removeAttribute('aria-labelledby');
      select.oninput = () => {
        values[i] = select.value;
        updateNote();
      };
      wrap.prepend(label);
      row.append(wrap);
      if (values.length > 1) {
        const remove = element('button', 'gpu-remove', '×');
        remove.type = 'button';
        remove.setAttribute('aria-label', t('gpu.remove', { index: i + 1 }));
        remove.onclick = () => {
          values.splice(i, 1);
          draw(Math.min(i, values.length - 1));
        };
        row.append(remove);
      }
      rows.append(row);
    });
    updateNote();
    if (focusIndex !== undefined) {
      remember();
      rows.querySelectorAll('select')[focusIndex].focus();
    }
  }
  add.onclick = () => {
    values.push('');
    draw(values.length - 1);
  };
  draw();
  return group;
}

function numberField(question, value) {
  const group = element('div');
  const wrap = element('div', 'number-wrap');
  const input = field('input', question);
  Object.assign(input, {
    type: 'number', inputMode: 'numeric', placeholder: question.placeholder || '',
    min: question.min, max: question.max, step: 1, value: value ?? ''
  });
  wrap.append(input, element('span', 'unit', question.unit));
  group.append(wrap);
  if (question.presets) {
    const presets = element('div', 'presets');
    for (const count of question.presets) {
      const button = element('button', '', interpolate(question.presetLabel ?? '{count}', { count: format(count) }));
      button.type = 'button';
      button.onclick = () => {
        input.value = count;
        input.dispatchEvent(new Event('input', { bubbles: true }));
      };
      const update = () => button.setAttribute('aria-pressed', input.valueAsNumber === count);
      input.addEventListener('input', update);
      update();
      presets.append(button);
    }
    group.append(presets);
  }
  return group;
}

function renderQuestion() {
  const q = questions[step];
  const value = answers[q.id] ?? q.default;
  const progress = $('progress');
  progress.setAttribute('aria-valuemax', questions.length);
  progress.setAttribute('aria-valuenow', step + 1);
  progress.setAttribute('aria-valuetext', t('app.step', { total: questions.length, current: step + 1 }));
  progress.replaceChildren(...questions.map((_, i) =>
    element('span', i === step ? 'current' : i < step ? 'done' : '')
  ));
  $('question').textContent = q.title;
  message('hint', q.hint);
  message('error');
  $('answers').replaceChildren(
    { choice: choices, select: dropdown, gpu: gpuFields, number: numberField }[q.type](q, value)
  );
  $('back').hidden = step === 0;
  $('next').textContent = t(step === questions.length - 1 ? 'app.finish' : 'app.next');
}

function selectedValue(q) {
  const value = answers[q.id];
  if (q.type === 'number') return Number(value);
  const option = id => q.options.find(o => o.id === id);
  return q.type === 'gpu' ? value.map(option) : option(value);
}

function renderResult() {
  const selected = Object.fromEntries(questions.map(q => [q.id, selectedValue(q)]));
  const { model, images, goal, gpu: gpus } = selected;
  const config = recommend(selected, training);
  const parallel = config.gpuCount > 1;
  const memory = limitingGPU(gpus).vramLabel;
  const hardware = parallel ? t('result.parallel', { count: config.gpuCount, memory }) : memory;
  const imageCount = t(images === 1 ? 'result.image' : 'result.images', { count: format(images) });
  const summary = [model.label, goal.label, imageCount, hardware].join(' · ');
  const highlights = [
    [t('setting.steps'), format(config.steps)],
    [t('setting.lr'), config.lr.toExponential()],
    [t('setting.rank'), `${config.rank} / ${config.alpha}`],
    [t('setting.resolution'), t('value.px', { value: format(config.resolution) })],
  ];
  const basic = [
    [t('setting.batch'), config.batch],
    [t('setting.accumulation'), t('value.times', { value: config.accumulation })],
    [t('setting.effective'), parallel
      ? t('value.effective', {
        batch: config.batch, count: config.gpuCount, accumulation: config.accumulation, total: config.effectiveBatch
      })
      : config.effectiveBatch],
    [t('setting.epochs'), t('value.epochs', { value: format(config.epochs) })],
    [t('setting.save'), t('value.save', { value: format(config.saveEvery) })],
  ];
  const extra = [
    ...gpus.map((card, i) => [t('gpu.index', { index: i + 1 }), card.label]),
    [t('setting.optimizer'), config.optimizer],
    [t('setting.scheduler'), config.scheduler],
    [t('setting.precision'), config.precision],
    [t('setting.sampling'), model.sampling],
    [t('setting.target'), model.target],
    [t('setting.checkpoint'), t(config.gradientCheckpointing ? 'value.on' : 'value.off')]
  ];
  $('summary').textContent = summary;
  message('warning', config.warning);
  $('advanced').open = false;
  for (const [id, rows] of Object.entries({ highlights, settings: basic, extra })) {
    $(id).replaceChildren(...rows.map(([label, value]) => {
      const row = element('div');
      row.append(element('dt', '', label), element('dd', '', value));
      return row;
    }));
  }
  const tips = [...config.tips, ...config.generalTips];
  $('tips').replaceChildren(...tips.map(text => element('li', '', text)));
  $('basis').textContent = t('result.basis', { trainer: model.trainer });
  $('source').textContent = t('result.source', { trainer: model.trainer });
  $('source').href = model.url;
  $('copy-text').value = [
    summary, model.trainer, $('warning').textContent,
    ...[...highlights, ...basic, ...extra].map(([label, value]) => `${label}  ${value}`),
    ...tips, $('basis').textContent, model.url
  ].filter(Boolean).join('\n');
  $('copy-text').hidden = true;
  $('copy-status').textContent = '';
}

function show(index, focus = true) {
  const direction = index < step ? -1 : 1;
  step = index;
  const finished = step === questions.length;
  $('wizard').hidden = finished;
  $('result').hidden = !finished;
  if (finished) renderResult();
  else renderQuestion();
  if (focus) {
    $(finished ? 'result-title' : 'question').focus({ preventScroll: true });
    window.scrollTo(0, 0);
    if (!reducedMotion.matches) {
      const page = $(finished ? 'result' : 'step');
      page.getAnimations().forEach(animation => animation.cancel());
      page.animate([
        { opacity: 0, transform: `translateX(${direction * 14}px)` },
        { opacity: 1, transform: 'translateX(0)' }
      ], { duration: 230, easing: 'cubic-bezier(.2,.65,.25,1)' });
    }
  }
}

function remember() {
  const q = questions[step];
  const fields = new FormData($('wizard'));
  answers[q.id] = q.type === 'gpu' ? fields.getAll(q.id) : fields.get(q.id);
  $('answers').querySelector('[aria-invalid]')?.removeAttribute('aria-invalid');
  message('error');
}

function next(event) {
  event.preventDefault();
  const q = questions[step];
  const input = $('answers').querySelector('input:invalid, select:invalid');
  if (input) {
    message('error', q.error || t('app.required'));
    const invalid = input.closest('[role="radiogroup"]') || input;
    invalid.setAttribute('aria-invalid', 'true');
    input.focus();
    return;
  }
  remember();
  show(step + 1);
}

async function copyResult() {
  const text = $('copy-text');
  try {
    await navigator.clipboard.writeText(text.value);
    text.hidden = true;
    $('copy-status').textContent = t('result.copied');
  } catch {
    text.hidden = false;
    text.focus();
    text.select();
    $('copy-status').textContent = t('result.manual');
  }
}

async function loadJSON(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`${path} (${response.status})`);
  return response.json();
}

// A shareable link overrides a saved choice. An empty choice follows the browser.
const preferenceKey = 'hyperparameter.language';
function languagePreference() {
  const url = new URL(location.href);
  const requested = url.searchParams.get('lang');
  let stored;
  try { stored = localStorage.getItem(preferenceKey); } catch { /* Storage may be disabled. */ }
  return matchLanguage(catalog.languages, [requested, stored]);
}

function applyLanguage(preference) {
  const detected = matchLanguage(catalog.languages, navigator.languages || [navigator.language]) || catalog.default;
  language = preference || detected;
  t = translator(catalog, language);
  document.documentElement.lang = language;
  document.querySelector('meta[name="description"]').content = t('app.description');
  for (const node of document.querySelectorAll('[data-i18n]')) {
    node.textContent = t(node.dataset.i18n);
  }
  $('progress').setAttribute('aria-label', t('app.progress'));
  $('copy-text').setAttribute('aria-label', t('result.copyLabel'));

  const picker = $('language');
  picker.title = `${t('app.language')} · ${catalog.languages[language].name}`;
  picker.setAttribute('aria-label', picker.title);
  picker.replaceChildren(new Option(`${t('app.auto')} (${catalog.languages[detected].name})`, ''));
  for (const [code, locale] of Object.entries(catalog.languages)) {
    const option = new Option(locale.name, code);
    option.lang = code;
    picker.add(option);
  }
  picker.value = preference;
  $('language-picker').hidden = false;
  if (!sourceData) return;

  ({ questions, training } = localize(sourceData, t));
  for (const q of questions) {
    if (q.source) q.options = training[q.source];
    if (q.families) q.families = training[q.families];
    if (q.type === 'gpu') q.options = gpuOptions(q.options);
  }
  const expanded = $('advanced').open;
  const openFamily = $('answers').querySelector('.family[open]')?.dataset.family;
  const invalid = !$('error').hidden;
  show(step, false);
  if (invalid && step < questions.length) {
    message('error', questions[step].error || t('app.required'));
  }
  if (step === questions.length) $('advanced').open = expanded;
  if (openFamily) {
    for (const family of $('answers').querySelectorAll('.family')) {
      family.open = family.dataset.family === openFamily;
    }
  }
}

function changeLanguage() {
  const code = $('language').value;
  const url = new URL(location.href);
  if (code) url.searchParams.set('lang', code);
  else url.searchParams.delete('lang');
  history.replaceState(null, '', url);
  try {
    if (code) localStorage.setItem(preferenceKey, code);
    else localStorage.removeItem(preferenceKey);
  } catch { /* The URL still reflects the choice. */ }
  applyLanguage(code);
}

async function start() {
  try {
    const [langs, questionData, modelData] = await Promise.allSettled([
      loadJSON('./data/langs.json'), loadJSON('./data/questions.json'), loadJSON('./data/training.json')
    ]);
    if (langs.status === 'rejected') throw langs.reason;
    catalog = langs.value;
    if (questionData.status === 'rejected' || modelData.status === 'rejected') {
      applyLanguage(languagePreference());
      throw questionData.reason || modelData.reason;
    }
    sourceData = { questions: questionData.value, training: modelData.value };
    document.querySelector('main').addEventListener('click', toggleDisclosure);
    $('wizard').onsubmit = next;
    $('answers').oninput = remember;
    $('back').onclick = $('edit').onclick = () => show(step - 1);
    $('restart').onclick = () => {
      answers = {};
      show(0);
    };
    $('copy').onclick = copyResult;
    $('language').onchange = changeLanguage;
    window.onlanguagechange = () => applyLanguage($('language').value);
    applyLanguage(languagePreference());
    $('loading').hidden = true;
  } catch (error) {
    console.error(error);
    $('wizard').hidden = true;
    $('language-picker').hidden = true;
    const retry = $('reload');
    if (t) {
      retry.textContent = t('app.retry');
      $('loading').prepend(t('app.loadError'));
    }
    retry.onclick = () => location.reload();
    retry.hidden = false;
  }
}

start();
