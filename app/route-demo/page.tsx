"use client";

import { useState } from "react";
import Link from "next/link";
import { VibrationChart } from "../vibration-chart";
import {
  buildings, constructionZones, demoRiskLimit, getScenarioRoutes, lawns, mapSize,
  places, recommendRoute, walkways, type Scenario,
} from "../campus-data";

const [start, destination] = places;
const scenarioReasons: Record<Scenario, string> = {
  normal: "B 경로는 정상 통행 상태입니다.",
  construction: "B 경로가 공사로 차단되었고, A 경로의 가상 위험도는 시연 기준 이상입니다.",
  detourClosed: "B와 C 경로가 차단되었고, 남은 A 경로의 가상 위험도는 시연 기준 이상입니다.",
};

function RouteIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="size-5">
      <circle cx="6" cy="18" r="2.5" />
      <circle cx="18" cy="6" r="2.5" />
      <path d="M8.5 18H16a3 3 0 0 0 0-6H8a3 3 0 0 1 0-6h7.5" />
    </svg>
  );
}

export default function RouteDemoPage() {
  const [scenario, setScenario] = useState<Scenario>("normal");
  const [routeId, setRouteId] = useState<string | null>(null);
  const [hazardId, setHazardId] = useState<string | null>(null);
  const routes = getScenarioRoutes(scenario);
  const recommended = recommendRoute(routes);
  const selected = routes.find((route) => route.id === routeId && route.passable) ?? recommended;
  const hazardRoute = routes.find((route) => route.hazards.some((item) => item.id === hazardId));
  const hazard = hazardRoute?.hazards.find((item) => item.id === hazardId);
  const mapRoutes = routes.filter((route) => route.id !== selected?.id);
  if (selected) mapRoutes.push(selected);
  const activeZones = constructionZones.filter((zone) =>
    routes.some((route) => route.id === zone.routeId && !route.passable));

  function changeScenario(nextScenario: Scenario) {
    setScenario(nextScenario);
    setRouteId(null);
    setHazardId(null);
  }

  function selectRoute(id: string) {
    setRouteId(id);
    setHazardId(null);
  }

  function selectHazard(id: string, itemId: string) {
    if (routes.some((route) => route.id === id && route.passable)) setRouteId(id);
    setHazardId(itemId);
  }

  return (
    <>
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-8">
          <div className="flex items-center gap-2.5">
            <span className="grid size-9 place-items-center rounded-xl bg-emerald-800 text-white"><RouteIcon /></span>
            <span className="text-xl font-extrabold tracking-tight">이음</span>
          </div>
          <Link href="/" className="scenario-button inline-flex min-h-11 items-center">홈으로</Link>
          <span className="inline-flex items-center gap-2 rounded-full bg-amber-50 px-3 py-1.5 text-sm font-bold text-amber-900 ring-1 ring-amber-200">
            <span className="size-2 rounded-full bg-amber-600" aria-hidden="true" />
            가상 데이터 기반 시뮬레이션
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pt-6 pb-10 sm:px-8 sm:pt-8">
        <h1 className="text-2xl leading-tight font-extrabold tracking-tight break-keep sm:text-4xl">가상 경로 시뮬레이션</h1>
        <p className="mt-2 text-sm leading-relaxed break-keep text-slate-600">
          A·B·C의 거리와 위험도는 발표를 위해 미리 설정한 가상 예시입니다. 이 값으로 공사 시 추천이 어떻게 바뀌는지 보여 줍니다.
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          <div className="flex items-center gap-2">
            <span className="endpoint-label">출발</span>
            <span className="font-bold">{start.name}</span>
          </div>
          <span aria-hidden="true" className="text-slate-500">→</span>
          <div className="flex items-center gap-2">
            <span className="endpoint-label">도착</span>
            <span className="font-bold">{destination.name}</span>
          </div>
        </div>

        <section aria-labelledby="map-title" className="mt-5 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-5">
            <h2 id="map-title" className="font-extrabold">가상 캠퍼스 지도</h2>
            <p className="text-sm leading-relaxed break-keep text-slate-700">시연용 지도이며 실제 경북대 지형과 무관합니다.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 bg-slate-50 px-4 py-3 sm:px-5" role="group" aria-label="공사 시뮬레이션">
            <button type="button" className="scenario-button scenario-trigger" disabled={scenario !== "normal"} onClick={() => changeScenario("construction")}>
              B 경로 공사 발생
            </button>
            {scenario !== "normal" && (
              <button type="button" className="scenario-button" disabled={scenario === "detourClosed"} onClick={() => changeScenario("detourClosed")}>
                C 경로 차단
              </button>
            )}
            <button type="button" className="scenario-button" onClick={() => changeScenario("normal")}>초기화</button>
          </div>
          <div className="border-t border-slate-200 px-4 py-3 sm:px-5">
            <p
              role="status"
              className={`rounded-xl border px-4 py-3 text-base leading-relaxed font-extrabold break-keep ${!recommended
                ? "border-rose-300 bg-rose-50 text-rose-950"
                : scenario === "construction"
                  ? "border-amber-300 bg-amber-100 text-amber-950"
                  : "border-emerald-200 bg-emerald-50 text-emerald-950"}`}
            >
              {!recommended
                ? "경고 · 시연 기준을 충족하는 경로 없음"
                : scenario === "construction"
                  ? `B 경로 공사 발생 · 대체 경로 ${recommended.id} 안내 중`
                  : `현재 추천 경로 ${recommended.id}`}
            </p>
          </div>
          <div className="map-surface border-y border-slate-200">
            <div className="relative mx-auto max-w-[860px]">
              <svg role="img" aria-label="정문과 중앙도서관을 연결하는 가상 캠퍼스 보행로와 경로" viewBox={`0 0 ${mapSize.width} ${mapSize.height}`} className="block w-full">
                <defs>
                  <pattern id="map-grid" width="24" height="24" patternUnits="userSpaceOnUse">
                    <circle cx="2" cy="2" r="1" fill="#c5d6cc" />
                  </pattern>
                </defs>
                <rect width="100%" height="100%" fill="url(#map-grid)" />
                {lawns.map((lawn) => (
                  <g key={lawn.x}>
                    <rect x={lawn.x} y={lawn.y} width={lawn.width} height={lawn.height} rx="11" fill="#d5e9da" stroke="#bdd7c8" />
                    {lawn.label && <text x={lawn.x + lawn.width / 2} y={lawn.y + 37} className="map-label" fill="#355f47">{lawn.label}</text>}
                  </g>
                ))}
                {buildings.map((building) => (
                  <g key={building.x}>
                    <rect x={building.x} y={building.y} width={building.width} height={building.height} rx="9" fill="#dce4eb" stroke="#b6c4d0" />
                    <text x={building.x + building.width / 2} y={building.y + building.height / 2 + 5} className="map-label" fill="#43556a">{building.name}</text>
                  </g>
                ))}
                <g fill="none" stroke="#fff" strokeWidth="18" strokeLinecap="round" strokeLinejoin="round">
                  {walkways.map((path) => <path key={path} d={path} />)}
                </g>
                {mapRoutes.map((route) => (
                  <path
                    key={route.id}
                    data-route={route.id}
                    d={route.path}
                    fill="none"
                    stroke={route.color}
                    strokeWidth={route.id === selected?.id ? 8 : 5}
                    strokeOpacity={route.id === selected?.id ? 1 : 0.56}
                    strokeDasharray={route.passable ? undefined : "8 7"}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                ))}
                {routes.flatMap((route) => route.hazards.map((item) => (
                  <path key={item.id} d={item.segment} stroke="#b51631" strokeWidth={item.id === hazardId ? 11 : 8} strokeLinecap="round" />
                )))}
                {activeZones.map((zone) => (
                  <path key={zone.routeId} d={zone.segment} fill="none" stroke="#a54b08" strokeWidth="9" strokeDasharray="6 5" strokeLinecap="round" />
                ))}
                {places.map((place) => (
                  <g key={place.name}>
                    <rect x={place.x - 57} y={place.y - 39} width="114" height="25" rx="8" fill="#fff" stroke="#cbd5e1" />
                    <text x={place.x} y={place.y - 21} className="map-label" fill="#162b40">{place.mapLabel}</text>
                    <circle cx={place.x} cy={place.y} r="9" fill="#172e42" stroke="#fff" strokeWidth="3" />
                  </g>
                ))}
              </svg>
              {activeZones.map((zone) => (
                <span
                  key={zone.routeId}
                  role="img"
                  aria-label={`경로 ${zone.routeId} ${zone.routeId === "B" ? "공사 " : ""}통행 불가 표식`}
                  className="pointer-events-none absolute grid size-5 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-md border border-white bg-amber-800 text-white shadow-sm sm:size-8"
                  style={{ left: `${zone.x / mapSize.width * 100}%`, top: `${zone.y / mapSize.height * 100}%` }}
                >
                  <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-3.5 sm:size-5">
                    <path d="M3 15h18v-6H3zM7 15v4m10-4v4M7 9l4 6m2-6 4 6" />
                  </svg>
                </span>
              ))}
              {routes.flatMap((route) => route.hazards.map((item, index) => (
                <button
                  key={item.id}
                  type="button"
                  className="hazard-marker"
                  style={{ left: `${item.x / mapSize.width * 100}%`, top: `${item.y / mapSize.height * 100}%` }}
                  aria-label={`지도 경로 ${route.id} 위험 구간 ${index + 1} · ${item.type}`}
                  aria-pressed={hazardId === item.id}
                  aria-controls="hazard-detail"
                  onClick={() => selectHazard(route.id, item.id)}
                >
                  <span aria-hidden="true">!</span>
                </button>
              )))}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-sm font-semibold text-slate-800 sm:px-5">
            {routes.map((route) => (
              <span key={route.id} className="flex items-center gap-2">
                <span className="h-1 w-4 rounded-full" style={{ background: route.color }} /> 경로 {route.id}{!route.passable && " · 통행 불가"}
              </span>
            ))}
            <span className="flex items-center gap-2"><span className="h-1 w-4 rounded-full bg-[#b51631]" /> 위험 구간</span>
            <span className="flex items-center gap-2"><span className="size-3 rounded-sm border border-slate-400 bg-[#dce4eb]" /> 건물</span>
            <span className="flex items-center gap-2"><span className="h-2 w-4 rounded-full border border-slate-300 bg-white" /> 보행로</span>
          </div>
          <div id="hazard-detail" aria-live="polite" className="border-t border-slate-200 bg-slate-50 px-4 py-3 text-sm sm:px-5">
            {hazard ? (
              <>
                <p className="font-extrabold text-rose-800">경로 {hazardRoute?.id} · {hazard.type}</p>
                <p className="mt-1 text-slate-700">{hazard.description}</p>
              </>
            ) : (
              <p className="text-slate-600">지도에서 빨간 위험 구간을 선택하면 가상 노면 정보를 볼 수 있습니다.</p>
            )}
          </div>
        </section>

        <section aria-labelledby="compare-title" className="mt-7">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h2 id="compare-title" className="text-xl font-extrabold tracking-tight">경로 비교</h2>
            <p className="text-sm text-slate-600">가상 노면 위험도는 0~100점이며, 낮은 점수를 우선 비교합니다.</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {routes.map((route) => {
              const active = route.id === selected?.id;
              const status = !route.passable ? "통행 불가" : active ? "선택됨" : "선택";
              return (
                <button
                  key={route.id}
                  type="button"
                  aria-label={`경로 ${route.id} ${route.passable ? "선택" : status}`}
                  aria-pressed={active}
                  disabled={!route.passable}
                  aria-describedby={`route-metrics-${route.id}`}
                  aria-controls="route-details vibration-analysis"
                  style={{ borderColor: active ? route.color : undefined, background: active ? route.tint : undefined }}
                  className="route-card"
                  onClick={() => selectRoute(route.id)}
                >
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="grid size-8 place-items-center rounded-lg text-sm font-bold text-white" style={{ background: route.color }}>{route.id}</span>
                    <span className="font-extrabold">경로 {route.id}</span>
                    <span className="text-sm font-medium text-slate-700">{route.label}</span>
                    <span className={`ml-auto rounded-full border px-2.5 py-1 text-sm font-bold ${!route.passable ? "border-amber-300 bg-amber-50 text-amber-950" : "border-slate-200 bg-white"}`} style={{ color: active ? route.color : undefined }}>
                      {status}
                    </span>
                  </span>
                  <span id={`route-metrics-${route.id}`} className="mt-3 grid grid-cols-3 gap-2">
                    <span className="metric"><span>거리</span><strong>{route.distance}m</strong></span>
                    <span className="metric"><span>노면 위험도</span><strong>{route.risk}<small>/100</small></strong></span>
                    <span className="metric"><span>위험 구간</span><strong>{route.hazards.length}곳</strong></span>
                  </span>
                </button>
              );
            })}
          </div>
          <div id="route-details" className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3">
            <h3 className="mr-1 text-sm font-extrabold">{selected ? `경로 ${selected.id} 위험 구간` : "선택된 경로 없음"}</h3>
            {selected?.hazards.map((item, index) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={hazardId === item.id}
                aria-controls="hazard-detail"
                onClick={() => selectHazard(selected.id, item.id)}
                className="hazard-chip"
              >
                {index + 1}. {item.type}
              </button>
            ))}
            {hazard && hazardRoute?.id === selected?.id && <p className="w-full pt-1 text-sm text-slate-700">{hazard.description}</p>}
          </div>

          <aside id="recommendation-result" aria-labelledby="recommendation-title" className={`mt-4 flex items-start gap-3 rounded-xl border px-4 py-4 sm:items-center ${recommended ? "border-emerald-200 bg-emerald-50 text-emerald-950" : "border-amber-200 bg-amber-50 text-amber-950"}`}>
            <span aria-hidden="true" className={`grid size-9 shrink-0 place-items-center rounded-full font-bold text-white ${recommended ? "bg-emerald-800" : "bg-amber-800"}`}>{recommended ? "✓" : "!"}</span>
            <div>
              <h3 id="recommendation-title" className="font-extrabold">
                {recommended ? `경로 ${recommended.id} 추천` : "현재 안전 기준을 충족하는 경로를 확인할 수 없습니다"}
              </h3>
              <p className="mt-1 text-sm leading-relaxed break-keep">
                {scenarioReasons[scenario]}{recommended && ` 통행 가능하고 가상 위험도가 ${demoRiskLimit} 미만인 경로 중 ${recommended.id} 경로의 위험도(${recommended.risk}/100)가 가장 낮습니다.`}
              </p>
              <p className="mt-2 text-sm leading-relaxed break-keep">
                가상 데이터 기반의 규칙으로 추천합니다. 위험도 {demoRiskLimit} 미만은 시연용 임의 기준입니다. 실제 통행 안전을 보장하지 않습니다.
              </p>
            </div>
          </aside>
        </section>
        <VibrationChart route={selected} />
      </main>
    </>
  );
}
