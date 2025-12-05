// api/index.js (Was previously server.js)
import express from "express";
import fetch from "node-fetch";
import cors from "cors";
import path from "path";
import { fileURLToPath } from "url";
import { Router } from "express"; // Import Router for modularity
import fs from 'fs/promises'; // Use fs.promises for async file reading
import { Buffer } from 'buffer'; // Import Buffer for use in spotify token route

// ==========================
// REAL KEYS (FOR DEMO/TESTING ONLY)
// ==========================
// NOTE: For true security, these MUST be moved to Vercel Environment Variables!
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

// List of major Afrobeats artists for filtering (not used in current global chart logic)
const AFROBEATS_ARTISTS = [
    'Wizkid', 'Burna Boy', 'Davido', 'Rema', 'Tems', 'Asake', 'Tiwa Savage', 
    'Fireboy DML', 'CKay', 'Ayra Starr', 'Patoranking', 'Omah Lay', 'Teni', 'Libianca', 'Tyla'
];

// Cache for country mapping
let countryMap = null;

// ======================================
// COUNTRY CODE MAPPING FUNCTION (Loads full map for all countries)
// ======================================
async function loadCountryMap(dirname) {
    if (countryMap) return countryMap;
    
    try {
        // NOTE: This server-side function reads the file directly from disk
        const filePath = path.join(dirname, "public", "countries.json");
        const data = await fs.readFile(filePath, 'utf8');
        const countries = JSON.parse(data);

        // Build a single, robust map: map all codes to the FULL COUNTRY NAME
        countryMap = {};
        for (const c of countries) {
            // Map Alpha-3 (NGA) to Name (Nigeria)
            if (c.alpha3 && c.name) { countryMap[c.alpha3] = c.name; }
            // Map Numeric (566) to Name (Nigeria)
            if (c.numeric && c.name) { countryMap[String(c.numeric)] = c.name; }
            // Map Alpha-2 (NG) to Name (Nigeria)
            if (c.alpha2 && c.name) { countryMap[c.alpha2] = c.name; }
        }
        
        // FINAL MANUAL FALLBACKS for persistent numeric codes
        countryMap['012'] = 'Algeria'; 
        countryMap['728'] = 'South Sudan';
        countryMap['643'] = 'Russia';
        countryMap['304'] = 'Greenland';
        countryMap['729'] = 'Sudan';
        countryMap['466'] = 'Mali';
        countryMap['076'] = 'Brazil';
        countryMap['148'] = 'Chad';
        countryMap['562'] = 'Niger';
        countryMap['178'] = 'Congo'; // Republic of the Congo
        countryMap['566'] = 'Nigeria';
        countryMap['180'] = 'Democratic Republic of the Congo';
        countryMap['COD'] = 'Democratic Republic of the Congo'; // Alpha-3 fix
        countryMap['024'] = 'Angola'; // Angola
        countryMap['818'] = 'Egypt'; // Egypt
        
        // NEW MISSING CODES from final log analysis
        countryMap['324'] = 'Guinea';
        countryMap['686'] = 'Senegal';
        countryMap['430'] = 'Liberia';
        countryMap['384'] = 'Côte d\'Ivoire';
        countryMap['768'] = 'Togo';
        countryMap['204'] = 'Benin';
        countryMap['288'] = 'Ghana';
        countryMap['072'] = 'Botswana';
        countryMap['710'] = 'South Africa';
        countryMap['894'] = 'Zambia';
        countryMap['508'] = 'Mozambique';
        countryMap['834'] = 'Tanzania';
        countryMap['404'] = 'Kenya';
        countryMap['231'] = 'Ethiopia';

        console.log("Country map loaded successfully for all countries, mapping codes to full names.");
        return countryMap;
        
    } catch (e) {
        console.error("CRITICAL: Failed to load countries.json on backend. Check file path/existence:", e);
        return {};
    }
}


// ======================================
// EXPRESS APP & CONFIG
// ======================================
const app = express();
app.use(cors());
app.use(express.json());

// Fix __dirname for ES modules in api/index.js
const __filename = fileURLToPath(import.meta.url);
// 💥 FIX: Go up one level (..) to find the project root, which contains 'public'
const __dirname = path.join(path.dirname(__filename), '..'); 

// --------------------------------------
// API ROUTER DEFINITION (Handles /api/* routes)
// --------------------------------------
const apiRouter = Router();

// SPOTIFY TOKEN ROUTE (Used by other routes internally)
apiRouter.get("/spotify/token", async (req, res) => {
  const token = Buffer.from(`${SPOTIFY_CLIENT_ID}:${SPOTIFY_CLIENT_SECRET}`).toString("base64");

  try {
      // 💥 FIX: Use correct Spotify token URL
      const response = await fetch("https://accounts.spotify.com/api/token", {
        method: "POST",
        headers: {
          Authorization: `Basic ${token}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: "grant_type=client_credentials",
      });
      
      if (!response.ok) {
          const errorBody = await response.json();
          console.error("Spotify Token Error:", response.status, errorBody);
          // Return the HTTP status received from Spotify for better front-end debugging
          return res.status(response.status).json({ error: "Spotify token failure." });
      }

      const data = await response.json();
      res.json(data);
  } catch (err) {
      console.error("Spotify Token Fetch Error:", err);
      // Ensure specific status code for front-end diagnosis
      res.status(503).json({ error: "Failed to obtain Spotify token. Check keys/network." }); 
  }
});

// --------------------------------------
// 💥 NEW HELPER: Fetch Spotify Preview URL
// --------------------------------------
async function getSpotifyPreview(trackName, artistName, accessToken) {
    if (!accessToken) {
        console.error("Spotify Preview Search Failed: Access token is missing.");
        return null;
    }

    const query = encodeURIComponent(`${trackName} artist:${artistName}`);
    // 💥 FIX: Use correct Spotify search URL
    const searchUrl = `https://api.spotify.com/v1/search?q=${query}&type=track&limit=1`;
    
    try {
        const res = await fetch(searchUrl, {
            headers: { 'Authorization': `Bearer ${accessToken}` }
        });
        
        if (!res.ok) {
            // Log specific authorization errors (401)
            console.error(`Spotify Search API Error Status ${res.status}. Check token validity.`);
            return null;
        }

        const data = await res.json();
        return data.tracks?.items?.[0]?.preview_url || null;
    } catch (err) {
        console.error(`Spotify Preview Search Failed for ${trackName}:`, err.message);
        return null;
    }
}


// SPOTIFY SEARCH ROUTE (Frontend calls /api/spotify/search?q=...)
apiRouter.get("/spotify/search", async (req, res) => {
    try {
        // Assume correct internal routing to /api/spotify/token
        const tokenResponse = await fetch(`http://127.0.0.1:${PORT}/api/spotify/token`); 
        const { access_token } = await tokenResponse.json();
        
        const q = encodeURIComponent(req.query.q);

        // 💥 FIX: Use correct Spotify search URL
        const spotifyRes = await fetch(`https://api.spotify.com/v1/search?q=${q}&type=artist,track&limit=5`, {
            headers: { 'Authorization': `Bearer ${access_token}` }
        });
        
        const data = await spotifyRes.json();

        // Simplified data structure to match frontend expectation (assuming structure)
        const artist = data.artists?.items?.[0] || null;
        const topTracks = data.tracks?.items || [];

        res.json({ artist, topTracks });
    } catch (err) {
        console.error("Spotify Search API Error:", err);
        // CRITICAL FIX: Ensure an error returns JSON, not letting Express default to HTML
        res.status(500).json({ error: "Failed to fetch Spotify data" });
    }
});

// --------------------------------------
// LAST.FM INTEGRATION (Using Country Name)
// --------------------------------------
apiRouter.get("/spotify/country", async (req, res) => {
    const countryCodeInput = req.query.countryCode; 
    
    // Step 1: Load the map and look up the FULL COUNTRY NAME
    const map = await loadCountryMap(__dirname); 
    const countryName = map[String(countryCodeInput)]; // e.g., 'Nigeria'

    if (!countryName) {
        console.warn(`LastFM: Failed to map incoming code: ${countryCodeInput}`);
        return res.status(400).json({ 
            error: `Invalid or unmappable country code: ${countryCodeInput}.`,
            tracks: [],
            chartName: `Chart Data Unavailable (Code not recognized)`
        });
    }

    // Last.fm endpoint for Top Tracks by Country (requires the full country name)
    // 💥 INCREASED LIMIT TO 50
    const lastfmUrl = `http://ws.audioscrobbler.com/2.0/?method=geo.gettoptracks&country=${encodeURIComponent(countryName)}&api_key=${LASTFM_API_KEY}&format=json&limit=50`;
    
    try {
        // Step 2: Get Last.fm Chart Data
        const lastfmRes = await fetch(lastfmUrl);
        const data = await lastfmRes.json();
        
        // Check for Last.fm API errors 
        if (data.error || !data.tracks || !data.tracks.track || data.tracks.track.length === 0) {
            console.warn(`LastFM returned no chart data for ${countryName}:`, data.message || "No tracks found.");
            
            // Return 200 OK because the request was valid, but the API had no data
            return res.status(200).json({ 
                error: "LastFM API failed or returned empty data.", 
                tracks: [],
                chartName: `Last.fm Top Tracks Unavailable for ${countryName}`
            });
        }
        
        // Step 3: Get Spotify Access Token (Needed for preview search)
        // NOTE: This call still uses 127.0.0.1. This is OK since it's an internal server-to-server call.
        const tokenResponse = await fetch(`http://127.0.0.1:${PORT}/api/spotify/token`); 
        const tokenData = await tokenResponse.json();
        const access_token = tokenData.access_token;

        if (!access_token) {
            // Cannot merge previews if token fetch failed, but still proceed with Last.fm data
            console.warn("Spotify token missing. Skipping audio preview merge. Check Spotify credentials.");
        }
        
        // Step 4: Map tracks and perform parallel Spotify preview searches
        const tracksPromises = data.tracks.track.slice(0, 50).map(async (track, index) => {
            // If the token is available, get the preview URL
            const previewUrl = access_token ? await getSpotifyPreview(track.name, track.artist.name, access_token) : null;
            
            return {
                rank: index + 1,
                oldPosition: index + 1,
                peak: index + 1,
                title: track.name,
                artistName: track.artist.name,
                image: track.image.find(img => img.size === 'large')['#text'] || null, 
                preview_url: previewUrl, // 💥 CRITICAL FIX: The Spotify preview URL
                popularity: parseInt(track.listeners) || 0
            };
        });

        // Wait for all Spotify searches to complete
        const tracksWithPreviews = await Promise.all(tracksPromises);

        res.json({
            chartName: `Last.fm Top Tracks for ${countryName}`,
            tracks: tracksWithPreviews
        });

    } catch (err) {
        console.error("Chart Fetch/Preview Merge Error:", err);
        res.status(502).json({ 
            error: "Failed to fetch chart or merge previews.", 
            tracks: [],
            chartName: `Chart Data Unavailable (Network/API Error)`
        });
    }
});


// --------------------------------------
// VOICE AI PROCESSING ENDPOINT (Cleanup)
// --------------------------------------
apiRouter.post("/ai/voice", async (req, res) => {
    // This endpoint is removed from the frontend but kept here for integrity.
    res.status(501).json({ command: "UNKNOWN", value: "Voice input feature disabled." });
});


// AI VOICE TEXT API ROUTE (Used for TTS confirmation)
apiRouter.post("/ai/voice/text", async (req, res) => {
    res.status(501).json({ error: "TTS feature disabled." });
});

// --------------------------------------
// MAIN APP ROUTING
// --------------------------------------

// 💥 CRITICAL FIX: Attach the apiRouter to the /api endpoint
app.use('/api', apiRouter);


// --------------------------------------
// FALLBACK/STATIC FILE SERVING
// --------------------------------------
// NOTE: Vercel handles static file serving through the vercel.json rewrites/routes.
// This function only defines additional, specific Express API routes outside of /api.

// OPENAI TEXT API (accessible at /openai)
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

// LAST.FM LOOKUP (accessible at /lastfm)
app.get("/lastfm", async (req, res) => {
    const artist = req.query.artist;

    const url = `http://ws.audioscrobbler.com/2.0/?method=artist.getinfo&artist=${artist}&api_key=${LASTFM_API_KEY}&format=json`;

    const response = await fetch(url);
    const data = await response.json();
    res.json(data);
});

// GENIUS LYRICS SEARCH (accessible at /lyrics)
app.get("/lyrics", async (req, res) => {
    const q = req.query.q;

    const response = await fetch(`https://api.genius.com/search?q=${q}`, {
        headers: { Authorization: `Bearer ${GENIUS_TOKEN}` },
    });

    const data = await response.json();
    res.json(data);
});

// ELEVENLABS TEXT → AUDIO (accessible at /elevenlabs)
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
// SERVER START (FOR LOCAL DEVELOPMENT ONLY)
// --------------------------------------
loadCountryMap(__dirname).then(() => {
    // 💥 VERCEL DEPLOYMENT FIX & LOCAL NETWORK FIX: Listen on '0.0.0.0' for LAN access.
    if (process.env.NODE_ENV !== 'production' || process.env.VERCEL_ENV === 'development') {
        app.listen(PORT, '0.0.0.0', () => { 
            console.log(`🔥 Server running. Use http://127.0.0.1:${PORT} locally or your LAN IP on other devices.`);
        });
    }
});

// CRITICAL FOR VERCEL: Export the app instance
export default app;