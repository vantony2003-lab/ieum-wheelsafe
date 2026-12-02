import { GPS_ACCURACY_LIMIT_M, GPS_STALE_AFTER_MS } from "../motion-test/gps-data";

const REQUIRED_COLUMNS = [
  "elapsed_s", "accel_magnitude_m_s2", "motion_time_epoch_ms", "gps_time_epoch_ms",
  "gps_age_ms", "latitude_deg", "longitude_deg", "horizontal_accuracy_m", "gps_match_status",
];

export type LocationStatus = "missing" | "current" | "stale" | "inaccurate" | "invalid";
export const locationLabel: Record<LocationStatus, string> = {
  missing: "GPS 미수신",
  current: "GPS 최신",
  stale: "GPS 오래됨",
  inaccurate: "GPS 정확도 낮음",
  invalid: "GPS 연결 불가",
};

export type Sample = {
  id: number;
  elapsed: number;
  magnitude: number | null;
  motionTime: number;
  gpsTime: number | null;
  age: number | null;
  accuracy: number | null;
  status: LocationStatus;
  statusCode: string;
  receiptKnown: boolean;
};

type Coordinates = { lat: number; lon: number; accuracy: number };
export type Fix = {
  time: number;
  elapsed: number;
  coords: Coordinates | null;
  conflicting: boolean;
  firstSample: Sample | null;
};

function* csvRows(input: string) {
  let row: string[] = [];
  let field = "";
  let quoted = false;
  let closedQuote = false;
  for (let i = 0; i < input.length; i += 1) {
    const char = input[i];
    if (quoted) {
      if (char === '"' && input[i + 1] === '"') { field += '"'; i += 1; }
      else if (char === '"') { quoted = false; closedQuote = true; }
      else field += char;
      continue;
    }
    if (char === "," || char === "\n" || char === "\r") {
      row.push(field);
      field = "";
      closedQuote = false;
      if (char === ",") continue;
      if (char === "\r" && input[i + 1] === "\n") i += 1;
      if (row.some((value) => value.trim())) yield row;
      row = [];
    } else if (char === '"' && !field && !closedQuote) quoted = true;
    else if (char === '"' || closedQuote) throw new Error("CSV 따옴표 형식을 확인해 주세요.");
    else field += char;
  }
  if (quoted) throw new Error("닫히지 않은 따옴표가 있습니다.");
  row.push(field);
  if (row.some((value) => value.trim())) yield row;
}

function number(value?: string) {
  if (!value?.trim()) return null;
  const result = Number(value);
  return Number.isFinite(result) ? result : null;
}

function timestamp(value?: string) {
  const ms = number(value);
  return ms !== null && ms > 0 && ms <= 8.64e15 ? ms : null;
}

function coordinates(lat: number | null, lon: number | null, accuracy: number | null): Coordinates | null {
  return lat !== null && lon !== null && accuracy !== null &&
    Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && accuracy >= 0 ? { lat, lon, accuracy } : null;
}

function classify(sample: Sample, coords: Coordinates | null, declaredAge: number | null, receiptMs: number | null,
  freshness?: string, accuracyStatus?: string): LocationStatus {
  const { gpsTime, motionTime, age, accuracy, statusCode } = sample;
  if (statusCode === "no_position" || freshness === "not_received" || (gpsTime === null && !statusCode)) return "missing";
  if (gpsTime === null) return ["denied", "timeout", "unavailable", "unsupported", "invalid", "stale"].includes(statusCode)
    ? "invalid" : "missing";
  if (age < 0 || (receiptMs !== null && (!Number.isFinite(receiptMs) || receiptMs > motionTime))) return "invalid";
  if (age >= GPS_STALE_AFTER_MS || declaredAge >= GPS_STALE_AFTER_MS || freshness === "stale" || statusCode === "stale") return "stale";
  if (accuracy > GPS_ACCURACY_LIMIT_M || accuracyStatus === "low_accuracy" || statusCode === "low_accuracy") return "inaccurate";
  if (!coords || statusCode !== "matched" || (declaredAge !== null && Math.abs(declaredAge - age) > 5)) return "invalid";
  return "current";
}

export function readCombinedCsv(text: string) {
  const rows = csvRows(text.replace(/^\uFEFF/, ""));
  const header = rows.next().value;
  if (!header) throw new Error("CSV 파일이 비어 있습니다.");
  const columns = new Map(header.map((name, index) => [name.trim(), index]));
  if (columns.size !== header.length) throw new Error("이름이 같은 CSV 열이 있습니다.");
  const missing = REQUIRED_COLUMNS.filter((name) => !columns.has(name));
  if (missing.length) throw new Error("WheelSafe의 분석용 CSV가 필요합니다. 누락된 열 · " + missing.join(", "));

  const fixesByTime = new Map<number, Fix>();
  const samples: Sample[] = [];
  let skipped = 0;
  for (const row of rows) {
    const read = (name: string) => row[columns.get(name)]?.trim();
    const elapsed = number(read("elapsed_s"));
    const motionTime = timestamp(read("motion_time_epoch_ms"));
    if (row.length !== header.length || elapsed === null || elapsed < 0 || motionTime === null) { skipped += 1; continue; }
    const gpsTime = timestamp(read("gps_time_epoch_ms"));
    const magnitude = number(read("accel_magnitude_m_s2"));
    const accuracy = number(read("horizontal_accuracy_m"));
    const coords = coordinates(number(read("latitude_deg")), number(read("longitude_deg")), accuracy);
    const receipt = read("gps_received_utc");
    const receiptMs = receipt ? Date.parse(receipt) : null;
    const sample: Sample = {
      id: samples.length, elapsed, magnitude: magnitude !== null && magnitude >= 0 ? magnitude : null,
      motionTime, gpsTime, age: gpsTime === null ? null : motionTime - gpsTime,
      accuracy: accuracy !== null && accuracy >= 0 ? accuracy : null,
      status: "invalid", statusCode: read("gps_match_status") || "", receiptKnown: Boolean(receipt),
    };
    sample.status = classify(sample, coords, number(read("gps_age_ms")), receiptMs, read("gps_freshness"), read("gps_accuracy_status"));
    samples.push(sample);
    if (gpsTime === null || sample.status === "missing") continue;
    const fix = fixesByTime.get(gpsTime) ?? { time: gpsTime, elapsed: elapsed - sample.age / 1000, coords: null, conflicting: false, firstSample: null };
    // A blank coordinate in a rejected row must not replace a reported observation.
    if (coords && sample.status !== "invalid") {
      if (fix.coords && (fix.coords.lat !== coords.lat || fix.coords.lon !== coords.lon || fix.coords.accuracy !== coords.accuracy)) {
        fix.conflicting = true;
      }
      fix.coords ??= coords;
    }
    fixesByTime.set(gpsTime, fix);
  }
  samples.sort((a, b) => a.elapsed - b.elapsed || a.motionTime - b.motionTime);
  const fixes = [...fixesByTime.values()].sort((a, b) => a.time - b.time);
  for (const fix of fixes) if (fix.conflicting) fix.coords = null;
  for (const sample of samples) {
    if (sample.status !== "current") continue;
    const fix = fixesByTime.get(sample.gpsTime);
    if (!fix?.coords) sample.status = "invalid";
    else if (sample.magnitude !== null) fix.firstSample ??= sample;
  }
  const acceleration = samples.filter((sample) => sample.magnitude !== null);
  if (!acceleration.length) throw new Error("그래프를 그릴 유효한 가속도 기록이 없습니다.");
  const rms = Math.sqrt(acceleration.reduce((sum, sample) => sum + sample.magnitude ** 2, 0) / acceleration.length);
  const maximum = acceleration.reduce((best, sample) => sample.magnitude > best.magnitude ? sample : best);
  const peaks = [maximum];
  const candidates = acceleration.filter((sample, index) => sample.magnitude > 0 && sample.magnitude >= 2 * rms &&
    sample.magnitude > (acceleration[index - 1]?.magnitude ?? -1) && sample.magnitude >= (acceleration[index + 1]?.magnitude ?? -1));
  candidates.sort((a, b) => b.magnitude - a.magnitude || a.elapsed - b.elapsed);
  for (const sample of candidates) {
    if (peaks.length === 8) break;
    if (peaks.every((peak) => Math.abs(peak.elapsed - sample.elapsed) >= 0.35)) peaks.push(sample);
  }
  return { samples, acceleration, rms, maximum, peaks, fixes, fixesByTime, skipped };
}

export type MotionMapData = ReturnType<typeof readCombinedCsv>;

// Local east/north projection with a consistent metre scale for positions and accuracy radii.
export function projectFixes(fixes: Fix[]) {
  const reference = fixes.find((fix) => fix.coords)?.coords;
  if (!reference) return [];
  const radians = Math.PI / 180;
  const metresPerDegree = 6_371_000 * radians;
  return fixes.flatMap((fix) => {
    if (!fix.coords) return [];
    const { lat, lon, accuracy } = fix.coords;
    const longitudeOffset = ((lon - reference.lon + 540) % 360) - 180;
    return [{ fix, accuracy,
      x: longitudeOffset * metresPerDegree * Math.cos(reference.lat * radians),
      y: (lat - reference.lat) * metresPerDegree }];
  });
}

export function assessRoute(fixes: Fix[], points: ReturnType<typeof projectFixes>) {
  const positions = new Map(points.map((point) => [point.fix.time, point]));
  const usable = fixes.filter((fix) => fix.firstSample).length;
  const segments: [number, number][] = [];
  let run: [number, number][] = [];
  for (let index = 1; index < fixes.length; index += 1) {
    const a = positions.get(fixes[index - 1].time);
    const b = positions.get(fixes[index].time);
    if (a?.fix.firstSample && b?.fix.firstSample && b.fix.time - a.fix.time < GPS_STALE_AFTER_MS &&
        Math.hypot(b.x - a.x, b.y - a.y) > a.accuracy + b.accuracy) {
      run.push([a.fix.time, b.fix.time]);
    } else {
      if (run.length >= 3) segments.push(...run);
      run = [];
    }
  }
  if (run.length >= 3) segments.push(...run);
  const reason = usable < 5 ? "사용 가능한 GPS 갱신이 5개 미만입니다."
    : !segments.length ? "연속 관측의 이동량이 수평 오차 범위를 뚜렷하게 벗어나지 않거나 갱신 간격이 깁니다." : "";
  return { reason, segments: reason ? [] : segments };
}

export function relativeTime(seconds: number) {
  return seconds.toFixed(3) + "초";
}

export function clockTime(epochMs: number) {
  return new Date(epochMs).toLocaleTimeString("ko-KR", {
    hour12: false, hour: "2-digit", minute: "2-digit", second: "2-digit", fractionalSecondDigits: 3,
  });
}
