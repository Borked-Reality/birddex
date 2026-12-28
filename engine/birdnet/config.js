/* Where the bird sound models and the engine that runs them come from. */
const MODELS = window.BIRD_MODELS || new URL('../models/', import.meta.url).href;
const ORT = window.BIRD_ORT || 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.30.0/dist/';
const abs = u => new URL(u, location.href).href;
export const CONFIG = {
  models: abs(MODELS),
  workerUrl: new URL('ort-worker.js', import.meta.url).href,
  ortModule: abs(ORT + 'ort.wasm.min.mjs'),
  ortWasm: abs(ORT),
};
