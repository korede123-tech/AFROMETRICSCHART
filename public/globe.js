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

// Glow
const earthMat = world.globeMaterial();
earthMat.transparent = true;
earthMat.opacity = 0.85;
earthMat.emissive = new window.THREE.Color("#00ffd6");
earthMat.emissiveIntensity = 0.15;

// Lights
world.scene().add(new window.THREE.AmbientLight(0xffffff, 1.2));
const dir = new window.THREE.DirectionalLight(0xffffff, 1.7);
dir.position.set(5, 3, 5);
world.scene().add(dir);

// ==========================
// COUNTRIES
// ==========================
fetch("https://unpkg.com/world-atlas@2/countries-110m.json")
  .then(r => r.json())
  .then(data => {
    const features = topojson.feature(data, data.objects.countries).features;
    features.forEach(f => {
      if (!f.properties.centroid) {
        if (f.bbox)
          f.properties.centroid = [
            (f.bbox[0] + f.bbox[2]) / 2,
            (f.bbox[1] + f.bbox[3]) / 2
          ];
        else f.properties.centroid = [0,0];
      }
    });

    world.polygonsData(features)
      .polygonCapColor(() => "#00ffd6")
      .polygonSideColor(() => "#00ffd6")
      .polygonStrokeColor(() => "#00ccff");
  })
  .catch(err => console.error(err));

// ==========================
// POINTS / STATIONS
// ==========================
const points = Array.from({ length: 1200 }).map((_, i) => ({
  lat: (Math.random() - 0.5) * 180,
  lng: (Math.random() - 0.5) * 360,
  size: Math.random() * 0.35 + 0.05,
  name: `Station ${i + 1}`
}));
world.pointsData(points);

// ==========================
// HOVER + TOOLTIP
// ==========================
let lastHovered = null;

world.onPolygonHover(f => {
  world.polygonCapColor(d => (d === f ? "#00ffd6" : "#00ffd6"));
  lastHovered = f;

  tooltip.style.display = f ? "block" : "none";
  if (f) tooltip.textContent = f.properties.name || 'Unknown';
});

world.onPointHover(p => {
  tooltip.style.display = p ? "block" : "none";
  if (p) tooltip.textContent = p.name;
});

// ==========================
// CLICK POINT -> CARD
// ==========================
world.onPointClick(p => {
  if (p) {
    cardTitle.textContent = p.name;
    cardBody.textContent = `More info about ${p.name}`;
    card.style.display = "block";
  }
});

// Close card
cardClose.onclick = () => card.style.display = "none";

// ==========================
// TOOLTIP FOLLOW MOUSE
// ==========================
document.addEventListener("mousemove", e => {
  tooltip.style.left = (e.clientX + 12) + "px";
  tooltip.style.top = (e.clientY + 12) + "px";
});

// ==========================
// CAMERA SETTINGS
// ==========================
if (world.controls) world.controls().enablePan = false;

// ==========================
// PULSE POINTS
// ==========================
function pulse(t) {
  requestAnimationFrame(pulse);
  const pts = world.pointsData();
  if (!pts) return;
  pts.forEach(p => {
    p.size = 0.03 + 0.04 * Math.abs(Math.sin((t * 0.002) + (p.lat || 0)));
  });
  world.pointAltitude(d => d.size);
}
pulse();

// ==========================
// RESIZE
// ==========================
function resize() {
  world.width([window.innerWidth]);
  world.height([window.innerHeight]);
}
window.addEventListener("resize", resize);
resize();
