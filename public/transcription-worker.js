/**
 * Web Worker: runs English Whisper ASR off the main thread
 * so the UI stays responsive (no black screen / freeze).
 * Load from same origin as the app, e.g. /transcription-worker.js
 *
 * Protocol: every request carries an `id`; every reply echoes it.
 *   { id, type: "preload", modelId }           -> { id, type: "ready" }
 *   { id, type: "transcribe", modelId, audio } -> { id, type: "result", text }
 *   failures                                   -> { id, type: "error", message }
 */
self.onerror = function (ev) {
  const msg = ev?.message || (ev?.filename ? ev.filename + ":" + (ev.lineno ?? "") : "Worker error");
  self.postMessage({ id: null, type: "error", message: msg });
  return true;
};

const STT_MODEL_IDS = {
  "whisper-tiny": "Xenova/whisper-tiny.en",
  "whisper-small": "Xenova/whisper-small.en",
};

function collapseRepetition(text) {
  if (!text || !text.trim()) return text;
  let out = text.trim();
  out = out.replace(/\b(\w+(?:'\w+)?)(?:\s*,\s*\1\s*|\s+\1\s*){2,}/gi, "$1 ");
  out = out.replace(/((?:\b\w+(?:'\w+)?\s*){1,4})(?:\s*,\s*|\s+)(\1\s*){2,}/gi, (_, phrase) => phrase.trim() + " ");
  return out.replace(/\s{2,}/g, " ").trim();
}

const TRANSFORMERS_CDN = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1";

// In-flight or finished load, shared by preload and transcribe so the model is only loaded once.
let asr = null; // { modelId, promise }

function loadAsr(modelId) {
  const key = STT_MODEL_IDS[modelId] ? modelId : "whisper-tiny";
  if (asr && asr.modelId === key) return asr.promise;
  const promise = (async () => {
    let mod;
    try {
      mod = await import(TRANSFORMERS_CDN);
    } catch (err) {
      throw new Error("Failed to load transformers.js (check network): " + (err?.message || String(err)));
    }
    try {
      return await mod.pipeline("automatic-speech-recognition", STT_MODEL_IDS[key]);
    } catch (err) {
      throw new Error("Failed to load speech model (check network): " + (err?.message || String(err)));
    }
  })();
  asr = { modelId: key, promise };
  // Allow a retry after a failed load.
  promise.catch(() => {
    if (asr && asr.promise === promise) asr = null;
  });
  return promise;
}

function cleanTranscript(text) {
  let out = text != null ? String(text).trim() : "";
  // Filter Whisper hallucinations and non-speech annotations
  // Brackets: [BLANK_AUDIO], [speaking in ...], etc.
  out = out.replace(/\[\s*(?:BLANK_AUDIO|speaking in [\w\s]+)\s*\]/gi, "");
  // Parenthetical sound descriptions: (coughs), (coughing), (sighs), (music), (laughs), (applause), etc.
  out = out.replace(/\(\s*[\w\s]+(?:ing|s|ed|tion|ture)?\s*\)\s*\.?\s*/gi, "");
  // Common Whisper junk outputs
  out = out.replace(/^\s*(?:you|thank you|thanks for watching|subscribe)\.?\s*$/gi, "");
  return collapseRepetition(out.trim());
}

self.onmessage = async (e) => {
  const { id, type, modelId, audio } = e.data || {};
  try {
    if (type === "preload") {
      await loadAsr(modelId);
      self.postMessage({ id, type: "ready" });
      return;
    }
    if (type === "transcribe") {
      const pipe = await loadAsr(modelId);
      const result = await pipe(audio, { chunk_length_s: 10, stride_length_s: 3 });
      const out = Array.isArray(result) ? result[0] : result;
      self.postMessage({ id, type: "result", text: cleanTranscript(out?.text) });
      return;
    }
    self.postMessage({ id, type: "error", message: "Unknown message type: " + type });
  } catch (err) {
    self.postMessage({ id, type: "error", message: err?.message || String(err) });
  }
};
