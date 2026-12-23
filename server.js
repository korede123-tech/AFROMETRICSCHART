import "dotenv/config";
import express from "express";
import cors from "cors";
import multer from "multer";
import fetch from "node-fetch";
import FormData from "form-data";
import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const app = express();
const port = Number(process.env.PORT) || 8888;
const upload = multer({ limits: { fileSize: 10 * 1024 * 1024 } });

app.use(cors());
app.use(express.json({ limit: "2mb" }));

const required = (name) => process.env[name]?.trim() || "";
const missing = (names) => names.filter((name) => !required(name));
const scraperUrl = (name, fallback) => (required(name) || fallback).replace(/\/$/, "");

async function loadCountries() {
  const file = await fs.readFile(path.join(__dirname, "public", "countries.json"), "utf8");
  return JSON.parse(file);
}

let countryMapPromise;
let countryStorefrontPromise;
function countryMap() {
  countryMapPromise ??= loadCountries().then((countries) => {
    const map = {};
    for (const country of countries) {
      for (const key of [country["alpha-2"], country["alpha-3"], country["country-code"], country.alpha2, country.alpha3, country.numeric]) {
        if (key && country.name) map[String(key).toUpperCase()] = country.name;
      }
    }
    map.COD = "Democratic Republic of the Congo";
    map.COG = "Congo";
    return map;
  });
  return countryMapPromise;
}

function countryStorefront(code) {
  countryStorefrontPromise ??= loadCountries().then((countries) => {
    const map = {};
    for (const country of countries) {
      const storefront = country["alpha-2"]?.toLowerCase();
      if (!storefront) continue;
      for (const key of [country["alpha-2"], country["alpha-3"], country["country-code"]]) {
        if (key) map[String(key).toUpperCase()] = storefront;
      }
    }
    return map;
  });
  return countryStorefrontPromise.then((map) => map[code] || code.toLowerCase());
}

async function spotifyToken() {
  const absent = missing(["SPOTIFY_CLIENT_ID", "SPOTIFY_CLIENT_SECRET"]);
  if (absent.length) throw new Error(`Missing environment variables: ${absent.join(", ")}`);
  const credentials = Buffer.from(`${required("SPOTIFY_CLIENT_ID")}:${required("SPOTIFY_CLIENT_SECRET")}`).toString("base64");
  const response = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: { Authorization: `Basic ${credentials}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: "grant_type=client_credentials",
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error_description || "Spotify authorization failed");
  return data.access_token;
}

async function spotifySearch(query) {
  const token = await spotifyToken();
  const response = await fetch(`https://api.spotify.com/v1/search?q=${encodeURIComponent(query)}&type=artist,track&limit=5`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error?.message || "Spotify search failed");
  return { artist: data.artists?.items?.[0] || null, topTracks: data.tracks?.items || [] };
}

async function spotifyPreview(title, artist, token) {
  let track = null;
  try {
    if (token) {
      const response = await fetch(`https://api.spotify.com/v1/search?q=${encodeURIComponent(`${title} artist:${artist}`)}&type=track&limit=1`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (response.ok) {
        const data = await response.json();
        track = data.tracks?.items?.[0] || null;
      }
    }
    if (track?.preview_url) {
      return {
        preview_url: track.preview_url,
        spotify_url: track.external_urls?.spotify || null,
        image: track.album?.images?.[0]?.url || null,
        album_name: track.album?.name || null,
      };
    }

    // Spotify often returns no preview URL. Deezer provides a public 30-second
    // preview for many of the same tracks and does not require another secret.
    try {
      const deezer = await fetch(`https://api.deezer.com/search?q=${encodeURIComponent(`${title} ${artist}`)}&limit=1`);
      const deezerData = await deezer.json();
      if (deezerData.data?.[0]?.preview) {
        return {
          preview_url: deezerData.data[0].preview,
          spotify_url: track?.external_urls?.spotify || null,
          image: track?.album?.images?.[0]?.url || deezerData.data[0].album?.cover_medium || null,
          album_name: track?.album?.name || deezerData.data[0].album?.title || null,
        };
      }
    } catch {
      // A missing preview must not prevent the chart from loading.
    }
    return {
      preview_url: null,
      spotify_url: track?.external_urls?.spotify || null,
      image: track?.album?.images?.[0]?.url || null,
      album_name: track?.album?.name || null,
    };
  } catch {
    return { preview_url: null, spotify_url: null };
  }
}

let fallbackTracksPromise;
function fallbackTracks(countryCode) {
  fallbackTracksPromise ??= fs.readFile(path.join(__dirname, "tracks.json"), "utf8").then(JSON.parse);
  const fallbackCountry = { "566": "NG", NGA: "NG", NG: "NG" }[countryCode] || countryCode;
  return fallbackTracksPromise.then((charts) => (charts[fallbackCountry] || []).map((track, index) => ({
    rank: index + 1,
    oldPosition: index + 1,
    peak: index + 1,
    title: track.name,
    artistName: track.artist,
    image: null,
    preview_url: track.preview_url?.startsWith("/") ? track.preview_url : null,
    spotify_url: `https://open.spotify.com/search/${encodeURIComponent(`${track.name} ${track.artist}`)}`,
    popularity: 0,
  })));
}

function normalizeScrapedTrack(track, index) {
  const artist = typeof track.artist === "string"
    ? track.artist
    : track.artist?.name || track.artists?.[0]?.name || track.artist_name || "Unknown";
  const title = track.title || track.name || track.track_name || "Unknown track";
  const spotifyUrl = track.spotify_url || track.link || track.external_urls?.spotify || track.external_url || null;
  return {
    rank: Number(track.rank || track.position || track.current_rank || index + 1),
    oldPosition: Number(track.previous_rank || track.previous_position || track.rank || index + 1),
    peak: Number(track.peak || track.rank || index + 1),
    title,
    artistName: artist,
    image: track.image || track.image_url || track.album?.images?.[0]?.url || null,
    preview_url: track.preview_url || track.preview || track.previewUrl || null,
    spotify_url: spotifyUrl || `https://open.spotify.com/search/${encodeURIComponent(`${title} ${artist}`)}`,
    popularity: Number(track.playcount || track.streams || track.popularity || 0),
  };
}

function scrapedItems(payload) {
  if (Array.isArray(payload)) return payload;
  return payload?.tracks || payload?.data || payload?.items || payload?.results || payload?.chart || [];
}

function decodeHtml(value) {
  return value.replace(/&#39;|&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&nbsp;/g, " ").replace(/<[^>]+>/g, "").trim();
}

function scrapeKworbRows(html) {
  const rows = [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)].map((match) => match[1]);
  const tracks = [];
  for (const row of rows) {
    const cells = [...row.matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((match) => decodeHtml(match[1]));
    const rank = Number.parseInt(cells[0], 10);
    if (!Number.isFinite(rank)) continue;
    const links = [...row.matchAll(/<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)]
      .map((match) => ({ href: match[1], text: decodeHtml(match[2]) }));
    const artistLink = links.find((link) => /artist/i.test(link.href));
    const trackLink = links.find((link) => /track/i.test(link.href));
    const fallbackText = cells.find((cell) => cell.includes(" - ")) || "Unknown - Unknown";
    const [fallbackArtist, ...fallbackTitle] = fallbackText.split(" - ");
    const streams = cells.map((cell) => Number(cell.replace(/,/g, ""))).find((value) => value > 100000) || 0;
    tracks.push({
      rank,
      title: trackLink?.text || fallbackTitle.join(" - ") || "Unknown track",
      artist: artistLink?.text || fallbackArtist || "Unknown",
      streams,
      spotify_url: trackLink?.href?.startsWith("http") ? trackLink.href : null,
    });
  }
  return tracks;
}

function parseSpotifyCsv(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (char === '"' && text[i + 1] === '"' && quoted) { cell += '"'; i += 1; continue; }
    if (char === '"') { quoted = !quoted; continue; }
    if (char === "," && !quoted) { row.push(cell); cell = ""; continue; }
    if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && text[i + 1] === "\n") i += 1;
      row.push(cell); cell = "";
      if (row.some(Boolean)) rows.push(row);
      row = [];
      continue;
    }
    cell += char;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  if (rows.length < 2) return [];
  const headers = rows[0].map((header) => header.trim().toLowerCase());
  const value = (values, names) => {
    const index = names.map((name) => headers.indexOf(name)).find((item) => item >= 0);
    return index === undefined ? "" : values[index];
  };
  return rows.slice(1).map((values, index) => {
    const title = value(values, ["track name", "track_name", "name"]);
    const artist = value(values, ["artist names", "artist_name", "artist"]);
    const uri = value(values, ["uri", "track url", "track_url"]);
    return {
      rank: Number(value(values, ["rank", "current rank"])) || index + 1,
      title,
      artist,
      streams: Number(value(values, ["streams", "stream count"])) || 0,
      spotify_url: uri.startsWith("spotify:") ? `https://open.spotify.com/track/${uri.split(":").pop()}` : uri,
    };
  }).filter((track) => track.title);
}

async function fetchKworbChartDirect(country = "global", period = "daily") {
  const code = country.toUpperCase();
  const storefront = country === "global" ? "global" : code.length === 2 ? code.toLowerCase() : await countryStorefront(code);
  const slug = storefront.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
  const response = await fetch(`https://kworb.net/spotify/country/${slug}_${period}.html`, {
    headers: { "User-Agent": "AfroMetrics/1.0 chart reader" },
  });
  const html = await response.text();
  if (!response.ok) throw new Error(`Kworb returned ${response.status}`);
  const tracks = scrapeKworbRows(html).map(normalizeScrapedTrack);
  if (!tracks.length) throw new Error("Kworb returned no chart rows");
  let token = null;
  try { token = await spotifyToken(); } catch { /* Deezer fallback still works */ }
  return Promise.all(tracks.slice(0, 50).map(async (track) => ({
    ...track,
    ...(track.preview_url ? {} : await spotifyPreview(track.title, track.artistName, token)),
  }))).then((enriched) => [...enriched, ...tracks.slice(50)]);
}

function aggregateChartItems(tracks, category) {
  const groups = new Map();
  for (const track of tracks) {
    const key = category === "artists"
      ? track.artistName
      : category === "albums"
        ? track.album_name || `${track.title} — ${track.artistName}`
        : track.title;
    const existing = groups.get(key) || { ...track, title: key, popularity: 0 };
    existing.popularity += Number(track.popularity) || 0;
    if (!existing.image && track.image) existing.image = track.image;
    if (!existing.spotify_url && track.spotify_url) existing.spotify_url = track.spotify_url;
    groups.set(key, existing);
  }
  return [...groups.values()].map((item, index) => ({
    ...item,
    rank: index + 1,
    oldPosition: index + 1,
    peak: index + 1,
  }));
}

app.get("/api/charts/catalog", async (req, res) => {
  const category = ["songs", "artists", "albums"].includes(req.query.category) ? req.query.category : "songs";
  const period = req.query.period === "weekly" ? "weekly" : "daily";
  const country = String(req.query.country || "global").trim().toLowerCase();
  try {
    let tracks;
    let source = "kworb";
    try {
      tracks = await fetchKworbChartDirect(country, period);
    } catch (kworbError) {
      try {
        tracks = await fetchScraperChart(scraperUrl("SPOTIFY_SCRAPER_API_URL", "http://localhost:8001"), "/charts/country", { country });
        source = "spotify-scraper";
      } catch (scraperError) {
        tracks = await fetchSpotifyChartDirect(country);
        source = "spotify-direct";
        console.warn(`Kworb and local Spotify scraper unavailable: ${kworbError.message}; ${scraperError.message}`);
      }
    }
    const items = category === "songs" ? tracks : aggregateChartItems(tracks, category);
    const label = `${period[0].toUpperCase()}${period.slice(1)} Top ${category[0].toUpperCase()}${category.slice(1)} — ${country === "global" ? "Global" : country.toUpperCase()}`;
    res.json({ source, chartName: label, tracks: items.slice(0, 50) });
  } catch (error) {
    res.status(503).json({ error: `Chart unavailable: ${error.message}`, tracks: [] });
  }
});

async function fetchScraperChart(baseUrl, endpoint, params = {}) {
  const query = new URLSearchParams(params).toString();
  const response = await fetch(`${baseUrl}${endpoint}${query ? `?${query}` : ""}`);
  const payload = await response.json();
  if (!response.ok) throw new Error(payload?.detail || payload?.error || `Scraper returned ${response.status}`);
  const tracks = scrapedItems(payload).map(normalizeScrapedTrack);
  if (!tracks.length) throw new Error("Scraper returned no tracks");
  let token = null;
  try { token = await spotifyToken(); } catch { /* preview enrichment can use Deezer without Spotify */ }
  return Promise.all(tracks.slice(0, 50).map(async (track) => {
    if (track.preview_url) return track;
    return { ...track, ...(await spotifyPreview(track.title, track.artistName, token)) };
  })).then((enriched) => [...enriched, ...tracks.slice(50)]);
}

async function fetchAppleChartDirect(country = "global") {
  const storefront = country === "global" ? "us" : await countryStorefront(country.toUpperCase());
  const response = await fetch(`https://rss.applemarketingtools.com/api/v2/${storefront}/music/most-played/100/songs.json`);
  const payload = await response.json();
  if (!response.ok || !payload.feed?.results?.length) throw new Error(`Apple chart returned ${response.status}`);
  const tracks = payload.feed.results.map((track, index) => normalizeScrapedTrack({
    rank: index + 1,
    title: track.name,
    artist: track.artistName,
    image_url: track.artworkUrl100,
    link: track.url,
  }, index));
  let token = null;
  try { token = await spotifyToken(); } catch { /* Deezer fallback still works */ }
  return Promise.all(tracks.slice(0, 50).map(async (track) => ({
    ...track,
    ...(track.preview_url ? {} : await spotifyPreview(track.title, track.artistName, token)),
  }))).then((enriched) => [...enriched, ...tracks.slice(50)]);
}

async function fetchSpotifyChartDirect(country = "global") {
  const region = country === "global" ? "global" : country.toLowerCase();
  const urls = [
    `https://charts.spotify.com/api/charts/regional/${region}/weekly/latest`,
    `https://charts.spotify.com/api/charts/regional/${region}/daily/latest`,
  ];
  for (const url of urls) {
    try {
      const response = await fetch(url, { headers: { Accept: "text/csv,application/json" } });
      const text = await response.text();
      if (!response.ok) continue;
      try {
        const payload = JSON.parse(text);
        const items = payload?.entries || payload?.tracks || payload?.data || payload;
        if (Array.isArray(items) && items.length) return items.map(normalizeScrapedTrack);
      } catch { /* try the next chart format */ }
      const csvTracks = parseSpotifyCsv(text);
      if (csvTracks.length) return csvTracks.map(normalizeScrapedTrack);
    } catch { /* try the next chart URL */ }
  }
  throw new Error("Spotify chart feed unavailable");
}

app.get("/api/charts/spotify", async (req, res) => {
  const country = String(req.query.country || "global").trim().toLowerCase();
  const baseUrl = scraperUrl("SPOTIFY_SCRAPER_API_URL", "http://localhost:8001");
  try {
    const endpoint = country === "global" ? "/charts/top-tracks" : "/charts/country";
    const tracks = await fetchScraperChart(baseUrl, endpoint, country === "global" ? {} : { country });
    res.json({ source: "spotify-scraper", chartName: `Spotify ${country} chart`, tracks });
  } catch (error) {
    console.warn("Spotify scraper unavailable:", error.message);
    try {
      const tracks = await fetchKworbChartDirect(country);
      res.json({ source: "kworb", chartName: `Spotify ${country} chart`, tracks });
    } catch (directError) {
      try {
        const tracks = await fetchSpotifyChartDirect(country);
        res.json({ source: "spotify-direct", chartName: `Spotify ${country} chart`, tracks });
      } catch (spotifyError) {
        res.status(503).json({ source: "spotify-scraper", error: `${directError.message}; ${spotifyError.message}.`, tracks: [] });
      }
    }
  }
});

app.get("/api/charts/apple", async (req, res) => {
  const country = String(req.query.country || "global").trim().toLowerCase();
  const baseUrl = scraperUrl("APPLE_CHARTS_API_URL", "http://localhost:8000");
  try {
    const tracks = await fetchScraperChart(baseUrl, "/charts/daily-top-100", { country });
    res.json({ source: "apple-charts-scraper", chartName: `Apple Daily Top 100 — ${country}`, tracks });
  } catch (error) {
    console.warn("Apple chart scraper unavailable:", error.message);
    try {
      const tracks = await fetchAppleChartDirect(country);
      res.json({ source: "apple-direct", chartName: `Apple Daily Top 100 — ${country}`, tracks });
    } catch (directError) {
      res.status(503).json({ source: "apple-charts-scraper", error: `${directError.message}. Start the local Apple charts API on port 8000.`, tracks: [] });
    }
  }
});

app.get("/api/charts/combined", async (req, res) => {
  const country = String(req.query.country || "global").trim().toLowerCase();
  const [spotify, apple] = await Promise.allSettled([
    fetchScraperChart(scraperUrl("SPOTIFY_SCRAPER_API_URL", "http://localhost:8001"), country === "global" ? "/charts/top-tracks" : "/charts/country", country === "global" ? {} : { country }),
    fetchScraperChart(scraperUrl("APPLE_CHARTS_API_URL", "http://localhost:8000"), "/charts/daily-top-100", { country }),
  ]);
  res.json({
    country,
    spotify: spotify.status === "fulfilled" ? spotify.value : [],
    apple: apple.status === "fulfilled" ? apple.value : [],
    errors: [spotify, apple].filter((item) => item.status === "rejected").map((item) => item.reason.message),
  });
});

app.get("/api/spotify/search", async (req, res) => {
  const query = String(req.query.q || "").trim();
  if (!query) return res.status(400).json({ error: "Search query is required", artist: null, topTracks: [] });
  try { res.json(await spotifySearch(query)); }
  catch (error) { console.error("Spotify search:", error.message); res.status(502).json({ error: error.message, artist: null, topTracks: [] }); }
});

app.get("/api/spotify/country", async (req, res) => {
  const code = String(req.query.countryCode || "").trim().toUpperCase();
  if (!code) return res.status(400).json({ error: "Country code is required", tracks: [] });
  try {
    const country = (await countryMap())[code];
    if (!country) return res.status(400).json({ error: `Unknown country code: ${code}`, tracks: [] });
    const apiKey = required("LASTFM_API_KEY");
    if (!apiKey) {
      return res.json({
        chartName: `AfroMetrics chart for ${country}`,
        tracks: await fallbackTracks(code),
        warning: "LASTFM_API_KEY is not configured; showing local fallback data.",
      });
    }
    let data;
    try {
      const lastfm = await fetch(`https://ws.audioscrobbler.com/2.0/?method=geo.gettoptracks&country=${encodeURIComponent(country)}&api_key=${encodeURIComponent(apiKey)}&format=json&limit=50`);
      data = await lastfm.json();
      if (!lastfm.ok || data.error || !Array.isArray(data.tracks?.track)) throw new Error(data.message || "Last.fm returned no chart data");
    } catch (error) {
      let tracks = [];
      try { tracks = await fetchAppleChartDirect(code); } catch { tracks = await fallbackTracks(code); }
      return res.json({
        chartName: `AfroMetrics chart for ${country}`,
        tracks,
        warning: `Live Last.fm data unavailable: ${error.message}`,
      });
    }
    let token = null;
    try { token = await spotifyToken(); } catch { /* charts still work without previews */ }
    const tracks = await Promise.all(data.tracks.track.slice(0, 50).map(async (track, index) => {
      const image = track.image?.find((item) => item.size === "large")?.["#text"] || track.image?.at(-1)?.["#text"] || null;
      return {
        rank: index + 1, oldPosition: index + 1, peak: index + 1,
        title: track.name, artistName: track.artist?.name || "Unknown", image,
        ...(await spotifyPreview(track.name, track.artist?.name || "", token)),
        popularity: Number(track.listeners) || 0,
      };
    }));
    res.json({ chartName: `Last.fm Top Tracks for ${country}`, tracks });
  } catch (error) {
    console.error("Country chart:", error.message);
    res.status(502).json({ error: "Failed to fetch country chart", tracks: [] });
  }
});

app.post("/api/chat", async (req, res) => {
  const prompt = String(req.body?.prompt || "").trim();
  if (!prompt) return res.status(400).json({ error: "No prompt provided" });
  const apiKey = required("OPENAI_API_KEY");
  if (!apiKey) return res.status(503).json({ error: "OPENAI_API_KEY is not configured" });
  try {
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST", headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: "gpt-4o-mini", messages: [
        { role: "system", content: "You are a warm, informative expert on Afrobeats and African music history." },
        { role: "user", content: prompt },
      ] }),
    });
    const data = await response.json();
    if (!response.ok) return res.status(response.status).json({ error: data.error?.message || "OpenAI request failed" });
    res.json({ reply: data.choices?.[0]?.message?.content?.trim() || "I could not generate a response." });
  } catch (error) { console.error("Chat:", error.message); res.status(502).json({ error: "Chat request failed" });
  }
});

app.post("/api/transcribe", upload.single("file"), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: "No file uploaded" });
  const apiKey = required("ELEVENLABS_API_KEY");
  if (!apiKey) return res.status(503).json({ error: "ELEVENLABS_API_KEY is not configured" });
  try {
    const form = new FormData();
    form.append("file", req.file.buffer, { filename: req.file.originalname || "speech.wav", contentType: req.file.mimetype || "audio/wav" });
    form.append("model_id", "scribe_v1");
    const response = await fetch("https://api.elevenlabs.io/v1/speech-to-text", { method: "POST", headers: { "xi-api-key": apiKey, ...form.getHeaders() }, body: form });
    const data = await response.json();
    if (!response.ok) return res.status(response.status).json({ error: data.detail?.message || "Transcription failed" });
    res.json({ text: data.text?.trim() || "" });
  } catch (error) { console.error("Transcription:", error.message); res.status(502).json({ error: "Transcription failed" }); }
});

app.post("/api/tts", async (req, res) => {
  const text = String(req.body?.text || "").trim();
  if (!text) return res.status(400).json({ error: "No text provided" });
  const absent = missing(["ELEVENLABS_API_KEY", "ELEVENLABS_VOICE_ID"]);
  if (absent.length) return res.status(503).json({ error: `Missing environment variables: ${absent.join(", ")}` });
  try {
    const response = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(required("ELEVENLABS_VOICE_ID"))}`, {
      method: "POST", headers: { "xi-api-key": required("ELEVENLABS_API_KEY"), "Content-Type": "application/json" },
      body: JSON.stringify({ text, model_id: "eleven_multilingual_v2", voice_settings: { stability: 0.4, similarity_boost: 0.9 } }),
    });
    if (!response.ok) return res.status(response.status).json({ error: await response.text() });
    res.type("audio/mpeg").send(Buffer.from(await response.arrayBuffer()));
  } catch (error) { console.error("TTS:", error.message); res.status(502).json({ error: "Text-to-speech failed" }); }
});

app.get("/health", (_req, res) => res.json({ ok: true, service: "afrometrics" }));
app.get("/cca-logo.png", (_req, res) => res.sendFile(path.join(__dirname, "cca-logo.png")));
app.use(express.static(path.join(__dirname, "public")));

if (process.env.VERCEL !== "1") {
  const startServer = (listenPort, allowFallback = true) => {
    const server = app.listen(listenPort, "0.0.0.0", () => {
      console.log(`AfroMetrics running at http://localhost:${listenPort}`);
    });

    server.once("error", (error) => {
      if (error.code === "EADDRINUSE" && allowFallback) {
        console.warn(`Port ${listenPort} is busy; trying ${listenPort + 1}.`);
        startServer(listenPort + 1, false);
        return;
      }
      console.error(`Could not start AfroMetrics on port ${listenPort}: ${error.message}`);
      console.error(`Stop the process using port ${listenPort}, or set PORT to another free port in .env.`);
      process.exitCode = 1;
    });
  };

  startServer(port);
}

export default app;
