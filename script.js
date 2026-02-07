import * as THREE from 'three';

// --- CONFIG & VARIABLES ---
const particleCount = 10000;
let scene, camera, renderer, particles, material;
let handLandmarker;
let video = document.getElementById('webcam');
let currentShape = 0;
let targetPositions = [];

// --- SHADER CODE ---
const vertexShader = `
    uniform float uTime;
    uniform float uProgress;
    uniform float uSize;
    attribute vec3 aTarget;
    varying vec3 vColor;
    void main() {
        vColor = vec3(0.5 + 0.5 * sin(uTime + position.x), 0.7, 1.0);
        vec3 pos = mix(position, aTarget, uProgress);
        pos.y += sin(uTime + pos.x * 10.0) * 0.1;
        vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
        gl_PointSize = uSize * (300.0 / -mvPosition.z);
        gl_Position = projectionMatrix * mvPosition;
    }
`;

const fragmentShader = `
    varying vec3 vColor;
    void main() {
        float dist = distance(gl_PointCoord, vec2(0.5));
        if (dist > 0.5) discard;
        gl_FragColor = vec4(vColor, 1.0);
    }
`;

// --- SHAPE GENERATORS ---
const createShapes = () => {
    const sphere = new Float32Array(particleCount * 3);
    const heart = new Float32Array(particleCount * 3);
    
    for (let i = 0; i < particleCount; i++) {
        // Sphere
        const phi = Math.acos(-1 + (2 * i) / particleCount);
        const theta = Math.sqrt(particleCount * Math.PI) * phi;
        sphere[i*3] = Math.cos(theta) * Math.sin(phi) * 2;
        sphere[i*3+1] = Math.sin(theta) * Math.sin(phi) * 2;
        sphere[i*3+2] = Math.cos(phi) * 2;

        // Heart
        const t = Math.random() * Math.PI * 2;
        heart[i*3] = (16 * Math.pow(Math.sin(t), 3)) * 0.1;
        heart[i*3+1] = (13 * Math.cos(t) - 5 * Math.cos(2*t) - 2 * Math.cos(3*t) - Math.cos(4*t)) * 0.1;
        heart[i*3+2] = (Math.random() - 0.5) * 0.5;
    }
    return [sphere, heart];
};

// --- INITIALIZE THREE.JS ---
async function init() {
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
    camera.position.z = 5;

    renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('canvas3d'), antialias: true });
    renderer.setSize(window.innerWidth, window.innerHeight);

    targetPositions = createShapes();

    const geo = new THREE.BufferGeometry();
    const basePos = new Float32Array(particleCount * 3); // Start as flat
    geo.setAttribute('position', new THREE.BufferAttribute(basePos, 3));
    geo.setAttribute('aTarget', new THREE.BufferAttribute(targetPositions[0], 3));

    material = new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms: {
            uTime: { value: 0 },
            uProgress: { value: 0 },
            uSize: { value: 2.0 }
        },
        transparent: true
    });

    particles = new THREE.Points(geo, material);
    scene.add(particles);

    await setupMediaPipe();
    animate();
}

// --- MEDIAPIPE SETUP ---
async function setupMediaPipe() {
    const vision = await FilesetResolver.forVisionTasks("https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.0/wasm");
    handLandmarker = await HandLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath: `https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task`, delegate: "GPU" },
        runningMode: "VIDEO",
        numHands: 1
    });

    const stream = await navigator.mediaDevices.getUserMedia({ video: true });
    video.srcObject = stream;
}

// --- ANIMATION LOOP ---
function animate() {
    requestAnimationFrame(animate);
    material.uniforms.uTime.value += 0.01;

    if (handLandmarker && video.readyState >= 2) {
        const results = handLandmarker.detectForVideo(video, performance.now());
        if (results.landmarks.length > 0) {
            const hand = results.landmarks[0];
            
            // Interaction 1: Move particles with hand
            particles.rotation.y = (hand[9].x - 0.5) * 2;
            particles.rotation.x = (hand[9].y - 0.5) * 2;

            // Interaction 2: Pinch to scale (Thumb and Index distance)
            const dist = Math.hypot(hand[4].x - hand[8].x, hand[4].y - hand[8].y);
            material.uniforms.uSize.value = dist * 20.0;

            // Interaction 3: Morphing logic (Simple trigger)
            if (dist < 0.05) { 
                material.uniforms.uProgress.value = THREE.MathUtils.lerp(material.uniforms.uProgress.value, 1, 0.05);
            } else {
                material.uniforms.uProgress.value = THREE.MathUtils.lerp(material.uniforms.uProgress.value, 0, 0.05);
            }
        }
    }
    renderer.render(scene, camera);
}

window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
});

init();
