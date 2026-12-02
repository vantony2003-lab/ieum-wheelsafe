"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { canCheckServiceRoads, createServiceRouter, findUnverifiedRoute, serviceEvidence } from "./diagnostics/service-road-audit";
import { prepareRouter, type Endpoint } from "./endpoint-routing";
import { HazardReports, type HazardReport, type ReportDraft, type ReportInput } from "./hazard-reports";
import { NaverPicker } from "./naver-picker";
import type { Gap, Projection } from "./network-inspection";
import { OsmPilotMap } from "./osm-pilot-map";
import { describeOsmWay } from "./osm-way-types";
import { groupRouteSegments } from "./route-segments";
import { withRoutingTags } from "./routing-tags";
import { ROUTING_VERSION } from "./version";
import snapshot from "./knu-osm.json";
import evidence from "./diagnostics/osm-evidence.json";
import { buildGraph, inside, pilotBounds, SNAP_LIMIT_METRES, type Coordinate, type PedestrianData } from "./pedestrian-graph";

type Target = "start" | "end";
type Choice = { point: Coordinate; source: "naver" | "osm" | "gps" | "example"; edgeId?: string };
type Plan = {
  start: Choice | null;
  end: Choice | null;
  target: Target | null;
  scenario: "pilot" | "stairs" | "custom";
  submitted: boolean;
  blockedWay?: number;
};
type LocalObservation = { kind: "gps" | "camera" | "vibration"; point: Coordinate; accuracy?: number };
const data: PedestrianData = withRoutingTags(snapshot);
function loadGraph() {
  try {
    const graph = buildGraph(data);
    return { graph, router: prepareRouter(graph) };
  } catch {
    const graph = buildGraph({ source: "", checkedAt: "", nodes: [], ways: [], endpoints: null });
    return { graph, router: prepareRouter(graph) };
  }
}
const { graph, router } = loadGraph();
const dataReady = router.segmentCount > 0;
const exampleStairs = data.ways?.find((way) => way.id === 469844641 && way.tags.highway === "steps");
const demoStart = graph.nodes.get(exampleStairs?.nodes[0]);
const demoEnd = graph.nodes.get(exampleStairs?.nodes[(exampleStairs?.nodes.length ?? 0) - 1]);
const wayTags = new Map<number, Record<string, string>>();
for (const way of [...data.ways, ...evidence.ways, ...serviceEvidence.ways]) wayTags.set(way.id, way.tags);
const emptyPlan: Plan = { start: null, end: null, target: "start", scenario: "custom", submitted: false };
const noPoints: Coordinate[] = [];
let serviceRouter: ReturnType<typeof createServiceRouter>["router"];

function runRoute(start: Coordinate, end: Coordinate, blockedWay?: number, preferred?: { start?: string; end?: string }) {
  try {
    return { result: router.route(start, end, blockedWay, preferred), error: false };
  } catch {
    return { result: null, error: true };
  }
}
function examplePlan(scenario: "pilot" | "stairs", start?: Coordinate, end?: Coordinate): Plan {
  return {
    start: start ? { point: start, source: "example" } : null,
    end: end ? { point: end, source: "example" } : null,
    target: null, scenario, submitted: Boolean(start && end),
  };
}

const failure = {
  outside: ["지도 정보 부족", "길찾기는 경북대 주변에서만 지원합니다. 네이버 지도에서 ‘경북대 보기’를 누르고 두 지점을 다시 선택해 주세요."],
  unsnapped: ["주변 보행로 정보 부족", "선택한 지점 주변에 탐색에 필요한 보행로가 기록되어 있지 않습니다. 아래 보행로 지도의 회색 보행로에서 지점을 다시 선택해 주세요."],
  same: ["출발지와 목적지가 같은 연결점", "보행로 위에서 서로 떨어진 두 지점을 선택해 주세요."],
  blocked: ["시연 구간 차단으로 단절", "구간 차단을 해제하거나 다른 출발지와 목적지를 선택해 주세요."],
  stairs: ["계단을 피하는 길을 찾지 못했습니다", "지도에 기록된 길은 계단을 지나야 이어집니다. 다른 출입구나 보행로를 선택해 주세요."],
  disconnected: ["지도에서 연결된 보행로를 찾지 못했습니다", "보행로가 이어져 있다는 기록이 부족합니다. 다른 출입구를 선택하거나 현장에서 연결 여부를 확인해 주세요."],
  direction: ["이 방향으로 이어지는 길을 찾지 못했습니다", "지도에 기록된 보행 방향과 높이 조건을 적용하면 두 지점을 연결하기 어렵습니다."],
};

const sourceLabel: Record<Choice["source"], string> = { naver: "네이버 지도", osm: "OSM 지도", gps: "현재 위치", example: "시범 지점" };
const coordinateLabel = (point: Coordinate) => `${point.lat.toFixed(7)}, ${point.lng.toFixed(7)}`;

function EndpointResult({ label, endpoint, choose }: { label: string; endpoint: Endpoint; choose: (candidate: Projection) => void }) {
  const { status, connection, nearest, candidates } = endpoint;
  const segments = connection ? router.topology.components[connection.component - 1] : null;
  const alternativeCount = new Set(candidates.map((candidate) => candidate.edge.wayId)).size;
  return (
    <div className="min-w-0 rounded-lg bg-slate-50 px-3 py-2">
      <dt className="font-bold text-slate-800">{label} · {status === "snapped" ? "보행로 연결됨" : status === "outside" ? "범위 밖" : "연결 실패"}</dt>
      <dd className="mt-0.5 break-words text-slate-700 tabular-nums">
        {status === "outside" ? "탐색 데이터 범위 밖입니다."
          : connection ? (
            <>
              <span className="block font-semibold">보행망 {connection.component} · 선분 {segments.segments}개</span>
              <span className="block">연결점까지 {connection.metres.toFixed(1)}m · OSM {connection.edge.wayId}</span>
              <span className="block">{describeOsmWay(wayTags.get(connection.edge.wayId) ?? {})}</span>
              <span className="block">{coordinateLabel(connection.point)}</span>
            </>
          ) : nearest ? (
            <>
              <span>가장 가까운 보행로까지 {nearest.metres.toFixed(1)}m · OSM {nearest.edge.wayId}</span>
            </>
          ) : "연결할 보행로를 찾지 못했습니다."}
      </dd>
      {candidates.length > 0 && (
        <dd className="mt-2">
          <details>
            <summary className="cursor-pointer font-semibold text-slate-800">25m 이내 후보 · 선분 {candidates.length}개 · OSM way {alternativeCount}개</summary>
            <p className="mt-1 text-slate-700">실제로 접근할 수 있는 보행로일 때만 해당 선분으로 {label}를 옮기세요.</p>
            <ul className="mt-2 space-y-2">
              {candidates.map((candidate) => (
                <li key={candidate.edge.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-1">
                  <span>보행망 {candidate.component} · OSM {candidate.edge.wayId} · {candidate.metres.toFixed(1)}m</span>
                  {candidate.edge.id === connection?.edge.id ? <span className="font-semibold">현재 연결점</span>
                    : <button type="button" className="scenario-button" onClick={() => choose(candidate)}>{label}를 이 선분으로 옮기기</button>}
                </li>
              ))}
            </ul>
          </details>
        </dd>
      )}
    </div>
  );
}

function routeGaps(first?: number, second?: number) {
  const components = [...new Set([first, second].filter((id): id is number => id !== undefined))];
  const primary = components.length === 2 ? router.topology.nearestGap(components[0], components[1]) : null;
  const nearby = components.flatMap((id) => router.topology.nearbyGaps(id)).sort((a, b) => a.metres - b.metres);
  const seen = new Set<string>();
  const distinct = [primary, ...nearby].filter((gap): gap is Gap => {
    if (!gap) return false;
    const key = [gap.from.wayId, gap.to.wayId].sort((a, b) => a - b).join(":");
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return { gaps: distinct.slice(0, 6), count: distinct.length, primary };
}

export function DaeguRouting({ clientId, demoRequested }: { clientId?: string; demoRequested: boolean }) {
  const [plan, setPlan] = useState(() => demoRequested
    ? examplePlan("stairs", demoStart, demoEnd)
    : examplePlan("pilot", data.endpoints?.start, data.endpoints?.end));
  const [clientReady, setClientReady] = useState(false);
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  useEffect(() => setClientReady(true), []);
  const [location, setLocation] = useState<LocalObservation | null>(null);
  const [gpsMessage, setGpsMessage] = useState("");
  const [gpsPending, setGpsPending] = useState(false);
  const [reportDraft, setReportDraft] = useState<ReportDraft | null>(null);
  const [reports, setReports] = useState<HazardReport[]>([]);
  const [selectedReportId, setSelectedReportId] = useState<number | null>(null);
  const nextReportId = useRef(1);
  const gpsRequest = useRef(0);
  const result = useRef<HTMLElement>(null);
  const { target, scenario, submitted, blockedWay } = plan;
  const start = plan.start?.point ?? null;
  const end = plan.end?.point ?? null;
  const startEdge = plan.start?.edgeId;
  const endEdge = plan.end?.edgeId;
  const initial = useMemo(() => dataReady && submitted && start && end ? runRoute(start, end, undefined, { start: startEdge, end: endEdge }) : null, [submitted, start, end, startEdge, endEdge]);
  const execution = useMemo(() => initial && blockedWay ? runRoute(start, end, blockedWay, { start: startEdge, end: endEdge }) : initial, [blockedWay, start, end, initial, startEdge, endEdge]);
  const route = execution?.result;
  const path = route?.status === "route" ? route : null;
  const diagnostic = useMemo(() => {
    if (!canCheckServiceRoads(route)) return null;
    try {
      serviceRouter ??= createServiceRouter(data).router;
      return { path: findUnverifiedRoute(serviceRouter, route, blockedWay), error: false };
    } catch {
      return { path: null, error: true };
    }
  }, [route, blockedWay]);
  const candidate = diagnostic?.path;
  const displayPath = path ?? candidate;
  const segments = useMemo(() => groupRouteSegments(displayPath), [displayPath]);
  const problem = route && route.status !== "route" ? failure[route.status] : null;
  const routeError = !dataReady ? "OSM-DATA · 보행로 데이터에서 탐색 가능한 구간을 불러오지 못했습니다."
    : scenario === "stairs" && !submitted ? "DEMO-POINTS · OSM 원본에서 시연의 출발지 또는 목적지를 찾지 못했습니다."
    : execution?.error ? "ROUTE-ERROR · 경로 계산 중 오류가 발생했습니다." : null;
  const unverified = displayPath?.edges.filter((edge) => edge.unknown.length) ?? [];
  const ways = initial?.result?.status === "route" ? [...new Set(initial.result.edges.map((edge) => edge.wayId))] : [];
  const startComponent = route?.start.connection?.component;
  const endComponent = route?.end.connection?.component;
  const shared = route ? [...new Set(route.start.candidates.map((candidate) => candidate.component))]
    .filter((id) => route.end.candidates.some((candidate) => candidate.component === id)) : [];
  const gaps = useMemo(() => path || !showDiagnostics ? null : routeGaps(startComponent, endComponent), [path, showDiagnostics, startComponent, endComponent]);

  function cancelLocationRequest() {
    gpsRequest.current += 1;
    setGpsPending(false);
    setGpsMessage("");
  }

  function pick(point: Coordinate, source: "naver" | "osm") {
    cancelLocationRequest();
    setPlan((current) => {
      if (!current.target) return current;
      return {
        ...current, [current.target]: { point, source },
        target: current.target === "start" && !current.end ? "end" : null,
        scenario: "custom", submitted: false, blockedWay: undefined,
      };
    });
  }

  function pickOsm(point: Coordinate) {
    if (reportDraft) {
      if (inside(point, pilotBounds)) setReportDraft({ point });
      return;
    }
    pick(point, "osm");
  }

  function startReport() {
    cancelLocationRequest();
    setPlan((current) => current.target ? { ...current, target: null } : current);
    setReportDraft({ point: null });
  }

  function registerReport(input: ReportInput) {
    if (!reportDraft?.point) return;
    const report: HazardReport = { ...input, id: nextReportId.current++, point: reportDraft.point, status: "검토 대기" };
    setReports((current) => [...current, report]);
    setSelectedReportId(report.id);
    setReportDraft(null);
  }

  function chooseTarget(target: Target) {
    setReportDraft(null);
    setPlan((current) => ({ ...current, target }));
  }

  function openNaver() {
    setReportDraft(null);
    setPlan((current) => current.scenario === "custom" ? current : emptyPlan);
  }

  function newPlan() {
    cancelLocationRequest();
    setReportDraft(null);
    setPlan(emptyPlan);
  }

  function search() {
    if (!start || !end) return;
    cancelLocationRequest();
    setReportDraft(null);
    setPlan((current) => ({ ...current, submitted: true, target: null, blockedWay: undefined }));
    result.current?.scrollIntoView({ block: "start" });
  }

  function preset() {
    cancelLocationRequest();
    setReportDraft(null);
    setPlan(examplePlan("pilot", data.endpoints?.start, data.endpoints?.end));
    result.current?.scrollIntoView({ block: "start" });
  }

  function chooseCandidate(target: Target, candidate: Projection) {
    cancelLocationRequest();
    setReportDraft(null);
    setPlan((current) => ({ ...current, [target]: { point: candidate.point, source: "osm", edgeId: candidate.edge.id },
      target: null, scenario: "custom", submitted: true, blockedWay: undefined }));
  }

  function requestLocation() {
    setReportDraft(null);
    if (!window.isSecureContext || !navigator.geolocation) {
      setGpsMessage("현재 위치를 사용하려면 위치 기능을 지원하는 HTTPS 브라우저가 필요합니다.");
      return;
    }
    const request = ++gpsRequest.current;
    setGpsPending(true);
    setGpsMessage("현재 위치를 확인하는 중입니다.");
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      if (request !== gpsRequest.current) return;
      const point = { lat: coords.latitude, lng: coords.longitude };
      setLocation({ kind: "gps", point, accuracy: coords.accuracy });
      setGpsPending(false);
      if (!inside(point, pilotBounds) || coords.accuracy > 25) {
        setGpsMessage(`현재 위치 정확도 ${Math.round(coords.accuracy)}m · 시범 범위 밖이거나 오차가 커 출발지를 설정하지 않았습니다.`);
        return;
      }
      setPlan((current) => ({
        ...(current.scenario === "custom" ? current : emptyPlan),
        start: { point, source: "gps" }, target: current.scenario === "custom" && current.end ? null : "end",
        scenario: "custom", submitted: false, blockedWay: undefined,
      }));
      setGpsMessage(`현재 위치를 출발지로 사용합니다. 수평 정확도 ${Math.round(coords.accuracy)}m.`);
    }, (error) => {
      if (request !== gpsRequest.current) return;
      setGpsPending(false);
      setGpsMessage(error.code === 1 ? "위치 권한이 거부됐습니다. 지도에서 출발지를 선택해 주세요." : "현재 위치를 확인하지 못했습니다.");
    }, { enableHighAccuracy: true, maximumAge: 0, timeout: 12_000 });
  }

  const guidance = reportDraft ? "현재 OSM 지도는 제보 위치 선택 모드입니다."
    : target === "start" ? "지도에서 출발지를 누르세요."
    : target === "end" ? "출발지를 선택했습니다. 지도에서 목적지를 누르세요."
    : submitted ? "지점을 바꾸려면 출발지 선택 또는 목적지 선택을 누르세요."
    : start && end ? "두 지점을 선택했습니다. 경로 찾기를 누르세요."
    : "출발지와 목적지를 선택해 주세요.";
  return (
    <div className="mt-5 space-y-4">
      <section aria-label="출발지와 목적지 선택" className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="grid grid-cols-2 gap-2 sm:max-w-md">
          <button type="button" className="scenario-button min-h-11 border-emerald-700 text-emerald-900 aria-pressed:border-emerald-900 aria-pressed:bg-emerald-100" aria-pressed={target === "start"} onClick={() => chooseTarget("start")}>출발지 선택</button>
          <button type="button" className="scenario-button min-h-11 border-emerald-700 text-emerald-900 aria-pressed:border-emerald-900 aria-pressed:bg-emerald-100" aria-pressed={target === "end"} disabled={!start} onClick={() => chooseTarget("end")}>목적지 선택</button>
        </div>
        {scenario !== "custom" && (
          <p className="mt-3 text-sm leading-relaxed break-keep text-slate-700">
            {scenario === "pilot" ? "경북대 정문 주변 → 중앙도서관 남쪽 외부 기준점"
              : "경로 시연 · 중앙도서관 남쪽의 OSM 등록 계단 양 끝 사이를 우회합니다."}
          </p>
        )}
        {gpsMessage && <p role="status" className="mt-2 text-sm break-keep text-slate-700">{gpsMessage}</p>}
      </section>
      <NaverPicker clientId={clientId} onUseOsm={newPlan} start={plan.start?.source === "naver" ? start : null}
        end={plan.end?.source === "naver" ? end : null} step={target} onOpen={openNaver} onPick={(point) => pick(point, "naver")} />
      <section aria-label="길찾기 지점과 실행" className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <p role="status" className="text-sm font-semibold text-slate-800">{guidance}</p>
        <dl className="mt-2 grid gap-2 text-sm sm:grid-cols-2">
          {([{ label: "출발지", choice: plan.start, presetLabel: "경북대학교 정문 주변", demoLabel: "도서관 남쪽 계단 한쪽" },
            { label: "목적지", choice: plan.end, presetLabel: "중앙도서관 남쪽", demoLabel: "도서관 남쪽 계단 반대쪽" }]).map(({ label, choice, presetLabel, demoLabel }) => (
            <div key={label} className="min-w-0 rounded-lg bg-slate-50 px-3 py-2">
              <dt className="font-bold text-slate-800">{label}{choice && ` · ${sourceLabel[choice.source]}`}</dt>
              <dd className="mt-0.5 break-words text-slate-700 tabular-nums">
                {!choice ? "선택 전" : scenario === "pilot" ? presetLabel : scenario === "stairs" ? demoLabel : "선택 완료"}
              </dd>
            </div>
          ))}
        </dl>
        <button type="button" className="scenario-button mt-3 min-h-11 w-full border-emerald-800 bg-emerald-800 px-6 text-white hover:bg-emerald-900 sm:w-auto"
          disabled={!start || !end || gpsPending} onClick={search}>경로 찾기</button>
      </section>
      <details className="rounded-xl border border-slate-200 bg-white px-4 sm:px-5">
        <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold text-slate-700">시연 및 보조 기능</summary>
        <div className="flex flex-wrap gap-2 pb-3">
          <button type="button" className="scenario-button min-h-11" onClick={preset}>경북대 시범 지점</button>
          <form action="/daegu-map#path-result" method="get">
            <input type="hidden" name="demo" value="stairs" />
            <input type="hidden" name="v" value={ROUTING_VERSION} />
            <button type="submit" className="scenario-button min-h-11">경로 시연</button>
          </form>
          <button type="button" className="scenario-button min-h-11" onClick={newPlan}>지점 초기화</button>
          <button type="button" className="scenario-button min-h-11" disabled={gpsPending} onClick={requestLocation}>현재 위치로 출발지 설정</button>
        </div>
      </details>
      <section ref={result} aria-labelledby="path-result" className="scroll-mt-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <h2 id="path-result" className="text-lg font-extrabold">길찾기 결과</h2>
        {candidate && (
          <div role="status" aria-label="내부 도로 진단" className="mt-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm leading-relaxed break-keep text-amber-950">
            <strong className="text-lg sm:text-xl"><span className="tabular-nums">{candidate.metres.toFixed(1)}m</span> 통행 미확인 경로 후보</strong>
            <p className="mt-1 font-semibold">등록된 계단 제외 · 미확인 구간 {unverified.length}개 · 현장 확인 필요</p>
            <p>기본 보행로의 연결이 확인되지 않아 차량이 다닐 수 있는 내부 도로를 포함했습니다. 보도와 출입 제한을 현장에서 확인해 주세요.</p>
          </div>
        )}
        {!candidate && <div role="status" className="mt-2 rounded-lg bg-amber-50 px-4 py-3 text-sm leading-relaxed break-keep text-amber-950">
          {path ? (
            <>
              <strong className="text-lg sm:text-xl"><span className="tabular-nums">{path.metres.toFixed(1)}m</span> {blockedWay ? "차단을 반영한 우회 후보" : "등록된 계단을 피하는 경로 후보"}</strong>
              <p className="mt-1 font-semibold">미확인 구간 {unverified.length}개 · 현장 확인 필요</p>
            </>
          ) : routeError ? (
            <>
              <strong>길찾기를 완료하지 못했습니다</strong>
              <p className="mt-1">페이지를 새로 열고 다시 시도해 주세요.</p>
            </>
          ) : problem ? (
            <>
              <strong>{problem[0]}</strong>
              <p className="mt-1">{problem[1]}</p>
            </>
          ) : <strong>{start && end ? "경로 찾기를 누르면 OSM 보행로에서 탐색합니다." : "출발지와 목적지를 선택해 주세요."}</strong>}
        </div>}
        {diagnostic && !candidate && (
          <div role="status" aria-label="내부 도로 진단" className="mt-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-3 text-sm leading-relaxed break-keep text-amber-950">
            <strong>{diagnostic.error ? "내부 도로의 진단 결과를 불러오지 못했습니다." : "확인한 내부 도로를 포함해도 추가 경로를 찾지 못했습니다."}</strong>
          </div>
        )}
        {displayPath && <a href="#osm-route-map" className="mt-2 inline-block text-sm font-semibold text-emerald-900 underline">경로 지도 바로 보기</a>}
        <h3 className="mt-4 text-base font-extrabold">경북대 주변 OSM 보행로</h3>
        <p className="mt-1 text-sm text-slate-600">{candidate
          ? "파란 실선 · 보행로 / 황갈색 점선 · 통행 미확인 내부 도로 / 빨간 점선 · 등록 계단"
          : "회색 · 보행로 / 빨간 점선 · 등록 계단 / 초록 실선 · 경로 후보 / 노란 점선 · 확인이 필요한 구간"}</p>
        {displayPath && <p className="mt-1 text-sm text-slate-600">경로선을 누르거나 지도 아래의 경로 구간 정보를 펼쳐 보세요.</p>}
        <OsmPilotMap key={displayPath?.points.map((point) => `${point.lat},${point.lng}`).join(";") ?? "campus"} graph={graph}
          start={start} end={end} endpoints={displayPath ? [displayPath.start, displayPath.end] : route ? [route.start, route.end] : []}
          points={displayPath?.points ?? noPoints}
          location={location?.point ?? null} onPick={pickOsm}
          gaps={gaps?.gaps ?? []} gapCount={gaps?.count ?? 0} wayTags={wayTags}
          unverified={path?.edges.map((edge) => edge.unknown.length > 0) ?? []}
          segments={segments} candidate={Boolean(candidate)} picking={target !== null || reportDraft !== null} showDiagnostics={showDiagnostics}
          draft={reportDraft} reports={reports} selectedReportId={selectedReportId} onStartReport={startReport}
          onSelectReport={(id) => {
            setSelectedReportId(id);
            document.getElementById("hazard-reports")?.scrollIntoView({ block: "nearest" });
          }}>
          <HazardReports key={reportDraft ? "draft" : "saved"} draft={reportDraft} reports={reports} selectedId={selectedReportId}
            onCancel={() => setReportDraft(null)} onRegister={registerReport} onSelect={setSelectedReportId} />
        </OsmPilotMap>
        <p className="mt-2 text-sm leading-relaxed break-keep text-slate-700">
          지도에 기록되지 않은 계단과 실제 출입구, 경사·폭·단차 등 통행 조건은 현장 확인이 필요합니다.
        </p>
        <details className="mt-3 border-t border-slate-200 pt-3 text-sm text-slate-700" onToggle={(event) => setShowDiagnostics(event.currentTarget.open)}>
          <summary className="cursor-pointer font-semibold">개발자 진단</summary>
          <p className="mt-2">버전 {ROUTING_VERSION} · {demoRequested ? "경로 시연 요청 수신" : "경로 시연 요청 대기"} · {clientReady ? "브라우저 기능 준비 완료" : "브라우저 기능 준비 대기"}</p>
          <Link className="mt-2 inline-block font-semibold underline" href="/daegu-map/diagnostics#crossing-audit">보도·횡단보도 연결 진단 보기</Link>
          <p className="mt-2 tabular-nums">출발 좌표 {start ? coordinateLabel(start) : "선택 전"} · 도착 좌표 {end ? coordinateLabel(end) : "선택 전"}</p>
          {routeError && <p className="mt-1">{routeError}</p>}
          {route?.status === "stairs" && <p>등록 계단 OSM {route.stairsWayIds.join(", ")}</p>}
          <dl aria-label="경로 진단" className="mt-2 grid gap-x-4 gap-y-2 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-800 sm:grid-cols-2">
            {scenario === "stairs" && <div><dt className="font-bold">시연 지점</dt>
              <dd>{submitted ? "출발지·목적지 설정 완료 · OSM 469844641 양 끝" : "출발지 또는 목적지 설정 실패"}</dd></div>}
            <div><dt className="font-bold">OSM 데이터</dt><dd>{dataReady ? `로딩 성공 · 보행로 선분 ${router.segmentCount.toLocaleString("ko-KR")}개` : "로딩 실패"}</dd></div>
            <div><dt className="font-bold">기본 탐색</dt><dd>{path ? "성공" : routeError || problem ? `실패${problem ? ` · ${problem[0]}` : ""}` : "대기"}</dd></div>
            <div><dt className="font-bold">기본 경로 거리 및 좌표</dt><dd>{path ? `${path.metres.toFixed(1)}m · ${path.points.length}개` : "계산된 경로 없음"}</dd></div>
            {candidate && <div><dt className="font-bold">진단 후보 거리 및 좌표</dt><dd>{candidate.metres.toFixed(1)}m · {candidate.points.length}개</dd></div>}
            {!displayPath && <div><dt className="font-bold">지도 경로선</dt><dd>표시할 경로 없음</dd></div>}
          </dl>
          {route && (
            <section aria-label="보행망 연결 상태" className="mt-3 rounded-lg border border-slate-200 px-3 py-2 text-sm break-keep text-slate-800">
              <h3 className="font-extrabold">보행망 연결 상태</h3>
              <p>현재 데이터는 계단을 제외하면 {router.topology.components.length}개 보행망으로 나뉩니다.</p>
              {startComponent && endComponent ? (
                <>
                  <p className="font-semibold">출발 보행망 {startComponent} · 도착 보행망 {endComponent} · {startComponent === endComponent ? "같은 보행망" : "서로 다른 보행망"}</p>
                  <p>{shared.length ? `양쪽 25m 후보에 공통 보행망 ${shared.join(", ")}이 있습니다. 보행 방향과 선분 접근 가능 여부를 확인해 주세요.`
                    : "양쪽 25m 후보를 모두 비교해도 공통 보행망이 없습니다."}</p>
                </>
              ) : <p>출발지와 목적지를 모두 보행로에 연결하면 보행망을 비교할 수 있습니다.</p>}
              {gaps?.primary && <p className="mt-1">두 보행망의 가장 가까운 간격은 {gaps.primary.metres.toFixed(1)}m입니다. OSM {gaps.primary.from.wayId}와 {gaps.primary.to.wayId}는 공통 노드로 이어지지 않습니다.</p>}
              <details className="mt-1">
                <summary className="cursor-pointer font-semibold">전체 보행망별 노드·선분 수</summary>
                <p>공유 OSM 노드를 기준으로 보행망을 구분합니다. 같은 보행망에서도 일방통행은 탐색에 적용됩니다.</p>
                <ul className="mt-1 grid max-h-44 gap-1 overflow-y-auto sm:grid-cols-2">
                  {router.topology.components.map((group) => <li key={group.id}>보행망 {group.id} · 노드 {group.nodes}개 · 선분 {group.segments}개</li>)}
                </ul>
              </details>
            </section>
          )}
          {route && (
            <dl aria-label="출발지와 목적지 스냅 결과" className="mt-2 grid gap-2 text-sm sm:grid-cols-2">
              <EndpointResult label="출발지" endpoint={route.start} choose={(candidate) => chooseCandidate("start", candidate)} />
              <EndpointResult label="목적지" endpoint={route.end} choose={(candidate) => chooseCandidate("end", candidate)} />
            </dl>
          )}
          {ways.length > 0 && (
            <label className="mt-3 flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-800">
              구간 차단 시연
              <select className="scenario-button" value={blockedWay ?? ""} onChange={(event) => {
                const next = event.target.value ? Number(event.target.value) : undefined;
                setPlan((current) => ({ ...current, blockedWay: next }));
              }}>
                <option value="">추가 차단 없음</option>
                {ways.map((way, index) => <option key={way} value={way}>보행로 {index + 1} (OSM {way})</option>)}
              </select>
            </label>
          )}
          <details className="mt-2 text-sm leading-relaxed text-slate-700">
            <summary className="cursor-pointer font-semibold">탐색 범위 · 경북대 주변 OSM 데이터</summary>
            <p>보행로 선분 {router.segmentCount.toLocaleString("ko-KR")}개를 사용합니다. 아래 범위 안에서도 보행로가 기록되어 있고 이어져 있어야 경로를 찾을 수 있습니다.</p>
            <p className="tabular-nums">위도 {router.coverage.south.toFixed(6)}~{router.coverage.north.toFixed(6)} · 경도 {router.coverage.west.toFixed(6)}~{router.coverage.east.toFixed(6)}</p>
          </details>
        </details>
        <p className="mt-2 text-xs text-slate-600">
          <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" className="underline">© OpenStreetMap contributors</a>
          {" · ODbL · 조회일 "}{data.checkedAt?.slice(0, 10) ?? "확인 불가"}
        </p>
      </section>
    </div>
  );
}
