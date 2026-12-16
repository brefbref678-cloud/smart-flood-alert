/* SMART FLOOD — GoGo Board 7 + Firebase Live Dashboard */
"use strict";

const $ = (id) => document.getElementById(id);

const GOGO_VENDOR_ID = 0x0461;
const GOGO_PRODUCT_ID = 0x0020;
const REPORT_LENGTH = 63;
const REPORT_TYPE_DEVICE = 0;
const BOARD_TYPE_GOGO7 = 6;

const REG = Object.freeze({
  SENSOR1: 1,
  SENSOR2: 3,
  BOARD_TYPE: 17,
  TEMPERATURE: 60,
  HUMIDITY: 61
});

const isMac = !!navigator.hid;

let device = null;
let voiceEnabled = false;
let lastConditionKey = null;
let lastLoggedKey = null;
let reportCount = 0;
let rainRaw = null;
let waterRaw = null;
let temperatureC = null;
let humidityRH = null;
let rainLevel = null;
let waterLevel = null;
let waterCandidate = null;
let waterConfirm = 0;
let demoMode = false;
let validReportSeen = false;

const RAIN = [
  { label: "ไม่มีฝน", chip: "NORMAL", desc: "ยังไม่ตรวจพบฝน", css: "ok" },
  { label: "ฝนเล็กน้อย", chip: "LIGHT RAIN", desc: "เริ่มตรวจพบฝน ควรติดตามสภาพอากาศ", css: "watch" },
  { label: "ฝนปานกลาง", chip: "MODERATE RAIN", desc: "มีฝนตกปานกลาง ควรเฝ้าระวัง", css: "watch" },
  { label: "ฝนตกหนัก", chip: "HEAVY RAIN", desc: "ฝนตกหนัก ควรติดตามระดับน้ำอย่างใกล้ชิด", css: "danger" }
];

const WATER = [
  { label: "ปกติ", chip: "NORMAL", desc: "ระดับน้ำอยู่ในเกณฑ์ปกติ", css: "ok" },
  { label: "เฝ้าระวัง", chip: "WATCH", desc: "ตรวจพบระดับน้ำเริ่มสูงขึ้น", css: "watch" },
  { label: "เตือนภัย", chip: "WARNING", desc: "ระดับน้ำสูง ควรเตรียมพร้อม", css: "danger" },
  { label: "อันตราย", chip: "DANGER", desc: "ระดับน้ำอยู่ในขั้นอันตราย", css: "danger" }
];

function setStatus(title, message, icon = "ℹ️") {
  if ($("connectionHint")) $("connectionHint").textContent = message;
  if ($("connectionText") && title === "ERROR") {
    $("connectionText").textContent = "CONNECTION ERROR";
  }
  if (icon === "⚠️") showToast(message);
}

function updateClock() {
  if ($("clock")) {
    $("clock").textContent = new Date().toLocaleTimeString("th-TH");
  }
}

window.setInterval(updateClock, 1000);
updateClock();

function addLog(message) {
  const body = $("historyBody");
  if (!body) return;

  const empty = body.querySelector(".empty-cell");
  if (empty) empty.parentElement.remove();

  const row = document.createElement("tr");
  const values = [
    new Date().toLocaleTimeString("th-TH"),
    rainLevel === null ? "—" : RAIN[rainLevel].label,
    waterLevel === null ? "—" : WATER[waterLevel].label,
    message,
    demoMode ? "DEMO" : (isMac ? "GoGo Board 7" : "Firebase")
  ];

  values.forEach((value) => {
    const cell = document.createElement("td");
    cell.textContent = value;
    row.appendChild(cell);
  });

  body.prepend(row);
}

function setConnection(connected) {
  if ($("connectionDot")) {
    $("connectionDot").classList.toggle("connected", connected);
  }
  if ($("connectionText")) {
    $("connectionText").textContent = connected
      ? "CONNECTED · WAITING FOR DATA"
      : "DISCONNECTED";
  }
  if ($("connectBtn")) $("connectBtn").disabled = connected;
  if ($("disconnectBtn")) $("disconnectBtn").disabled = !connected;
  if ($("dataSource")) {
    $("dataSource").textContent = connected
      ? "CONNECTED · WAITING FOR VALID REPORT"
      : "NO SENSOR DATA";
  }
}

function showToast(message) {
  const toast = $("toast");
  if (!toast) return;

  toast.textContent = message;
  toast.classList.add("show");
  window.setTimeout(() => toast.classList.remove("show"), 2800);
}

function speakThai(message) {
  if (!voiceEnabled || !("speechSynthesis" in window)) return;

  window.speechSynthesis.cancel();

  const utterance = new SpeechSynthesisUtterance(message);
  utterance.lang = "th-TH";
  utterance.rate = 0.9;

  const thaiVoice = window.speechSynthesis.getVoices()
    .find((voice) => voice.lang.toLowerCase().startsWith("th"));

  if (thaiVoice) utterance.voice = thaiVoice;
  window.speechSynthesis.speak(utterance);
}

function setVoice(enabled) {
  voiceEnabled = enabled;

  if ($("speechToggle")) {
    $("speechToggle").setAttribute("aria-pressed", String(enabled));
  }
  if ($("speechState")) {
    $("speechState").textContent = enabled
      ? "เปิดเสียงแจ้งเตือนแล้ว"
      : "ปิดเสียงแจ้งเตือน";
  }
  if (!enabled && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
}

if ($("speechToggle")) {
  $("speechToggle").addEventListener("click", () => setVoice(!voiceEnabled));
}

if ($("testSpeechBtn")) {
  $("testSpeechBtn").addEventListener("click", () => {
    setVoice(true);
    speakThai("ยินดีต้อนรับสู่ระบบสมาร์ทฟลัด ระบบตรวจวัดและแจ้งเตือนภัยน้ำท่วม");
  });
}

function calculateRainLevel(value) {
  if (value < 250) return 0;
  if (value < 450) return 1;
  if (value < 800) return 2;
  return 3;
}

function calculateRawWaterLevel(value) {
  if (value < 266) return 0;
  if (value < 360) return 1;
  if (value < 400) return 2;
  return 3;
}

function updateWaterLevel(rawLevel) {
  if (rawLevel === waterCandidate) {
    waterConfirm += 1;
  } else {
    waterCandidate = rawLevel;
    waterConfirm = 1;
  }

  if (waterConfirm >= 3) waterLevel = waterCandidate;
}

function getOverallCondition() {
  if (waterLevel === 3) return {
    code: "DANGER",
    title: "ระดับน้ำอยู่ในขั้นอันตราย",
    message: "ควรแจ้งเตือนผู้เกี่ยวข้องและติดตามสถานการณ์อย่างใกล้ชิด",
    risk: "DANGER",
    speech: "ประกาศเตือนภัย ระดับน้ำอยู่ในขั้นอันตราย"
  };

  if (waterLevel === 2) return {
    code: "WARNING",
    title: "ระดับน้ำเริ่มสูง",
    message: "ควรเตรียมพร้อมและเฝ้าติดตามระดับน้ำ",
    risk: "WARNING",
    speech: "คำเตือน ระดับน้ำเริ่มสูง โปรดเตรียมพร้อม"
  };

  if (waterLevel === 1) return {
    code: "WATCH",
    title: "เฝ้าระวังระดับน้ำ",
    message: "ตรวจพบระดับน้ำเริ่มสูงขึ้น",
    risk: "WATCH",
    speech: "ขณะนี้ระดับน้ำเริ่มสูงขึ้น โปรดเฝ้าระวัง"
  };

  if (rainLevel === 3) return {
    code: "WARNING",
    title: "ฝนตกหนัก",
    message: "ควรติดตามระดับน้ำอย่างใกล้ชิด",
    risk: "WARNING",
    speech: "คำเตือน ขณะนี้ฝนกำลังตกหนัก"
  };

  if (rainLevel === 2) return {
    code: "WATCH",
    title: "ฝนตกปานกลาง",
    message: "ควรเฝ้าระวังสถานการณ์ฝนและระดับน้ำ",
    risk: "WATCH",
    speech: "ขณะนี้ฝนตกปานกลาง โปรดเฝ้าระวัง"
  };

  if (rainLevel === 1) return {
    code: "WATCH",
    title: "เริ่มมีฝนตก",
    message: "ระบบตรวจพบฝน ควรติดตามสถานการณ์",
    risk: "WATCH",
    speech: "ขณะนี้เริ่มมีฝนตก โปรดติดตามสถานการณ์"
  };

  return {
    code: "NORMAL",
    title: "สถานการณ์ปกติ",
    message: "ระบบกำลังตรวจวัดฝนและระดับน้ำอย่างต่อเนื่อง",
    risk: "NORMAL",
    speech: "สถานการณ์กลับเข้าสู่ภาวะปกติ"
  };
}

function setChip(id, text, css) {
  const el = $(id);
  if (!el) return;

  el.textContent = text;
  el.className = `status-chip ${css || "neutral"}`;
}

function updateEnvironmentCards() {
  if ($("tempValue")) {
    $("tempValue").textContent =
      temperatureC === null ? "—" : String(temperatureC);
  }

  if ($("humidityValue")) {
    $("humidityValue").textContent =
      humidityRH === null ? "—" : String(humidityRH);
  }

  setChip(
    "tempStatus",
    temperatureC === null ? "NO DATA" : "LIVE",
    temperatureC === null ? "neutral" : "ok"
  );

  setChip(
    "humidityStatus",
    humidityRH === null ? "NO DATA" : "LIVE",
    humidityRH === null ? "neutral" : "ok"
  );

  if ($("tempDescription")) {
    $("tempDescription").textContent = temperatureC === null
      ? "รอข้อมูลจากเซนเซอร์"
      : "ข้อมูลอุณหภูมิจาก GoGo Board 7";
  }

  if ($("humidityDescription")) {
    $("humidityDescription").textContent = humidityRH === null
      ? "รอข้อมูลจากเซนเซอร์"
      : "ข้อมูลความชื้นจาก GoGo Board 7";
  }
}

function updateDashboard() {
  updateEnvironmentCards();

  if (rainLevel === null || waterLevel === null) {
    if ($("rainValue")) {
      $("rainValue").textContent =
        rainRaw === null ? "รอข้อมูล" : RAIN[calculateRainLevel(rainRaw)].label;
    }

    if ($("waterValue")) {
      $("waterValue").textContent =
        waterRaw === null ? "รอข้อมูล" : WATER[calculateRawWaterLevel(waterRaw)].label;
    }

    setChip(
      "rainStatus",
      rainRaw === null ? "NO DATA" : RAIN[calculateRainLevel(rainRaw)].chip,
      rainRaw === null ? "neutral" : RAIN[calculateRainLevel(rainRaw)].css
    );

    setChip(
      "waterStatus",
      waterLevel === null ? "CONFIRMING" : WATER[waterLevel].chip,
      waterLevel === null ? "neutral" : WATER[waterLevel].css
    );

    if ($("rainDescription")) {
      $("rainDescription").textContent = rainRaw === null
        ? "รอข้อมูลจากเซนเซอร์"
        : `${RAIN[calculateRainLevel(rainRaw)].desc} · Raw ${rainRaw}`;
    }

    if ($("waterDescription")) {
      $("waterDescription").textContent = waterRaw === null
        ? "รอข้อมูลจากเซนเซอร์"
        : `Raw ${waterRaw} · ยืนยันระดับ ${Math.min(waterConfirm, 3)}/3 ครั้ง`;
    }

    if ($("overallCode")) $("overallCode").textContent = "—";
    if ($("overallTitle")) $("overallTitle").textContent = "กำลังยืนยันข้อมูลระดับน้ำ";
    if ($("overallMessage")) {
      $("overallMessage").textContent =
        "ต้องได้รับระดับน้ำเดิม 3 รายงานติดต่อกันก่อนประเมินสถานการณ์";
    }
    if ($("alertLevel")) $("alertLevel").textContent = "WAITING";
    if ($("blueLed")) $("blueLed").classList.remove("on");
    if ($("redLed")) $("redLed").classList.remove("on");

    return;
  }

  const r = RAIN[rainLevel];
  const w = WATER[waterLevel];

  if ($("rainValue")) $("rainValue").textContent = r.label;
  if ($("waterValue")) $("waterValue").textContent = w.label;

  setChip("rainStatus", r.chip, r.css);
  setChip("waterStatus", w.chip, w.css);

  if ($("rainDescription")) {
    $("rainDescription").textContent = `${r.desc} · Raw ${rainRaw}`;
  }

  if ($("waterDescription")) {
    $("waterDescription").textContent =
      `${w.desc} · Raw ${waterRaw} · ยืนยัน ${Math.min(waterConfirm, 3)}/3 ครั้ง`;
  }

  const condition = getOverallCondition();

  if ($("overallCode")) $("overallCode").textContent = condition.code;
  if ($("overallTitle")) $("overallTitle").textContent = condition.title;
  if ($("overallMessage")) $("overallMessage").textContent = condition.message;
  if ($("alertLevel")) $("alertLevel").textContent = condition.risk;

  const orb = $("overallOrb");

  if (orb) {
    orb.className = "overall-orb";

    if (condition.risk === "WATCH") orb.classList.add("watch-orb");

    if (condition.risk === "WARNING" || condition.risk === "DANGER") {
      orb.classList.add("danger-orb");
    }
  }

  if ($("blueLed")) {
    $("blueLed").classList.toggle("on", condition.risk === "NORMAL");
  }

  if ($("redLed")) {
    $("redLed").classList.toggle("on", condition.risk !== "NORMAL");
  }

  const key = `${rainLevel}-${waterLevel}`;

  if (key !== lastLoggedKey) {
    addLog(condition.title);
    lastLoggedKey = key;
  }

  if (
    lastConditionKey !== null &&
    key !== lastConditionKey &&
    condition.risk !== "NORMAL"
  ) {
    speakThai(condition.speech);
  }

  lastConditionKey = key;
}

function readU16BE(view, offset) {
  if (offset < 0 || offset + 1 >= view.byteLength) {
    throw new RangeError("Register อยู่นอก HID report");
  }

  return view.getUint16(offset, false);
}

function updateRawInspector(data, bytes) {
  reportCount += 1;

  if ($("reportCount")) {
    $("reportCount").textContent = `${reportCount} REPORTS`;
  }

  if ($("rawOutput")) {
    const hex = Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, "0").toUpperCase())
      .join(" ");

    $("rawOutput").textContent =
      `Report ${reportCount}\nLength: ${data.byteLength} bytes\nType: ${bytes[0]}\nHEX: ${hex}`;
  }
}

function processReport(data) {
  if (!data || data.byteLength !== REPORT_LENGTH) {
    console.warn("HID report length ไม่ตรงกับโปรโตคอล GoGo 7", data?.byteLength);
    return;
  }

  const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  updateRawInspector(data, bytes);

  if (bytes[REG.BOARD_TYPE] !== BOARD_TYPE_GOGO7) return;
  if (bytes[0] !== REPORT_TYPE_DEVICE) return;

  try {
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);

    const nextRain = readU16BE(view, REG.SENSOR1);
    const nextWater = readU16BE(view, REG.SENSOR2);
    const nextTemp = view.getUint8(REG.TEMPERATURE);
    const nextHumidity = view.getUint8(REG.HUMIDITY);

    if (nextTemp > 125) throw new RangeError("Temperature register out of expected range");
    if (nextHumidity > 100) throw new RangeError("Humidity register out of expected range");

    rainRaw = nextRain;
    waterRaw = nextWater;
    temperatureC = nextTemp;
    humidityRH = nextHumidity;
    rainLevel = calculateRainLevel(rainRaw);

    updateWaterLevel(calculateRawWaterLevel(waterRaw));
    validReportSeen = true;

  } catch (error) {
    console.error("ถอดรหัส GoGo Board report ไม่สำเร็จ", error);
    if ($("dataSource")) $("dataSource").textContent = "INVALID SENSOR REPORT";
    setStatus("ERROR", `ข้อมูลเซนเซอร์ไม่ผ่านการตรวจสอบ: ${error.message}`, "⚠️");
    return;
  }

  if ($("dataSource")) $("dataSource").textContent = "GOGO BOARD 7 · LIVE DATA";
  if ($("connectionText")) $("connectionText").textContent = "CONNECTED · LIVE";

  updateDashboard();

  if (window.FloodFirebase && !demoMode && validReportSeen) {
    window.dispatchEvent(new CustomEvent("smartflood:sensor-update", {
      detail: {
        rain: rainRaw,
        water: waterRaw,
        temperature: temperatureC,
        humidity: humidityRH,
        rainLevel: rainLevel,
        waterLevel: waterLevel,
        timestamp: Date.now()
      }
    }));
  }
}

function isGoGoDevice(candidate) {
  return candidate &&
    candidate.vendorId === GOGO_VENDOR_ID &&
    candidate.productId === GOGO_PRODUCT_ID;
}

function isRawHidInterface(candidate) {
  return isGoGoDevice(candidate) &&
    Array.isArray(candidate.collections) &&
    candidate.collections.some(
      (collection) => collection.usagePage === 0xFF00
    );
}

async function connectBoard() {
  if (!window.isSecureContext) {
    setStatus("ERROR", "WebHID ต้องเปิดผ่าน HTTPS หรือ localhost", "⚠️");
    return;
  }

  if (!navigator.hid) {
    setStatus("ERROR", "WebHID ต้องใช้ Chrome หรือ Edge บน macOS", "⚠️");
    return;
  }

  try {
    const available = await navigator.hid.getDevices();
    let board = available.find(isRawHidInterface);

    if (!board) {
      const selected = await navigator.hid.requestDevice({
        filters: [{
          vendorId: GOGO_VENDOR_ID,
          productId: GOGO_PRODUCT_ID
        }]
      });

      board = selected.find(isRawHidInterface);
    }

    if (!board) {
      throw new Error("ไม่พบ Raw HID interface ของ GoGo Board 7");
    }

    device = board;

    if (!device.opened) await device.open();

    device.oninputreport = (event) => processReport(event.data);

    setConnection(true);

    if ($("connectionHint")) {
      $("connectionHint").textContent = "เชื่อมต่อแล้ว · กำลังรอ Type-0 sensor report";
    }

    showToast("เปิดการเชื่อมต่อ GoGo Board 7 แล้ว");

  } catch (error) {
    console.error(error);
    device = null;
    setConnection(false);
    setStatus("ERROR", error.message || "เชื่อมต่อบอร์ดไม่สำเร็จ", "⚠️");
  }
}

async function disconnectBoard() {
  try {
    if (device) {
      device.oninputreport = null;
      if (device.opened) await device.close();
      device = null;
    }
  } catch (error) {
    console.error("ปิดการเชื่อมต่อไม่สำเร็จ", error);
  }

  resetSensorState();
  setConnection(false);
  setStatus("WAITING", "ยกเลิกการเชื่อมต่อแล้ว", "⏳");
}

function resetSensorState() {
  rainRaw = null;
  waterRaw = null;
  temperatureC = null;
  humidityRH = null;
  rainLevel = null;
  waterLevel = null;
  waterCandidate = null;
  waterConfirm = 0;
  validReportSeen = false;
  lastConditionKey = null;
  lastLoggedKey = null;
  reportCount = 0;

  if ($("reportCount")) $("reportCount").textContent = "0 REPORTS";
  if ($("rawOutput")) $("rawOutput").textContent = "รอรับ HID input report…";

  updateDashboard();
}

function stopDemo() {
  demoMode = false;

  if ($("modeBanner")) $("modeBanner").classList.add("hidden");
  if ($("demoBtn")) $("demoBtn").disabled = false;

  resetSensorState();

  if (device) {
    setStatus("CONNECTED", "กลับมาแสดงข้อมูลจาก GoGo Board", "🔌");
  } else {
    setConnection(false);
    setStatus("WAITING", "หยุดโหมดทดลองแล้ว กรุณาเชื่อมต่อ GoGo Board", "⏳");
  }
}

function startDemo() {
  if (device) {
    showToast("กรุณาตัดการเชื่อมต่อบอร์ดก่อนเริ่ม DEMO");
    return;
  }

  demoMode = true;

  if ($("modeBanner")) $("modeBanner").classList.remove("hidden");
  if ($("demoBtn")) $("demoBtn").disabled = true;
  if ($("dataSource")) $("dataSource").textContent = "DEMO · SIMULATED";

  rainRaw = 520;
  waterRaw = 370;
  temperatureC = null;
  humidityRH = null;
  rainLevel = calculateRainLevel(rainRaw);
  waterLevel = 2;
  waterConfirm = 3;

  updateDashboard();
  setStatus("DEMO MODE", "กำลังแสดงข้อมูลจำลอง ไม่ใช่ข้อมูลจากบอร์ดจริง", "🧪");
}

if ($("connectBtn")) {
  $("connectBtn").addEventListener("click", connectBoard);
}

if ($("disconnectBtn")) {
  $("disconnectBtn").addEventListener("click", disconnectBoard);
}

if ($("demoBtn")) {
  $("demoBtn").addEventListener("click", startDemo);
}

if ($("stopDemoBtn")) {
  $("stopDemoBtn").addEventListener("click", stopDemo);
}

if ($("clearHistoryBtn")) {
  $("clearHistoryBtn").addEventListener("click", () => {
    if ($("historyBody")) {
      $("historyBody").innerHTML =
        '<tr><td colspan="5" class="empty-cell">ยังไม่มีเหตุการณ์</td></tr>';
    }
    lastLoggedKey = null;
  });
}

if (navigator.hid) {
  navigator.hid.addEventListener("disconnect", (event) => {
    if (device && event.device === device) {
      device = null;
      resetSensorState();
      setConnection(false);
      setStatus("WAITING", "GoGo Board ถูกถอดออกจากระบบ", "⚠️");
    }
  });
}

// Receive live data from Firebase on iPhone.
window.addEventListener("smartflood:remote-data", (event) => {
  const data = event.detail;

  if (
    !data ||
    !Number.isFinite(data.rain) ||
    !Number.isFinite(data.water) ||
    !Number.isInteger(data.rainLevel) ||
    !Number.isInteger(data.waterLevel) ||
    data.rainLevel < 0 || data.rainLevel > 3 ||
    data.waterLevel < 0 || data.waterLevel > 3
  ) {
    console.warn("SMART FLOOD: Invalid remote sensor data");
    return;
  }

  demoMode = false;

  rainRaw = data.rain;
  waterRaw = data.water;
  temperatureC = Number.isFinite(data.temperature) ? data.temperature : null;
  humidityRH = Number.isFinite(data.humidity) ? data.humidity : null;
  rainLevel = data.rainLevel;
  waterLevel = data.waterLevel;
  waterCandidate = data.waterLevel;
  waterConfirm = 3;
  validReportSeen = true;

  if ($("dataSource")) $("dataSource").textContent = "FIREBASE · LIVE DATA";
  if ($("connectionDot")) $("connectionDot").classList.add("connected");
  if ($("connectionText")) $("connectionText").textContent = "CONNECTED · FIREBASE LIVE";
  if ($("connectionHint")) $("connectionHint").textContent = "รับข้อมูลสดจาก Firebase";

  updateDashboard();
});

// Initialize device-specific dashboard state.
if (isMac) {
  setConnection(false);
  setStatus("WAITING", "กรุณาเชื่อมต่อ GoGo Board เพื่อเริ่มตรวจวัด", "⏳");
} else {
  setConnection(false);

  if ($("connectBtn")) $("connectBtn").disabled = true;

  if ($("dataSource")) $("dataSource").textContent = "FIREBASE · WAITING FOR DATA";
  if ($("connectionText")) $("connectionText").textContent = "WAITING · FIREBASE";

  setStatus("WAITING", "กำลังรอข้อมูลจาก Firebase...", "⏳");
}

updateDashboard();
