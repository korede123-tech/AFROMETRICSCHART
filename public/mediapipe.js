// public/mediapipe.js

// NOTE: We rely on 'world' being defined in the global scope by globe.js
const webcam = document.getElementById('webcam');
let hands;

// Configuration for Hand Tracking
const MODEL_ASSET_PATH = './mediapipe/'; 

// Hand tracking state variables
let camX = 0;
let camY = 0;
let initialDistance = 0;
let isPinching = false;
let isPanning = false;

const ROTATION_SPEED = 0.005; 
const ZOOM_SENSITIVITY = 0.02; 
const THUMB_TIP = 4;
const INDEX_TIP = 8;
const MAX_ALTITUDE = 3.5;
const MIN_ALTITUDE = 0.5;
const PINCH_THRESHOLD = 0.06; 


// ==========================
// 1. INITIALIZE MEDIAPIPE (Hands Solution)
// ==========================
function createHandTracker() {
  // CRUCIAL CHECK: Ensure 'Hands' constructor is defined globally
  if (typeof Hands === 'undefined') {
    console.error("Hands solution failed to load. Check index.html script tag and local mediapipe folder path.");
    return;
  }
  
  // 'Hands' is a global constructor provided by the hands.js script
  hands = new Hands({
    locateFile: (file) => {
      // Directs the solution to find its local assets (like .tflite, .wasm)
      return `${MODEL_ASSET_PATH}${file}`;
    }
  });

  hands.setOptions({
    maxNumHands: 1,
    modelComplexity: 1, 
    minDetectionConfidence: 0.7,
    minTrackingConfidence: 0.7
  });

  hands.onResults(onHandResults);

  console.log("MediaPipe Hands Tracker Initialized.");
  enableCam();
}


// ==========================
// 2. ENABLE CAMERA STREAM
// ==========================
function enableCam() {
  // Check if world control exists before trying to access autoRotate
  if (window.world && world.controls().autoRotate) world.controls().autoRotate = false;
  
  const constraints = { video: true };

  navigator.mediaDevices.getUserMedia(constraints).then(function (stream) {
    console.log("SUCCESS: Camera stream obtained.");
    webcam.srcObject = stream;
    
    // Start continuous stream processing
    webcam.addEventListener('loadeddata', async () => {
        if (!hands) return; 

        await hands.send({image: webcam}); 
        
        function sendFrames() {
            if (webcam.videoWidth > 0 && webcam.videoHeight > 0) {
                hands.send({image: webcam});
            }
            requestAnimationFrame(sendFrames);
        }
        sendFrames();
    });

  }).catch(err => {
    console.error("ERROR: Camera access was blocked or denied.", err.name, err);
    alert(`Camera access failed: ${err.name}. Please check permissions and run over localhost.`);
  });
}


// ==========================
// 3. PROCESS RESULTS & CONTROL GLOBE
// ==========================
function onHandResults(results) {
  if (!window.world) return;

  if (results.multiHandLandmarks.length > 0) {
    const landmarks = results.multiHandLandmarks[0]; 
    const thumbTip = landmarks[THUMB_TIP];
    const indexTip = landmarks[INDEX_TIP];
    const wrist = landmarks[0];

    const distance = Math.sqrt(
      Math.pow(thumbTip.x - indexTip.x, 2) + 
      Math.pow(thumbTip.y - indexTip.y, 2) +
      Math.pow(thumbTip.z - indexTip.z, 2) 
    );

    const isCurrentlyPinching = distance < PINCH_THRESHOLD;

    if (isCurrentlyPinching) {
      // 1. PINCH/ZOOM:
      if (!isPinching) {
        isPinching = true;
        initialDistance = distance;
      }
      
      const deltaDistance = initialDistance - distance;

      const currentAltitude = world.pointOfView().altitude;
      const newAltitude = currentAltitude + deltaDistance * ZOOM_SENSITIVITY * 10; 

      const clampedAltitude = Math.min(Math.max(newAltitude, MIN_ALTITUDE), MAX_ALTITUDE);

      world.pointOfView({ altitude: clampedAltitude }, 100);
      
    } else if (isPinching) {
      isPinching = false;
      isPanning = false; 
    } 
    
    else {
        // 2. PAN/ROTATION:
        if (!isPanning) {
            isPanning = true;
            camX = wrist.x;
            camY = wrist.y;
            return; 
        }
        
        const deltaX = wrist.x - camX;
        const deltaY = wrist.y - camY;

        if (Math.abs(deltaX) > 0.005 || Math.abs(deltaY) > 0.005) {
            world.controls().rotate(deltaX * ROTATION_SPEED * 20, deltaY * ROTATION_SPEED * 20);
        }

        camX = wrist.x;
        camY = wrist.y;
    }
    
  } else {
    isPinching = false;
    isPanning = false;
  }
}

// Start the MediaPipe initialization
window.onload = createHandTracker;