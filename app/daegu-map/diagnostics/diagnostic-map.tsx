"use client";

import { useState } from "react";
import snapshot from "../knu-osm.json";
import { describeOsmWay } from "../osm-way-types";
import { findPath, pedestrianHighways, pilotBounds, snap, type Coordinate, type PedestrianData } from "../pedestrian-graph";
import { withRoutingTags } from "../routing-tags";
import { buildCrossingAudit } from "./crossing-audit";
import { CrossingAuditPanel } from "./crossing-audit-panel";
import evidence from "./osm-evidence.json";
import routingEvidence from "../routing-tag-evidence.json";
import { compareServiceRoads, serviceEvidence } from "./service-road-audit";

const data: PedestrianData = withRoutingTags(snapshot);
const serviceAudit = compareServiceRoads(data);
const { baseGraph: graph, baseRouter: router, baseline: reference } = serviceAudit;
const crossingAudit = buildCrossingAudit(data, graph);
const referenceStart = reference.start.connection;
const referenceEnd = reference.end.connection;
const start = snap(graph, data.endpoints.start);
const end = snap(graph, data.endpoints.end);
const sourceNodes = new Map(evidence.nodes.map((node) => [node.id, node]));
const sourceWays = new Map(evidence.ways.map((way) => [way.id, way]));
const service = new Map(evidence.serviceSegments.map((way) => [way.id, way]));

type Site = {
  title: string;
  description: string;
  check: string;
  pins: { point: Coordinate; label: string }[];
  ways: number[];
  nodes: number[];
};

const sites: Site[] = [
  {
    title: "정문 기준점과 스냅",
    description: "기준점은 OSM의 정문 요금소입니다. 앱은 동쪽 인근의 보행로 노드로 스냅합니다.",
    check: "요금소 양옆의 보행자 출입구 중 평탄하게 진입할 수 있는 쪽과 보도의 연결을 확인해 주세요.",
    pins: [{ point: data.endpoints.start, label: "요금소 기준점" }, { point: start.node, label: "출발 스냅" }],
    ways: [469844631, 854292654, 579624594], nodes: [5635283393, 7966908251],
  },
  {
    title: "정문 쪽 보행로와 내부 도로",
    description: "보행로 469844633은 노드 4641219060에서 내부 도로 579624594와 연결됩니다. 내부 도로에 명시적인 보행통행 태그가 없어 현재 그래프에서 제외됩니다.",
    check: "보행로에서 도로로 이어지는 곳에 실제 보도, 횡단부, 연석 턱 또는 출입 제한이 있는지 확인해 주세요.",
    pins: [{ point: sourceNodes.get(4641219060), label: "보행로 끝" }, { point: sourceNodes.get(4631924184), label: "내부 도로 접점" }],
    ways: [469844633, 579624594], nodes: [4641219060, 4631924184],
  },
  {
    title: "중간 내부 도로",
    description: "OSM 522490562는 두 내부 도로와 노드 ID를 공유합니다. 원본에는 도로 유형만 기록돼 있습니다.",
    check: "도로 옆에 연속된 보도가 있는지, 주차장 진출입부에서 보도가 끊기는지 확인해 주세요.",
    pins: [{ point: sourceNodes.get(4631924184), label: "남쪽 접점" }, { point: sourceNodes.get(4631924241), label: "북쪽 접점" }],
    ways: [522490562], nodes: [4631924184, 4631924241],
  },
  {
    title: "내부 도로와 도서관 쪽 보도",
    description: "OSM 522791136은 노드 5088770359에서 도서관 쪽 보도 587101552와 만납니다.",
    check: "도로에서 보도로 올라가는 연석의 높이와 낮춤 여부, 경사로, 통행 유효 폭을 확인해 주세요.",
    pins: [{ point: sourceNodes.get(4631924241), label: "내부 도로 쪽" }, { point: sourceNodes.get(5088770359), label: "도서관 쪽 보도" }],
    ways: [522791136, 587101552], nodes: [4631924241, 5088770359],
  },
  {
    title: "도서관 남쪽 기준점과 스냅",
    description: "목적지는 건물 외곽의 참고점입니다. 가장 가까운 보도 노드까지 스냅되며 OSM 건물 경계에는 출입구 태그가 없습니다.",
    check: "실제로 이용할 수 있는 출입문 위치와 외부 보도에서 문까지 이어지는 계단·경사로·단차를 확인해 주세요.",
    pins: [{ point: data.endpoints.end, label: "외곽 기준점" }, { point: end.node, label: "도착 스냅" }],
    ways: [468931852, 524335898, 524025615], nodes: [5102781021, 5102781022],
  },
  {
    title: "가까운 두 보행망의 분리 지점",
    description: "정문에서 도달 가능한 노드와 도서관으로 갈 수 있는 노드 중 가장 가까운 쌍입니다. 약 50m 떨어져 있고 서로 다른 노드입니다. 도서관 쪽 보도에는 layer=1이 기록돼 있습니다.",
    check: "양쪽 보도가 실제로 이어지는지, 높이 차이 때문에 계단이나 별도 경사로가 필요한지 확인해 주세요.",
    pins: [{ point: sourceNodes.get(7966908239), label: "정문 쪽 노드" }, { point: sourceNodes.get(7966922427), label: "도서관 쪽 노드" }],
    ways: [854292654, 854291420], nodes: [7966908239, 7966922427],
  },
];

const comparisons = [
  { title: "도서관 동쪽 계단", steps: 469844644, closure: 524335898 },
  { title: "도서관 서쪽 계단", steps: 524025614, closure: 854310235 },
  { title: "캠퍼스 서쪽 계단", steps: 525000022, closure: 522490578 },
].map((example) => {
  const way = sourceWays.get(example.steps);
  const from = graph.nodes.get(way.nodes[0]);
  const to = graph.nodes.get(way.nodes.at(-1));
  return { ...example, from, to, initial: findPath(graph, from, to), blocked: findPath(graph, from, to, example.closure) };
});

const width = 640;
const height = 460;
function projection(focus: Coordinate[]) {
  const bounds = focus.length ? {
    west: Math.min(...focus.map((p) => p.lng)) - .0003,
    east: Math.max(...focus.map((p) => p.lng)) + .0003,
    south: Math.min(...focus.map((p) => p.lat)) - .00025,
    north: Math.max(...focus.map((p) => p.lat)) + .00025,
  } : pilotBounds;
  const scale = Math.min(width / ((bounds.east - bounds.west) * .81), height / (bounds.north - bounds.south));
  const x = (point: Coordinate) => width / 2 + (point.lng - (bounds.west + bounds.east) / 2) * scale * .81;
  const y = (point: Coordinate) => height / 2 - (point.lat - (bounds.south + bounds.north) / 2) * scale;
  return { x, y, path: (points: Coordinate[]) => points.map((point, index) => `${index ? "L" : "M"}${x(point).toFixed(2)},${y(point).toFixed(2)}`).join("") };
}

function RawRecord({ kind, id, tags }: { kind: "node" | "way"; id: number; tags: Record<string, string> }) {
  const entries = Object.entries(tags);
  return (
    <li className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
      <a className="font-semibold text-emerald-800 underline" href={`https://www.openstreetmap.org/${kind}/${id}`} target="_blank" rel="noreferrer">
        OSM {kind} {id}
      </a>
      <p className="mt-0.5 text-xs break-words text-slate-700">
        {entries.length ? entries.map(([key, value]) => `${key}=${value}`).join(" · ") : "원본 노드에 별도 태그 없음"}
      </p>
    </li>
  );
}

function routeText(route: ReturnType<typeof findPath>) {
  return route.status === "route" ? `${Math.round(route.metres)}m` : "연결 없음";
}

const highwayCounts = new Map<string, number>();
for (const way of data.ways) {
  const highway = way.tags.highway;
  highwayCounts.set(highway, (highwayCounts.get(highway) ?? 0) + 1);
}
const footNotRecorded = data.ways.filter((way) => !way.tags.foot).length;
const sidewalkCount = data.ways.filter((way) => describeOsmWay(way.tags) === "독립 보도").length;
const crossingCount = data.ways.filter((way) => describeOsmWay(way.tags) === "횡단보도").length;

function OsmWayInventory() {
  return (
    <section id="osm-way-inventory" aria-labelledby="osm-way-inventory-title" className="scroll-mt-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <h2 id="osm-way-inventory-title" className="text-lg font-extrabold">경북대 OSM 도로 유형과 보행 태그</h2>
      <p className="mt-2 text-sm leading-relaxed break-keep text-slate-700">
        경북대 추출본의 OSM way {data.ways.length}개를 원본과 대조했습니다. 수치는 OSM way 수이며 하나의 way는 여러 선분으로 구성될 수 있습니다.
      </p>
      <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
        {[...highwayCounts].sort((a, b) => b[1] - a[1]).map(([highway, count]) => (
          <div key={highway} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2">
            <dt><code>highway={highway}</code> · {describeOsmWay({ highway })}</dt>
            <dd className="shrink-0 font-semibold tabular-nums">{count}개</dd>
          </div>
        ))}
      </dl>
      <ul className="mt-3 space-y-1 text-sm leading-relaxed break-keep text-slate-700">
        <li><code>footway=sidewalk</code> 독립 보도 {sidewalkCount}개 · <code>footway=crossing</code> 횡단보도 {crossingCount}개</li>
        <li><code>foot</code> 미기록 {footNotRecorded}개 · 명시 기록 {data.ways.length - footNotRecorded}개</li>
        <li>미기록은 원본에 보행 접근 태그가 없다는 뜻입니다. 생활도로에는 차량이 통행할 수 있으며, 전동휠체어 접근성은 현장 확인이 필요합니다.</li>
        <li>별도 진단에 사용하는 내부 도로 {serviceEvidence.ways.length}개는 모두 <code>highway=service</code>입니다. 위 집계는 기본 추출본을 기준으로 합니다.</li>
      </ul>
      <p className="mt-2 text-xs text-slate-600">
        원본 조회 {routingEvidence.checkedAt.slice(0, 10)} · <a href={routingEvidence.source} className="underline">OSM 원본</a> ·{" "}
        <a href="https://wiki.openstreetmap.org/wiki/Pedestrian" className="underline">OSM 보행 태그 안내</a>
      </p>
    </section>
  );
}

const reviewedKeys = ["access", "foot", "wheelchair", "sidewalk", "sidewalk:left", "sidewalk:right", "sidewalk:both",
  "surface", "incline", "barrier", "bridge", "tunnel", "layer", "level"] as const;
const requiredRoadFields = new Set(["access", "foot", "wheelchair", "sidewalk", "surface", "incline", "barrier"]);

function ServiceRoadComparison() {
  const { route, baseRouter, router, usedWays, leaveOneOut, endpointsKept } = serviceAudit;
  const points = route?.points ?? [];
  const { x, y, path } = projection(points);
  const backdrop = graph.edges.filter((edge) => edge.kind === "walking")
    .map((edge) => path([graph.nodes.get(edge.from), graph.nodes.get(edge.to)])).join(" ");
  return (
    <section id="service-road-comparison" aria-labelledby="service-road-title" className="scroll-mt-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <h2 id="service-road-title" className="text-lg font-extrabold">내부 도로 연결성 비교</h2>
      <p className="mt-2 text-sm leading-relaxed break-keep text-slate-700">
        기본 그래프는 OSM의 {pedestrianHighways.map((type) => <code key={type} className="mr-1 text-xs">{type}</code>)} 유형과
        <code className="mx-1 text-xs">foot=yes / designated / permissive</code>로 명시된 길을 검토합니다.
        면으로 기록된 길과 공사 중인 길을 제외하고, 계단·통행 제한 구간은 경로 후보에서 제외합니다.
      </p>
      <div className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
        <article className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
          <h3 className="font-extrabold">기본 보행로 그래프</h3>
          <p>보행망 {baseRouter.topology.components.length}개 · 선분 {baseRouter.segmentCount.toLocaleString("ko-KR")}개</p>
          <p className="font-semibold">정문 → 중앙도서관 남쪽 · {reference.status === "route" ? "연결됨" : "연결 없음"}</p>
        </article>
        <article className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-amber-950">
          <h3 className="font-extrabold">진단용 그래프 · 현장 미검증</h3>
          <p>보행망 {router.topology.components.length}개 · 선분 {router.segmentCount.toLocaleString("ko-KR")}개</p>
          <p className="font-semibold">정문 → 중앙도서관 남쪽 · {route ? `지도상 연결 ${route.metres.toFixed(1)}m` : "연결 없음"}</p>
        </article>
      </div>
      <p className="mt-2 text-sm leading-relaxed break-keep text-slate-700">
        {endpointsKept && "같은 출발·도착 보행로 연결점을 사용했습니다. "}
        진단 결과는 도로 중심선의 연결을 비교합니다. 보행 허용 여부, 차량과 분리된 보도, 경사·노면·연석은 현장 확인이 필요합니다.
      </p>
      {route && (
        <details className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950" open>
          <summary className="cursor-pointer font-bold">진단용 연결 형상 보기 · 현장 미검증</summary>
          <p className="mt-1">회색은 OSM 보행로, 황갈색 점선은 진단용 연결입니다. 진한 점선은 실제 계산에 사용한 내부 도로입니다.</p>
          <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label="정문과 도서관 사이의 진단용 내부 도로 연결"
            className="mt-2 block h-auto w-full rounded-lg border border-amber-200 bg-white">
            <path d={backdrop} fill="none" stroke="#94a3b8" strokeWidth="1" vectorEffect="non-scaling-stroke" />
            <path data-service-audit-route="" d={path(points)} fill="none" stroke="#b45309" strokeWidth="3"
              strokeDasharray="5 4" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
            {usedWays.map((id) => (
              <path data-service-way={id} key={id} d={route.edges.map((edge, index) => edge.wayId === id
                ? path([points[index], points[index + 1]]) : "").join(" ")}
                fill="none" stroke="#78350f" strokeWidth="5" strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />
            ))}
            {[{ point: points[0], label: "정문 쪽" }, { point: points[points.length - 1], label: "도서관 쪽" }].map(({ point, label }) => (
              <g key={label} transform={`translate(${x(point)} ${y(point)})`}>
                <circle r="7" fill="#78350f" stroke="white" strokeWidth="2" />
                <text x="11" y="5" fontSize="18" fontWeight="700" fill="#451a03">{label}</text>
              </g>
            ))}
          </svg>
          <p className="mt-2"><strong>사용한 내부 도로</strong> · OSM {usedWays.join(" → ")}</p>
          <ul className="mt-1 space-y-1">
            {leaveOneOut.map(({ wayId, metres }) => <li key={wayId}>OSM {wayId} 제외 시 · {metres === null ? "연결 단절" : `${metres.toFixed(1)}m 우회 연결`}</li>)}
          </ul>
          <details className="mt-2">
            <summary className="cursor-pointer font-semibold">보행로와 내부 도로의 공유 노드</summary>
            <ol className="mt-1 space-y-1">
              {serviceEvidence.joints.map(({ from, to, nodes }) => <li key={from}>OSM {from} ↔ {to} · 노드 {nodes.join(", ")}</li>)}
            </ol>
          </details>
        </details>
      )}
      <div className="mt-4 text-sm leading-relaxed text-slate-700">
        <h3 className="font-extrabold text-slate-900">원본 도로와 보도 태그</h3>
        <p>도로 자체의 <code>sidewalk</code> 계열 태그와 독립 <code>footway=sidewalk</code>를 모두 확인했습니다. 가까운 보도와의 거리는 지도에서 잰 간격입니다.</p>
        {serviceEvidence.ways.map((way) => {
          const tags: Record<string, string> = way.tags;
          const attached = way.sidewalks.filter((sidewalk) => sidewalk.sharedNodes.length > 0);
          return (
            <article key={way.id} className="mt-2 rounded-lg border border-slate-200 px-3 py-2">
              <a className="font-bold text-emerald-900 underline" href={`https://www.openstreetmap.org/way/${way.id}`}>OSM {way.id}</a>
              <p><code>highway={tags.highway}</code></p>
              <p><strong>미기록</strong> · {reviewedKeys.filter((key) => requiredRoadFields.has(key) && !tags[key]).join(", ")}</p>
              {reviewedKeys.some((key) => tags[key]) && <p>{reviewedKeys.filter((key) => tags[key]).map((key) => `${key}=${tags[key]}`).join(" · ")}</p>}
              <p>공유 노드가 있는 독립 보도 {attached.length}개 · {attached.map((sidewalk) => sidewalk.id).join(", ") || "없음"}</p>
              {way.flaggedNodes.map((node) => <p key={node.id}>노드 {node.id} · {node.tags.barrier
                ? `barrier=${node.tags.barrier}. 요금소에 닿는 내부 도로 선분은 진단에서 제외했습니다.`
                : `${node.tags.highway} · ${node.tags.crossing ?? "표시 유형 미기록"}`}</p>)}
              <details className="mt-1">
                <summary className="cursor-pointer font-semibold">15m 이내 독립 보도 {way.sidewalks.length}개</summary>
                <ul className="mt-1 space-y-1">
                  {way.sidewalks.map((sidewalk) => (
                    <li key={sidewalk.id}>OSM {sidewalk.id} · {sidewalk.metres.toFixed(1)}m · {sidewalk.sharedNodes.length
                      ? `공유 노드 ${sidewalk.sharedNodes.join(", ")}` : "공유 노드 없음"}{sidewalk.layer && ` · layer=${sidewalk.layer}`}</li>
                  ))}
                </ul>
              </details>
            </article>
          );
        })}
        <p className="mt-2">공유 노드가 없는 교차나 가까운 선은 연결에 쓰지 않습니다. OSM 854291420은 중간 내부 도로와 7.7m까지 가까워지지만 공유 노드가 없고 <code>layer=1</code>로 기록됩니다.</p>
        <p className="mt-1"><code>foot=yes</code>가 생략될 수 있으므로 도로 유형과 명시적 제한을 함께 봅니다. 도로교통법 제8조는 보도와 차도가 구분된 도로에서 원칙적으로 보도를 이용하도록 규정합니다.</p>
        <p className="mt-1">
          <a className="underline" href={serviceEvidence.source}>OSM 원본</a>{" · "}
          <a className="underline" href="https://wiki.openstreetmap.org/wiki/Guidelines_for_pedestrian_navigation">OSM 보도 기록 지침</a>{" · "}
          <a className="underline" href="https://www.law.go.kr/법령/도로교통법/제8조">도로교통법 제8조</a>
        </p>
      </div>
    </section>
  );
}

export function DiagnosticMap() {
  const [selected, setSelected] = useState<number | null>(null);
  const [comparison, setComparison] = useState<number | null>(null);
  const [blocked, setBlocked] = useState(false);
  const site = selected === null ? null : sites[selected];
  const example = comparison === null ? null : comparisons[comparison];
  const route = example ? (blocked ? example.blocked : example.initial) : null;
  const points = route?.status === "route" ? route.points : [];
  const observedWays = site ? site.ways.filter((id) => service.has(id)) : example ? [] : [...service.keys()];
  const focus = site ? [
    ...site.pins.map(({ point }) => point), ...observedWays.flatMap((id) => service.get(id).geometry),
  ] : example ? [...points, example.from, example.to] : [];
  const { x, y, path } = projection(focus);
  const background = (kind: "walking" | "steps") => graph.edges.filter((edge) => edge.kind === kind)
    .map((edge) => path([graph.nodes.get(edge.from), graph.nodes.get(edge.to)])).join(" ");
  const pins = site?.pins ?? (example ? [{ point: example.from, label: "계단 시작" }, { point: example.to, label: "계단 끝" }]
    : sites.map(({ pins }, index) => ({ point: pins[0].point, label: String(index + 1) })));

  return (
    <div className="mt-5 flex flex-col gap-4">
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5" aria-labelledby="diagnosis-summary">
        <h2 id="diagnosis-summary" className="text-lg font-extrabold">진단 결과</h2>
        <ul className="mt-2 space-y-1.5 text-sm leading-relaxed break-keep text-slate-700">
          <li><strong>서로 다른 보행망</strong> · 총 {router.topology.components.length}개 중 정문은 {referenceStart.component}번({referenceStart.metres.toFixed(1)}m), 도서관 남쪽은 {referenceEnd.component}번({referenceEnd.metres.toFixed(1)}m)에 연결됩니다. 25m 이내 선분은 각각 {reference.start.candidates.length}개, {reference.end.candidates.length}개이며 공통 보행망이 없습니다.</li>
          <li><strong>계단 제외만으로 설명되지 않음</strong> · 조사 중 계단을 포함해도 양쪽은 연결되지 않았습니다.</li>
          <li><strong>어디까지 이어지는지</strong> · 정문 보행로 469844633은 노드 4641219060까지, 도서관 쪽 보도 587101552는 노드 5088770359까지 이어집니다. 그 사이는 OSM에 내부 도로 579624594, 522490562, 522791136으로 기록돼 있습니다. 세 도로의 보행통행 정보는 원본에서도 확인되지 않았습니다.</li>
          <li><strong>원본 재대조</strong> · 2026년 11월 25일 20:14 KST에 OSM 원본을 다시 조회했습니다. 앱에 있는 way 462개의 노드 순서와 사용 중인 태그, 노드 1,829개의 좌표가 일치했습니다.</li>
          <li><strong>원본 구역 전체 비교</strong> · 같은 규칙으로 앱에 없는 보행 가능 유형의 way 271개와 계단 way 9개를 포함해 다시 계산했습니다. 25m 이내 양쪽 후보 25개 조합에서 연결이 확인되지 않았습니다.</li>
          <li><strong>실제 통행 여부 미확인</strong> · 보도 연결, 높이 차이, 출입 제한과 도서관 출입문은 현장 확인이 필요합니다.</li>
        </ul>
      </section>

      <CrossingAuditPanel audit={crossingAudit} project={projection} />
      <ServiceRoadComparison />
      <OsmWayInventory />

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5" aria-labelledby="diagnosis-map">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="diagnosis-map" className="text-lg font-extrabold">단절 진단 지도</h2>
            <button type="button" className="scenario-button" onClick={() => { setSelected(null); setComparison(null); setBlocked(false); }}>전체 범위</button>
          </div>
          <p className="mt-2 text-xs leading-relaxed break-keep text-slate-700">회색 OSM 보행로 · 빨간 점선 등록 계단 · 황갈색 점선 현장 미확인 내부 도로 · 초록선 계단 제외 시연 후보</p>
          <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label="OSM 단절 지점과 원본 도로 위치"
            className="mt-3 block h-auto w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
            <path d={background("walking")} fill="none" stroke="#94a3b8" strokeWidth="1.3" />
            <path d={background("steps")} fill="none" stroke="#be123c" strokeWidth="2" strokeDasharray="4 3" />
            {site?.ways.includes(468931852) && <path d={path(sourceWays.get(468931852).geometry)} fill="#e2e8f0" fillOpacity=".7" stroke="#475569" strokeWidth="2" />}
            {observedWays.map((id) => <path key={id} d={path(service.get(id).geometry)} fill="none" stroke="#a16207" strokeWidth="3" strokeDasharray="6 4" />)}
            {points.length > 0 && <path d={path(points)} fill="none" stroke="#047857" strokeWidth="4" strokeLinejoin="round" />}
            {example && <path d={path(sourceWays.get(example.steps).geometry)} fill="none" stroke="#be123c" strokeWidth="4" strokeDasharray="5 3" />}
            {pins.map(({ point, label }, index) => (
              <g key={label} transform={`translate(${x(point)} ${y(point)})`}>
                <circle r={site || example ? "7" : "11"} fill={index % 2 === 0 ? "#1d4ed8" : "#6d28d9"} stroke="white" strokeWidth="2" />
                <text x={site || example ? (index % 2 ? 11 : -11) : 0} y={site || example ? -11 : 4}
                  textAnchor={site || example ? (index % 2 ? "start" : "end") : "middle"}
                  paintOrder="stroke" stroke={site || example ? "white" : "none"} strokeWidth="3"
                  fill={site || example ? "#0f172a" : "white"} fontSize="15" fontWeight="700">{label}</text>
              </g>
            ))}
            <text x={width - 13} y="23" textAnchor="end" fontSize="15" fill="#475569">북 ↑</text>
          </svg>
          <p className="mt-2 text-xs text-slate-600">
            <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" className="underline">© OpenStreetMap contributors</a>
            {" · ODbL · 원본 조회일 "}{evidence.readAt.slice(0, 10)}
          </p>
        </section>

        <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5" aria-labelledby="diagnosis-sites">
          <h2 id="diagnosis-sites" className="text-lg font-extrabold">현장 확인 지점</h2>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {sites.map((item, index) => (
              <button type="button" key={item.title} className="scenario-button text-left aria-pressed:border-emerald-800 aria-pressed:bg-emerald-50"
                aria-pressed={selected === index} onClick={() => { setSelected(index); setComparison(null); setBlocked(false); }}>
                {index + 1}. {item.title}
              </button>
            ))}
          </div>
          {site && (
            <div className="mt-3 space-y-2">
              <p className="text-sm leading-relaxed break-keep text-slate-700">{site.description}</p>
              <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm leading-relaxed break-keep text-amber-950">{site.check}</p>
              <ul className="grid gap-2 text-sm" aria-label="원본 OSM 태그">
                {site.ways.map((id) => <RawRecord key={id} kind="way" id={id} tags={sourceWays.get(id).tags} />)}
                {site.nodes.map((id) => <RawRecord key={id} kind="node" id={id} tags={sourceNodes.get(id).tags} />)}
              </ul>
            </div>
          )}
        </section>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5" aria-labelledby="diagnosis-comparisons">
        <h2 id="diagnosis-comparisons" className="text-lg font-extrabold">추가 계단 회피 사례</h2>
        <p className="mt-1 text-sm break-keep text-slate-700">OSM 계단 양 끝 사이의 연결 결과입니다. 경로의 실제 이용 조건은 현장 확인이 필요합니다.</p>
        <ul className="mt-3 grid gap-2 sm:grid-cols-3">
          {comparisons.map((item, index) => (
            <li key={item.steps}>
              <button type="button" className="scenario-button w-full text-left aria-pressed:border-emerald-800 aria-pressed:bg-emerald-50"
                aria-pressed={comparison === index} onClick={() => { setComparison(index); setSelected(null); setBlocked(false); }}>
                {item.title}<span className="mt-1 block text-xs">계단 제외 {routeText(item.initial)} · 보행로 차단 시 {routeText(item.blocked)}</span>
              </button>
            </li>
          ))}
        </ul>
        {example && (
          <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
            <label className="flex items-center gap-2"><input type="checkbox" checked={blocked} onChange={(event) => setBlocked(event.target.checked)} /> OSM 보행로 {example.closure} 차단 시연</label>
            <p role="status" className="font-bold">지도 표시 {routeText(route)}</p>
            <a className="scenario-button" href="#diagnosis-map">지도 보기</a>
            <a className="text-emerald-800 underline" href={`https://www.openstreetmap.org/way/${example.steps}`} target="_blank" rel="noreferrer">원본 계단 {example.steps}</a>
          </div>
        )}
      </section>
    </div>
  );
}
