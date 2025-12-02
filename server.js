// server.js (CommonJS - Clean Version for Vercel)
const express = require('express');
const fetch = require('node-fetch');
const { Headers, Request, Response, FormData: FetchFormData } = fetch;
const dotenv = require('dotenv');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const OpenAI = require('openai');
const Cohere = require('cohere-ai');
const FormData = require('form-data');

dotenv.config();

// Polyfill fetch for Node.js
if (!global.fetch) {
  global.fetch = fetch;
  global.Headers = Headers;
  global.Request = Request;
  global.Response = Response;
  global.FormData = FetchFormData;
}

const app = express();
app.use(cors());
app.use(express.json());
const PORT = process.env.PORT || 8888;

// -------------------- API KEYS --------------------
const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
const cohere = new Cohere.CohereClient({ token: process.env.COHERE_API_KEY });

const SOUNDCHARTS_BASE_URL = process.env.SOUNDCHARTS_BASE_URL;
const SOUNDCHARTS_APP_ID = process.env.SOUNDCHARTS_APP_ID || "";
const SOUNDCHARTS_API_KEY = process.env.SOUNDCHARTS_API_KEY || "";
const ELEVENLABS_API_KEY = process.env.ELEVENLABS_API_KEY || "";
const ELEVENLABS_VOICE_ID = process.env.ELEVENLABS_VOICE_ID || "";

const upload = multer({ limits: { fileSize: 5 * 1024 * 1024 } });

// -------------------- Spotify Token --------------------
let spotifyToken = null;
let tokenExpiresAt = 0;

async function getSpotifyToken() {
  const now = Date.now();
  if (spotifyToken && now < tokenExpiresAt - 60000) return spotifyToken;

  const resp = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: {
      Authorization:
        'Basic ' +
        Buffer.from(
          `${process.env.SPOTIFY_CLIENT_ID}:${process.env.SPOTIFY_CLIENT_SECRET}`
        ).toString('base64'),
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
  });

  if (!resp.ok) throw new Error('Failed to get Spotify token');

  const data = await resp.json();
  spotifyToken = data.access_token;
  tokenExpiresAt = Date.now() + data.expires_in * 1000;
  return spotifyToken;
}

// -------------------- Helpers --------------------
const NUMERIC_TO_ALPHA2 = {
  '076': 'BR',
  '466': 'ML',
  '148': 'TD',
  '566': 'NG',
  '840': 'US',
  '826': 'GB',
  '124': 'CA',
  '710': 'ZA',
  '250': 'FR',
  '404': 'KE',
};

const getChartSlugs = (countryCode) => {
  const slugMap = {
    NG: 'nigeria',
    US: 'united-states',
    GB: 'united-kingdom',
    CA: 'canada',
    ZA: 'south-africa',
    FR: 'france',
    KE: 'kenya',
    BR: 'brazil',
  };
  const slug = slugMap[countryCode];
  if (!slug) return [{ slug: 'global-top-200', name: 'Spotify Global Top 200', platform: 'spotify' }];
  return [
    { slug: `apple-music-top-100-${slug}`, name: `Apple Music Top 100 (${countryCode})`, platform: 'apple-music' },
    { slug: `spotify-daily-top-200-${slug}`, name: `Spotify Daily Top 200 (${countryCode})`, platform: 'spotify' },
    { slug: 'global-top-200', name: 'Spotify Global Top 200', platform: 'spotify' },
  ];
};

async function processAndMergeSoundchartsData(soundchartsJson, getTokenFn) {
  const chartEntries = soundchartsJson.items || [];
  const spotifyIds = chartEntries.map((e) => e.platform_ids?.spotify).filter(Boolean);

  if (!spotifyIds.length) return [];

  const rankMap = {};
  chartEntries.forEach((entry) => {
    if (entry.platform_ids?.spotify) {
      rankMap[entry.platform_ids.spotify] = {
        rank: entry.rank,
        oldPosition: entry.oldPosition || 'N/A',
        peak: entry.peakPosition || 'N/A',
      };
    }
  });

  const token = await getTokenFn();
  const spotifyResp = await fetch(
    `https://api.spotify.com/v1/tracks?ids=${spotifyIds.join(',')}`,
    { headers: { Authorization: `Bearer ${token}` } }
  );

  const spotifyJson = await spotifyResp.json();

  return spotifyJson.tracks
    .filter(Boolean)
    .map((track) => {
      const rankData = rankMap[track.id];
      return {
        rank: rankData.rank,
        oldPosition: rankData.oldPosition,
        peak: rankData.peak,
        name: track.name,
        artist: track.artists[0]?.name,
        preview_url: track.preview_url,
        image: track.album?.images[0]?.url,
        popularity: track.popularity,
      };
    });
}

// -------------------- Endpoints --------------------
app.use(express.static(path.join(__dirname, 'public')));

app.get('/api/spotify/country', async (req, res) => {
  let countryCode = (req.query.countryCode || 'NG').toUpperCase();
  if (countryCode.length > 2) countryCode = NUMERIC_TO_ALPHA2[countryCode] || countryCode;

  const charts = getChartSlugs(countryCode);
  let finalChart = null;
  let finalData = null;

  for (const chart of charts) {
    try {
      const resp = await fetch(`${SOUNDCHARTS_BASE_URL}/chart/song/ranking/latest?slug=${chart.slug}&platform=${chart.platform}&limit=50`, {
        headers: {
          'x-app-id': SOUNDCHARTS_APP_ID,
          'x-api-key': SOUNDCHARTS_API_KEY,
        },
      });
      if (resp.ok) {
        finalData = await resp.json();
        finalChart = chart.name;
        break;
      }
    } catch (err) {}
  }

  if (!finalData) return res.json({ chartName: 'No data', tracks: [] });

  const tracks = await processAndMergeSoundchartsData(finalData, getSpotifyToken);
  res.json({ chartName: finalChart, tracks });
});

app.post('/api/ai/voice/text', async (req, res) => {
  const { text } = req.body;
  if (!text) return res.status(400).json({ error: 'Text required' });

  try {
    const response = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${ELEVENLABS_VOICE_ID}/stream`, {
      method: 'POST',
      headers: { 'xi-api-key': ELEVENLABS_API_KEY, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
      body: JSON.stringify({ text, model_id: 'eleven_monolingual_v1', voice_settings: { stability: 0.5, similarity_boost: 0.75 } }),
    });

    if (!response.ok) throw new Error('TTS failed');
    res.setHeader('Content-Type', 'audio/mpeg');
    response.body.pipe(res);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/ai/voice', upload.single('audio'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No audio uploaded' });

  const tempDir = path.join(__dirname, 'temp');
  if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir);

  const filePath = path.join(tempDir, `query-${Date.now()}.mp3`);
  fs.writeFileSync(filePath, req.file.buffer);

  try {
    const userQuery = "I want to search for Burna Boy's new video."; // MOCK

    const systemMessage = `You are the AfroMetrics AI assistant. Use 'search_for_media_by_artist' tool for music/video queries.`;

    const cohereResp = await cohere.chat.completions.create({
      model: 'command-r-plus',
      tools: [{
        name: 'search_for_media_by_artist',
        description: 'Search music/video/news for an Afrobeats artist',
        parameters: { type: 'object', properties: { artist_name: { type: 'string' } }, required: ['artist_name'] },
      }],
      messages: [{ role: 'system', content: systemMessage }, { role: 'user', content: userQuery }],
    });

    const choice = cohereResp.choices[0];

    if (choice.tool_calls?.length > 0) {
      const funcCall = choice.tool_calls[0].function;
      return res.json({ command: 'VIDEO_SEARCH', value: funcCall.arguments.artist_name });
    }

    const aiText = choice.message.content;
    const elevenResp = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${ELEVENLABS_VOICE_ID}/stream`, {
      method: 'POST',
      headers: { 'xi-api-key': ELEVENLABS_API_KEY, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
      body: JSON.stringify({ text: aiText, model_id: 'eleven_monolingual_v1', voice_settings: { stability: 0.5, similarity_boost: 0.75 } }),
    });

    res.setHeader('Content-Type', 'audio/mpeg');
    elevenResp.body.pipe(res);
  } catch (err) {
    res.status(500).json({ error: err.message });
  } finally {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  }
});

// Root
app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'public/index.html')));

// Start
app.listen(PORT, () => console.log(`Server running on http://127.0.0.1:${PORT}`));
