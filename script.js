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
const sctx = systemCanvas.getContext("2d");
const pctx = surfaceCanvas.getContext("2d");

const startDate = new Date("0225-01-01T00:00:00Z");
let simDays = 0;
let speed = 1;
let manualOffset = 0;

const stars = [
  { radius: 110, speed: 0.01, phase: 0, color: "#ffdd87", size: 11 },
  { radius: 170, speed: -0.007, phase: Math.PI * 0.9, color: "#ff8e6e", size: 9 },
  { radius: 240, speed: 0.005, phase: Math.PI * 1.8, color: "#9cc4ff", size: 8 }
];

const planet = { radius: 300, speed: 0.009, phase: Math.PI / 4, size: 6 };

function projectedOrbitPoint(cx, cy, radius, angle, tilt = 0.52) {
  return {
    x: cx + Math.cos(angle) * radius,
    y: cy + Math.sin(angle) * radius * tilt,
    z: Math.sin(angle)
  };
}

function getSimulationMetrics(totalDays) {
  const starAngles = stars.map((star) => star.phase + totalDays * star.speed);
  const points = starAngles.map((a, i) => projectedOrbitPoint(0, 0, stars[i].radius, a, 0.65));

  const proximity =
    1 / (Math.abs(points[0].x - points[1].x) + 70) +
    1 / (Math.abs(points[1].x - points[2].x) + 70) +
    1 / (Math.abs(points[2].x - points[0].x) + 70);

  const wave =
    Math.sin(totalDays * 0.035) * 35 +
    Math.sin(totalDays * 0.013 + 1.4) * 20 +
    Math.sin(totalDays * 0.0022) * 70;

  const temperature = Math.round(-45 + wave + proximity * 12000);
  const radiation = Math.max(0, Math.round(15 + proximity * 1800 + Math.abs(wave) * 0.9));
  const chaos = temperature > 85 || temperature < -90;

  return { temperature, radiation, chaos };
}

function getCivilizationStage(days, chaos) {
  if (chaos) return "Коллапс / дегидратация";

  const cycle = ((days % 1200) + 1200) % 1200;
  if (cycle < 180) return "Восстановление баз знаний";
  if (cycle < 360) return "Ранний аграрно-индустриальный";
  if (cycle < 620) return "Квантовая навигация";
  if (cycle < 900) return "Орбитальная инженерия";
  return "Подготовка переселения";
}

function getEraText(metrics) {
  if (metrics.chaos) return "ЭПОХА ХАОСА";
  if (metrics.temperature > 40 || metrics.temperature < -40) return "Нестабильная эра";
  return "Стабильная эра";
}

function updateHUD(metrics) {
  const current = new Date(startDate.getTime() + (simDays + manualOffset) * 86400000);
  simDateEl.textContent = current.toISOString().slice(0, 10);
  modeEl.textContent = speed === 0 ? "Пауза" : speed === 1 ? "Реалтайм" : `${speed > 0 ? "+" : ""}${speed}x`;

  tempEl.textContent = `${metrics.temperature} °C`;
  radEl.textContent = `${metrics.radiation} ед.`;

  const stage = getCivilizationStage(simDays + manualOffset, metrics.chaos);
  civEl.textContent = stage;

  const era = getEraText(metrics);
  eraEl.textContent = era;
  eraEl.className = metrics.chaos ? "danger" : era.includes("Нестабиль") ? "warning" : "";

  if (metrics.chaos) {
    eventLogEl.textContent =
      "Лог: Температура вышла за диапазон выживания. Поверхность стерилизована, города Трисоляриса уничтожены. Цивилизация откатывается.";
  } else {
    eventLogEl.textContent =
      "Лог: Система в допустимых пределах. Трисолярцы продолжают развитие и вычисляют траектории для избегания следующего хаоса.";
  }
}

function drawSystem(totalDays, metrics) {
  const w = systemCanvas.width;
  const h = systemCanvas.height;
  const cx = w / 2;
  const cy = h / 2 + 20;

  sctx.clearRect(0, 0, w, h);

  sctx.fillStyle = "rgba(0,255,195,0.08)";
  for (let i = 0; i < 150; i += 1) {
    sctx.fillRect((i * 73) % w, (i * 127) % h, 1.1, 1.1);
  }

  sctx.strokeStyle = "rgba(0,255,195,0.25)";
  sctx.lineWidth = 1;
  stars.forEach((star) => {
    sctx.beginPath();
    sctx.ellipse(cx, cy, star.radius, star.radius * 0.52, 0, 0, Math.PI * 2);
    sctx.stroke();
  });

  const starPoints = stars.map((star) => projectedOrbitPoint(cx, cy, star.radius, star.phase + totalDays * star.speed));
  const planetPoint = projectedOrbitPoint(cx, cy, planet.radius, planet.phase + totalDays * planet.speed);

  sctx.beginPath();
  sctx.ellipse(cx, cy, planet.radius, planet.radius * 0.52, 0, 0, Math.PI * 2);
  sctx.strokeStyle = "rgba(0,180,255,0.35)";
  sctx.stroke();

  const drawOrder = [...starPoints.map((p, i) => ({ ...p, type: "star", i })), { ...planetPoint, type: "planet" }].sort(
    (a, b) => a.z - b.z
  );

  drawOrder.forEach((body) => {
    sctx.beginPath();
    if (body.type === "star") {
      const star = stars[body.i];
      sctx.fillStyle = star.color;
      sctx.shadowBlur = 18;
      sctx.shadowColor = star.color;
      sctx.arc(body.x, body.y, star.size, 0, Math.PI * 2);
      sctx.fill();
    } else {
      sctx.fillStyle = metrics.chaos ? "#ff5d8f" : "#6cf2ff";
      sctx.shadowBlur = 12;
      sctx.shadowColor = sctx.fillStyle;
      sctx.arc(body.x, body.y, planet.size, 0, Math.PI * 2);
      sctx.fill();
    }
  });

  sctx.shadowBlur = 0;
}

function drawSurface(totalDays, metrics) {
  const w = surfaceCanvas.width;
  const h = surfaceCanvas.height;
  pctx.clearRect(0, 0, w, h);

  const sky = pctx.createLinearGradient(0, 0, 0, h);
  if (metrics.chaos) {
    sky.addColorStop(0, "#2a0a1c");
    sky.addColorStop(1, "#090209");
  } else {
    sky.addColorStop(0, "#041423");
    sky.addColorStop(1, "#03080f");
  }
  pctx.fillStyle = sky;
  pctx.fillRect(0, 0, w, h);

  const horizon = h * 0.72;
  pctx.fillStyle = metrics.chaos ? "#2b0d1b" : "#0a1e1d";
  pctx.beginPath();
  pctx.moveTo(0, horizon);
  for (let x = 0; x <= w; x += 12) {
    const y = horizon + Math.sin(x * 0.03 + totalDays * 0.015) * 7 + Math.sin(x * 0.01) * 4;
    pctx.lineTo(x, y);
  }
  pctx.lineTo(w, h);
  pctx.lineTo(0, h);
  pctx.closePath();
  pctx.fill();

  const sunsVisible = metrics.chaos ? 3 : 1 + ((Math.floor(totalDays / 120) % 3 + 3) % 3);
  for (let i = 0; i < sunsVisible; i += 1) {
    const angle = totalDays * 0.01 + i * 1.6;
    const x = w * 0.5 + Math.cos(angle) * (220 - i * 40);
    const y = 75 + Math.sin(angle * 0.8) * 30 + i * 14;
    pctx.beginPath();
    pctx.fillStyle = ["#ffd37f", "#ff9168", "#85b6ff"][i];
    pctx.shadowBlur = 16;
    pctx.shadowColor = pctx.fillStyle;
    pctx.arc(x, y, 16 - i * 2.5, 0, Math.PI * 2);
    pctx.fill();
  }
  pctx.shadowBlur = 0;
}

function frame() {
  simDays += speed * 0.06;
  const totalDays = simDays + manualOffset;
  const metrics = getSimulationMetrics(totalDays);

  drawSystem(totalDays, metrics);
  drawSurface(totalDays, metrics);
  updateHUD(metrics);

  requestAnimationFrame(frame);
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

frame();
