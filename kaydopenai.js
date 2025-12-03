const ELEVENLABS_API_KEY = process.env.ELEVENLABS_API_KEY || "";
const ELEVENLABS_VOICE_ID = process.env.ELEVENLABS_VOICE_ID || "";
const OPENAI_API_KEY = process.env.OPENAI_API_KEY || "";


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
      const audioBlob = await recordAudio(5);

      console.log("🎧 Recorded audioBlob:", audioBlob);

      const userText = await transcribe(audioBlob);
      if (!userText || !keepListening) continue;

      status.innerText = `You said: "${userText}"`;

      const { reply, language } = await getReplyFromOpenAI(userText);
      if (!keepListening) continue;

      status.innerText = `Bisi says (${language}): "${reply}"`;

      const voiceBlob = await textToSpeech(reply);
      if (voiceBlob && keepListening) await playAudioAwaitable(voiceBlob);

    } catch (err) {
      console.error("🚨 Unexpected error:", err);
      status.innerText = "❌ Something went wrong.";
      break;
    }
  }
});

// Record audio from microphone
async function recordAudio(seconds = 5) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const recorder = new MediaRecorder(stream);
  const chunks = [];

  return new Promise((resolve) => {
    recorder.ondataavailable = (e) => chunks.push(e.data);
    recorder.onstop = () => {
      const blob = new Blob(chunks, { type: "audio/webm" });
      resolve(blob);
    };
    recorder.start();
    setTimeout(() => recorder.stop(), seconds * 1000);
  });
}

// Transcribe audio using ElevenLabs Speech-to-Text
async function transcribe(audioBlob) {
  const file = new File([audioBlob], "recording.wav", { type: "audio/wav" });
  const formData = new FormData();
  formData.append("file", file);
  formData.append("model_id", "scribe_v1");

  const response = await fetch("https://api.elevenlabs.io/v1/speech-to-text", {
    method: "POST",
    headers: {
      "xi-api-key": ELEVENLABS_API_KEY
    },
    body: formData
  });

  if (!response.ok) {
    const errText = await response.text();
    console.error("🛑 Transcription failed:", errText);
    status.innerText = "❌ Transcription failed.";
    return null;
  }

  const data = await response.json();
  console.log("📃 Transcription result:", data);
  return data.text || data.transcript || "";
}

// Generate Bisi Silva's reply using OpenAI
async function getReplyFromOpenAI(userInput) {
  try {
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${OPENAI_API_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        messages: [
          {
            role: "system",
            content: `You are Bisi Silva, a Nigerian curator and artist reimagined as a multilingual AI. 
            Detect the user's language automatically and reply in the same language. 
            Keep responses under 60 words. You are warm, insightful, and culturally aware.`
          },
          { role: "user", content: userInput }
        ],
        max_tokens: 200,
        temperature: 0.7
      })
    });

    const data = await response.json();
    const reply = data.choices?.[0]?.message?.content?.trim() || "I’m here, but I need a moment to respond.";
    console.log("🧠 Bisi's Reply:", reply);
    return { reply, language: "auto" };

  } catch (error) {
    console.error("🚨 OpenAI error:", error);
    return { reply: "Sorry, I couldn't process that.", language: "Unknown" };
  }
}

// Convert text to speech using ElevenLabs
async function textToSpeech(text) {
  const response = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${ELEVENLABS_VOICE_ID}`, {
    method: "POST",
    headers: {
      "xi-api-key": ELEVENLABS_API_KEY,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      text,
      model_id: "eleven_multilingual_v2",
      voice_settings: {
        stability: 0.4,
        similarity_boost: 0.8
      }
    })
  });

  if (!response.ok) {
    const err = await response.text();
    console.error("🛑 TTS failed:", err);
    status.innerText = "❌ TTS failed.";
    return null;
  }

  return await response.blob();
}

// Play audio
function playAudio(blob) {
  const audio = new Audio(URL.createObjectURL(blob));
  audio.play();
}

// Awaitable version for continuous flow
function playAudioAwaitable(blob) {
  return new Promise((resolve) => {
    const audio = new Audio(URL.createObjectURL(blob));
    audio.onended = () => resolve();
    audio.onerror = () => resolve();
    audio.play();
  });
}
