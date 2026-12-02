"use client";

import { useEffect, useRef, useState } from "react";
import { daeguBounds, inside, type Coordinate } from "./pedestrian-graph";

type LatLng = { lat(): number; lng(): number };
type MapView = { setCenter(position: LatLng): void; setZoom(zoom: number): void; destroy?(): void };
type Marker = { setMap(map: MapView | null): void };
type Maps = {
  LatLng: new (lat: number, lng: number) => LatLng;
  LatLngBounds: new (southwest: LatLng, northeast: LatLng) => object;
  Map: new (element: HTMLElement, options: object) => MapView;
  Marker: new (options: object) => Marker;
  Event: {
    addListener(map: MapView, event: "click", callback: (event: { coord: LatLng }) => void): object;
    removeListener(listener: object): void;
  };
};
type NaverWindow = Window & { naver?: { maps: Maps }; navermap_authFailure?: () => void };

export function NaverPicker({ clientId, start, end, step, onOpen, onPick, onUseOsm }: {
  clientId?: string;
  start: Coordinate | null;
  end: Coordinate | null;
  step: "start" | "end" | null;
  onOpen: () => void;
  onPick: (point: Coordinate) => void;
  onUseOsm: () => void;
}) {
  const [opened, setOpened] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [message, setMessage] = useState("");
  const container = useRef<HTMLDivElement>(null);
  const recenter = useRef<(() => void) | null>(null);
  const points = useRef({ start, end });
  const updateMarkers = useRef<(() => void) | null>(null);
  const select = useRef(onPick);
  useEffect(() => { select.current = onPick; }, [onPick]);
  useEffect(() => {
    points.current = { start, end };
    updateMarkers.current?.();
  }, [start, end]);

  useEffect(() => {
    if (!opened || !clientId || !container.current) return;
    const element = container.current;
    const browser = window as NaverWindow;
    const originalFailure = browser.navermap_authFailure;
    let active = true;
    let failed = false;
    let script: HTMLScriptElement | undefined;
    let destroy: (() => void) | undefined;
    function error(reason: string) {
      if (!active) return;
      failed = true;
      setState("error");
      setMessage(reason);
    }
    const authFailure = () => error("네이버 지도를 사용할 수 없습니다.");
    browser.navermap_authFailure = authFailure;

    function initialize() {
      if (!active || failed) return;
      const maps = browser.naver?.maps;
      if (!maps?.Map) {
        error("네이버 지도를 열지 못했습니다.");
        return;
      }
      try {
        const bounds = new maps.LatLngBounds(new maps.LatLng(daeguBounds.south, daeguBounds.west),
          new maps.LatLng(daeguBounds.north, daeguBounds.east));
        const map = new maps.Map(element, {
          center: new maps.LatLng(35.8714, 128.6014), zoom: 11,
          minZoom: 9, maxZoom: 20, maxBounds: bounds, zoomControl: true, scaleControl: true,
        });
        const markers: Partial<Record<"start" | "end", { marker: Marker; point: Coordinate }>> = {};
        updateMarkers.current = () => {
          for (const target of ["start", "end"] as const) {
            const point = points.current[target];
            const entry = markers[target];
            if (point && entry && entry.point.lat === point.lat && entry.point.lng === point.lng) continue;
            entry?.marker.setMap(null);
            delete markers[target];
            if (!point) continue;
            const marker = new maps.Marker({
              map, position: new maps.LatLng(point.lat, point.lng), title: target === "start" ? "출발지" : "목적지",
            });
            markers[target] = { marker, point };
          }
        };
        updateMarkers.current();
        recenter.current = () => {
          map.setCenter(new maps.LatLng(35.891, 128.612));
          map.setZoom(16);
        };
        const listener = maps.Event.addListener(map, "click", ({ coord }) => {
          const point = { lat: coord.lat(), lng: coord.lng() };
          if (!inside(point, daeguBounds)) {
            setMessage("대구 탐색 범위 안의 지점을 선택해 주세요.");
            return;
          }
          select.current(point);
          setMessage("");
        });
        destroy = () => {
          maps.Event.removeListener(listener);
          Object.values(markers).forEach(({ marker }) => marker.setMap(null));
          map.destroy?.();
          element.replaceChildren();
        };
        setState("ready");
      } catch {
        error("네이버 지도를 열지 못했습니다.");
      }
    }

    if (browser.naver?.maps?.Map) initialize();
    else {
      script = document.createElement("script");
      script.async = true;
      script.src = "https://oapi.map.naver.com/openapi/v3/maps.js?ncpKeyId=" + encodeURIComponent(clientId);
      script.onload = initialize;
      script.onerror = () => error("네이버 지도에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.");
      document.head.append(script);
    }
    const timer = window.setTimeout(() => {
      if (!destroy && !failed) error("네이버 지도 응답이 늦어지고 있습니다. 인터넷 연결을 확인해 주세요.");
    }, 15_000);
    return () => {
      active = false;
      window.clearTimeout(timer);
      script?.remove();
      destroy?.();
      recenter.current = null;
      updateMarkers.current = null;
      if (browser.navermap_authFailure === authFailure) browser.navermap_authFailure = originalFailure;
    };
  }, [clientId, opened, attempt]);

  return (
    <section aria-labelledby="naver-map-title" className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="naver-map-title" className="text-lg font-extrabold">네이버 지도에서 지점 선택</h2>
        {opened && state === "ready" && (
          <button type="button" className="scenario-button" onClick={() => recenter.current?.()}>경북대 보기</button>
        )}
      </div>
      {!clientId ? (
        <div className="mt-3 rounded-lg bg-slate-50 px-3 py-3 text-sm leading-relaxed break-keep text-slate-700">
          네이버 지도를 사용할 수 없습니다. 아래 보행로 지도에서 지점을 선택할 수 있습니다.
        </div>
      ) : !opened ? (
        <div className="mt-3 space-y-2">
          <p className="text-sm text-slate-700">지도를 열고 출발지와 목적지를 차례로 누르세요.</p>
          <button type="button" className="scenario-button" onClick={() => { onOpen(); setOpened(true); }}>네이버 지도 열기</button>
        </div>
      ) : (
        <>
          {state === "ready" && step && (
            <p className="mt-2 text-sm font-semibold text-slate-800">
              {step === "start" ? "1. 지도에서 출발지를 선택하세요." : "2. 지도에서 목적지를 선택하세요."}
            </p>
          )}
          <div ref={container} aria-label="대구 네이버 지도" className={`mt-3 h-80 rounded-xl bg-slate-50 sm:h-[26rem] ${state === "error" ? "hidden" : ""}`} />
          <p role="status" className="mt-2 text-sm break-keep text-slate-700">
            {state === "loading" ? "네이버 지도를 불러오는 중입니다." : message}
          </p>
          {state === "error" && <button type="button" className="scenario-button mt-2" onClick={() => {
            setMessage("");
            setState("loading");
            setAttempt((previous) => previous + 1);
          }}>다시 시도</button>}
        </>
      )}
      {(!clientId || !opened || state === "error") && (
        <a href="#osm-route-map" onClick={onUseOsm} className="mt-3 inline-block text-sm font-semibold text-emerald-900 underline">
          아래 보행로 지도에서 선택
        </a>
      )}
    </section>
  );
}
