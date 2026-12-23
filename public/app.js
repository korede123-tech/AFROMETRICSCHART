// public/app.js
// ==========================
// ELEMENTS
// ==========================
const container = document.getElementById('globe');
const tooltip = document.getElementById('tooltip');
const card = document.getElementById('card');
const cardTitle = document.getElementById('card-title');
const cardBody = document.getElementById('card-body');
const cardClose = document.getElementById('card-close');
const searchInput = document.getElementById("search");
const searchBtn = document.getElementById("search-btn");
const loadChartBtn = document.getElementById("load-chart-btn");
const chartCategory = document.getElementById("chart-category");
const chartCountry = document.getElementById("chart-country");

// Use the current origin in local development, previews, and production.
const BASE_URL = window.location.origin;

const SPOTIFY_API_URL = `${BASE_URL}/api/spotify`;
const AI_API_URL = `${BASE_URL}/api/ai`; 

// ISO 3166 Cache
let iso3Map = null;

// List of major Afrobeats artists for filtering (Used ONLY for highlighting now)
const AFROBEATS_ARTISTS = [
    'Wizkid', 'Burna Boy', 'Davido', 'Rema', 'Tems', 'Asake', 'Tiwa Savage', 
    'Fireboy DML', 'CKay', 'Ayra Starr', 'Patoranking', 'Omah Lay', 'Teni', 'Libianca', 'Tyla'
];


// ==========================
// API FUNCTIONS
// ==========================
/**
 * @param {string} query The artist or track to search for.
 * @returns {Promise<{ artist: object | null, topTracks: Array<object> }>}
 */
async function searchArtist(query) {
  try {
    const res = await fetch(`${SPOTIFY_API_URL}/search?q=${encodeURIComponent(query)}`); 
    // Backend now returns { artist: {...}, topTracks: [...] }
    return await res.json(); 
  } catch (e) {
    console.error("Artist Search error:", e);
    return { artist: null, topTracks: [] };
  }
}

async function getCountryTrending(countryCode) {
  try {
    const res = await fetch(`${SPOTIFY_API_URL}/country?countryCode=${encodeURIComponent(countryCode)}`); 
    const body = await res.text();
    const data = JSON.parse(body);
    if (!res.ok) throw new Error(data.error || `Country chart failed (${res.status})`);
    return data;
  } catch (e) {
    console.error("Country Tracks error:", e);
    return { chartName: 'Error', tracks: [], error: e.message };
  }
}

async function loadScrapedChart(source) {
  const endpoint = source === "apple" ? "/api/charts/apple?country=global" : "/api/charts/spotify?country=global";
  const response = await fetch(endpoint);
  const body = await response.text();
  let data;
  try {
    data = JSON.parse(body);
  } catch {
    throw new Error(`The running AfroMetrics server returned HTML instead of JSON. Restart it with: npm run dev (HTTP ${response.status}).`);
  }
  if (!response.ok || !data.tracks?.length) throw new Error(data.error || "Chart scraper is unavailable");
  showMusicCard(data.chartName, data.tracks);
}

async function loadCatalogChart() {
  const [period, category] = chartCategory.value.split(":");
  const response = await fetch(`/api/charts/catalog?period=${period}&category=${category}&country=${encodeURIComponent(chartCountry.value)}`);
  const body = await response.text();
  let data;
  try { data = JSON.parse(body); } catch { throw new Error(`Chart server returned HTML instead of JSON (HTTP ${response.status}). Restart with npm run dev.`); }
  if (!response.ok || !data.tracks?.length) throw new Error(data.error || "Chart unavailable");
  showMusicCard(data.chartName, data.tracks);
}

async function handleChartButton(button, source) {
  button.disabled = true;
  const originalText = button.textContent;
  button.textContent = "Loading...";
  try {
    await loadScrapedChart(source);
  } catch (error) {
    cardTitle.innerHTML = "<strong>Chart service unavailable</strong>";
    cardBody.innerHTML = `<p>${error.message}</p><p>Start the local scraper services on ports 8000 and 8001.</p>`;
    card.style.display = "block";
  } finally {
    button.disabled = false;
    button.textContent = originalText;
  }
}

loadChartBtn?.addEventListener("click", async () => {
  loadChartBtn.disabled = true;
  const originalText = loadChartBtn.textContent;
  loadChartBtn.textContent = "Loading...";
  try {
    await loadCatalogChart();
  } catch (error) {
    cardTitle.innerHTML = "<strong>Chart unavailable</strong>";
    cardBody.innerHTML = `<p>${error.message}</p>`;
    card.style.display = "block";
  } finally {
    loadChartBtn.disabled = false;
    loadChartBtn.textContent = originalText;
  }
});

// 💡 FIX 2: Function to load the country code map (local fetch)
async function loadIso3Map() {
    if (iso3Map) return iso3Map;
    try {
        // Correct path for Vercel static serving: root-relative
        const response = await fetch(`${BASE_URL}/countries.json`); 
        iso3Map = await response.json();
        return iso3Map;
    } catch (e) {
        console.error("Failed to load local ISO-3 map (Ensure countries.json is in /public/):", e);
        return [];
    }
}


// ==========================
// GLOBE VISUALIZATION FUNCTIONS
// ==========================

// 💡 NEW: Function to handle country highlighting on the globe
function highlightCountries(iso3CodeList) {
    
    // Ensure world.polygonsData() is called with fresh data to trigger update
    world.polygonsData(world.polygonsData().map(d => {
        d.highlight = iso3CodeList.includes(d.id);
        return d;
    }))
    .polygonCapColor(d => {
        // Highlight Nigeria (NGA, Alpha-3) in the original color
        if (d.id === 'NGA') return 'rgba(0, 255, 214, 0.8)'; 
        // Highlight countries from search results in a new color (Orange-Gold)
        if (d.highlight) return 'rgba(255, 165, 0, 0.9)'; 
        // Default color must be returned from the function
        return '#00ffd6'; 
    });
}

// ==========================
// INIT GLOBE
// ==========================
// 🎯 Reverting to the exact properties that produced the correct visual look (Image 2)
const world = Globe()(container)
  .globeImageUrl("https://unpkg.com/three-globe/example/img/earth-blue-marble.jpg")
  .bumpImageUrl("https://unpkg.com/three-globe/example/img/earth-topology.png")
  .backgroundColor("rgba(0,0,0,0)") // Set background to transparent so CSS background shows
  .showAtmosphere(true)
  .atmosphereColor("#00ffd6")
  .atmosphereAltitude(0.20) 
  .polygonAltitude(0.008)
  .pointColor(() => "#00ffd6")
  .pointAltitude(0.02)
  .pointRadius(0.11);

window.world = world;

// Apply the space-age lighting and effects
const earthMat = world.globeMaterial();
earthMat.transparent = true;
earthMat.opacity = 0.85;
if (window.THREE) {
    const THREE = window.THREE; // Ensure THREE is correctly referenced from global scope if available
    
    // 💡 LIGHTING: Ensuring correct light levels for the visual style
    
    // Remove the previously added lights to prevent double lighting
    world.scene().children = world.scene().children.filter(child => 
        !child.isAmbientLight && !child.isDirectionalLight
    );
    
    // 1. Set the background color of the 3D scene to almost black
    world.renderer().setClearColor(0x000000); 

    earthMat.emissive = new THREE.Color("#00ffd6");
    earthMat.emissiveIntensity = 0.05; 
    
    // 2. High Ambient Light (0.8) and High Directional Light (1.2) produce the vivid look
    world.scene().add(new THREE.AmbientLight(0xffffff, 0.8)); 
    
    // 3. Directional Light
    const dir = new THREE.DirectionalLight(0xffffff, 1.2); 
    dir.position.set(5,3,5);
    world.scene().add(dir);
}


// ==========================
// LOAD COUNTRIES & MOCK POINTS
// ==========================
fetch("https://unpkg.com/world-atlas@2/countries-110m.json")
  .then(r => r.json())
  .then(data => {
    const features = topojson.feature(data, data.objects.countries).features;
    world.polygonsData(features)
      // Pass the features data, allowing highlightCountries to modify colors later
      .polygonCapColor(d => d.id === 'NGA' ? 'rgba(0, 255, 214, 0.8)' : '#00ffd6') 
      .polygonSideColor(() => 'rgba(0, 204, 255, 0.5)')
      .polygonStrokeColor(() => '#00ccff');
  });
  
// MOCK POINTS (Visual only)
const points = Array.from({length:100}).map((_,i)=>({
  lat: (Math.random()-0.5)*180,
  lng: (Math.random()-0.5)*360,
  size: Math.random()*0.35+0.05,
  name: `Hotspot ${i+1}`
}));
world.pointsData(points);

// ==========================
// CARD DISPLAY LOGIC
// ==========================
/**
 * Renders the music card with artist details or country trending tracks.
 * @param {string} title - Title for the card.
 * @param {Array<object>} tracks - List of track objects.
 * @param {object | null} artist - Optional artist object from search.
 */
function showMusicCard(title, tracks, artist = null) {
  cardTitle.innerHTML = `<strong>${title}</strong>`;
  
  if (!tracks || tracks.length === 0) {
    cardBody.innerHTML = `<p>${artist?.error || "No Top Tracks found for this region, or chart data is unavailable."}</p>`;
  } else {
    // Optional Artist Header for search results - NOW RESTORED
    let artistHeader = '';
    if (artist && artist.images && artist.images.length > 0) {
        artistHeader = `
            <div style="display:flex; gap:10px; align-items:center; margin-bottom:15px; border-bottom: 1px solid rgba(0,255,214,0.1);">
                <img src="${artist.images[0].url}" style="width:60px; height:60px; border-radius:50%;">
                <div>
                    <div style="font-weight:bold; color:#fff; font-size:1.1em;">${artist.name}</div>
                    <div style="font-size:12px; color:#00ccff;">Followers: ${artist.followers.total.toLocaleString()}</div>
                    <div style="font-size:12px; color:#00ffd6;">Genre: ${artist.genres[0] || 'Unknown'}</div>
                </div>
            </div>`;
    }
    
    // Helper function to calculate rank change icon/text
    const getRankChange = (currentRank, oldRank) => {
        if (!oldRank || oldRank === 'N/A' || oldRank === 0) return `<span style="color:#00ccff;">NEW</span>`;
        if (currentRank < oldRank) return `<span style="color:#00ff00;">▲ ${oldRank - currentRank}</span>`; // Moved Up
        // 💡 FIX: Correctly calculate rank difference for "Moved Down"
        if (currentRank > oldRank) return `<span style="color:#ff0000;">▼ ${currentRank - oldRank}</span>`; // Moved Down
        return `<span style="color:#fff;">—</span>`; // No Change
    };
    
    // 💥 NEW: Helper function to check if a track/artist is Afrobeats (for highlighting)
    const isAfrobeats = (track) => {
        // CRITICAL FIX: Ensure 'track' is valid before trying to read properties
        if (!track) return false; 
        
        // Safely assign properties, defaulting to empty string
        const artistName = track.artistName || '';
        const trackTitle = track.title || ''; 
        
        return AFROBEATS_ARTISTS.some(afroArtist => 
            // Use the safely defined variables
            artistName.toLowerCase().includes(afroArtist.toLowerCase()) || 
            trackTitle.toLowerCase().includes(afroArtist.toLowerCase()) // Check for featured artists in title
        );
    };

    // Generate the HTML for the list of songs
    // 💥 Displays up to 50 tracks
    const tracksList = tracks.slice(0, 50).map((t, i) => { 
      // Determine if this track needs highlighting
      const highlightStyle = isAfrobeats(t) 
        ? 'background: rgba(0, 255, 214, 0.1); border: 1px solid #00ffd6; box-shadow: 0 0 5px #00ffd6;' 
        : '';
        
      // Extract data fields
      const officialRank = t.rank > 0 ? t.rank : 0; 
      const oldPosition = t.oldPosition || 'N/A';
      const peak = t.peak || 'N/A';
      
      const trackName = t.title || t.name || (t.track && t.track.name);
      const trackArtist = t.artistName || t.artist || (t.artists ? t.artists[0].name : (t.track && t.track.artists ? t.track.artists[0].name : 'Unknown'));
      const previewUrl = t.preview_url || (t.track && t.track.preview_url);
      const spotifyUrl = t.spotify_url || (t.track && t.track.external_urls && t.track.external_urls.spotify);
      const imageUrl = t.image || (t.album && t.album.images && t.album.images[0]?.url) || (t.track && t.track.album && t.track.album.images[0]?.url) || '';
      const trackPopularity = t.popularity || (t.track && t.track.popularity) || 0; 

      // 1. Determine the Rank to Display (#N/A vs #1, #2...)
      const displayRank = officialRank > 0 ? officialRank : i + 1; 
      const rankLabel = officialRank > 0 ? `#${displayRank}` : `#${displayRank} (IDX)`;

      // 2. Determine the primary detail row (Soundcharts data or Popularity)
      const primaryDetail = officialRank > 0 
        ? `<div style="font-size:11px; color:#fff; display:flex; gap:10px; margin-top:3px;">
             <span>Change: ${getRankChange(officialRank, oldPosition)}</span>
             <span style="color:#00ccff;">Peak: #${peak}</span>
           </div>`
        : `<div style="font-size:11px; color:#aaa; margin-top:3px;">Popularity: ${trackPopularity}/100</div>`;

      // 3. Secondary detail (The player itself)
      // 💥 Audio player included only if the backend found the preview URL
      // This is the functional "play button" you were asking for
      const secondaryDetail = previewUrl
        ? `<audio controls preload="none" src="${previewUrl}" style="width:100%; margin-top:5px; height: 30px;"></audio>`
        : spotifyUrl
          ? `<a href="${spotifyUrl}" target="_blank" rel="noopener" style="display:inline-block; margin-top:6px; color:#00ffd6;">Open in Spotify ↗</a>`
          : '<span style="display:block; margin-top:6px; color:#779; font-size:11px;">Preview unavailable</span>';

      // 💥 Apply the highlight style to the track container
      return `
      <div style="margin-bottom:12px; padding:10px; display:flex; gap:10px; align-items:center; border-bottom: 1px dashed rgba(0,255,214,0.1); border-radius: 5px; ${highlightStyle}">
        <div style="font-size:1.5em; font-weight:bold; color:#00ccff;">${rankLabel}</div>
        <img src="${imageUrl}" style="width:40px; height:40px; border-radius:3px;">
        <div style="flex:1;">
          <div style="font-weight:bold; color:#fff; font-size:0.9em;">${trackName}</div>
          <div style="font-size:11px; color:#00ffd6;">${trackArtist}</div>
          ${primaryDetail} 
          ${secondaryDetail}
        </div>
      </div>
    `}).join("");
    
    cardBody.innerHTML = artistHeader + tracksList;
  }
  
  card.style.display = "block";
}

// ==========================
// INTERACTIONS & EVENT HANDLERS
// ==========================

// 1. Polygon Click (Trending by Country)
world.onPolygonClick(async f=>{
  if(!f) return;
  const countryName = f.properties.name;
  const countryCode = f.id; // Country ID from TopoJSON (Alpha-3)
  
  // Set the button text for loading feedback
  cardTitle.innerHTML = `<strong>Loading Charts for ${countryName}...</strong>`;
  cardBody.innerHTML = '';
  card.style.display = "block";
  
  const tracksData = await getCountryTrending(countryCode);
  
  // 💥 GLOBAL FOCUS: Display all tracks returned by Last.fm (no filtering)
  
  let title = `Global Beat: ${tracksData.chartName} in ${countryName}`;
  
  // Use all tracks returned by Last.fm (no filtering)
  showMusicCard(title, tracksData.tracks, tracksData.error ? { error: tracksData.error } : null); 
});

// 2. Search Button Click (Artist/Track Search)
async function handleSearch() {
    const q = searchInput.value;
    if(!q) return;
    
    // UI Feedback
    searchBtn.textContent = "Loading...";
    
    // 💥 1. Fetch search results
    const results = await searchArtist(q);
    
    // 💥 2. Process Country Data for Highlighting
    const isoMap = await loadIso3Map();
    
    // Extract available markets from the top track's album (Spotify uses Alpha-2 codes)
    const availableCountries =
      results?.topTracks?.[0]?.album?.available_markets || [];

    // Convert Alpha-2 codes to Alpha-3 codes (ISO-3) required by the globe
    const iso3List = availableCountries
      .map(code => {
        const match = isoMap.find(c => (c["alpha-2"] || c.alpha2) === code);
        return match?.["alpha-3"] || match?.alpha3 || match?.["country-code"];
      })
      .filter(Boolean);

    // Highlight countries on the globe
    highlightCountries(iso3List);
    console.log("Highlighting countries:", iso3List);
    
    // 💥 3. Display Card
    const title = results.artist 
        ? `Artist: ${results.artist.name} - Top Tracks (Spotify)`
        : `Search Results for "${q}"`;
        
    // Pass the retrieved artist data (results.artist) to showMusicCard
    showMusicCard(title, results.topTracks, results.artist);
    
    searchBtn.textContent = "Search";
}

searchBtn.onclick = handleSearch;
searchInput.addEventListener("keypress", (e) => {
    if (e.key === "Enter") handleSearch();
});

// 3. Card Close
cardClose.onclick = () => card.style.display = "none";

// ================== VOICE AI LOGIC (Removed Mic Button) ==================

// Function to execute commands from the AI (e.g., search or zoom)
function handleAICommand(command) {
    if (command.command === 'SEARCH') {
        searchInput.value = command.value;
        handleSearch(); 
    } else if (command.command === 'VIDEO_SEARCH') { // Handle the new video search command
        const query = encodeURIComponent(command.value);
        // 💡 FIX: Use standard Google/YouTube search URL instead of an unresolvable domain
        const url = `https://www.youtube.com/results?search_query=${query} official music video`;
        
        window.open(url, '_blank');
    } else {
        console.warn("AI returned an unrecognized command:", command);
    }
}


// 4. Tooltips (UNCHANGED)
world.onPolygonHover(f => {
  tooltip.style.display = f ? "block" : "none";
  tooltip.textContent = f ? f.properties.name || "Unknown" : "";
});
world.onPointHover(p => {
  tooltip.style.display = p ? "block" : "none";
  tooltip.textContent = p ? p.name : "";
});
document.addEventListener("mousemove", e => {
  tooltip.style.left = (e.clientX+12)+"px";
  tooltip.style.top = (e.clientY+12)+"px";
});

// 5. Resize & Pulse (FIXED)
function resize() {
  world.width([window.innerWidth]);
  world.height([window.innerHeight]);
}
window.addEventListener("resize", resize);
resize();

function pulse(t){
  requestAnimationFrame(pulse);
  
  // 💡 CRITICAL SAFETY CHECK
  if (!world || typeof world.rotation === 'undefined') return; 

  // 💥 FINAL ROTATION FIX: Using controls for continuous rotation stability
  if (world.controls()) {
    // Rotates the globe left by a small, fixed amount (0.003 radians) on every frame.
    world.controls().rotateLeft(0.003); 
  }

  const pts = world.pointsData();
  if(!pts) return;
  // Ensure the points data is not empty before iterating
  if(pts.length > 0) { 
      pts.forEach(p=>{
        p.size = 0.03 + 0.04*Math.abs(Math.sin((t*0.002)+(p.lat||0)));
      });
      world.pointAltitude(d=>d.size);
  }
}
pulse();
