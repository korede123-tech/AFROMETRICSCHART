// server.js (CommonJS - FINAL WORKING VERSION)
const express = require('express');
// CRITICAL CJS IMPORT: Use require for node-fetch and destructure components
const fetch = require('node-fetch');
const { Headers, Request, Response, FormData: FetchFormData } = fetch; 

const dotenv = require('dotenv');
const cors = require('cors');
const path = require('path');
const OpenAI = require('openai'); // RETAINED for Whisper (STT)
const Cohere = require('cohere-ai'); // 💡 Cohere SDK Import
const fs = require('fs');
const multer = require('multer');
const Formdata = require('form-data'); // 💡 Import the specialized form-data library

// --- CJS Global Setup: Use FetchFormData for polyfill ---
if (!global.fetch) {
    global.fetch = fetch;
    global.Headers = Headers;
    global.Request = Request;
    global.Response = Response;
    global.FormData = FetchFormData; // Polyfill with the node-fetch version
}
// ----------------------------------------------------------------

dotenv.config();

// Rely on global __dirname. No need to redefine it.

const app = express();
app.use(cors());
app.use(express.json()); 

const PORT = process.env.PORT || 8888;

// ================== CONFIGURATION ==================
// 💡 CONFIG 1: OpenAI client (Used ONLY for Whisper STT)
const openai = new OpenAI({ 
    apiKey: process.env.OPENAI_API_KEY,
}); 

// 💡 CONFIG 2: Cohere client (Used for NLP/Command Execution)
// FIX: Use the SDK class directly from the require statement for safety
const cohere = new Cohere.CohereClient({ // <-- CRITICAL: Use the constructor exported by the required module
    token: process.env.COHERE_API_KEY,
});

// Multer setup for audio upload
const upload = multer({ limits: { fileSize: 5 * 1024 * 1024 } }); 

// Soundcharts API configuration (Existing)
const SOUNDCHARTS_BASE_URL = process.env.SOUNDCHARTS_BASE_URL || 'https://customer.api.soundcharts.com/api/v2';
const SOUNDCHARTS_APP_ID = process.env.SOUNDCHARTS_APP_ID || "";
const SOUNDCHARTS_API_KEY = process.env.SOUNDCHARTS_API_KEY || "";
const ELEVENLABS_API_KEY = process.env.ELEVENLABS_API_KEY || "";
const ELEVENLABS_VOICE_ID = process.env.ELEVENLABS_VOICE_ID || "";

// ================== HELPER FUNCTIONS ==================

// Helper to generate multiple chart slugs
const getChartSlugs = (countryCode) => {
    const countryNameSlug = {
        'NG': 'nigeria', 'US': 'united-states', 'GB': 'united-kingdom', 'CA': 'canada',
        'ZA': 'south-africa', 'FR': 'france', 'KE': 'kenya', 'BR': 'brazil',
    }[countryCode] || null;

    if (!countryNameSlug) {
        return [
            { slug: 'global-top-200', name: 'Spotify Global Top 200', platform: 'spotify' }, 
            { slug: 'global-top-100', name: 'Apple Music Global Top 100', platform: 'apple-music' },
        ];
    }

    // Attempt all major sources for known countries (prioritize local, then fallback to global)
    return [
        { slug: `apple-music-top-100-${countryNameSlug}`, name: `Apple Music Top 100 (${countryCode})`, platform: 'apple-music' },
        { slug: `spotify-daily-top-200-${countryNameSlug}`, name: `Spotify Daily Top 200 (${countryCode})`, platform: 'spotify' },
        { slug: `spotify-top-200-${countryNameSlug}`, name: `Spotify Top 200 (${countryCode})`, platform: 'spotify' },
        { slug: `boomplay-top-100-${countryNameSlug}`, name: `Boomplay Top 100 (${countryCode})`, platform: 'boomplay' },
        { slug: 'global-top-200', name: 'Spotify Global Top 200', platform: 'spotify' },
    ];
};

// Map ISO 3166 Numeric Codes to Alpha-2 Codes
const NUMERIC_TO_ALPHA2 = {
    '076': 'BR', '466': 'ML', '148': 'TD', '566': 'NG', '840': 'US', '826': 'GB', '124': 'CA',
    '710': 'ZA', '250': 'FR', '404': 'KE',
};

// Spotify Token Cache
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
            'Content-Type': 'application/x-www-form-urlencoded'
        },
        body: 'grant_type=client_credentials'
    });

    if (!resp.ok) throw new Error('Failed to create Spotify token');

    const data = await resp.json();
    spotifyToken = data.access_token;
    tokenExpiresAt = Date.now() + data.expires_in * 1000;
    return spotifyToken;
}

// Processing and Merging Soundcharts Data
async function processAndMergeSoundchartsData(soundchartsJson, getTokenFn, chartSlug) {
    const chartEntries = soundchartsJson.items || [];
    
    // 1. Extract Spotify IDs and create rank map
    const spotifyIds = chartEntries
        .map(entry => entry.platform_ids?.spotify)
        .filter(id => id); 
        
    if (spotifyIds.length === 0) return [];

    const rankMap = {};
    chartEntries.forEach(entry => {
        if (entry.platform_ids?.spotify) {
            rankMap[entry.platform_ids.spotify] = {
                rank: entry.rank,
                oldPosition: entry.oldPosition || 'N/A',
                peak: entry.peakPosition || 'N/A',
            };
        }
    });

    // 2. Fetch Rich Track Metadata (Preview, Image) from Spotify
    const token = await getTokenFn();
    if (!token) throw new Error('Failed to get Spotify token for track details.');

    const spotifyResponse = await fetch(
        `https://api.spotify.com/v1/tracks?ids=${spotifyIds.join(',')}`,
        { headers: { 'Authorization': `Bearer ${token}` } }
    );

    if (!spotifyResponse.ok) throw new Error(`Spotify Batch Fetch failed: ${spotifyResponse.statusText}`);

    const spotifyJson = await spotifyResponse.json();
    
    // 3. Merge Data
    const mergedTracks = spotifyJson.tracks
        .filter(track => track) 
        .map(track => {
            const rankData = rankMap[track.id];
            
            return {
                // Soundcharts data
                rank: rankData.rank,
                oldPosition: rankData.oldPosition,
                peak: rankData.peak,
                
                // Spotify data
                name: track.name,
                artist: track.artists[0]?.name,
                preview_url: track.preview_url,
                image: track.album?.images[0]?.url,
                popularity: track.popularity
            };
        });
        
    return mergedTracks;
}

// 💥 NEW HELPER: Fetches full artist details
async function getFullArtistDetails(query) {
    try {
        const token = await getSpotifyToken();
        const artistSearch = await fetch(
            `https://api.spotify.com/v1/search?q=${encodeURIComponent(query)}&type=artist&limit=1`, 
            { headers: { 'Authorization': `Bearer ${token}` } }
        );
        const artistData = await artistSearch.json();
        return artistData.artists?.items[0] || null;
    } catch(e) {
        console.error("Failed to fetch full artist details:", e);
        return null;
    }
}


// ================== ENDPOINTS ==================
app.use(express.static(path.join(__dirname, 'public'))); // Serve static files

// 💥 UPDATED: Search Endpoint (Now parallelizes API calls)
app.get('/api/spotify/search', async (req, res) => {
    const q = (req.query.q || '').trim();
    if (!q) return res.status(400).json({ error: 'q parameter required' });

    try {
        const token = await getSpotifyToken();

        // 1. Define promises for API calls (run concurrently)
        const trackPromise = fetch(
            `https://api.spotify.com/v1/search?q=${encodeURIComponent(q)}&type=track&limit=5`,
            { headers: { Authorization: `Bearer ${token}` } }
        ).then(r => r.json());

        const artistPromise = getFullArtistDetails(q);
        
        // 2. ⚡️ AWAIT BOTH PROMISES IN PARALLEL ⚡️
        const [trackJson, artistDetails] = await Promise.all([
            trackPromise,
            artistPromise
        ]);

        const tracks = trackJson.tracks?.items || [];
        
        // 3. Return both artist and tracks together
        res.json({ artist: artistDetails, topTracks: tracks }); 

    } catch (err) {
        console.error("Spotify Search API failed:", err);
        res.status(500).json({ error: 'spotify search failed' });
    }
});

// Country Chart Endpoint (Soundcharts + Spotify Merge)
app.get('/api/spotify/country', async (req, res) => {
    let countryCode = (req.query.countryCode || 'NG').toUpperCase();
    
    // Convert numeric code to Alpha-2
    if (countryCode.length > 2) {
        countryCode = NUMERIC_TO_ALPHA2[countryCode] || countryCode;
    }
    
    const chartsToTry = getChartSlugs(countryCode);
    
    let finalSoundchartsResponse = null;
    let finalChartName = null;
    let finalChartSlug = null;

    // Loop through all chart options until one succeeds (Status 200)
    for (const chart of chartsToTry) {
        try {
            const soundchartsResponse = await fetch(
                `${SOUNDCHARTS_BASE_URL}/chart/song/ranking/latest?slug=${chart.slug}&platform=${chart.platform}&limit=50`,
                {
                    headers: {
                        'x-app-id': SOUNDCHARTS_APP_ID,
                        'x-api-key': SOUNDCHARTS_API_KEY,
                    }
                }
            );

            if (soundchartsResponse.ok) {
                finalSoundchartsResponse = await soundchartsResponse.json();
                finalChartName = chart.name;
                finalChartSlug = chart.slug;
                break; 
            }
        } catch (err) {
            // Suppress specific fetch errors during the loop to allow fallback to continue
        }
    }

    // Handle Final Result
    if (!finalSoundchartsResponse) {
        return res.status(200).json({ 
            chartName: `All Chart Attempts Failed for ${countryCode}.`, 
            tracks: [] 
        });
    }

    try {
        const processedTracks = await processAndMergeSoundchartsData(finalSoundchartsResponse, getSpotifyToken, finalChartSlug);
        
        res.json({ 
            chartName: finalChartName, 
            tracks: processedTracks 
        });

    } catch (err) {
        console.error("Chart data merge failed:", err.message);
        res.status(500).json({ error: 'Chart data fetch failed' });
    }
});


// ================== AI VOICE ENDPOINTS ==================

// 1. Text-to-Speech (TTS) Confirmation Endpoint
app.post('/api/ai/voice/text', async (req, res) => {
    const textToSpeak = req.body.text;
    if (!textToSpeak) {
        return res.status(400).send('Text parameter is required.');
    }
    
    try {
        const elevenLabsUrl = `https://api.elevenlabs.io/v1/text-to-speech/${ELEVENLABS_VOICE_ID}/stream`;
        
        const elevenLabsResponse = await fetch(elevenLabsUrl, {
            method: 'POST',
            headers: {
                'xi-api-key': ELEVENLABS_API_KEY,
                'Content-Type': 'application/json',
                'Accept': 'audio/mpeg',
            },
            body: JSON.stringify({
                text: textToSpeak,
                model_id: "eleven_monolingual_v1",
                voice_settings: { stability: 0.5, similarity_boost: 0.75 }
            })
        });

        if (!elevenLabsResponse.ok) {
            throw new Error('TTS conversion failed.');
        }

        res.setHeader('Content-Type', 'audio/mpeg');
        elevenLabsResponse.body.pipe(res);

    } catch (error) {
        res.status(500).json({ error: 'TTS processing failed' });
    }
});


// 2. Main Voice AI Endpoint (STT MOCK + Cohere Command)
const mediaSearchTool = {
    name: "search_for_media_by_artist",
    description: "Search for music, videos, recent songs, or news related to a specific Afrobeats artist.",
    parameters: {
        type: "object",
        properties: {
            artist_name: {
                type: "string",
                description: "The name of the artist or the specific search query (e.g., 'Wizkid new song', 'Burna Boy video').",
            },
        },
        required: ["artist_name"],
    },
};

app.post('/api/ai/voice', upload.single('audio'), async (req, res) => {
    if (!req.file) {
        return res.status(400).send('No audio file provided.');
    }

    // 1. Write the file buffer to a temporary file
    const tempFileName = `query-${Date.now()}.mp3`; 
    const tempDir = path.join(__dirname, 'temp'); // Define temp directory
    const audioFilePath = path.join(tempDir, tempFileName);
    
    try {
        // Ensure the directory exists before writing
        if (!fs.existsSync(tempDir)) {
            fs.mkdirSync(tempDir);
        }
        fs.writeFileSync(audioFilePath, req.file.buffer);
    } catch (writeErr) {
        console.error("File Write Error (Permissions issue suspected):", writeErr);
        return res.status(500).json({ error: 'Failed to write audio file to disk.' });
    }

    try {
        // 🛑 STEP 2: STT (Transcription) - MOCK USER INPUT 🛑
        // We skip the API call since the quota is exceeded. Cohere will process this text.
        const userQuery = "I want to search for Burna Boy's new video."; 

        const systemMessage = `You are the AfroMetrics AI assistant. Analyze the user's audio query. 
        If the query is a request to search for an artist, music, videos, or news, use the 'search_for_media_by_artist' tool. 
        For all other queries (e.g., general facts, chat status), provide a concise, engaging, and spoken response (1-2 sentences).`;

        // 3. NLP & Command Execution (COHERE)
        const cohereResponse = await cohere.chat.completions.create({
            model: 'command-r-plus', // Use the powerful Cohere model
            tools: [mediaSearchTool],
            messages: [
                { role: "system", content: systemMessage },
                { role: "user", content: userQuery },
            ],
        });

        const choice = cohereResponse.choices[0];

        // CHECK 1: Did Cohere decide to call a tool?
        if (choice.tool_calls && choice.tool_calls.length > 0) {
            const funcCall = choice.tool_calls[0].function;
            const args = funcCall.arguments;

            // Send command back to the frontend to execute the search
            return res.json({
                command: 'VIDEO_SEARCH', 
                value: args.artist_name,
            });
        }
        
        // CHECK 2: If no tool call, proceed with TTS for conversational response
        let aiResponseContent = choice.message.content;

        // 5. Text-to-Speech (TTS) using ElevenLabs
        const elevenLabsUrl = `https://api.elevenlabs.io/v1/text-to-speech/${ELEVENLABS_VOICE_ID}/stream`;
        
        const elevenLabsResponse = await fetch(elevenLabsUrl, {
            method: 'POST',
            headers: {
                'xi-api-key': ELEVENLABS_API_KEY,
                'Content-Type': 'application/json',
                'Accept': 'audio/mpeg',
            },
            body: JSON.stringify({
                text: aiResponseContent,
                model_id: "eleven_monolingual_v1",
                voice_settings: { stability: 0.5, similarity_boost: 0.75 }
            })
        });

        if (!elevenLabsResponse.ok) {
            throw new Error('TTS conversion failed.');
        }

        // 6. Send Audio Stream Back to Client
        res.setHeader('Content-Type', 'audio/mpeg');
        elevenLabsResponse.body.pipe(res);

    } catch (error) {
        console.error("AI Voice Process Error:", error);
        res.status(500).json({ error: 'AI processing failed' });
    } finally {
        // Clean up the temporary audio file
        if (fs.existsSync(audioFilePath)) {
            fs.unlinkSync(audioFilePath);
        }
    }
});


// ================== ROOT PAGE ==================
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public/index.html'));
});

// ================== START SERVER ==================
app.listen(PORT, () => {
    console.log(`Server running on http://127.0.0.1:${PORT}`);
});
