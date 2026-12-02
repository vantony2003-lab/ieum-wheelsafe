const GRAVITY_FILTER_SECONDS = 0.75;
const GRAVITY_SETTLE_MS = 600;
const SENSOR_GAP_MS = 1_000;
export const SAMPLE_GAP_MS = 250;
export const CHART_WINDOW_MS = 8_000;

type Vector = { x: number; y: number; z: number };
type PartialVector = { [Axis in keyof Vector]: number | null };
type Rotation = { alpha: number | null; beta: number | null; gamma: number | null };
type MotionSource = "native" | "estimated";

export type MotionReading = {
  elapsedMs: number;
  timestampMs: number;
  timestampSource: "event" | "received";
  acceleration: Vector | null;
  deviceAcceleration: PartialVector;
  accelerationWithGravity: PartialVector;
  intervalMs: number | null;
  accelerationIntervalMs: number | null;
  magnitude: number | null;
  rotation: Rotation;
  source: MotionSource | null;
};

type GravityEstimate = { value: Vector; startedAt: number; updatedAt: number };

export function createSession(startedAt: number, startedAtEpochMs: number) {
  return {
    startedAt,
    startedAtEpochMs,
    epochOffsetMs: startedAtEpochMs - startedAt,
    readings: [] as MotionReading[],
    gravity: null as GravityEstimate | null,
    lastEventAt: null as number | null,
    lastReadingAt: null as number | null,
    firstAccelerationAt: null as number | null,
    lastAccelerationAt: null as number | null,
    sampleGapCount: 0,
    accelerationGapCount: 0,
    accelerationCount: 0,
    peakIndex: null as number | null,
    sumSquared: 0,
    sources: new Set<MotionSource>(),
    receivedRotation: false,
  };
}

type Session = ReturnType<typeof createSession>;

export function finite(value: number | null | undefined) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function readAxes(value: DeviceMotionEventAcceleration | null): PartialVector {
  return { x: finite(value?.x), y: finite(value?.y), z: finite(value?.z) };
}

function completeVector({ x, y, z }: PartialVector): Vector | null {
  return x === null || y === null || z === null ? null : { x, y, z };
}

function estimateLinearAcceleration(session: Session, raw: Vector, now: number): Vector | null {
  const gravity = session.gravity;
  if (!gravity || now - gravity.updatedAt > SENSOR_GAP_MS) {
    session.gravity = { value: raw, startedAt: now, updatedAt: now };
    return null;
  }

  // A time-based low-pass filter estimates the slowly changing gravity vector.
  const weight = 1 - Math.exp(-(now - gravity.updatedAt) / (1000 * GRAVITY_FILTER_SECONDS));
  const { value } = gravity;
  value.x += (raw.x - value.x) * weight;
  value.y += (raw.y - value.y) * weight;
  value.z += (raw.z - value.z) * weight;
  gravity.updatedAt = now;

  if (now - gravity.startedAt < GRAVITY_SETTLE_MS) return null;
  return { x: raw.x - value.x, y: raw.y - value.y, z: raw.z - value.z };
}

export function recordMotion(session: Session, event: DeviceMotionEvent, receivedAt: number) {
  const eventTime = finite(event.timeStamp);
  // Normalize Safari versions that use Unix time for event timestamps.
  const eventAt = eventTime !== null && eventTime > 1e12 ? eventTime - session.epochOffsetMs : eventTime;
  const validEventTime = eventAt !== null && eventAt > 0 && eventAt <= receivedAt + 2;
  const sampledAt = validEventTime ? Math.min(eventAt, receivedAt) : receivedAt;
  const elapsedMs = sampledAt - session.startedAt;
  const previous = session.readings.at(-1);
  if (elapsedMs < 0 || (previous && elapsedMs < previous.elapsedMs)) return;
  session.lastEventAt = receivedAt;

  const deviceAcceleration = readAxes(event.acceleration);
  const accelerationWithGravity = readAxes(event.accelerationIncludingGravity);
  const direct = completeVector(deviceAcceleration);
  const raw = completeVector(accelerationWithGravity);
  // Keep the estimate ready even while the browser supplies linear acceleration.
  const estimated = raw ? estimateLinearAcceleration(session, raw, sampledAt) : null;
  const acceleration = direct ?? estimated;
  const source = direct ? "native" : estimated ? "estimated" : null;
  const rotation = {
    alpha: finite(event.rotationRate?.alpha),
    beta: finite(event.rotationRate?.beta),
    gamma: finite(event.rotationRate?.gamma),
  };
  const hasRotation = rotation.alpha !== null || rotation.beta !== null || rotation.gamma !== null;
  const hasAcceleration = Object.values(deviceAcceleration).some((value) => value !== null) ||
    Object.values(accelerationWithGravity).some((value) => value !== null);
  if (!hasAcceleration && !hasRotation) return;

  const magnitude = acceleration ? Math.hypot(acceleration.x, acceleration.y, acceleration.z) : null;
  const intervalMs = previous ? elapsedMs - previous.elapsedMs : null;
  const accelerationIntervalMs = acceleration && session.lastAccelerationAt !== null
    ? sampledAt - session.lastAccelerationAt : null;
  session.readings.push({
    elapsedMs, timestampMs: session.startedAtEpochMs + elapsedMs,
    timestampSource: validEventTime ? "event" : "received",
    acceleration, deviceAcceleration, accelerationWithGravity, magnitude, rotation, source,
    intervalMs, accelerationIntervalMs,
  });
  session.lastReadingAt = receivedAt;
  if (intervalMs !== null && intervalMs >= SAMPLE_GAP_MS) session.sampleGapCount += 1;
  if (accelerationIntervalMs !== null && accelerationIntervalMs >= SAMPLE_GAP_MS) session.accelerationGapCount += 1;
  session.receivedRotation ||= hasRotation;

  if (magnitude !== null && source !== null) {
    session.firstAccelerationAt ??= sampledAt;
    session.lastAccelerationAt = sampledAt;
    session.accelerationCount += 1;
    session.sumSquared += magnitude ** 2;
    if (session.peakIndex === null || magnitude > session.readings[session.peakIndex].magnitude) {
      session.peakIndex = session.readings.length - 1;
    }
    session.sources.add(source);
  }
}

export function snapshot(session: Session, now: number) {
  const elapsedMs = now - session.startedAt;
  const fromMs = Math.max(0, elapsedMs - CHART_WINDOW_MS);
  const { accelerationCount, firstAccelerationAt, lastAccelerationAt, readings } = session;
  let fromIndex = readings.length;
  while (fromIndex > 0 && readings[fromIndex - 1].elapsedMs >= fromMs) fromIndex -= 1;
  const interval = firstAccelerationAt === null || lastAccelerationAt === null
    ? 0 : lastAccelerationAt - firstAccelerationAt;
  const latest = readings.at(-1) ?? null;
  const peakReading = session.peakIndex === null ? null : readings[session.peakIndex];
  let peakWindow: { fromMs: number; readings: MotionReading[] } | null = null;
  if (peakReading && peakReading.elapsedMs < fromMs) {
    const start = Math.max(0, peakReading.elapsedMs - CHART_WINDOW_MS / 2);
    let first = session.peakIndex;
    let end = first + 1;
    while (first > 0 && readings[first - 1].elapsedMs >= start) first -= 1;
    while (end < readings.length && readings[end].elapsedMs <= start + CHART_WINDOW_MS) end += 1;
    peakWindow = { fromMs: start, readings: readings.slice(first, end) };
  }

  return {
    elapsedMs,
    count: readings.length,
    accelerationCount,
    sampleGapCount: session.sampleGapCount,
    accelerationGapCount: session.accelerationGapCount,
    accelerationAgeMs: now - (lastAccelerationAt ?? session.startedAt),
    hz: interval > 0 ? ((accelerationCount - 1) * 1000) / interval : null,
    peak: peakReading?.magnitude ?? null,
    peakReading,
    peakWindow,
    rms: accelerationCount ? Math.sqrt(session.sumSquared / accelerationCount) : null,
    sources: [...session.sources],
    receivedRotation: session.receivedRotation,
    latest,
    recent: readings.slice(fromIndex),
  };
}

export type MotionSnapshot = ReturnType<typeof snapshot>;

export const MOTION_CSV_COLUMNS = [
  "elapsed_s", "accel_x_m_s2", "accel_y_m_s2", "accel_z_m_s2", "accel_magnitude_m_s2",
  "gyro_alpha_deg_s", "gyro_beta_deg_s", "gyro_gamma_deg_s", "acceleration_source",
  "motion_timestamp_utc", "motion_time_epoch_ms", "motion_time_source",
  "sample_interval_ms", "sample_gap", "acceleration_interval_ms", "acceleration_gap",
  "device_accel_x_m_s2", "device_accel_y_m_s2", "device_accel_z_m_s2",
  "gravity_included_x_m_s2", "gravity_included_y_m_s2", "gravity_included_z_m_s2",
];

export function utc(ms: number) {
  return new Date(ms).toISOString();
}

export function milliseconds(value: number | null) {
  return value?.toFixed(3);
}

function gapFlag(intervalMs: number | null) {
  return intervalMs === null ? null : Number(intervalMs >= SAMPLE_GAP_MS);
}

export function motionCsvRow(reading: MotionReading) {
  const { elapsedMs, timestampMs, timestampSource, acceleration, magnitude, rotation, source,
    intervalMs, accelerationIntervalMs, deviceAcceleration, accelerationWithGravity } = reading;
  return [
    (elapsedMs / 1000).toFixed(6),
    acceleration?.x, acceleration?.y, acceleration?.z, magnitude,
    rotation.alpha, rotation.beta, rotation.gamma, source,
    utc(timestampMs), milliseconds(timestampMs), timestampSource,
    milliseconds(intervalMs), gapFlag(intervalMs),
    milliseconds(accelerationIntervalMs), gapFlag(accelerationIntervalMs),
    deviceAcceleration.x, deviceAcceleration.y, deviceAcceleration.z,
    accelerationWithGravity.x, accelerationWithGravity.y, accelerationWithGravity.z,
  ];
}

export function motionCsv(readings: MotionReading[]) {
  return csvFile(MOTION_CSV_COLUMNS, readings.map(motionCsvRow));
}

export function csvFile(columns: string[], rows: (string | number | null | undefined)[][]) {
  return [columns.join(","), ...rows.map((row) => row.join(",")), ""].join("\r\n");
}
