// Counts are image presentations, independent of how many images fit in one batch.
function exposureTarget(count, curve) {
  const upper = curve.findIndex(point => point.images >= count);
  if (upper < 0) return curve.at(-1).exposures;
  if (upper === 0) return curve[0].exposures;

  const a = curve[upper - 1];
  const b = curve[upper];
  const t = (count - a.images) / (b.images - a.images);
  return a.exposures + t * (b.exposures - a.exposures);
}

// Threshold tables in training.json are ordered by their inclusive lower bounds.
function tier(table, value) {
  return table.findLast(row => row.from <= value);
}

// Each DDP worker needs its own model replica and the same local batch size.
export function limitingGPU(gpus) {
  return gpus.reduce((a, b) => a.vram <= b.vram ? a : b);
}

export function recommend(answers, { dataset, defaults }) {
  const { images, model, goal, gpu: gpus, size } = answers;
  const gpuCount = gpus.length;
  const gpu = limitingGPU(gpus);
  const profile = model.profiles[goal.id];
  const memory = tier(model.memory, gpu.vram);
  const targetBatch = tier(dataset.batches, images).effectiveBatch;
  // Stay close to the target even when the device count doesn't divide it.
  const perDevice = Math.max(1, Math.round(targetBatch / gpuCount));
  const batch = Math.min(memory.batch, perDevice);
  const accumulation = Math.round(perDevice / batch);
  const effectiveBatch = batch * gpuCount * accumulation;
  const resolution = Math.min(size.resolution, memory.resolution);
  const target = exposureTarget(images, dataset.exposureCurve) * profile.exposureScale;
  const steps = Math.ceil(Math.max(images, target) / effectiveBatch);
  const epochs = steps * effectiveBatch / images;
  const saveEvery = Math.max(1, Math.floor(steps / defaults.checkpointCount));

  const warning = dataset.warnings.find(row =>
    images >= row.from && (row.to === undefined || images <= row.to)
  );
  const tips = [
    warning?.text,
    gpuCount > images && defaults.tooFewImages,
    ...(gpuCount > 1 ? defaults.parallelTips : []),
    ...Object.values(answers).map(answer => answer.tip),
    memory.tip,
    resolution < size.resolution && defaults.resolutionTip.replace('{resolution}', resolution)
  ].filter(Boolean);

  const lowMemory = gpu.vram < defaults.memoryWarningBelow;
  return {
    ...defaults, ...profile, resolution, steps, epochs, saveEvery,
    batch, accumulation, effectiveBatch, tips, gpuCount, minVram: gpu.vram,
    lowMemory, warning: memory.warning || (lowMemory ? defaults.lowMemoryWarning : '')
  };
}
