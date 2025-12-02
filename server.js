// server.js
import express from "express";
import fetch from "node-fetch";
import cors from "cors";
import path from "path";
import { fileURLToPath } from "url";

// ==========================
// REAL KEYS (YOU SAID LEAVE THEM OPEN)
// ==========================
const SPOTIFY_CLIENT_ID = process.env.SPOTIFY_CLIENT_ID || "";
const SPOTIFY_CLIENT_SECRET = process.env.SPOTIFY_CLIENT_SECRET || "";
const YOUTUBE_API_KEY = process.env.YOUTUBE_API_KEY || "";
const LASTFM_API_KEY = process.env.LASTFM_API_KEY || "";
const SOUNDCHARTS_APP_ID = process.env.SOUNDCHARTS_APP_ID || "";
const SOUNDCHARTS_API_KEY = process.env.SOUNDCHARTS_API_KEY || "";
const OPENAI_API_KEY =
  process.env.OPENAI_API_KEY || "";
const ELEVENLABS_API_KEY = process.env.ELEVENLABS_API_KEY || "";
const ELEVENLABS_VOICE_ID = process.env.ELEVENLABS_VOICE_ID || "";
const COHERE_API_KEY = process.env.COHERE_API_KEY || "";
const GENIUS_TOKEN = process.env.GENIUS_TOKEN || "";
const PORT = 8888;

// ======================================
// EXPRESS APP
// ======================================
const app = express();
app.use(cors());
app.use(express.json());

// Fix __dirname for ES modules
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Serve static files (frontend)
app.use(express.static(path.join(__dirname, "public")));

// --------------------------------------
// SPOTIFY TOKEN ROUTE
// --------------------------------------
app.get("/spotify/token", async (req, res) => {
  const token = Buffer.from(`${SPOTIFY_CLIENT_ID}:${SPOTIFY_CLIENT_SECRET}`).toString("base64");

  const response = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: {
      Authorization: `Basic ${token}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
  });

  const data = await response.json();
  res.json(data);
});

// --------------------------------------
// OPENAI TEXT API
// --------------------------------------
app.post("/openai", async (req, res) => {
  try {
    const { prompt } = req.body;

    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${OPENAI_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "gpt-4o",
        messages: [{ role: "user", content: prompt }],
      }),
    });

    const json = await response.json();
    res.json(json);
  } catch (err) {
    res.status(500).json({ error: "OpenAI error", details: err });
  }
});

// --------------------------------------
// ELEVENLABS TEXT → AUDIO
// --------------------------------------
app.post("/elevenlabs", async (req, res) => {
  try {
    const { text } = req.body;

    const audio = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${ELEVENLABS_VOICE_ID}`,
      {
        method: "POST",
        headers: {
          "xi-api-key": ELEVENLABS_API_KEY,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ text }),
      }
    );

    const buffer = await audio.arrayBuffer();
    res.setHeader("Content-Type", "audio/mpeg");
    res.send(Buffer.from(buffer));
  } catch (err) {
    res.status(500).json({ error: "ElevenLabs error", details: err });
  }
});

// --------------------------------------
// LAST.FM LOOKUP
// --------------------------------------
app.get("/lastfm", async (req, res) => {
  const artist = req.query.artist;

  const url = `http://ws.audioscrobbler.com/2.0/?method=artist.getinfo&artist=${artist}&api_key=${LASTFM_API_KEY}&format=json`;

  const response = await fetch(url);
  const data = await response.json();
  res.json(data);
});

// --------------------------------------
// GENIUS LYRICS SEARCH
// --------------------------------------
app.get("/lyrics", async (req, res) => {
  const q = req.query.q;

  const response = await fetch(`https://api.genius.com/search?q=${q}`, {
    headers: { Authorization: `Bearer ${GENIUS_TOKEN}` },
  });

  const data = await response.json();
  res.json(data);
});

// --------------------------------------
// START LOCAL SERVER
// --------------------------------------
app.listen(PORT, () => {
  console.log(`🔥 Server running at http://127.0.0.1:${PORT}`);
});
