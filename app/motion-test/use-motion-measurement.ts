"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createSession, motionCsv, recordMotion, snapshot, type MotionSnapshot } from "./motion-data";
import {
  createGpsSession, gpsCsv, gpsSnapshot, joinedCsv, recordGpsIssue, recordGpsPosition,
  type GpsSession, type GpsSnapshot,
} from "./gps-data";

const SIGNAL_TIMEOUT_MS = 4_000;
const UI_REFRESH_MS = 100;

type Status = "idle" | "permission" | "waiting" | "measuring" | "stopped" | "unavailable";
type MotionEventConstructor = typeof DeviceMotionEvent & {
  requestPermission?: () => Promise<PermissionState>;
};
type Session = { motion: ReturnType<typeof createSession>; gps: GpsSession | null };
type CsvKind = "motion" | "gps" | "combined";

function watchGps(session: GpsSession, epochNow: () => number) {
  const geolocation = navigator.geolocation;
  if (!geolocation) {
    recordGpsIssue(session, "unsupported", epochNow());
    return () => {};
  }

  let active = true;
  let watchId: number | undefined;
  function stop() {
    active = false;
    if (watchId !== undefined) {
      geolocation.clearWatch(watchId);
      watchId = undefined;
    }
  }
  try {
    watchId = geolocation.watchPosition(
      (position) => {
        if (active) recordGpsPosition(session, position, epochNow());
      },
      (error) => {
        if (!active) return;
        const reason = error.code === 1 ? "denied" : error.code === 3 ? "timeout" : "unavailable";
        recordGpsIssue(session, reason, epochNow());
        if (reason === "denied") stop();
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15_000 },
    );
    if (!active) stop();
  } catch {
    recordGpsIssue(session, "unavailable", epochNow());
    stop();
  }
  return stop;
}

export function useMotionMeasurement() {
  const [status, setStatus] = useState<Status>("idle");
  const [message, setMessage] = useState("");
  const [measurement, setMeasurement] = useState<MotionSnapshot | null>(null);
  const [gps, setGps] = useState<GpsSnapshot | null>(null);
  const permissionRequest = useRef<symbol | null>(null);
  const removeListeners = useRef<(() => void) | null>(null);
  const sessionRef = useRef<Session | null>(null);

  const disconnect = useCallback(() => {
    permissionRequest.current = null;
    removeListeners.current?.();
    removeListeners.current = null;
  }, []);

  const updateSnapshots = useCallback((session: Session, now: number) => {
    const motion = snapshot(session.motion, now);
    setMeasurement(motion);
    setGps(session.gps ? gpsSnapshot(session.gps, session.motion.epochOffsetMs + now, motion) : null);
  }, []);

  const finish = useCallback((nextStatus: "stopped" | "unavailable", reason: string) => {
    const session = sessionRef.current;
    if (removeListeners.current && session) {
      updateSnapshots(session, performance.now());
    }
    disconnect();
    setStatus(nextStatus);
    setMessage(reason);
  }, [disconnect, updateSnapshots]);

  useEffect(() => {
    function stopOnLeave() {
      if (permissionRequest.current || removeListeners.current) {
        finish("stopped", "측정 화면을 벗어나 측정을 중지했습니다.");
      }
    }

    function onVisibilityChange() {
      if (document.hidden) stopOnLeave();
    }

    window.addEventListener("pagehide", stopOnLeave);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.removeEventListener("pagehide", stopOnLeave);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      disconnect();
    };
  }, [disconnect, finish]);

  async function start(includeLocation: boolean) {
    if (permissionRequest.current || removeListeners.current) return;
    setMessage("");
    if (!window.isSecureContext) {
      finish("unavailable", "센서를 사용하려면 신뢰할 수 있는 HTTPS 주소에서 페이지를 열어 주세요.");
      return;
    }
    const motionEvent = window.DeviceMotionEvent as MotionEventConstructor | undefined;
    if (!motionEvent) {
      finish("unavailable", "이 브라우저에서 모션 센서 기능을 지원하지 않습니다. 스마트폰의 Safari 또는 Chrome에서 열어 주세요.");
      return;
    }

    const request = Symbol();
    permissionRequest.current = request;
    setStatus("permission");
    try {
      if (typeof motionEvent.requestPermission === "function") {
        const permission = await motionEvent.requestPermission();
        if (permissionRequest.current !== request) return;
        if (permission !== "granted") {
          finish("unavailable", "모션 센서 권한이 거부되었습니다. 브라우저의 사이트 설정에서 동작 센서를 허용한 뒤 다시 시도해 주세요.");
          return;
        }
      }
    } catch {
      if (permissionRequest.current === request) {
        finish("unavailable", "모션 센서 권한을 확인하지 못했습니다. 브라우저의 사이트 설정과 HTTPS 연결을 확인한 뒤 다시 시도해 주세요.");
      }
      return;
    }

    permissionRequest.current = null;
    const motion = createSession(performance.now(), Date.now());
    const location = includeLocation ? createGpsSession(motion.startedAtEpochMs) : null;
    const session = { motion, gps: location };
    sessionRef.current = session;
    updateSnapshots(session, motion.startedAt);
    setStatus("waiting");

    function onMotion(event: DeviceMotionEvent) {
      recordMotion(motion, event, performance.now());
    }

    function refresh() {
      const now = performance.now();
      const lastReading = motion.lastReadingAt ?? motion.startedAt;
      const waitingForLocationPermission = motion.lastReadingAt === null && location?.status === "waiting";
      const timeout = waitingForLocationPermission ? 15_000 : SIGNAL_TIMEOUT_MS;
      if (now - lastReading >= timeout) {
        const receivedEvents = motion.lastEventAt !== null &&
          (motion.lastReadingAt === null || motion.lastEventAt > motion.lastReadingAt);
        finish("unavailable", receivedEvents
          ? "센서 이벤트가 도착했지만 가속도와 회전 속도 값이 비어 있습니다. 기기의 센서 지원 및 브라우저의 센서 설정을 확인해 주세요."
          : "센서 이벤트가 도착하지 않았습니다. 스마트폰에서 이 화면을 열고 브라우저의 동작 센서 설정을 확인해 주세요.");
        return;
      }
      if (motion.lastReadingAt !== null) setStatus("measuring");
      updateSnapshots(session, now);
    }

    window.addEventListener("devicemotion", onMotion, { passive: true });
    const timer = window.setInterval(refresh, UI_REFRESH_MS);
    const stopGps = location ? watchGps(location, () => motion.epochOffsetMs + performance.now()) : null;
    removeListeners.current = () => {
      window.removeEventListener("devicemotion", onMotion);
      window.clearInterval(timer);
      stopGps?.();
    };
  }

  function stop() {
    finish("stopped", "");
  }

  function reset() {
    disconnect();
    sessionRef.current = null;
    setMeasurement(null);
    setGps(null);
    setMessage("");
    setStatus("idle");
  }

  function download(kind: CsvKind) {
    const session = sessionRef.current;
    if (!session || (kind !== "gps" && session.motion.readings.length === 0)) return;

    const { motion, gps: location } = session;
    if (kind !== "motion" && (!location || removeListeners.current)) return;
    if (kind === "gps" && !location?.fixes.length) return;
    const content = kind === "motion" ? motionCsv(motion.readings)
      : kind === "gps" ? gpsCsv(location) : joinedCsv(motion.readings, location);
    const csv = new Blob([content], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(csv);
    const link = document.createElement("a");
    link.href = url;
    link.download = `wheelsafe-${kind}-${new Date(motion.startedAtEpochMs).toISOString().replace(/[:.]/g, "-")}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    // Allow Safari time to hand the local Blob URL to its download manager.
    window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }

  return { status, message, measurement, gps, start, stop, reset, download };
}
