/**
 * Web Worker: runs English Whisper ASR off the main thread
 * so the UI stays responsive (no black screen / freeze).
 * Load from same origin as the app, e.g. /transcription-worker.js
 *
 * Protocol: every request carries an `id`; every reply echoes it.
 *   { id, type: "preload", modelId }           -> { id, type: "ready" }
 *   { id, type: "transcribe", modelId, audio, vocabulary? } -> { id, type: "result", text }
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

const TRANSFORMERS_CDN = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1";

// In-flight or finished load, shared by preload and transcribe so the model is only loaded once.
let asr = null; // { modelId, promise, users, retired }

/** Free a model's memory once nothing is using it (models are ~40-250 MB). */
function releaseWhenIdle(entry) {
  entry.retired = true;
  if (entry.users > 0) return;
  entry.promise.then((pipe) => pipe.dispose?.()).catch(() => {});
}

function loadAsr(modelId) {
  const key = STT_MODEL_IDS[modelId] ? modelId : "whisper-tiny";
  if (asr && asr.modelId === key) return asr;
  // Switching models: free the old one instead of keeping both in memory.
  if (asr) releaseWhenIdle(asr);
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
  const entry = { modelId: key, promise, users: 0, retired: false };
  asr = entry;
  // Allow a retry after a failed load.
  promise.catch(() => {
    if (asr === entry) asr = null;
  });
  return entry;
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
  return out.trim();
}

const SAMPLE_RATE = 16000;
const WINDOW_SAMPLES = SAMPLE_RATE * 30; // Whisper's input window

/** Index to cut at: the quietest 100 ms in the last 5 s before `limit`, so words aren't split. */
function quietCutPoint(audio, start, limit) {
  if (limit >= audio.length) return audio.length;
  const frame = SAMPLE_RATE / 10;
  let best = limit;
  let bestEnergy = Infinity;
  for (let pos = limit - SAMPLE_RATE * 5; pos + frame <= limit; pos += frame / 2) {
    if (pos <= start) continue;
    let energy = 0;
    for (let i = pos; i < pos + frame; i++) energy += audio[i] * audio[i];
    if (energy < bestEnergy) {
      bestEnergy = energy;
      best = pos + frame / 2;
    }
  }
  return best;
}

/**
 * Transcribe with the user's vocabulary as a Whisper prompt (<|startofprev|> words...), the same
 * mechanism as `prompt_ids` in Hugging Face transformers: it nudges Whisper toward those spellings.
 * Audio is split into windows of up to 30 s at quiet points.
 */
async function transcribe(pipe, audio, vocabulary) {
  const { model, tokenizer, processor } = pipe;
  const tokenId = (t) => tokenizer.model.tokens_to_ids.get(t);
  const initTokens = [tokenId("<|startoftranscript|>"), tokenId("<|notimestamps|>")];
  const startOfPrev = tokenId("<|startofprev|>");
  const vocab = (vocabulary || []).filter(Boolean).join(", ");

  const parts = [];
  for (let start = 0; start < audio.length; ) {
    const end = quietCutPoint(audio, start, start + WINDOW_SAMPLES);
    const chunk = audio.subarray(start, end);
    start = end;
    if (chunk.length < SAMPLE_RATE / 4) break; // ignore a tiny tail
    // Only the vocabulary is used as context: feeding previous text back in can make Whisper loop.
    const promptTokens = vocab
      ? [startOfPrev, ...tokenizer.encode(" " + vocab + ".", { add_special_tokens: false }).slice(-200)]
      : [];
    const decoderInputIds = [...promptTokens, ...initTokens];
    const { input_features } = await processor(chunk);
    let ids;
    try {
      const output = await model.generate({
        inputs: input_features,
        decoder_input_ids: decoderInputIds,
        max_new_tokens: Math.max(32, 440 - decoderInputIds.length),
      });
      ids = output.tolist()[0].map(Number).slice(decoderInputIds.length);
      output.dispose?.();
    } finally {
      input_features.dispose?.();
    }
    const text = cleanTranscript(tokenizer.decode(ids, { skip_special_tokens: true }));
    if (text) parts.push(text);
  }
  return parts.join(" ");
}

self.onmessage = async (e) => {
  const { id, type, modelId, audio, vocabulary } = e.data || {};
  try {
    if (type === "preload") {
      await loadAsr(modelId).promise;
      self.postMessage({ id, type: "ready" });
      return;
    }
    if (type === "transcribe") {
      const entry = loadAsr(modelId);
      entry.users++;
      try {
        const text = await transcribe(await entry.promise, audio, vocabulary);
        self.postMessage({ id, type: "result", text });
      } finally {
        entry.users--;
        if (entry.retired) releaseWhenIdle(entry);
      }
      return;
    }
    self.postMessage({ id, type: "error", message: "Unknown message type: " + type });
  } catch (err) {
    self.postMessage({ id, type: "error", message: err?.message || String(err) });
  }
};
