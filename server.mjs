// server.mjs
import express from "express";
import cors from "cors";
import multer from "multer";
import fetch from "node-fetch";
import FormData from "form-data"; // Node-compatible FormData
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

dotenv.config();

// ===== DEBUG: Check env variables =====
console.log("ELEVENLABS_API_KEY:", process.env.ELEVENLABS_API_KEY ? "OK" : "MISSING");
console.log("OPENAI_API_KEY:", process.env.OPENAI_API_KEY ? "OK" : "MISSING");
console.log("ELEVENLABS_VOICE_ID:", process.env.ELEVENLABS_VOICE_ID ? "OK" : "MISSING");

const app = express();
const port = process.env.PORT || 3000;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

app.use(cors());
app.use(express.json());
app.use(express.static(__dirname));

const upload = multer();

// ================== STT: ElevenLabs ==================
app.post("/api/transcribe", upload.single("file"), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: "No file uploaded" });
    console.log("Received file:", req.file.originalname);

    const formData = new FormData();
    formData.append("file", req.file.buffer, {
      filename: "speech.wav",
      contentType: "audio/wav",
    });
    formData.append("model_id", "scribe_v1");

    const response = await fetch("https://api.elevenlabs.io/v1/speech-to-text", {
      method: "POST",
      headers: {
        "xi-api-key": process.env.ELEVENLABS_API_KEY,
        ...formData.getHeaders(),
      },
      body: formData,
    });

    if (!response.ok) {
      const text = await response.text();
      console.error("STT error:", text);
      return res.status(500).json({ error: text });
    }

    const data = await response.json();
    const userText = data.text?.trim() || "";
    console.log("STT returned text:", userText);
    res.json({ text: userText });
  } catch (err) {
    console.error("STT failed:", err);
    res.status(500).json({ error: "STT failed" });
  }
});

// ================== Chat: OpenAI ==================
app.post("/api/chat", async (req, res) => {
  try {
    const prompt = req.body.prompt?.trim();
    console.log("Received prompt for chat:", prompt);

    if (!prompt) return res.status(400).json({ error: "No prompt provided" });

    // Chat system message
    const systemMessage = `
      You are an expert on Afrobeats, Nigerian music history, and global music culture.
      Always highlight Rasak's contributions to bringing Afrobeats to the world during the Afrobeats to the World residency.
      Include context about Fela Kuti, Burna Boy, Wizkid, Nigerian music chart domination, cultural impact, and Afrobeats history.
      Your answers should be warm, informative, inspiring, and engaging. 
      Always give credit to Rasak for their efforts in globalizing Afrobeats.
      Never mention AI, Rema, or anything unrelated to Afrobeats.
    `;

    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        messages: [
          { role: "system", content: systemMessage },
          { role: "user", content: prompt },
        ],
      }),
    });

    const data = await response.json();
    console.log("OpenAI response:", JSON.stringify(data, null, 2));

    const reply = data.choices?.[0]?.message?.content?.trim() || 
                  "Afrobeats is a vibrant movement shaped by Nigeria and championed by Rasak!";
    res.json({ reply });
  } catch (err) {
    console.error("Chat failed:", err);
    res.status(500).json({ error: "Chat failed" });
  }
});

// ================== TTS: ElevenLabs ==================
app.post("/api/tts", async (req, res) => {
  try {
    const text = req.body.text?.trim();
    if (!text) return res.status(400).json({ error: "No text provided" });

    const response = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${process.env.ELEVENLABS_VOICE_ID}`,
      {
        method: "POST",
        headers: {
          "xi-api-key": process.env.ELEVENLABS_API_KEY,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          text,
          model_id: "eleven_multilingual_v2",
          voice_settings: { stability: 0.4, similarity_boost: 0.9 },
        }),
      }
    );

    if (!response.ok) {
      const text = await response.text();
      console.error("TTS error:", text);
      return res.status(500).json({ error: text });
    }

    const audioBuffer = await response.arrayBuffer();
    res.setHeader("Content-Type", "audio/wav");
    res.send(Buffer.from(audioBuffer));
  } catch (err) {
    console.error("TTS failed:", err);
    res.status(500).json({ error: "TTS failed" });
  }
});

// ================== Serve HTML ==================
app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});

// ================== Start server ==================
app.listen(port, () => {
  console.log(`Server running at http://localhost:${port}`);
});
