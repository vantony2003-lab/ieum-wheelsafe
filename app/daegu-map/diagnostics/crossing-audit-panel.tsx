"use client";

import { useRef, useState } from "react";
import type { Coordinate } from "../pedestrian-graph";
import { accessConnectionEvidence, describeTags, sidewalkConnectionEvidence, type AuditState, type buildCrossingAudit } from "./crossing-audit";
import evidence from "./crossing-source-evidence.json";

const states: Record<AuditState, { label: string; color: string }> = {
  linked: { label: "검증된 OSM 연결", color: "#0369a1" },
  gap: { label: "연결 누락 의심", color: "#b45309" },
  obstacle: { label: "연결 금지 근거 있음", color: "#a21caf" },
  unknown: { label: "정보 부족으로 미확인", color: "#475569" },
};
const detailsKeys = ["incline", "surface", "foot", "access", "wheelchair", "access:conditional", "foot:conditional", "wheelchair:conditional", "barrier"];
const gapLabels = {
  A: "연결 누락 가능성이 높음", B: "장벽·출입 제한", C: "층위·지하·교량으로 분리", D: "원본만으로 판단 불가",
};

function OsmLink({ kind, id }: { kind: "way" | "node"; id: number }) {
  return <a className="mr-2 inline-block font-semibold underline" href={`https://www.openstreetmap.org/${kind}/${id}`}
    target="_blank" rel="noreferrer">{id}</a>;
}

function RawTags({ tags }: { tags: Record<string, string> }) {
  const keys = Object.keys(tags);
  return <span>{keys.length ? describeTags(tags, keys) : "해당 태그 미기록"}</span>;
}

function GapEvidence({ review }: { review: NonNullable<ReturnType<typeof sidewalkConnectionEvidence.get>> }) {
  return <div className="mt-2 space-y-1">
    <p><strong>{review.type} · {gapLabels[review.type]}</strong> · 원본 좌표에서 잰 간격 {review.distanceMetres.toFixed(1)}m</p>
    <ul className="list-disc pl-5">
      {review.records.map(({ id, kind, tags }) => <li key={`${kind}-${id}`}>
        {kind === "way" ? "Way " : "Node "}<OsmLink kind={kind === "way" ? "way" : "node"} id={id} /><RawTags tags={tags} />
      </li>)}
      {review.intersectingWays.map(({ id, tags }) => <li key={id}>간격 사이의 원본 way <OsmLink kind="way" id={id} /><RawTags tags={tags} /></li>)}
    </ul>
    <p>이 간격을 건너는 선은 탐색 그래프에 추가되지 않았습니다.</p>
  </div>;
}

function CrossingEvidence({ id }: { id: number }) {
  const entry = accessConnectionEvidence.crossings.find((item) => item.id === id);
  if (!entry) return null;
  return (
    <div className="mt-2 border-t border-slate-200 pt-2">
      <p className="font-bold">{entry.kind === "area" ? "광장 경계 접점" : "한쪽 선형 연결 누락 의심"}</p>
      <ul className="list-disc pl-5">
        {entry.areas.map(({ id, nodeId }) => {
          const area = accessConnectionEvidence.areas.find((item) => item.id === id);
          if (!area) return null;
          return <li key={id}>광장 <OsmLink kind="way" id={id} /><RawTags tags={area.tags} /> ·
            경계 노드 <OsmLink kind="node" id={nodeId} /> · 닫힌 way · 경계 노드 {area.boundaryNodes}개 · 원본 조회에서 multipolygon 소속 없음
            <p>광장에 닿는 원본 선형 보행로 {area.connections.map(({ wayId }) => <OsmLink key={wayId} kind="way" id={wayId} />)}
              는 이 횡단보도 끝 노드를 공유하지 않습니다.</p></li>;
        })}
        {entry.ends.filter((end) => !end.contacts.length).map((end) => <li key={end.nodeId}>
          끝 노드 <OsmLink kind="node" id={end.nodeId} /> 공유 보행 way 없음
        </li>)}
        {entry.interior.filter(({ contacts }) => contacts.length).map(({ nodeId, contacts }) => <li key={nodeId}>
          중간 횡단 노드 <OsmLink kind="node" id={nodeId} /> 차도 {contacts.map((way) => <OsmLink key={way.id} kind="way" id={way.id} />)}
          와 공유합니다. 횡단보도 끝의 접근로는 별도 확인이 필요합니다.
        </li>)}
      </ul>
    </div>
  );
}

export function CrossingAuditPanel({ audit, project }: {
  audit: ReturnType<typeof buildCrossingAudit>;
  project: (focus: Coordinate[]) => { x: (p: Coordinate) => number; y: (p: Coordinate) => number; path: (points: Coordinate[]) => string };
}) {
  const [filter, setFilter] = useState<AuditState | "all">("all");
  const [selected, setSelected] = useState("");
  const mapRef = useRef<SVGSVGElement>(null);
  const active = audit.issues.find((item) => item.id === selected);
  const record = audit.crossings.find(({ issue }) => issue.id === selected);
  const review = sidewalkConnectionEvidence.get(selected);
  const { x, y, path } = project(record?.points ?? (active ? [active.point] : []));
  const included = (state: AuditState) => filter === "all" || filter === state;
  const filtered = audit.issues.filter((item) => included(item.state));
  const crossingLines = audit.crossings.filter((item) => included(item.issue.state));
  const missingCount = (field: keyof (typeof audit.crossings)[number]["missing"]) => audit.crossings.filter(({ missing }) => missing[field]).length;
  const rawConnected = audit.crossings.filter((item) => item.osmShared).length;
  const routable = audit.crossings.filter((item) => item.routable).length;
  const nearCount = audit.issues.filter((item) => item.id.startsWith("side-")).length;
  const layerCrosses = audit.issues.filter((item) => item.id.startsWith("level-")).length;

  function select(id: string, scroll = false) {
    setSelected(id);
    if (scroll) mapRef.current?.scrollIntoView({ block: "start" });
  }

  return (
    <section id="crossing-audit" aria-labelledby="crossing-audit-title" className="scroll-mt-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <h2 id="crossing-audit-title" className="text-lg font-extrabold">보도·횡단보도 연결 진단</h2>
      <p className="mt-2 text-sm leading-relaxed break-keep text-slate-700">
        독립 보도 {audit.sidewalkPoints.length}개와 횡단보도 {audit.crossings.length}개를 조사했습니다.
        양끝 공유 노드 확인 {rawConnected}개 · 선형 보행로 연결 확인 {routable}개 · 일반 탐색 제외 {audit.crossings.length - routable}개.
      </p>
      <p className="mt-1 text-sm text-slate-700">
        양끝 중 연석 종류 미확인 {missingCount("kerb")}개, 연석 높이 미확인 {missingCount("height")}개.
        경사 {missingCount("incline")}개, 노면 {missingCount("surface")}개, 장애물 {missingCount("obstacle")}개, 보행·출입 태그 {missingCount("access")}개가 미확인입니다.
      </p>
      <div className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-800">
        <p className="font-bold">보도 끝점 {nearCount}건 원본 분류</p>
        <div className="mt-1 grid gap-1 sm:grid-cols-2">
          {Object.entries(gapLabels).map(([type, label]) => (
            <p key={type}>{type} · {label} {accessConnectionEvidence.gaps.filter((gap) => gap.type === type).length}건</p>
          ))}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        <label className="font-semibold">표시할 진단 <select className="scenario-button ml-1" value={filter} onChange={(event) => {
          setFilter(event.target.value as AuditState | "all");
          setSelected("");
        }}>
          <option value="all">전체</option>
          {Object.entries(states).map(([value, { label }]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        {active && <button type="button" className="scenario-button" onClick={() => setSelected("")}>전체 지도 보기</button>}
      </div>
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs font-semibold text-slate-700">
        {Object.values(states).map(({ label, color }) => <span key={label}><span aria-hidden="true" style={{ color }}>● </span>{label}</span>)}
        <span>황색 테두리 · 횡단 정보 미확인</span>
      </div>
      <svg ref={mapRef} width="640" height="460" viewBox="0 0 640 460" role="img" aria-label="경북대 보도와 횡단보도 연결 진단 지도"
        className="mt-2 block h-auto w-full scroll-mt-4 rounded-xl border border-slate-200 bg-slate-50">
        <path d={audit.sidewalkPoints.map(path).join(" ")} stroke="#94a3b8" strokeWidth="1.2" fill="none" vectorEffect="non-scaling-stroke" />
        {crossingLines.map(({ issue, points, missing }) => <path key={issue.id} d={path(points)} stroke={states[issue.state].color}
          strokeWidth={selected === issue.id ? "5" : "2.7"} strokeDasharray={issue.state === "linked" ? undefined : "4 3"} fill="none"
          data-crossing-audit-way={issue.wayIds[0]} vectorEffect="non-scaling-stroke" className="cursor-pointer" onClick={() => select(issue.id)}>
          <title>{`${states[issue.state].label} · OSM ${issue.wayIds[0]}${Object.values(missing).some(Boolean) ? " · 정보 미확인" : ""}`}</title>
        </path>)}
        {filtered.map((item) => <circle key={item.id} cx={x(item.point)} cy={y(item.point)}
          r={selected === item.id ? "8" : "4.5"} fill={states[item.state].color}
          stroke={item.id.startsWith("cross-") ? "#fbbf24" : "white"} strokeWidth="1.8"
          data-crossing-audit-point={item.id} vectorEffect="non-scaling-stroke" className="cursor-pointer" onClick={() => select(item.id)}>
          <title>{`${states[item.state].label} · OSM ${item.wayIds.join(", ")}`}</title>
        </circle>)}
      </svg>
      {active && (
        <section aria-label="선택한 연결 진단" className="mt-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm leading-relaxed break-keep text-slate-800">
          <h3 className="font-bold">{states[active.state].label}</h3>
          <p>{active.detail}</p>
          <p>Way {active.wayIds.map((id) => <OsmLink key={id} kind="way" id={id} />)}</p>
          <p>Node {active.nodeIds.map((id) => <OsmLink key={id} kind="node" id={id} />)}</p>
          {review && <GapEvidence review={review} />}
          {record && <>
            <p>횡단보도 기록 · {describeTags(record.way.tags, detailsKeys)}</p>
            {record.ends.map((end) => <div key={end.id} className="mt-2 border-t border-slate-200 pt-1">
              <p><strong>끝 노드 {end.id}</strong> · 연석 {end.tags.kerb ?? "미확인"} · 높이 {end.height ?? "미확인"}</p>
              <p>출입·장애물 · {describeTags(end.tags, detailsKeys)}</p>
              <p>공유 OSM way · {end.way.length ? end.way.map((way) => <OsmLink key={way.id} kind="way" id={way.id} />) : "없음"}</p>
              <p>탐색에 쓰는 접근로 · {end.approaches.length ? [...new Set(end.approaches.map((approach) => approach.wayId))].join(", ") : "연결 미확인"}</p>
              {end.stairs.length > 0 && <p>인접 계단 way · {end.stairs.join(", ")}</p>}
            </div>)}
            <CrossingEvidence id={record.way.id} />
          </>}
        </section>
      )}
      <details open className="mt-3 rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800">
        <summary className="cursor-pointer font-bold">현장 확인 목록 · 우선순위순</summary>
        <p className="mt-1">보도 끝 주변 8m 탐색으로 {nearCount}곳을 표시했고, 층위·구조가 기록된 지도상 교차 {layerCrosses}곳을 별도로 표시했습니다.</p>
        <ol className="mt-2 max-h-80 divide-y divide-slate-200 overflow-y-auto">
          {filtered.map((item) => <li key={item.id} className="py-2">
            <p><strong>{states[item.state].label}</strong> · OSM {item.wayIds.join(" / ")}{sidewalkConnectionEvidence.get(item.id) &&
              ` · 분류 ${sidewalkConnectionEvidence.get(item.id).type}`}{item.id.startsWith("cross-") && " · 연석 등 정보 미확인"}</p>
            <p>{item.detail}</p>
            <button type="button" className="scenario-button mt-1" onClick={() => select(item.id, true)}>OSM {item.wayIds[0]} 지도에서 보기</button>
          </li>)}
        </ol>
      </details>
      <p className="mt-2 text-xs text-slate-600">검증된 OSM 연결은 지도상 공유 노드와 선형 보행로가 확인됐다는 뜻입니다. 연석·경사·노면은 현장 확인이 필요합니다.</p>
      <p className="mt-1 text-xs text-slate-600"><a className="underline" href={evidence.source}>© OpenStreetMap contributors · 원본 대조</a>
        {" · "}{accessConnectionEvidence.checkedAt.slice(0, 10)}</p>
    </section>
  );
}
