// ==========================
// ELEMENTS
// ==========================
const container = document.getElementById('globe');
const tooltip = document.getElementById('tooltip');
const card = document.getElementById('card');
const cardTitle = document.getElementById('card-title');
const cardBody = document.getElementById('card-body');
const cardClose = document.getElementById('card-close');

// ==========================
// TRACK DATA (cached)
// ==========================
let tracksData = {};
async function loadTracks() {
  try {
    const res = await fetch("https://raw.githubusercontent.com/korede123-tech/track/main/tracks.json");
    tracksData = await res.json();
  } catch (e) {
    console.error("Tracks fetch error:", e);
  }
}
loadTracks();

async function getCountryTracks(countryCode = "NG") {
  return tracksData[countryCode] || [];
}

async function searchTracks(query) {
  const allTracks = Object.values(tracksData).flat();
  return allTracks.filter(t =>
    t.name.toLowerCase().includes(query.toLowerCase()) ||
    t.artist.toLowerCase().includes(query.toLowerCase())
  );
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
  .atmosphereAltitude(0.35)
  .polygonAltitude(0.008)
  .pointColor(() => "#00ffd6")
  .pointAltitude(0.02)
  .pointRadius(0.11);

window.world = world;

// ==========================
// GLOBE LIGHTS
// ==========================
const earthMat = world.globeMaterial();
earthMat.transparent = true;
earthMat.opacity = 0.85;
earthMat.emissive = new THREE.Color("#00ffd6");
earthMat.emissiveIntensity = 0.15;

world.scene().add(new THREE.AmbientLight(0xffffff, 1.2));
const dir = new THREE.DirectionalLight(0xffffff, 1.7);
dir.position.set(5,3,5);
world.scene().add(dir);

// ==========================
// LOAD COUNTRIES
// ==========================
fetch("https://unpkg.com/world-atlas@2/countries-110m.json")
  .then(r => r.json())
  .then(data => {
    const features = topojson.feature(data, data.objects.countries).features;
    features.forEach(f => {
      if (!f.properties.centroid) {
        if (f.bbox) f.properties.centroid = [(f.bbox[0]+f.bbox[2])/2, (f.bbox[1]+f.bbox[3])/2];
        else f.properties.centroid = [0,0];
      }
    });
    world.polygonsData(features)
      .polygonCapColor(() => "#00ffd6")
      .polygonSideColor(() => "#00ffd6")
      .polygonStrokeColor(() => "#00ccff");
  });

// ==========================
// MOCK POINTS
// ==========================
const points = Array.from({length:500}).map((_,i)=>({
  lat: (Math.random()-0.5)*180,
  lng: (Math.random()-0.5)*360,
  size: Math.random()*0.35+0.05,
  name: `Station ${i+1}`
}));
world.pointsData(points);

// ==========================
// TOOLTIP
// ==========================
world.onPolygonHover(f => {
  tooltip.style.display = f ? "block" : "none";
  tooltip.textContent = f ? f.properties.name || "Unknown" : "";
});
world.onPointHover(p => {
  tooltip.style.display = p ? "block" : "none";
  tooltip.textContent = p ? p.name : "";
});

// ==========================
// SHOW TRACKS
// ==========================
async function showTracks(title, tracks) {
  cardTitle.innerHTML = `<strong>${title}</strong>`;
  if (!tracks || tracks.length === 0) {
    cardBody.innerHTML = "<p>No tracks found.</p>";
  } else {
    cardBody.innerHTML = tracks.map((t,i)=>`
      <div style="margin-bottom:12px;">
        <strong>${i+1}. ${t.name}</strong> - ${t.artist || "Unknown"}<br>
        <audio controls src="${t.preview_url || ''}" style="width:100%"></audio>
      </div>
    `).join("");
  }
  card.style.display = "block";
}

// ==========================
// INTERACTIONS
// ==========================
world.onPolygonClick(async f=>{
  if(!f) return;
  const countryName = f.properties.name;
  const countryCode = f.id || "NG";
  const tracks = await getCountryTracks(countryCode);
  showTracks(countryName, tracks);
});

world.onPointClick(async p=>{
  if(!p) return;
  const tracks = await getCountryTracks("NG");
  showTracks(p.name, tracks);
});

cardClose.onclick = () => card.style.display = "none";

document.addEventListener("mousemove", e => {
  tooltip.style.left = (e.clientX+12)+"px";
  tooltip.style.top = (e.clientY+12)+"px";
});

// ==========================
// SEARCH
// ==========================
document.getElementById("search-btn").onclick = async () => {
  const q = document.getElementById("search").value;
  const results = await searchTracks(q);
  showTracks(`Search: "${q}"`, results);
};

// ==========================
// RESIZE
// ==========================
function resize() {
  world.width([window.innerWidth]);
  world.height([window.innerHeight]);
}
window.addEventListener("resize", resize);
resize();

// ==========================
// PULSE POINTS
// ==========================
function pulse(t){
  requestAnimationFrame(pulse);
  const pts = world.pointsData();
  if(!pts) return;
  pts.forEach(p=>{
    p.size = 0.03 + 0.04*Math.abs(Math.sin((t*0.002)+(p.lat||0)));
  });
  world.pointAltitude(d=>d.size);
}
pulse();
