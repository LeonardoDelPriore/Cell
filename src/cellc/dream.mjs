import { spelling } from "./numbers.mjs";
import { noteDream } from "./cell.mjs";

// A radial basis network. Each verified numeric input is a centre.
// The output layer pools activations for the same response (one-hot weights).
// Only verified work changes the model. Idle time has no effect.
export function dreamPolicy(tolerance = 0) {
  if (!Number.isFinite(tolerance) || tolerance < 0 || tolerance > 1)
    throw new RangeError("Tolleranza Dream fuori intervallo [0, 1]");
  return { tolerance };
}

export function predict(cell, input, policy) {
  const x = Number(input);
  if (!Number.isSafeInteger(x)) return null;
  const scores = new Map();
  let total = 0, peak = 0;
  for (const row of cell.areas.Dream) {
    if (!row.fissato || row.memoria || row.output == null || !Number.isSafeInteger(Number(row.input))) continue;
    const distance = x - Number(row.input);
    const activation = Math.exp(-0.5 * distance ** 2);
    if (!(activation > 0)) continue;
    scores.set(row.output, (scores.get(row.output) ?? 0) + activation);
    peak = Math.max(peak, activation);
    total += activation;
  }
  if (!total) return null;
  let output, best = 0;
  for (const [label, score] of scores) {
    if (score > best) { best = score; output = label; }
  }
  const { correct, checks } = cell.dreamStats;
  const confidence = peak * (best / total) * ((correct + 1) / (checks + 2));
  return { output, confidence, anticipate: policy.tolerance > 0 && confidence >= 1 - policy.tolerance };
}

export function learn(cell, input, output, elapsed, prediction) {
  const row = noteDream(cell, input, output, elapsed);
  row.fissato = true;
  const stats = cell.dreamStats;
  if (prediction) {
    stats.checks++;
    if (spelling(prediction.output) === spelling(output)) stats.correct++;
    if (prediction.anticipate) stats.anticipated++;
    stats.accuracy = stats.correct / stats.checks;
    stats.last = { ...prediction, input, verified: output };
  }
  return row;
}
