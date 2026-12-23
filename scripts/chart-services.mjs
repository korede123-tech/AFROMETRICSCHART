import http from "http";

const applePort = Number(process.env.APPLE_CHARTS_PORT) || 8000;
const spotifyPort = Number(process.env.SPOTIFY_SCRAPER_PORT) || 8001;

function sendJson(res, status, payload) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Access-Control-Allow-Origin": "*" });
  res.end(JSON.stringify(payload));
}

function csvRows(text) {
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
  return rows;
}

function spotifyCsv(text) {
  const rows = csvRows(text);
  if (rows.length < 2) return [];
  const headers = rows[0].map((header) => header.trim().toLowerCase());
  const value = (row, names) => {
    const index = names.map((name) => headers.indexOf(name)).find((item) => item >= 0);
    return index === undefined ? "" : row[index];
  };
  return rows.slice(1).map((row, index) => {
    const title = value(row, ["track name", "track_name", "name"]);
    const artist = value(row, ["artist names", "artist_name", "artist"]);
    const url = value(row, ["uri", "track url", "track_url"]);
    return {
      rank: Number(value(row, ["rank", "current rank"])) || index + 1,
      title,
      artist,
      streams: Number(value(row, ["streams", "stream count"])) || 0,
      spotify_url: url.startsWith("spotify:") ? `https://open.spotify.com/track/${url.split(":").pop()}` : url,
    };
  }).filter((track) => track.title);
}

async function fetchSpotifyChart(country = "global") {
  const region = country === "global" ? "global" : country.toLowerCase();
  const urls = [
    `https://charts.spotify.com/api/charts/regional/${region}/weekly/latest`,
    `https://charts.spotify.com/api/charts/regional/${region}/daily/latest`,
    `https://spotifycharts.com/regional/${region}/weekly/latest/download`,
  ];
  let lastError;
  for (const url of urls) {
    try {
      const response = await fetch(url, { headers: { Accept: "text/csv,application/json" } });
      const text = await response.text();
      if (!response.ok) throw new Error(`Spotify chart returned ${response.status}`);
      try {
        const json = JSON.parse(text);
        const rows = json?.entries || json?.tracks || json?.data || json;
        if (Array.isArray(rows) && rows.length) return rows;
      } catch { /* CSV response */ }
      const rows = spotifyCsv(text);
      if (rows.length) return rows;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError || new Error("Spotify chart unavailable");
}

async function fetchAppleChart(country = "global") {
  const storefront = country === "global" ? "us" : country.toLowerCase();
  const url = `https://rss.applemarketingtools.com/api/v2/${storefront}/music/most-played/100/songs.json`;
  const response = await fetch(url);
  const payload = await response.json();
  if (!response.ok || !payload.feed?.results?.length) throw new Error(`Apple chart returned ${response.status}`);
  return payload.feed.results.map((track, index) => ({
    rank: index + 1,
    title: track.name,
    artist: track.artistName,
    image_url: track.artworkUrl100,
    link: track.url,
  }));
}

function createService(port, handler) {
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, `http://${req.headers.host}`);
      if (url.pathname === "/health") return sendJson(res, 200, { ok: true });
      const country = url.searchParams.get("country") || "global";
      if (url.pathname === "/charts/top-tracks") return sendJson(res, 200, await handler("global"));
      if (url.pathname === "/charts/country") return sendJson(res, 200, await handler(country));
      if (url.pathname === "/charts/daily-top-100") return sendJson(res, 200, await handler(country));
      return sendJson(res, 404, { error: "Unknown chart route" });
    } catch (error) {
      sendJson(res, 502, { error: error.message });
    }
  });
  server.on("error", (error) => {
    if (error.code === "EADDRINUSE") console.warn(`Chart service port ${port} is already in use; using the existing service.`);
    else console.error(`Chart service error on ${port}:`, error.message);
  });
  server.listen(port, "127.0.0.1", () => console.log(`Chart service listening on http://localhost:${port}`));
}

createService(applePort, async (country) => ({ data: await fetchAppleChart(country) }));
createService(spotifyPort, async (country) => ({ tracks: await fetchSpotifyChart(country) }));
