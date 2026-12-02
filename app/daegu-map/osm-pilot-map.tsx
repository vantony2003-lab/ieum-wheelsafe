"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Endpoint } from "./endpoint-routing";
import type { HazardReport, ReportDraft } from "./hazard-reports";
import type { Gap } from "./network-inspection";
import { inside, pilotBounds, type Coordinate, type PedestrianGraph } from "./pedestrian-graph";
import { RouteSegmentDetails, type RouteSegment } from "./route-segments";

const width = 650;
const height = 560;
const fullView = { x: 0, y: 0, width, height };
const toX = (point: Coordinate) => width * (point.lng - pilotBounds.west) / (pilotBounds.east - pilotBounds.west);
const toY = (point: Coordinate) => height * (pilotBounds.north - point.lat) / (pilotBounds.north - pilotBounds.south);
const xy = (point: Coordinate) => `${toX(point).toFixed(3)},${toY(point).toFixed(3)}`;

function fitRoute(points: Coordinate[]) {
  if (points.length < 2) return fullView;
  const x = points.map(toX);
  const y = points.map(toY);
  const left = Math.min(...x);
  const top = Math.min(...y);
  const spanX = Math.max(...x) - left;
  const spanY = Math.max(...y) - top;
  const scale = Math.max(0.045, spanX * 1.65 / width, spanY * 1.65 / height);
  return { x: left + (spanX - width * scale) / 2, y: top + (spanY - height * scale) / 2, width: width * scale, height: height * scale };
}

type MapCheck = { path: string; viewBox: string; size: string; issue: string; length?: number };
const gapId = (gap: Gap) => `${gap.from.wayId}:${gap.from.nodeId ?? "crossing"}:${gap.to.wayId}`;

function MapWay({ id, tags }: { id: number; tags?: Record<string, string> }) {
  const relevant = Object.entries(tags ?? {}).filter(([name]) => ["highway", "layer", "bridge", "tunnel", "barrier", "foot", "access", "level"].includes(name));
  return <span>
    <a className="font-semibold underline" href={`https://www.openstreetmap.org/way/${id}`} target="_blank" rel="noreferrer">OSM {id}</a>
    {relevant.length > 0 && ` (${relevant.map(([name, value]) => `${name}=${value}`).join(", ")})`}
  </span>;
}

export function OsmPilotMap({ graph, start, end, endpoints, points, unverified, location, onPick, gaps, gapCount, wayTags, segments, candidate, picking, showDiagnostics,
  draft, reports, selectedReportId, onStartReport, onSelectReport, children }: {
  graph: PedestrianGraph; start: Coordinate | null; end: Coordinate | null;
  endpoints: Endpoint[]; points: Coordinate[]; unverified: boolean[]; location: Coordinate | null;
  onPick: (point: Coordinate) => void;
  gaps: Gap[]; gapCount: number; wayTags: Map<number, Record<string, string>>;
  segments: RouteSegment[]; candidate: boolean; picking: boolean;
  showDiagnostics: boolean;
  draft: ReportDraft | null; reports: HazardReport[]; selectedReportId: number | null;
  onStartReport: () => void; onSelectReport: (id: number) => void;
  children: ReactNode;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const lineRef = useRef<SVGPathElement>(null);
  const candidateRef = useRef<SVGGElement>(null);
  const segmentDetailsRef = useRef<HTMLDetailsElement>(null);
  const [check, setCheck] = useState<MapCheck | null>(null);
  const [showFull, setShowFull] = useState(false);
  const [selectedGap, setSelectedGap] = useState<string | null>(null);
  const [selectedSegment, setSelectedSegment] = useState(0);
  const [highlight, setHighlight] = useState(false);
  const focusedGap = gaps.find((gap) => gapId(gap) === selectedGap);
  const routeView = useMemo(() => fitRoute(points), [points]);
  const view = focusedGap ? fitRoute([focusedGap.from.point, focusedGap.to.point]) : showFull ? fullView : routeView;
  const viewBox = `${view.x} ${view.y} ${view.width} ${view.height}`;
  const markerScale = view.width / width;
  const path = points.length > 1 ? "M" + points.map(xy).join("L") : "";
  const segmentPaths = segments.map((segment) => "M" + segment.points.map(xy).join("L"));
  const unknown = points.slice(1).map((point, index) => unverified[index] ? `M${xy(points[index])}L${xy(point)}` : "").join(" ");
  const background = useMemo(() => {
    const lines = (kind: "walking" | "steps") => graph.edges.filter((edge) => edge.kind === kind)
      .map((edge) => `M${xy(graph.nodes.get(edge.from))}L${xy(graph.nodes.get(edge.to))}`).join(" ");
    return { walkways: lines("walking"), stairs: lines("steps") };
  }, [graph]);

  useEffect(() => {
    if (!path || focusedGap) return;
    const svg = svgRef.current;
    const measure = () => {
      const rect = svg?.getBoundingClientRect();
      const size = rect ? `${Math.round(rect.width)} × ${Math.round(rect.height)} px` : "측정 불가";
      const report = (issue: string, length?: number) => setCheck({ path, viewBox, size, issue, length });
      const group = candidateRef.current;
      const lines = candidate ? Array.from(group?.querySelectorAll("path") ?? []) : [lineRef.current];
      if (!svg || !rect || rect.width <= 0 || rect.height <= 0) return report("SVG-SIZE · 지도 영역에 표시할 크기가 없습니다.");
      if (!lines.length || lines.some((line) => !line?.isConnected || !line.getAttribute("d")) ||
          (candidate ? lines.length !== segments.length : lines[0].getAttribute("d") !== path)) {
        return report("SVG-LINE · 화면에서 경로선 요소를 찾지 못했습니다.");
      }
      try {
        if (lines.some((line) => {
          const style = window.getComputedStyle(line);
          return style.display === "none" || style.visibility !== "visible" || Number(style.opacity) <= 0 ||
            style.stroke === "none" || Number(style.strokeOpacity) <= 0 || parseFloat(style.strokeWidth) <= 0;
        })) {
          return report("SVG-STYLE · 경로선이 숨겨져 있습니다.");
        }
        const length = lines.reduce((sum, line) => sum + line.getTotalLength(), 0);
        const bounds = (candidate ? group : lines[0]).getBoundingClientRect();
        if (!Number.isFinite(length) || length <= 0 || (!bounds.width && !bounds.height)) {
          return report("SVG-GEOMETRY · 경로선의 화면 크기를 계산하지 못했습니다.");
        }
        if (bounds.left < rect.left - 1 || bounds.right > rect.right + 1 || bounds.top < rect.top - 1 || bounds.bottom > rect.bottom + 1) {
          return report("SVG-BOUNDS · 경로선 일부가 지도 영역 밖에 있습니다.", length);
        }
        report("", length);
      } catch {
        report("SVG-GEOMETRY · 브라우저에서 경로선의 모양을 읽지 못했습니다.");
      }
    };
    const frame = requestAnimationFrame(measure);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    if (svg) observer?.observe(svg);
    window.addEventListener("resize", measure);
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [path, viewBox, candidate, segments.length, focusedGap]);

  const measured = check?.path === path && check.viewBox === viewBox ? check : null;
  function selectSegment(index: number) {
    setSelectedSegment(index);
    setHighlight(true);
    if (segmentDetailsRef.current) segmentDetailsRef.current.open = true;
  }

  return (
    <div id="osm-route-map" className="mt-3 scroll-mt-4">
      {path && !focusedGap && (showDiagnostics || measured?.issue) && (
        <div role="status" className="mb-2 rounded-lg bg-slate-100 px-3 py-2 text-sm leading-relaxed break-keep text-slate-900">
          <strong>{measured ? measured.issue ? "지도 표시 점검 실패" : "SVG 경로선 확인 · 경로 전체가 지도 안에 있음" : "브라우저 SVG 점검 대기"}</strong>
          {measured && <p>지도 {measured.size}{measured.length !== undefined && ` · SVG 선 길이 ${measured.length.toFixed(1)}`}</p>}
          {measured?.issue && <p>경로선을 표시하지 못했습니다. 페이지를 새로 열어 주세요.{showDiagnostics && ` ${measured.issue}`}</p>}
        </div>
      )}
      {path && !focusedGap && <button type="button" className="scenario-button mb-2" onClick={() => setShowFull(!showFull)}>
        {showFull ? "경로 전체 맞춤" : "캠퍼스 범위 보기"}
      </button>}
      {focusedGap && <button type="button" className="scenario-button mb-2" onClick={() => setSelectedGap(null)}>
        {path ? "경로 지도로 돌아가기" : "캠퍼스 범위 보기"}
      </button>}
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <button type="button" className="scenario-button min-h-11 border-violet-700 text-violet-900" disabled={Boolean(draft)}
          onClick={() => {
            setSelectedGap(null);
            setShowFull(true);
            onStartReport();
          }}>
          제보 위치 선택
        </button>
        {draft && <p role="status" className="text-sm font-semibold break-keep text-violet-900">아래 OSM 지도에서 제보할 위치를 누르세요.</p>}
        {reports.length > 0 && <p className="text-sm text-violet-900">보라색 번호 · 이 페이지에서 등록한 제보</p>}
      </div>
      <svg ref={svgRef} width={width} height={height} viewBox={viewBox} aria-label="경북대 주변 OpenStreetMap 보행로와 계단"
        className="block h-auto w-full cursor-crosshair rounded-xl border border-slate-200 bg-slate-50"
        onClick={(event) => {
          const svg = event.currentTarget;
          const transform = svg.getScreenCTM();
          if (!transform) return;
          const click = svg.createSVGPoint();
          click.x = event.clientX;
          click.y = event.clientY;
          const { x, y } = click.matrixTransform(transform.inverse());
          onPick({ lat: pilotBounds.north - y / height * (pilotBounds.north - pilotBounds.south),
            lng: pilotBounds.west + x / width * (pilotBounds.east - pilotBounds.west) });
        }}>
        <path d={background.walkways} fill="none" stroke="#64748b" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        <path d={background.stairs} fill="none" stroke="#be123c" strokeWidth="1.7" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
        {highlight && segmentPaths[selectedSegment] && <path d={segmentPaths[selectedSegment]} fill="none" stroke="#334155"
          strokeOpacity=".28" strokeWidth="13" strokeLinecap="round" vectorEffect="non-scaling-stroke" />}
        {path && !candidate && <path ref={lineRef} data-osm-route="" d={path} fill="none" stroke="#047857" strokeWidth="6"
          strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />}
        {path && candidate && <g ref={candidateRef} data-unverified-route="">
          {segments.map((segment, index) => <path key={index} data-way={segment.wayId} data-internal={segment.internal}
            d={segmentPaths[index]} fill="none" stroke={segment.internal ? "#b45309" : "#1d4ed8"} strokeWidth="6"
            strokeDasharray={segment.internal ? "8 6" : undefined} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />)}
        </g>}
        {unknown.trim() && <path d={unknown} fill="none" stroke="#fbbf24" strokeWidth="1.8" strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />}
        {!picking && segmentPaths.map((segment, index) => <path key={index} aria-hidden="true" d={segment} fill="none"
          stroke="transparent" strokeWidth="20" vectorEffect="non-scaling-stroke" className="cursor-pointer"
          data-segment-hit={index} onClick={(event) => { event.stopPropagation(); selectSegment(index); }} />)}
        {location && inside(location, pilotBounds) && (
          <circle cx={toX(location)} cy={toY(location)} r={8 * markerScale} fill="#e0f2fe" stroke="#0369a1" strokeWidth="2" vectorEffect="non-scaling-stroke" />
        )}
        {([{ point: start, label: "출발", fill: "#1d4ed8" }, { point: end, label: "도착", fill: "#7e22ce" }]).map(({ point, label, fill }) =>
          point && inside(point, pilotBounds) && (
            <g key={label} transform={`translate(${toX(point)} ${toY(point)}) scale(${markerScale})`}>
              <circle r="9" fill={fill} stroke="white" strokeWidth="2" />
              <text x="14" y="5" fill="#0f172a" fontSize="17" fontWeight="700">{label}</text>
            </g>
          )
        )}
        {endpoints.map(({ connection }, index) => connection && (
          <circle key={index} aria-label={index === 0 ? "출발 연결점" : "도착 연결점"}
            cx={toX(connection.point)} cy={toY(connection.point)} r={3.5 * markerScale} fill="white" stroke="#0f172a" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        ))}
        {gaps.map((gap, index) => (!focusedGap || gap === focusedGap) && (
          <g key={gapId(gap)} data-osm-gap={index + 1} aria-label={`단절 지점 ${index + 1}`}>
            {[gap.from.point, gap.to.point].map((point, side) => (
              <g key={side} transform={`translate(${toX(point)} ${toY(point)}) scale(${markerScale})`}>
                <circle r="8" fill="#fef3c7" stroke="#92400e" strokeWidth="2" vectorEffect="non-scaling-stroke" />
                <text x={side === 0 ? -10 : 10} y={side === 0 ? -6 : 11} textAnchor={side === 0 ? "end" : "start"}
                  fill="#78350f" fontSize="17" fontWeight="700">{index + 1}{side === 0 ? "가" : "나"}</text>
              </g>
            ))}
          </g>
        ))}
        {reports.map((report) => (
          <g key={report.id} transform={`translate(${toX(report.point)} ${toY(report.point)}) scale(${markerScale})`}
            role="button" aria-label={`지도 제보 ${report.id} · ${report.type} · ${report.status}`}
            aria-pressed={selectedReportId === report.id} aria-hidden={picking || undefined}
            tabIndex={picking ? -1 : 0} pointerEvents={picking ? "none" : undefined} className="cursor-pointer"
            onClick={(event) => { event.stopPropagation(); onSelectReport(report.id); }}
            onKeyDown={(event) => {
              if (event.key !== "Enter" && event.key !== " ") return;
              event.preventDefault();
              onSelectReport(report.id);
            }}>
            <circle r="42" fill="transparent" />
            <circle r="15" fill={selectedReportId === report.id ? "#4c1d95" : "#6d28d9"} stroke="white" strokeWidth="2" />
            <text y="5" textAnchor="middle" fill="white" fontWeight="700" fontSize="14">{report.id}</text>
          </g>
        ))}
        {draft?.point && <g transform={`translate(${toX(draft.point)} ${toY(draft.point)}) scale(${markerScale})`}
          aria-label="선택한 제보 위치" pointerEvents="none">
          <circle r="13" fill="#ede9fe" stroke="#6d28d9" strokeWidth="2" />
          <path d="M-6 0H6 M0 -6V6" stroke="#6d28d9" strokeWidth="2" />
        </g>}
        <text x={view.x + view.width - 18 * markerScale} y={view.y + 24 * markerScale}
          textAnchor="end" fill="#475569" fontSize={16 * markerScale}>북 ↑</text>
      </svg>
      {children}
      {segments.length > 0 && (
        <details ref={segmentDetailsRef} className="mt-3 rounded-lg border border-slate-200 px-3">
          <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold">경로 구간 정보</summary>
          <div className="pb-3">
            <RouteSegmentDetails segments={segments} selected={selectedSegment} onSelect={selectSegment} wayTags={wayTags} graph={graph} />
          </div>
        </details>
      )}
      {gaps.length > 0 && (
        <details open className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm leading-relaxed break-keep text-amber-950">
          <summary className="cursor-pointer font-bold">지도에 표시한 보행망 단절 지점 · {gaps.length}곳</summary>
          <p>갈색 번호는 서로 다른 보행망을 나타냅니다. 원본 OSM에서 공유 노드가 없으며, 현장 통행은 확인이 필요합니다.</p>
          {gapCount > gaps.length && <p>이 보행망과 관련된 {gapCount}개 way 쌍 중 가까운 지점 위주로 표시합니다.</p>}
          <ol className="mt-2 space-y-2">
            {gaps.map((gap, index) => (
              <li key={gapId(gap)} className="border-t border-amber-200 pt-2">
                <strong>지점 {index + 1} · 두 보행로 간격 {gap.metres.toFixed(1)}m</strong>
                {!gap.from.nodeId && <p>지도에서 두 선이 교차하나 연결을 나타내는 공유 노드는 없습니다.</p>}
                <p>가 · 보행망 {gap.from.component} · <MapWay id={gap.from.wayId} tags={wayTags.get(gap.from.wayId)} />
                  {gap.from.nodeId && ` · 노드 ${gap.from.nodeId}`}</p>
                <p>나 · 보행망 {gap.to.component} · <MapWay id={gap.to.wayId} tags={wayTags.get(gap.to.wayId)} /></p>
                <button className="scenario-button mt-1" type="button" onClick={() => {
                  setSelectedGap(gapId(gap));
                  svgRef.current?.scrollIntoView({ block: "center" });
                }}>지점 {index + 1} 지도에서 보기</button>
              </li>
            ))}
          </ol>
        </details>
      )}
    </div>
  );
}
