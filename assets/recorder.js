// Records speech from the microphone as uncompressed 16-bit mono WAV.
// Raw microphone processing is switched off so the archive keeps the true voice.
export const TARGET_RATE = 24000;
export const MAX_SECONDS = 12; // keeps each clip under the 1 MB database document limit

export async function startRecording({ onTick, onLevel } = {}) {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw Object.assign(new Error("This browser cannot record. Open the site in Chrome."), { name: "NoSupport" });
  }
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false }
    });
  } catch (err) {
    // Some phones refuse the detailed settings; a permission refusal will fail again here too.
    if (err.name === "NotAllowedError" || err.name === "SecurityError") throw err;
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  }
  const Ctx = window.AudioContext || window.webkitAudioContext;
  const ctx = new Ctx();
  const source = ctx.createMediaStreamSource(stream);
  const proc = ctx.createScriptProcessor(4096, 1, 1);
  const chunks = [];
  let samples = 0, stopped = false, resolveAuto;
  const autoStop = new Promise(r => { resolveAuto = r; });
  proc.onaudioprocess = e => {
    if (stopped) return;
    const data = new Float32Array(e.inputBuffer.getChannelData(0));
    chunks.push(data);
    samples += data.length;
    let peak = 0;
    for (let i = 0; i < data.length; i += 16) peak = Math.max(peak, Math.abs(data[i]));
    onLevel?.(peak);
    const secs = samples / ctx.sampleRate;
    onTick?.(secs);
    if (secs >= MAX_SECONDS) resolveAuto();
  };
  source.connect(proc);
  proc.connect(ctx.destination);

  async function stop() {
    stopped = true;
    proc.disconnect(); source.disconnect();
    stream.getTracks().forEach(t => t.stop());
    const rate = ctx.sampleRate;
    await ctx.close();
    const merged = new Float32Array(samples);
    let o = 0;
    for (const c of chunks) { merged.set(c, o); o += c.length; }
    const pcm = downsample(merged, rate, TARGET_RATE);
    return { blob: encodeWav(pcm, TARGET_RATE), durationSec: Math.round(pcm.length / TARGET_RATE * 10) / 10, sampleRate: TARGET_RATE };
  }
  return { stop, autoStop };
}

function downsample(buf, from, to) {
  if (to >= from) return buf;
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
