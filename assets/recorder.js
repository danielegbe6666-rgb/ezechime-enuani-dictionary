// Records speech and saves it as uncompressed 16-bit mono WAV.
// The phone's own recorder (MediaRecorder) captures the sound, which works reliably on Android and iPhone;
// the result is then decoded and stored as WAV so the archive keeps a simple, lasting format.
export const TARGET_RATE = 24000;
export const MAX_SECONDS = 12; // keeps each clip under the 1 MB database document limit

let sharedCtx = null;
function audioContext() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!sharedCtx || sharedCtx.state === "closed") sharedCtx = new Ctx();
  return sharedCtx;
}

export async function startRecording({ onTick, onLevel } = {}) {
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
    throw Object.assign(new Error("This browser cannot record."), { name: "NoSupport" });
  }
  // Create and wake the audio engine while we are still inside the tap, or phones keep it asleep (silent).
  const ctx = audioContext();
  ctx.resume?.();
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: true } });
  } catch (err) {
    if (err.name === "NotAllowedError" || err.name === "SecurityError") throw err;
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  }
  await ctx.resume?.();

  const chunks = [];
  const rec = new MediaRecorder(stream);
  rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
  const stopped = new Promise(res => { rec.onstop = res; });
  rec.start(250);

  // Level meter and timer.
  let analyser = null, raf = 0, resolveAuto;
  try {
    const src = ctx.createMediaStreamSource(stream);
    analyser = ctx.createAnalyser(); analyser.fftSize = 1024;
    src.connect(analyser);
  } catch { /* meter is optional */ }
  const buf = new Float32Array(1024);
  const t0 = performance.now();
  const autoStop = new Promise(r => { resolveAuto = r; });
  const tick = () => {
    const secs = (performance.now() - t0) / 1000;
    onTick?.(Math.min(secs, MAX_SECONDS));
    if (analyser) { analyser.getFloatTimeDomainData(buf); let p = 0; for (let i = 0; i < buf.length; i += 8) p = Math.max(p, Math.abs(buf[i])); onLevel?.(p); }
    if (secs >= MAX_SECONDS) { resolveAuto(); return; }
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);

  async function stop() {
    cancelAnimationFrame(raf);
    if (rec.state !== "inactive") rec.stop();
    await stopped;
    stream.getTracks().forEach(t => t.stop());
    const recorded = new Blob(chunks, { type: rec.mimeType || "audio/webm" });
    let pcm, rate;
    try {
      const decoded = await ctx.decodeAudioData(await recorded.arrayBuffer());
      rate = decoded.sampleRate;
      pcm = decoded.getChannelData(0);
    } catch {
      // Could not convert on this device: keep the phone's own recording instead.
      return { blob: recorded, durationSec: Math.round((performance.now() - t0) / 100) / 10, sampleRate: 0, peak: 1 };
    }
    let peak = 0;
    for (let i = 0; i < pcm.length; i += 4) peak = Math.max(peak, Math.abs(pcm[i]));
    // Bring quiet recordings up to a comfortable level (never louder than full scale).
    const gain = peak > 0.001 && peak < 0.5 ? Math.min(8, 0.9 / peak) : 1;
    const out = downsample(pcm, rate, TARGET_RATE);
    if (gain !== 1) for (let i = 0; i < out.length; i++) out[i] *= gain;
    return { blob: encodeWav(out, TARGET_RATE), durationSec: Math.round(out.length / TARGET_RATE * 10) / 10, sampleRate: TARGET_RATE, peak };
  }
  return { stop, autoStop };
}

function downsample(buf, from, to) {
  if (to >= from) return Float32Array.from(buf);
  const ratio = from / to, len = Math.floor(buf.length / ratio), out = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const start = Math.floor(i * ratio), end = Math.min(buf.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = start; j < end; j++) sum += buf[j];
    out[i] = sum / Math.max(1, end - start);
  }
  return out;
}

export function encodeWav(pcm, rate) {
  const buffer = new ArrayBuffer(44 + pcm.length * 2), v = new DataView(buffer);
  const str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, "RIFF"); v.setUint32(4, 36 + pcm.length * 2, true); str(8, "WAVE");
  str(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, "data"); v.setUint32(40, pcm.length * 2, true);
  for (let i = 0, o = 44; i < pcm.length; i++, o += 2) {
    const s = Math.max(-1, Math.min(1, pcm[i]));
    v.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([buffer], { type: "audio/wav" });
}

export async function blobToBase64(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

// A plain-language reason for a microphone failure, with what to do about it.
export function micProblem(err) {
  const n = err?.name || "";
  if (n === "NotAllowedError" || n === "SecurityError") return "Microphone access is blocked for this site. Tap the icon to the left of the web address, choose Permissions, set Microphone to Allow, then reload the page.";
  if (n === "NotFoundError" || n === "OverconstrainedError") return "No microphone was found on this device.";
  if (n === "NotReadableError" || n === "AbortError") return "Another app is using the microphone, such as a call or WhatsApp. Close it, then try again.";
  if (n === "NoSupport") return "This browser cannot record. Open the site in Chrome (not inside WhatsApp or Facebook).";
  return "The microphone could not start (" + (n || "unknown reason") + "). Reload the page and try again.";
}

// Warn when a take is essentially silent.
export const isSilent = take => typeof take?.peak === "number" && take.peak < 0.01;
export const SILENT_HINT = "We could not hear anything in that recording. Check that nothing covers the microphone and that no earphones or Bluetooth headset are connected, then record again.";
