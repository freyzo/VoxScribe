//! Native microphone capture. Recording in Rust instead of the webview means dictation
//! works while the VoxScribe window is hidden or behind other apps.

use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::{mpsc, Arc, Mutex};
use std::thread::{self, JoinHandle};
use std::time::Duration;
use tauri::{AppHandle, Emitter};

/// Whisper expects 16 kHz mono.
const TARGET_RATE: u32 = 16_000;
/// Hard cap on one recording, so a missed key release can't grow memory forever.
const MAX_SECONDS: usize = 10 * 60;

struct Active {
  stop: Arc<AtomicBool>,
  samples: Arc<Mutex<Vec<f32>>>,
  sample_rate: u32,
  thread: JoinHandle<()>,
}

#[derive(Default)]
pub struct Recorder(Mutex<Option<Active>>);

impl Recorder {
  pub fn start(&self, app: AppHandle) -> Result<(), String> {
    let mut active = self.0.lock().map_err(|e| e.to_string())?;
    if active.is_some() {
      return Ok(());
    }
    let stop = Arc::new(AtomicBool::new(false));
    let samples = Arc::new(Mutex::new(Vec::<f32>::new()));
    let level = Arc::new(AtomicU32::new(0));
    let (ready_tx, ready_rx) = mpsc::channel::<Result<u32, String>>();

    // cpal streams aren't Send, so the stream lives on its own thread until stopped.
    let thread = {
      let (stop, samples, level) = (stop.clone(), samples.clone(), level.clone());
      thread::spawn(move || {
        let stream = match open_stream(samples, level.clone()) {
          Ok((stream, rate)) => {
            let _ = ready_tx.send(Ok(rate));
            stream
          }
          Err(e) => {
            let _ = ready_tx.send(Err(e));
            return;
          }
        };
        while !stop.load(Ordering::Relaxed) {
          let _ = app.emit("audio_level", f32::from_bits(level.load(Ordering::Relaxed)));
          thread::sleep(Duration::from_millis(50));
        }
        drop(stream);
      })
    };

    let sample_rate = match ready_rx.recv_timeout(Duration::from_secs(5)) {
      Ok(Ok(rate)) => rate,
      Ok(Err(e)) => return Err(e),
      Err(_) => {
        // Tell the thread to close the stream if it opens late, so the mic isn't left on.
        stop.store(true, Ordering::Relaxed);
        return Err("Microphone did not start".to_string());
      }
    };
    *active = Some(Active { stop, samples, sample_rate, thread });
    Ok(())
  }

  /// Stops recording and returns 16 kHz mono samples.
  pub fn stop(&self) -> Result<Vec<f32>, String> {
    let active = self.0.lock().map_err(|e| e.to_string())?.take();
    let Some(active) = active else { return Ok(Vec::new()) };
    active.stop.store(true, Ordering::Relaxed);
    let _ = active.thread.join();
    let samples = std::mem::take(&mut *active.samples.lock().map_err(|e| e.to_string())?);
    Ok(resample(&samples, active.sample_rate, TARGET_RATE))
  }
}

fn open_stream(samples: Arc<Mutex<Vec<f32>>>, level: Arc<AtomicU32>) -> Result<(cpal::Stream, u32), String> {
  let device = cpal::default_host()
    .default_input_device()
    .ok_or("No microphone found")?;
  let supported = device.default_input_config().map_err(|e| format!("Microphone unavailable: {e}"))?;
  let format = supported.sample_format();
  let config: cpal::StreamConfig = supported.into();
  let channels = config.channels as usize;
  let rate = config.sample_rate.0;
  let max_samples = MAX_SECONDS * rate as usize;
  let on_error = |e| eprintln!("microphone stream error: {e}");

  // Downmix to mono, append, and publish an RMS level for the waveform.
  let push = move |mono: Vec<f32>| {
    if mono.is_empty() {
      return;
    }
    let rms = (mono.iter().map(|s| s * s).sum::<f32>() / mono.len() as f32).sqrt();
    level.store(rms.to_bits(), Ordering::Relaxed);
    if let Ok(mut buf) = samples.lock() {
      let room = max_samples.saturating_sub(buf.len());
      buf.extend_from_slice(&mono[..mono.len().min(room)]);
    }
  };
  fn to_mono<T: Copy>(data: &[T], channels: usize, conv: impl Fn(T) -> f32) -> Vec<f32> {
    data
      .chunks(channels.max(1))
      .map(|frame| frame.iter().map(|&s| conv(s)).sum::<f32>() / frame.len() as f32)
      .collect()
  }

  let stream = match format {
    cpal::SampleFormat::F32 => device.build_input_stream(
      &config,
      move |data: &[f32], _: &_| push(to_mono(data, channels, |s| s)),
      on_error,
      None,
    ),
    cpal::SampleFormat::I16 => device.build_input_stream(
      &config,
      move |data: &[i16], _: &_| push(to_mono(data, channels, |s| s as f32 / i16::MAX as f32)),
      on_error,
      None,
    ),
    cpal::SampleFormat::U16 => device.build_input_stream(
      &config,
      move |data: &[u16], _: &_| push(to_mono(data, channels, |s| (s as f32 - 32768.0) / 32768.0)),
      on_error,
      None,
    ),
    other => return Err(format!("Unsupported microphone format: {other:?}")),
  }
  .map_err(|e| format!("Microphone unavailable: {e}"))?;
  stream.play().map_err(|e| format!("Microphone unavailable: {e}"))?;
  Ok((stream, rate))
}

/// Linear-interpolation resample; fine for speech going into Whisper.
fn resample(input: &[f32], from: u32, to: u32) -> Vec<f32> {
  if from == to || input.is_empty() {
    return input.to_vec();
  }
  let ratio = from as f64 / to as f64;
  let out_len = (input.len() as f64 / ratio) as usize;
  (0..out_len)
    .map(|i| {
      let pos = i as f64 * ratio;
      let idx = pos as usize;
      let frac = (pos - idx as f64) as f32;
      let a = input[idx];
      let b = *input.get(idx + 1).unwrap_or(&a);
      a + (b - a) * frac
    })
    .collect()
}
