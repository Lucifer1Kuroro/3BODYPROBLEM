import * as THREE from "https://unpkg.com/three@0.164.1/build/three.module.js";

const simDateEl = document.getElementById("simDate");
const modeEl = document.getElementById("timeMode");
const tempEl = document.getElementById("tempValue");
const radEl = document.getElementById("radValue");
const civEl = document.getElementById("civStage");
const eraEl = document.getElementById("era");
const eventLogEl = document.getElementById("eventLog");
const scrubber = document.getElementById("scrubber");

const systemCanvas = document.getElementById("systemCanvas");
const surfaceCanvas = document.getElementById("surfaceCanvas");

const startDate = new Date("0225-01-01T00:00:00Z");
let simDays = 0;
let speed = 1;
let manualOffset = 0;

const G = 0.16;
const DT = 0.018;
const chaosNoise = new THREE.Vector3();

const bodies = [
  { name: "A", mass: 3400, radius: 2.5, color: 0xffd57f, isStar: true, position: new THREE.Vector3(-18, 4, 0), velocity: new THREE.Vector3(0.3, -0.12, 0.4) },
  { name: "B", mass: 3100, radius: 2.2, color: 0xff8866, isStar: true, position: new THREE.Vector3(14, -5, 6), velocity: new THREE.Vector3(-0.25, 0.2, -0.35) },
  { name: "C", mass: 2600, radius: 2, color: 0x8bbdff, isStar: true, position: new THREE.Vector3(2, 13, -10), velocity: new THREE.Vector3(-0.14, -0.28, 0.2) },
  { name: "Trisolaris", mass: 8, radius: 0.9, color: 0x6cf2ff, isStar: false, position: new THREE.Vector3(8, -22, 0), velocity: new THREE.Vector3(1.95, 0.05, 0.7) }
];

const systemScene = new THREE.Scene();
systemScene.background = new THREE.Color(0x01040b);

const surfaceScene = new THREE.Scene();
surfaceScene.background = new THREE.Color(0x020510);

const systemRenderer = new THREE.WebGLRenderer({ canvas: systemCanvas, antialias: true });
const surfaceRenderer = new THREE.WebGLRenderer({ canvas: surfaceCanvas, antialias: true });
systemRenderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
surfaceRenderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

const systemCamera = new THREE.PerspectiveCamera(52, 1, 0.1, 3000);
const surfaceCamera = new THREE.PerspectiveCamera(70, 1, 0.01, 2000);

const ambient = new THREE.AmbientLight(0x1a3048, 0.25);
systemScene.add(ambient);

const bodyMeshes = new Map();
const starLights = [];

const starfieldGeometry = new THREE.BufferGeometry();
const stars = [];
for (let i = 0; i < 1400; i += 1) {
  stars.push((Math.random() - 0.5) * 1000, (Math.random() - 0.5) * 1000, (Math.random() - 0.5) * 1000);
}
starfieldGeometry.setAttribute("position", new THREE.Float32BufferAttribute(stars, 3));
const starfield = new THREE.Points(starfieldGeometry, new THREE.PointsMaterial({ color: 0x5beed3, size: 0.9, transparent: true, opacity: 0.55 }));
systemScene.add(starfield);

bodies.forEach((body) => {
  const geometry = new THREE.SphereGeometry(body.radius, 32, 32);
  const material = new THREE.MeshStandardMaterial({
    color: body.color,
    emissive: body.isStar ? body.color : 0x052027,
    emissiveIntensity: body.isStar ? 1.6 : 0.35,
    roughness: body.isStar ? 0.15 : 0.72,
    metalness: body.isStar ? 0.05 : 0.35
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.copy(body.position);
  systemScene.add(mesh);
  bodyMeshes.set(body.name, mesh);

  if (body.isStar) {
    const light = new THREE.PointLight(body.color, 3.4, 600, 1.8);
    light.position.copy(body.position);
    systemScene.add(light);
    starLights.push(light);
  }
});

const planetMesh = bodyMeshes.get("Trisolaris");
const surfaceGround = new THREE.Mesh(
  new THREE.CircleGeometry(120, 120),
  new THREE.MeshStandardMaterial({ color: 0x0a1f22, roughness: 0.95, metalness: 0.1 })
);
surfaceGround.rotation.x = -Math.PI / 2;
surfaceGround.position.y = -1;
surfaceScene.add(surfaceGround);

const surfaceAmbient = new THREE.AmbientLight(0x11253c, 0.2);
surfaceScene.add(surfaceAmbient);
const surfaceLights = [
  new THREE.DirectionalLight(0xffd57f, 1.1),
  new THREE.DirectionalLight(0xff8866, 0.9),
  new THREE.DirectionalLight(0x8bbdff, 0.8)
];
surfaceLights.forEach((light) => surfaceScene.add(light));

function resize() {
  const systemRect = systemCanvas.getBoundingClientRect();
  const surfaceRect = surfaceCanvas.getBoundingClientRect();
  systemRenderer.setSize(systemRect.width, systemRect.height, false);
  surfaceRenderer.setSize(surfaceRect.width, surfaceRect.height, false);
  systemCamera.aspect = systemRect.width / systemRect.height;
  surfaceCamera.aspect = surfaceRect.width / surfaceRect.height;
  systemCamera.updateProjectionMatrix();
  surfaceCamera.updateProjectionMatrix();
}
window.addEventListener("resize", resize);
resize();

function integrateChaos(stepDir) {
  const stepDt = DT * stepDir;
  const accelerations = bodies.map(() => new THREE.Vector3());

  for (let i = 0; i < bodies.length; i += 1) {
    for (let j = i + 1; j < bodies.length; j += 1) {
      const bi = bodies[i];
      const bj = bodies[j];
      const delta = new THREE.Vector3().subVectors(bj.position, bi.position);
      const distSq = Math.max(delta.lengthSq(), 2.4);
      const dist = Math.sqrt(distSq);
      const forceMag = G / distSq;
      const dir = delta.multiplyScalar(1 / dist);

      accelerations[i].addScaledVector(dir, forceMag * bj.mass);
      accelerations[j].addScaledVector(dir, -forceMag * bi.mass);
    }
  }

  bodies.forEach((body, index) => {
    if (body.isStar) {
      chaosNoise.set(
        Math.sin(simDays * 0.72 + index) * 0.002,
        Math.cos(simDays * 0.53 + index * 2.1) * 0.002,
        Math.sin(simDays * 0.48 + index * 1.3) * 0.002
      );
      accelerations[index].add(chaosNoise);
    }
    body.velocity.addScaledVector(accelerations[index], stepDt);
    body.position.addScaledVector(body.velocity, stepDt);
  });
}

function computeMetrics() {
  const planet = bodies[3];
  const starFlux = bodies
    .slice(0, 3)
    .map((star) => {
      const d = star.position.distanceTo(planet.position);
      return (star.mass * 8) / (d * d + 1);
    })
    .reduce((a, b) => a + b, 0);

  const temperature = Math.round(-105 + starFlux * 10.5);
  const radiation = Math.round(Math.max(0, starFlux * 4.8 + Math.abs(temperature) * 0.2));
  const chaos = temperature > 90 || temperature < -95;
  return { temperature, radiation, chaos, starFlux };
}

function getCivilizationStage(days, chaos) {
  if (chaos) return "Стирание / дегидратация";
  const cycle = ((days % 1400) + 1400) % 1400;
  if (cycle < 220) return "Восстановление архивов";
  if (cycle < 480) return "Технократический подъем";
  if (cycle < 860) return "Космическая индустриализация";
  if (cycle < 1160) return "Софонная эпоха";
  return "Подготовка миграции";
}

function updateHud(metrics) {
  const totalDays = simDays + manualOffset;
  const current = new Date(startDate.getTime() + totalDays * 86400000);
  simDateEl.textContent = current.toISOString().slice(0, 10);
  modeEl.textContent = speed === 0 ? "Пауза" : speed === 1 ? "Реалтайм" : `${speed > 0 ? "+" : ""}${speed}x`;

  tempEl.textContent = `${metrics.temperature} °C`;
  radEl.textContent = `${metrics.radiation} ед.`;

  const stage = getCivilizationStage(totalDays, metrics.chaos);
  civEl.textContent = stage;

  const era = metrics.chaos ? "ЭПОХА ХАОСА" : metrics.temperature > 35 || metrics.temperature < -35 ? "Нестабильная эра" : "Стабильная эра";
  eraEl.textContent = era;
  eraEl.className = metrics.chaos ? "danger" : era.includes("Нестабиль") ? "warning" : "";

  eventLogEl.textContent = metrics.chaos
    ? "Лог: температура вышла за пределы выживания. Цивилизация стирается и откатывается к базовому уровню."
    : "Лог: состояние временно устойчиво. Трисолярцы пытаются спрогнозировать следующий хаотический разворот системы.";
}

function update3DViews(metrics) {
  bodies.forEach((body) => {
    const mesh = bodyMeshes.get(body.name);
    mesh.position.copy(body.position);
    if (!body.isStar) {
      mesh.rotation.y += 0.015;
      mesh.scale.setScalar(metrics.chaos ? 1.08 : 1);
    }
  });

  bodies.slice(0, 3).forEach((star, i) => {
    starLights[i].position.copy(star.position);
    starLights[i].intensity = 2.8 + Math.sin(simDays * 0.4 + i) * 0.4;
  });

  const t = simDays * 0.09;
  const camRadius = 65;
  systemCamera.position.set(Math.cos(t) * camRadius, 24 + Math.sin(t * 0.35) * 8, Math.sin(t) * camRadius);
  systemCamera.lookAt(0, 0, 0);

  const planetPos = planetMesh.position.clone();
  const nearestStars = bodies.slice(0, 3);
  surfaceCamera.position.copy(planetPos).add(new THREE.Vector3(0, 1.2, 0));
  const lookTarget = planetPos.clone().add(new THREE.Vector3(Math.sin(t) * 10, 2, Math.cos(t) * 10));
  surfaceCamera.lookAt(lookTarget);

  nearestStars.forEach((star, i) => {
    const dir = star.position.clone().sub(planetPos).normalize();
    surfaceLights[i].position.copy(dir.multiplyScalar(100));
    surfaceLights[i].intensity = metrics.chaos ? 1.2 : 0.7;
  });

  surfaceScene.background = new THREE.Color(metrics.chaos ? 0x220917 : 0x020510);
}

function stepSimulation() {
  const direction = speed === 0 ? 0 : Math.sign(speed);
  const steps = Math.abs(speed);

  if (direction !== 0) {
    for (let i = 0; i < steps; i += 1) {
      integrateChaos(direction);
      simDays += 0.22 * direction;
    }
  }

  const metrics = computeMetrics();
  updateHud(metrics);
  update3DViews(metrics);

  systemRenderer.render(systemScene, systemCamera);
  surfaceRenderer.render(surfaceScene, surfaceCamera);
  requestAnimationFrame(stepSimulation);
}

document.querySelectorAll("button[data-speed]").forEach((button) => {
  button.addEventListener("click", () => {
    speed = Number(button.dataset.speed);
    document.querySelectorAll("button[data-speed]").forEach((btn) => btn.classList.remove("active"));
    button.classList.add("active");
  });
});

document.querySelector('button[data-speed="1"]').classList.add("active");

scrubber.addEventListener("input", () => {
  manualOffset = Number(scrubber.value);
});

stepSimulation();
