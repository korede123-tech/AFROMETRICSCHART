// This optional module is browser-side; server environment variables are not
// available here. Configure a public token on window before loading this file.
mapboxgl.accessToken = window.MAPBOX_TOKEN || "";

// init map
const map = new mapboxgl.Map({
  container: "map",
  style: "mapbox://styles/mapbox/dark-v11",
  center: [0, 20],
  zoom: 1.3,
  pitch: 0,
});

// sample stations
const stations = Array.from({ length: 500 }).map((_, i) => ({
  name: "Station " + (i + 1),
  lat: (Math.random() - 0.5) * 140,
  lng: (Math.random() - 0.5) * 300,
}));

// add markers
stations.forEach((s) => {
  const el = document.createElement("div");
  el.className = "station-marker";

  new mapboxgl.Marker(el)
    .setLngLat([s.lng, s.lat])
    .addTo(map)
    .getElement()
    .addEventListener("click", () => openCard(s));
});

// card logic
const card = document.getElementById("station-card");
const title = document.getElementById("station-title");
const body = document.getElementById("station-body");
const closeBtn = document.getElementById("close-card");

function openCard(station) {
  title.innerHTML = station.name;
  body.innerHTML = `<small>Afrobeats data coming soon…</small>`;
  card.classList.remove("hidden");

  map.flyTo({
    center: [station.lng, station.lat],
    zoom: 4,
    speed: 0.8,
  });
}

closeBtn.addEventListener("click", () => {
  card.classList.add("hidden");
});
