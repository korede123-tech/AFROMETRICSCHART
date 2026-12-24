# AfroMetrics

AfroMetrics is a browser-based Afrobeats globe with Spotify artist search, Country charts, and voice chat building in progress through OpenAI and ElevenLabs.

## Local development

1. Install Node.js 18 or newer.
2. Keep the API credentials in `.env` (never commit that file).
3. Install dependencies and start the app:

```bash
npm install
npm run dev
```

Open `http://localhost:8888`. The port can be changed with `PORT` in `.env`.

## Available endpoints

- `GET /health`
- `GET /api/spotify/search?q=...`
- `GET /api/spotify/country?countryCode=NGA`
- `POST /api/chat` with `{ "prompt": "..." }`
- `POST /api/transcribe` as multipart form data with a `file` field
- `POST /api/tts` with `{ "text": "..." }`

The same Express app is used locally and by Vercel. Set the variables from `.env` in the Vercel project settings before deploying.

## Local chart scraper services

AfroMetrics can consume the local scraper APIs described by [spotify-scraper](https://github.com/omkarcloud/spotify-scraper):

- `GET /api/charts/spotify?country=global` proxies `http://localhost:8001/charts/top-tracks`.
- `GET /api/charts/apple?country=global` proxies `http://localhost:8000/charts/daily-top-100`.
- `GET /api/charts/combined?country=global` returns both sources together.
- `GET /api/charts/catalog?period=weekly&category=songs&country=global` returns the selectable Kworb chart catalog. Categories are `songs`, `artists`, and `albums`; periods are `daily` and `weekly`.

`npm run dev` starts AfroMetrics and the built-in chart services automatically. Set `APPLE_CHARTS_API_URL` and `SPOTIFY_SCRAPER_API_URL` in `.env` only when replacing the built-in services with your own scraper processes. The UI buttons appear above the globe.

If the local Spotify scraper is unavailable, the Spotify chart route falls back to the current Kworb daily chart and then enriches tracks with preview URLs when available: [kworb.net/spotify](https://kworb.net/spotify/).

## Security note

Credentials that were previously embedded in source code have been removed. If this repository was ever pushed with those values, rotate the affected Spotify, OpenAI, ElevenLabs, Last.fm, and other provider credentials.
