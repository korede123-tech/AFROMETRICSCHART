const startBtn = document.getElementById("startBtn");
const status = document.getElementById("status");

let keepListening = false;
let audioCtx;

// Unlock Audio Context for iOS/Android
document.addEventListener("touchstart", unlockAudioContext, { once: true });
document.addEventListener("click", unlockAudioContext, { once: true });

startBtn.addEventListener("click", async () => {
  keepListening = !keepListening;
  if (!keepListening) {
    status.innerText = "🛑 Stopped listening.";
    return;
  }

  await unlockAudioContext();
  status.innerText = "🎤 Listening...";

  while (keepListening) {
    try {
      // 1️⃣ Record audio
      const audioBlob = await recordAudio(5);
      const wavBlob = await blobToWav(audioBlob);

      // 2️⃣ Send to STT endpoint
      const formData = new FormData();
      formData.append("file", wavBlob, "speech.wav");
      const transRes = await fetch("http://localhost:3000/api/transcribe", { method: "POST", body: formData });
      const userData = await transRes.json();
      const userText = userData.text?.trim();
      if (!userText || !keepListening) continue;
      status.innerText = `You said: "${userText}"`;

      // 3️⃣ Send to Chat endpoint
      const chatRes = await fetch("http://localhost:3000/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: userText }),
      });
      const chatData = await chatRes.json();
      const reply = chatData.reply || "Sorry, I didn’t catch that.";
      if (!keepListening) continue;
      status.innerText = `Bisi says: "${reply}"`;

      // 4️⃣ Send to TTS endpoint
      const ttsRes = await fetch("http://localhost:3000/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: reply }),
      });
      const voiceBlob = await ttsRes.blob();
      if (voiceBlob && keepListening) await playAudioAwaitable(voiceBlob);

    } catch (err) {
      console.error(err);
      status.innerText = "❌ Error occurred, check console";
      break;
    }
  }
});

// ------------------ Helper Functions ------------------
async function unlockAudioContext() {
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  if (audioCtx.state === "suspended") await audioCtx.resume();
}

async function recordAudio(seconds = 5) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus") ? "audio/webm;codecs=opus" : "audio/mp4";
  const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : {});
  const chunks = [];

  return new Promise((resolve) => {
    recorder.ondataavailable = (e) => chunks.push(e.data);
    recorder.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      resolve(new Blob(chunks, { type: mimeType || "audio/webm" }));
    };
    recorder.start();
    setTimeout(() => recorder.stop(), seconds * 1000);
  });
}

async function blobToWav(blob) {
  const arrayBuffer = await blob.arrayBuffer();
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  const audioBuffer = await ctx.decodeAudioData(arrayBuffer);
  const wavBuffer = audioBufferToWav(audioBuffer);
  return new Blob([wavBuffer], { type: "audio/wav" });
}

function audioBufferToWav(buffer) {
  const numOfChan = buffer.numberOfChannels,
    length = buffer.length * numOfChan * 2 + 44,
    bufferArr = new ArrayBuffer(length),
    view = new DataView(bufferArr),
    channels = [],
    sampleRate = buffer.sampleRate;

  let offset = 0;
  function writeString(str) {
    for (let i = 0; i < str.length; i++) view.setUint8(offset++, str.charCodeAt(i));
  }

  writeString("RIFF");
  view.setUint32(offset, 36 + buffer.length * numOfChan * 2, true);
  offset += 4;
  writeString("WAVEfmt ");
  view.setUint32(offset, 16, true);
  offset += 4;
  view.setUint16(offset, 1, true);
  offset += 2;
  view.setUint16(offset, numOfChan, true);
  offset += 2;
  view.setUint32(offset, sampleRate, true);
  offset += 4;
  view.setUint32(offset, sampleRate * numOfChan * 2, true);
  offset += 4;
  view.setUint16(offset, numOfChan * 2, true);
  offset += 2;
  view.setUint16(offset, 16, true);
  offset += 2;
  writeString("data");
  view.setUint32(offset, buffer.length * numOfChan * 2, true);
  offset += 4;

  for (let i = 0; i < numOfChan; i++) channels.push(buffer.getChannelData(i));

  let interleaved = new Float32Array(buffer.length * numOfChan);
  for (let i = 0; i < buffer.length; i++)
    for (let c = 0; c < numOfChan; c++)
      interleaved[i * numOfChan + c] = channels[c][i];

  let idx = 44;
  for (let i = 0; i < interleaved.length; i++, idx += 2) {
    let s = Math.max(-1, Math.min(1, interleaved[i]));
    view.setInt16(idx, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }

  return bufferArr;
}

function playAudioAwaitable(blob) {
  return new Promise(async (resolve) => {
    await unlockAudioContext();
    const audio = new Audio(URL.createObjectURL(blob));
    audio.onended = resolve;
    audio.onerror = resolve;
    audio.play().catch(() => resolve());
  });
}
