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
const micBtn = document.getElementById('mic-btn'); 

let mediaRecorder;
let audioChunks = [];
let audio;
let iso3Map = null;

// ==========================
// 🔑 API KEYS (TEST ONLY — REVOKE AFTER)
// ==========================
// 💡 CRITICAL FIX: Switch from 127.0.0.1 to localhost for Windows compatibility
const BASE_URL = "http://localhost:8888"; 
const SPOTIFY_API_URL = `${BASE_URL}/api/spotify`;
const AI_API_URL = `${BASE_URL}/api/ai`;

const SPOTIFY_CLIENT_ID = process.env.SPOTIFY_CLIENT_ID || "";
const SPOTIFY_CLIENT_SECRET = process.env.SPOTIFY_CLIENT_SECRET || "";

const OPENAI_API_KEY = process.env.OPENAI_API_KEY || "";

const YOUTUBE_API_KEY = process.env.YOUTUBE_API_KEY || "";
const LASTFM_API_KEY = process.env.LASTFM_API_KEY || "";

const MAPBOX_TOKEN = process.env.MAPBOX_TOKEN || "";
const GENIUS_TOKEN = process.env.GENIUS_TOKEN || "";

const SOUNDCHARTS_APP_ID = process.env.SOUNDCHARTS_APP_ID || "";
const SOUNDCHARTS_API_KEY = process.env.SOUNDCHARTS_API_KEY || "";

const ELEVENLABS_API_KEY = process.env.ELEVENLABS_API_KEY || "";
const ELEVENLABS_VOICE_ID = process.env.ELEVENLABS_VOICE_ID || "";

const COHERE_API_KEY = process.env.COHERE_API_KEY || "";

// ==========================
// API FUNCTIONS
// ==========================
async function searchArtist(query) {
  try {
    const res = await fetch(`${SPOTIFY_API_URL}/search?q=${encodeURIComponent(query)}&client_id=${SPOTIFY_CLIENT_ID}&client_secret=${SPOTIFY_CLIENT_SECRET}`);
    return await res.json();
  } catch (e) {
    console.error("Artist Search error:", e);
    return { artist: null, topTracks: [] };
  }
}

async function getCountryTrending(countryCode) {
  try {
    const res = await fetch(`${SPOTIFY_API_URL}/country?countryCode=${encodeURIComponent(countryCode)}&client_id=${SPOTIFY_CLIENT_ID}&client_secret=${SPOTIFY_CLIENT_SECRET}`);
    return await res.json();
  } catch (e) {
    console.error("Country Tracks error:", e);
    return { chartName: 'Error', tracks: [] };
  }
}

async function loadIso3Map() {
    if (iso3Map) return iso3Map;
    try {
        const response = await fetch(`${BASE_URL}/countries.json`);
        iso3Map = await response.json();
        return iso3Map;
    } catch (e) {
        console.error("Failed to load local ISO-3 map:", e);
        return [];
    }
}

// ==========================
// GLOBE VISUALIZATION FUNCTIONS
// ==========================
function highlightCountries(iso3CodeList) {
    world.polygonsData(world.polygonsData().map(d => {
        d.highlight = iso3CodeList.includes(d.id);
        return d;
    }))
    .polygonCapColor(d => {
        if (d.id === 'NGA') return 'rgba(0, 255, 214, 0.8)';
        if (d.highlight) return 'rgba(255, 165, 0, 0.9)';
        return '#00ffd6';
    });
}

// ==========================
// INIT GLOBE
// ==========================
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

const earthMat = world.globeMaterial();
earthMat.transparent = true;
earthMat.opacity = 0.85;
if (typeof THREE !== 'undefined') {
    const THREE = window.THREE;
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
      .polygonCapColor(d => d.id === 'NGA' ? 'rgba(0, 255, 214, 0.8)' : '#00ffd6')
      .polygonSideColor(() => 'rgba(0, 204, 255, 0.5)')
      .polygonStrokeColor(() => '#00ccff');
  });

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
function showMusicCard(title, tracks, artist = null) {
  cardTitle.innerHTML = `<strong>${title}</strong>`;
  
  if (!tracks || tracks.length === 0) {
    cardBody.innerHTML = "<p>No Afrobeats music results found.</p>";
  } else {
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

    const getRankChange = (currentRank, oldRank) => {
        if (!oldRank || oldRank === 'N/A' || oldRank === 0) return `<span style="color:#00ccff;">NEW</span>`;
        if (currentRank < oldRank) return `<span style="color:#00ff00;">▲ ${oldRank - currentRank}</span>`;
        if (currentRank > oldRank) return `<span style="color:#ff0000;">▼ ${currentRank - currentRank}</span>`;
        return `<span style="color:#fff;">—</span>`;
    };

    const tracksList = tracks.slice(0, 10).map((t, i) => {
      const officialRank = t.rank > 0 ? t.rank : 0; 
      const oldPosition = t.oldPosition || 'N/A';
      const peak = t.peak || 'N/A';
      const trackName = t.title || t.name || (t.track && t.track.name);
      const trackArtist = t.artistName || t.artist || (t.artists ? t.artists[0].name : (t.track && t.track.artists ? t.track.artists[0].name : 'Unknown'));
      const previewUrl = t.preview_url || (t.track && t.track.preview_url);
      const imageUrl = t.image || (t.album && t.album.images && t.album.images[0]?.url) || (t.track && t.track.album && t.track.album.images[0]?.url) || '';
      const trackPopularity = t.popularity || (t.track && t.track.popularity) || 0;
      const displayRank = officialRank > 0 ? officialRank : i + 1; 
      const rankLabel = officialRank > 0 ? `#${displayRank}` : `#${displayRank} (IDX)`;
      const primaryDetail = officialRank > 0 
        ? `<div style="font-size:11px; color:#fff; display:flex; gap:10px; margin-top:3px;">
             <span>Change: ${getRankChange(officialRank, oldPosition)}</span>
             <span style="color:#00ccff;">Peak: #${peak}</span>
           </div>`
        : `<div style="font-size:11px; color:#aaa; margin-top:3px;">Popularity: ${trackPopularity}/100</div>`;
      const secondaryDetail = previewUrl 
        ? `<audio controls src="${previewUrl}" style="width:100%; margin-top:5px; height: 30px;"></audio>` 
        : '';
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
// INTERACTIONS
// ==========================
world.onPolygonClick(async f=>{
  if(!f) return;
  const countryName = f.properties.name;
  const countryCode = f.id;
  cardTitle.innerHTML = `<strong>Loading Charts for ${countryName}...</strong>`;
  cardBody.innerHTML = '';
  card.style.display = "block";
  
  const tracksData = await getCountryTrending(countryCode);
  const afrobeatsArtists = ['Wizkid', 'Burna Boy', 'Davido', 'Rema', 'Tems', 'Asake', 'Tiwa Savage', 'Fireboy DML', 'CKay', 'Ayra Starr', 'Patoranking'];
  const filteredTracks = tracksData.tracks.filter(track => {
      const artistName = track.artist || track.artistName || '';
      return afrobeatsArtists.some(afroArtist => artistName.toLowerCase().includes(afroArtist.toLowerCase()));
  });
  
  let title = `Official Afrobeats Artists on ${tracksData.chartName} in ${countryName}`;
  showMusicCard(title, filteredTracks); 
});

async function handleSearch() {
    const q = searchInput.value;
    if(!q) return;
    searchBtn.textContent = "Loading...";
    
    const results = await searchArtist(q);
    const isoMap = await loadIso3Map();
    const availableCountries = results?.topTracks?.[0]?.album?.available_markets || [];
    const iso3List = availableCountries
      .map(code => isoMap.find(c => c.alpha2 === code)?.alpha3)
      .filter(Boolean);

    highlightCountries(iso3List);
    console.log("Highlighting countries:", iso3List);
    
    const title = results.artist 
        ? `Artist: ${results.artist.name} - Top Tracks (Spotify)`
        : `Search Results for "${q}"`;
        
    showMusicCard(title, results.topTracks, results.artist);
    searchBtn.textContent = "Search";
}

searchBtn.onclick = handleSearch;
searchInput.addEventListener("keypress", (e) => {
    if (e.key === "Enter") handleSearch();
});
cardClose.onclick = () => card.style.display = "none";

// ==========================
// VOICE AI LOGIC
// ==========================
function handleAICommand(command) {
    if (command.command === 'SEARCH') {
        searchInput.value = command.value;
        handleSearch(); 
    } else if (command.command === 'VIDEO_SEARCH') {
        const query = encodeURIComponent(command.value);
        const url = `http://googleusercontent.com/youtube.com/results?search_query=${query} official video`;
        window.open(url, '_blank');
        sendTextToSpeech(`Searching for ${command.value} music and video results now.`);
    } else {
        sendTextToSpeech("I didn't understand that command. Please ask a question or search for an artist.");
    }
}

async function sendTextToSpeech(text) {
    micBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i>'; 
    micBtn.disabled = true;

    try {
        const response = await fetch(`${AI_API_URL}/voice/text`, {
            method: 'POST',
            headers: { 
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${OPENAI_API_KEY}`
            },
            body: JSON.stringify({ text: text })
        });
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

// Audio recording & sending
function recordAudio(stream) {
  const recorder = new MediaRecorder(stream, { mimeType: 'audio/webm' });
  const chunks = [];
  return new Promise((resolve, reject) => {
    recorder.ondataavailable = (e) => chunks.push(e.data);
    recorder.onstop = () => resolve(new Blob(chunks, { type: "audio/webm" }));
    recorder.onerror = (e) => reject(e);
    recorder.start();
    mediaRecorder = recorder;
  });
}

async function sendAudio(audioBlob) {
    micBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i>'; 
    micBtn.disabled = true;
    const formData = new FormData();
    formData.append('audio', audioBlob, 'query.mp3'); 

    try {
        const response = await fetch(`${AI_API_URL}/voice`, { method: 'POST', body: formData });
        if (!response.ok) throw new Error('AI Server Error.');
        const contentType = response.headers.get('content-type');

        if (contentType.includes('application/json')) {
            const command = await response.json();
            handleAICommand(command);
        } else if (contentType.includes('audio/mpeg')) {
            const audioBlob = await response.blob();
            audio = new Audio(URL.createObjectURL(audioBlob));
            audio.play();
            audio.onended = () => {
                micBtn.innerHTML = '<i class="fas fa-microphone"></i>';
                micBtn.disabled = false;
            };
        } else throw new Error("Invalid response type from AI server.");
    } catch (error) {
        console.error("Error sending audio:", error);
        alert('Error contacting AI server.');
    } finally {
        if (!audio || audio.ended) {
            micBtn.innerHTML = '<i class="fas fa-microphone"></i>';
            micBtn.disabled = false;
        }
    }
}

async function startRecordingFlow() {
    let stream;
    try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        micBtn.classList.add('active');
        micBtn.innerHTML = '<i class="fas fa-stop"></i>';
        const audioBlob = await recordAudio(stream);
        await sendAudio(audioBlob);
    } catch (err) {
        console.error('Error accessing microphone:', err);
        alert('Could not access microphone.');
        micBtn.classList.remove('active');
        micBtn.innerHTML = '<i class="fas fa-microphone"></i>';
    } finally {
        if (stream) stream.getTracks().forEach(track => track.stop());
        micBtn.classList.remove('active');
    }
}

if (micBtn) {
    micBtn.addEventListener('click', startRecordingFlow);
}

// ==========================
// TOOLTIP & CAMERA
// ==========================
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

// ==========================
// RESIZE & PULSE (ROTATION)
// ==========================
function resize() {
  world.width([window.innerWidth]);
  world.height([window.innerHeight]);
}
window.addEventListener("resize", resize);
resize();

function pulse(t){
  requestAnimationFrame(pulse);
  
  if (!world || typeof world.rotation === 'undefined') return; 

  world.rotation.set(0, t * 0.0003, 0); 

  const pts = world.pointsData();
  if(!pts) return;
  pts.forEach(p=>{
    p.size = 0.03 + 0.04*Math.abs(Math.sin((t*0.002)+(p.lat||0)));
  });
  world.pointAltitude(d=>d.size);
}
pulse();
