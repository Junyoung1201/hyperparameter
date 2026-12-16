import { recommend } from './recommend.js';

const $ = id => document.getElementById(id);
const format = value => value.toLocaleString('ko-KR', { maximumFractionDigits: 1 });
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

function choices(question, value) {
  const group = element('div', 'options');
  group.setAttribute('role', 'radiogroup');
  group.setAttribute('aria-labelledby', 'question');
  group.setAttribute('aria-describedby', 'hint error');
  for (const option of question.options) {
    const label = element('label', 'choice');
    const radio = element('input');
    Object.assign(radio, {
      type: 'radio', name: question.id, required: true,
      value: option.id, checked: value === option.id
    });
    label.append(radio);
    if (option.image) {
      const image = element('span', 'thumbnail');
      image.style.backgroundImage = `url("${option.image}")`;
      image.style.backgroundPosition = option.position || 'center';
      label.append(image);
    }
    const name = element('span', 'option-label', option.label);
    if (option.description) {
      name.append(element('span', 'description', option.description));
    }
    label.append(name, element('span', 'check'));
    group.append(label);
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
  for (const option of question.options) {
    select.add(new Option(option.label, option.id));
  }
  select.value = value ?? '';
  wrap.append(select);
  return wrap;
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
      const button = element('button', '', format(count) + question.unit);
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
  progress.setAttribute('aria-valuetext', `총 ${questions.length}개 중 ${step + 1}번째 질문`);
  progress.replaceChildren(...questions.map((_, i) =>
    element('span', i === step ? 'current' : i < step ? 'done' : '')
  ));
  $('question').textContent = q.title;
  message('hint', q.hint);
  message('error');
  $('answers').replaceChildren(
    { choice: choices, select: dropdown, number: numberField }[q.type](q, value)
  );
  $('back').hidden = step === 0;
  $('next').textContent = step === questions.length - 1 ? '결과 보기' : '다음';
}

function renderResult() {
  const selected = Object.fromEntries(questions.map(q => [
    q.id, q.type === 'number' ? Number(answers[q.id]) : q.options.find(o => o.id === answers[q.id])
  ]));
  const { model, images, goal, gpu } = selected;
  const config = recommend(selected, training);
  const summary = [model.label, goal.label, format(images) + '장', gpu.label.split(' · ')[0]].join(' · ');
  const highlights = [
    ['학습 스텝', format(config.steps)],
    ['학습률', config.lr.toExponential()],
    ['Rank / Alpha', `${config.rank} / ${config.alpha}`],
    ['학습 해상도', `${format(config.resolution)}px`],
  ];
  const basic = [
    ['배치 크기', config.batch],
    ['그래디언트 누적', `${config.accumulation}회`],
    ['유효 배치 크기', config.effectiveBatch],
    ['예상 에포크', `약 ${format(config.epochs)}회`],
    ['저장 간격', `${format(config.saveEvery)}스텝`],
  ];
  const extra = [
    ['옵티마이저', config.optimizer],
    ['학습률 스케줄러', config.scheduler],
    ['혼합 정밀도', config.precision],
    ['타임스텝 샘플링', model.sampling],
    ['학습 대상', model.target],
    ['그래디언트 체크포인팅', config.gradientCheckpointing ? '켜기' : '끄기']
  ];
  $('summary').textContent = summary;
  message('warning', config.lowMemory && config.lowMemoryWarning);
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
  $('basis').textContent = `${model.trainer}의 학습 예제를 참고해 용도와 데이터 규모, GPU에 맞춰 조정한 시작값이에요. 예상 에포크는 이미지 반복 설정을 1로 두고 총 스텝 × 유효 배치 크기 ÷ 이미지 수로 계산했어요.`;
  $('source').textContent = model.trainer + ' 학습 가이드';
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
  step = index;
  const finished = step === questions.length;
  $('wizard').hidden = finished;
  $('result').hidden = !finished;
  if (finished) renderResult();
  else renderQuestion();
  if (focus) {
    $(finished ? 'result-title' : 'question').focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
}

function remember(input) {
  answers[input.name] = input.value;
  $('answers').querySelector('[aria-invalid]')?.removeAttribute('aria-invalid');
  message('error');
}

function next(event) {
  event.preventDefault();
  const q = questions[step];
  const input = $('answers').querySelector('input:checked, select, input[type="number"]');
  if (!input || !input.validity.valid) {
    message('error', q.error || '항목을 하나 선택해 주세요.');
    const control = input || $('answers').querySelector('input');
    const invalid = input || $('answers').querySelector('[role="radiogroup"]');
    invalid.setAttribute('aria-invalid', 'true');
    control.focus();
    return;
  }
  remember(input);
  show(step + 1);
}

async function copyResult() {
  const text = $('copy-text');
  try {
    await navigator.clipboard.writeText(text.value);
    text.hidden = true;
    $('copy-status').textContent = '추천 설정을 복사했어요.';
  } catch {
    text.hidden = false;
    text.focus();
    text.select();
    $('copy-status').textContent = '아래 선택된 내용을 직접 복사해 주세요.';
  }
}

async function loadJSON(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`${path} (${response.status})`);
  return response.json();
}

async function start() {
  try {
    [questions, training] = await Promise.all([
      loadJSON('./data/questions.json'), loadJSON('./data/training.json')
    ]);
    for (const q of questions) {
      if (q.source) q.options = training[q.source];
    }
    $('wizard').onsubmit = next;
    $('answers').oninput = event => remember(event.target);
    $('back').onclick = $('edit').onclick = () => show(step - 1);
    $('restart').onclick = () => {
      answers = {};
      show(0);
    };
    $('copy').onclick = copyResult;
    show(0, false);
    $('loading').hidden = true;
  } catch (error) {
    console.error(error);
    $('wizard').hidden = true;
    const retry = element('button', 'primary', '다시 시도');
    retry.onclick = start;
    $('loading').replaceChildren('질문을 불러오지 못했어요. 연결을 확인해 주세요.', retry);
  }
}

start();
