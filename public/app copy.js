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

// FIX: Correct BASE_URL separation
const BASE_URL = "http://127.0.0.1:8888"; 
const SPOTIFY_API_URL = `${BASE_URL}/api/spotify`;
const AI_API_URL = `${BASE_URL}/api/ai`; 

// Voice elements
const micBtn = document.getElementById('mic-btn'); 
let mediaRecorder;
let audioChunks = [];
let audio;

// ISO 3166 Cache
let iso3Map = null;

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
    return await res.json(); 
  } catch (e) {
    console.error("Country Tracks error:", e);
    return { chartName: 'Error', tracks: [] };
  }
}

// 💡 FIX 2: Function to load the country code map (local fetch)
async function loadIso3Map() {
    if (iso3Map) return iso3Map;
    try {
        // Assume countries.json is now in the /public/ directory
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
    
    world.polygonsData(world.polygonsData().map(d => {
        d.highlight = iso3CodeList.includes(d.id);
        return d;
    }))
    .polygonCapColor(d => {
        // Highlight Nigeria (NGA, Alpha-3) in the original color
        if (d.id === 'NGA') return 'rgba(0, 255, 214, 0.8)'; 
        // Highlight countries from search results in a new color (Orange/Gold)
        if (d.highlight) return 'rgba(255, 165, 0, 0.9)'; 
        return '#00ffd6'; // Default color
    });
}

// ==========================
// INIT GLOBE
// ==========================
// Ensure THREE.js is available for THREE.Color/THREE.AmbientLight/THREE.DirectionalLight
if(typeof THREE === 'undefined') {
    console.error("THREE.js is not loaded. Ensure globe.gl script is loaded first.");
}

const world = Globe()(container)
  .globeImageUrl("https://unpkg.com/three-globe/example/img/earth-blue-marble.jpg")
  .bumpImageUrl("https://unpkg.com/three-globe/example/img/earth-topology.png")
  .backgroundColor("rgba(0,0,0,0)")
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
if (typeof THREE !== 'undefined') {
    const THREE = window.THREE; // Ensure THREE is correctly referenced from global scope if available
    earthMat.emissive = new THREE.Color("#00ffd6");
    earthMat.emissiveIntensity = 0.05; 

    world.scene().add(new THREE.AmbientLight(0xffffff, 0.8)); 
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
    cardBody.innerHTML = "<p>No Afrobeats music results found for this query/region, or chart data is unavailable.</p>";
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
        if (currentRank > oldRank) return `<span style="color:#ff0000;">▼ ${currentRank - currentRank}</span>`; // Moved Down
        return `<span style="color:#fff;">—</span>`; // No Change
    };

    // Generate the HTML for the list of songs
    const tracksList = tracks.slice(0, 10).map((t, i) => { // Limit to top 10
      // Extract data fields
      const officialRank = t.rank > 0 ? t.rank : 0; 
      const oldPosition = t.oldPosition || 'N/A';
      const peak = t.peak || 'N/A';
      
      const trackName = t.title || t.name || (t.track && t.track.name);
      const trackArtist = t.artistName || t.artist || (t.artists ? t.artists[0].name : (t.track && t.track.artists ? t.track.artists[0].name : 'Unknown'));
      const previewUrl = t.preview_url || (t.track && t.track.preview_url);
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
      const secondaryDetail = previewUrl 
        ? `<audio controls src="${previewUrl}" style="width:100%; margin-top:5px; height: 30px;"></audio>` 
        : ''; // No player if no preview

      return `
      <div style="margin-bottom:12px; padding-bottom:8px; display:flex; gap:10px; align-items:center; border-bottom: 1px dashed rgba(0,255,214,0.1);">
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
  
  // Afrobeats Filtering Logic:
  const afrobeatsArtists = ['Wizkid', 'Burna Boy', 'Davido', 'Rema', 'Tems', 'Asake', 'Tiwa Savage', 'Fireboy DML', 'CKay', 'Ayra Starr', 'Patoranking'];
  
  const filteredTracks = tracksData.tracks.filter(track => {
      // Use the merged artistName property (from merged data)
      const artistName = track.artist || track.artistName || '';
      
      // Check if the artist name (case-insensitive) is in our list
      return afrobeatsArtists.some(afroArtist => 
          artistName.toLowerCase().includes(afroArtist.toLowerCase())
      );
  });
  
  let title = `Official Afrobeats Artists on ${tracksData.chartName} in ${countryName}`;
  
  showMusicCard(title, filteredTracks); 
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
        const match = isoMap.find(c => c.alpha2 === code);
        return match?.alpha3;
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

// ================== 💥 NEW: VOICE AI LOGIC ==================

// Function to execute commands from the AI (e.g., search or zoom)
function handleAICommand(command) {
    if (command.command === 'SEARCH') {
        searchInput.value = command.value;
        handleSearch(); 
    } else if (command.command === 'VIDEO_SEARCH') { // Handle the new video search command
        const query = encodeURIComponent(command.value);
        const url = `http://googleusercontent.com/youtube.com/results?search_query=${query} official video`;
        
        window.open(url, '_blank');
        
        const audioText = `Searching for ${command.value} music and video results now.`;
        sendTextToSpeech(audioText);
    } else {
        console.warn("AI returned an unrecognized command:", command);
        // Default audio response for unknown commands
        sendTextToSpeech("I didn't understand that command. Please ask a question or search for an artist.");
    }
}

// Send simple text for TTS confirmation
async function sendTextToSpeech(text) {
    micBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i>'; 
    micBtn.disabled = true;

    try {
        const response = await fetch(`${AI_API_URL}/voice/text`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text: text })
        });
        
        if (!response.ok) throw new Error('TTS Server Error.');
        
        const audioBlob = await response.blob();
        const audioUrl = URL.createObjectURL(audioBlob);
        
        audio = new Audio(audioUrl);
        audio.play();

        audio.onended = () => {
            micBtn.innerHTML = '<i class="fas fa-microphone"></i>';
            micBtn.disabled = false;
        };

    } catch (error) {
        console.error("TTS confirmation failed:", error);
        micBtn.innerHTML = '<i class="fas fa-microphone"></i>';
        micBtn.disabled = false;
        alert(`AI Feedback (TTS failed): ${text}`);
    }
}


// Record audio using a clean Promise (Mirrors your guide's logic structure)
function recordAudio(stream) {
  const recorder = new MediaRecorder(stream, { mimeType: 'audio/webm' });
  const chunks = [];

  return new Promise((resolve, reject) => {
    recorder.ondataavailable = (e) => chunks.push(e.data);
    recorder.onstop = () => {
      const blob = new Blob(chunks, { type: "audio/webm" });
      resolve(blob);
    };
    recorder.onerror = (e) => reject(e);
    
    recorder.start();
    mediaRecorder = recorder; // Store globally to allow stopping via button
  });
}

// Function to send audio blob to the server
async function sendAudio(audioBlob) {
    micBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i>'; 
    micBtn.disabled = true;

    const formData = new FormData();
    // CRITICAL: Use .mp3 extension for Whisper compatibility
    formData.append('audio', audioBlob, 'query.mp3'); 

    try {
        const response = await fetch(`${AI_API_URL}/voice`, {
            method: 'POST',
            body: formData,
        });

        if (!response.ok) throw new Error('AI Server Error.');
        
        const contentType = response.headers.get('content-type');

        if (contentType && contentType.includes('application/json')) {
            const command = await response.json();
            handleAICommand(command);
            
        } else if (contentType && contentType.includes('audio/mpeg')) {
            const audioBlob = await response.blob();
            const audioUrl = URL.createObjectURL(audioBlob);
            
            audio = new Audio(audioUrl);
            audio.play();

            audio.onended = () => {
                micBtn.innerHTML = '<i class="fas fa-microphone"></i>';
                micBtn.disabled = false;
            };
        } else {
             throw new Error("Invalid response type from AI server.");
        }

    } catch (error) {
        console.error("Error sending audio:", error);
        alert('Error contacting AI server. Check console for details.');
    } finally {
        if (!audio || audio.ended) {
            micBtn.innerHTML = '<i class="fas fa-microphone"></i>';
            micBtn.disabled = false;
        }
    }
}


// Main function to start recording flow
async function startRecordingFlow() {
    if (!micBtn) return;
    let stream;
    try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        
        micBtn.classList.add('active');
        micBtn.innerHTML = '<i class="fas fa-stop"></i>';
        
        const audioBlob = await recordAudio(stream);

        await sendAudio(audioBlob);
        
    } catch (err) {
        console.error('Error accessing microphone:', err);
        alert('Could not access microphone. Ensure your browser grants permissions.');
        micBtn.classList.remove('active');
        micBtn.innerHTML = '<i class="fas fa-microphone"></i>';
    } finally {
        if (stream) {
            stream.getTracks().forEach(track => track.stop());
        }
        micBtn.classList.remove('active');
    }
}


// Toggle recording state
if (micBtn) {
    micBtn.onclick = () => {
        if (mediaRecorder && mediaRecorder.state === 'recording') {
            mediaRecorder.stop();
        } else {
            startRecordingFlow(); // Use the new flow function
        }
    };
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
  
  // 💡 FIX 1: CRITICAL SAFETY CHECK
  if (!world || typeof world.rotation === 'undefined') return; 

  // Add slow, continuous rotation on the Y-axis
  world.rotation.set(0, t * 0.0003, 0); 

  const pts = world.pointsData();
  if(!pts) return;
  pts.forEach(p=>{
    p.size = 0.03 + 0.04*Math.abs(Math.sin((t*0.002)+(p.lat||0)));
  });
  world.pointAltitude(d=>d.size);
}
pulse();