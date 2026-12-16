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

export function recommend(answers, { dataset, defaults }) {
  const { images, model, goal, gpu, size } = answers;
  const profile = model.profiles[goal.id];
  const memory = tier(model.memory, gpu.vram);
  const { effectiveBatch } = tier(dataset.batches, images);
  const batch = Math.min(memory.batch, effectiveBatch);
  const accumulation = effectiveBatch / batch;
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
    ...Object.values(answers).map(answer => answer.tip),
    memory.tip,
    resolution < size.resolution && `GPU 메모리에 맞춰 해상도를 ${resolution}px로 낮췄어요. 여유가 있다면 원본 크기에 맞춰 조금씩 올려 보세요.`
  ].filter(Boolean);

  return {
    ...defaults, ...profile, resolution, steps, epochs, saveEvery,
    batch, accumulation, effectiveBatch, tips,
    lowMemory: gpu.vram < defaults.memoryWarningBelow
  };
}
