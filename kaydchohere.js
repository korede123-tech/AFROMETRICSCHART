const ELEVENLABS_API_KEY = process.env.ELEVENLABS_API_KEY || "";
const ELEVENLABS_VOICE_ID = process.env.ELEVENLABS_VOICE_ID || "";
const COHERE_API_KEY = process.env.COHERE_API_KEY || "";

const startBtn = document.getElementById("startBtn");
const status = document.getElementById("status");
let keepListening = false;

startBtn.addEventListener("click", async () => {
  if (keepListening) {
    keepListening = false;
    status.innerText = "🛑 Stopped listening.";
    return;
  }
  keepListening = true;

  while (keepListening) {
    try {
      status.innerText = "🎤 Listening...";
      const audioBlob = await recordUntilSilent();
      const wavBlob = await convertToWav(audioBlob);
      console.log("🎧 Recorded WAV Blob:", wavBlob);

      const userText = await transcribe(wavBlob);
      if (!userText || !keepListening) continue;

      const cleanedText = userText.trim();
      if (!cleanedText) {
        console.warn("⚠️ Empty transcription, skipping.");
        continue;
      }

      status.innerText = `You said: "${cleanedText}"`;
      const { reply, language } = await getReplyFromCohere(cleanedText);
      if (!keepListening) continue;

      status.innerText = `Bisi says (${language}): "${reply}"`;
      const voiceBlob = await textToSpeech(reply);
      if (voiceBlob && keepListening) await playAudioAwaitable(voiceBlob);

    } catch (err) {
      console.error("🚨 Error:", err);
      status.innerText = "❌ Something went wrong.";
      break;
    }
  }
});

async function recordUntilSilent() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const audioCtx = new AudioContext();
  const source = audioCtx.createMediaStreamSource(stream);
  const analyser = audioCtx.createAnalyser();
  source.connect(analyser);
  const data = new Uint8Array(analyser.fftSize);

  let chunks = [], silentFrames = 0;
  const silenceThreshold = 6, requiredSilentFrames = 20;
  const recorder = new MediaRecorder(stream);
  recorder.ondataavailable = (e) => chunks.push(e.data);
  recorder.start();

  return new Promise(resolve => {
    const detectSilence = () => {
      analyser.getByteTimeDomainData(data);
      const volume = data.reduce((a,b)=>a+Math.abs(b-128),0)/data.length;
      if (volume < silenceThreshold) {
        silentFrames++;
        if (silentFrames > requiredSilentFrames) recorder.stop();
      } else silentFrames = 0;
      if (recorder.state === "recording") requestAnimationFrame(detectSilence);
    };
    recorder.onstop = () => resolve(new Blob(chunks, { type: "audio/webm" }));
    detectSilence();
  });
}

async function convertToWav(blob) {
  const arrayBuffer = await blob.arrayBuffer();
  const audioCtx = new AudioContext();
  const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);
  const wavBuffer = audioBufferToWav(audioBuffer);
  return new Blob([wavBuffer], { type: "audio/wav" });
}

function audioBufferToWav(buffer) {
  const numOfChan = buffer.numberOfChannels;
  const length = buffer.length * numOfChan * 2 + 44;
  const result = new ArrayBuffer(length);
  const view = new DataView(result);
  let offset = 0;
  const writeString = (s) => { for (let i=0;i<s.length;i++) view.setUint8(offset++, s.charCodeAt(i)); };
  const channels = [];
  for (let i = 0; i < numOfChan; i++) channels.push(buffer.getChannelData(i));

  writeString("RIFF");
  view.setUint32(offset, 36 + buffer.length * numOfChan * 2, true); offset += 4;
  writeString("WAVEfmt ");
  view.setUint32(offset, 16, true); offset += 4;
  view.setUint16(offset, 1, true); offset += 2;
  view.setUint16(offset, numOfChan, true); offset += 2;
  view.setUint32(offset, buffer.sampleRate, true); offset += 4;
  view.setUint32(offset, buffer.sampleRate * numOfChan * 2, true); offset += 4;
  view.setUint16(offset, numOfChan * 2, true); offset += 2;
  view.setUint16(offset, 16, true); offset += 2;
  writeString("data");
  view.setUint32(offset, buffer.length * numOfChan * 2, true); offset += 4;

  let pos = offset;
  for (let i = 0; i < buffer.length; i++) {
    for (let ch = 0; ch < numOfChan; ch++) {
      let sample = Math.max(-1, Math.min(1, channels[ch][i]));
      view.setInt16(pos, sample < 0 ? sample * 0x8000 : sample * 0x7FFF, true);
      pos += 2;
    }
  }
  return result;
}

async function transcribe(audioBlob) {
  const file = new File([audioBlob], "recording.wav", { type: "audio/wav" });
  const formData = new FormData();
  formData.append("file", file);
  formData.append("model_id", "scribe_v1");
  formData.append("language", "en"); // force English

  const res = await fetch("https://api.elevenlabs.io/v1/speech-to-text", {
    method: "POST",
    headers: { "xi-api-key": ELEVENLABS_API_KEY },
    body: formData
  });

  if (!res.ok) {
    console.error("🛑 STT failed:", await res.text());
    status.innerText = "❌ Transcription failed.";
    return null;
  }

  const data = await res.json();
  console.log("🗣️ Detected language:", data.language);
  return data.text || "";
}

async function getReplyFromCohere(input) {
  try {
    const response = await fetch("https://api.cohere.com/v1/chat", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${COHERE_API_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: "command-r-plus-08-2024",
        message: input,
        chat_history: [
          {
            role: "SYSTEM",
            message: `You are Bisi Silva AI — warm, reflective, culturally rooted. 
                      Respond naturally, in concise sentences.`
          }
        ],
        temperature: 0.7,
        max_tokens: 150
      })
    });

    if (!response.ok) {
      console.error("🚨 Cohere error:", await response.text());
      return { reply: "I’m here, but I need a moment.", language: "English" };
    }

    const data = await response.json();
    const reply = data?.message?.content?.[0]?.text?.trim() || data?.text?.trim() || "I’m here, but I need a moment.";
    console.log("🧠 Bisi's reply:", reply);
    return { reply, language: "English" };
  } catch (err) {
    console.error("🚨 getReplyFromCohere failed:", err);
    return { reply: "Sorry, I couldn’t process that.", language: "English" };
  }
}

async function textToSpeech(text) {
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${ELEVENLABS_VOICE_ID}`, {
    method: "POST",
    headers: {
      "xi-api-key": ELEVENLABS_API_KEY,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      text,
      model_id: "eleven_multilingual_v2",
      voice_settings: { stability: 0.3, similarity_boost: 0.7 }
    })
  });

  if (!res.ok) {
    console.error("🛑 TTS failed:", await res.text());
    status.innerText = "❌ TTS failed.";
    return null;
  }

  return await res.blob();
}

function playAudioAwaitable(blob) {
  return new Promise(resolve => {
    const audio = new Audio(URL.createObjectURL(blob));
    audio.onended = resolve;
    audio.onerror = resolve;
    audio.play();
  });
}
