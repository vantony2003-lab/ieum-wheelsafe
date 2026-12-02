import { serviceEvidence, serviceRoadIds } from "./diagnostics/service-road-audit";
import { crossingKerbHeight } from "./diagnostics/crossing-audit";
import type { RoutePath } from "./endpoint-routing";
import { describeFootAccess, describeOsmWay } from "./osm-way-types";
import type { Coordinate, PedestrianGraph } from "./pedestrian-graph";

export type RouteSegment = { wayId: number; points: Coordinate[]; internal: boolean };

export function groupRouteSegments(route: RoutePath | null) {
  const segments: RouteSegment[] = [];
  route?.edges.forEach((edge, index) => {
    const last = segments[segments.length - 1];
    if (last?.wayId === edge.wayId) {
      last.points.push(route.points[index + 1]);
    } else {
      segments.push({ wayId: edge.wayId, points: [route.points[index], route.points[index + 1]],
        internal: serviceRoadIds.has(edge.wayId) });
    }
  });
  return segments;
}

export function RouteSegmentDetails({ segments, selected, onSelect, wayTags, graph }: {
  segments: RouteSegment[]; selected: number; onSelect: (index: number) => void; wayTags: Map<number, Record<string, string>>;
  graph: PedestrianGraph;
}) {
  const segment = segments[selected];
  if (!segment) return null;
  const tags = wayTags.get(segment.wayId) ?? {};
  const sidewalkTags = Object.keys(tags).filter((key) => key === "sidewalk" || key.startsWith("sidewalk:"));
  const accessTags = ["access", "wheelchair", "access:conditional", "foot:conditional", "wheelchair:conditional", "barrier"];
  const describe = (keys: string[]) => keys.filter((key) => tags[key]).map((key) => `${key}=${tags[key]}`).join(" · ") || "OSM 미기록";
  const sidewalk = tags.footway === "sidewalk" ? "독립 보도로 기록됨" : describe(sidewalkTags);
  const nearbySidewalks = serviceEvidence.ways.find((way) => way.id === segment.wayId)?.sidewalks
    .filter((way) => way.sharedNodes.length > 0).length;
  const crossing = graph.crossingConnections.get(segment.wayId);
  return (
    <section aria-label="경로 구간 정보" className="mt-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-3 text-sm text-slate-800">
      <h4 className="font-extrabold">경로 구간 정보</h4>
      <label className="mt-2 block">
        <span className="mr-2 font-semibold">구간 선택</span>
        <select className="scenario-button max-w-full" value={selected} onChange={(event) => onSelect(Number(event.target.value))}>
          {segments.map((item, index) => <option key={index} value={index}>구간 {index + 1} · OSM {item.wayId}{item.internal ? " · 내부 도로" : ""}</option>)}
        </select>
      </label>
      <p className="mt-2 font-semibold">{segment.internal ? "내부 도로 · 현장 확인 필요" : "OSM 보행로 · 현장 확인 필요"}</p>
      <dl className="mt-2 grid gap-x-4 gap-y-2 break-words sm:grid-cols-2">
        <div><dt className="font-bold">OSM way ID</dt><dd><a className="underline" href={`https://www.openstreetmap.org/way/${segment.wayId}`}
          target="_blank" rel="noreferrer">{segment.wayId}</a></dd></div>
        <div><dt className="font-bold">도로 유형</dt><dd>{describeOsmWay(tags)} · {describe(["highway", "footway", "service"])}</dd></div>
        <div><dt className="font-bold">보행 접근</dt><dd>{describeFootAccess(tags)}{tags.foot && ` · foot=${tags.foot}`}</dd></div>
        <div><dt className="font-bold">보도</dt><dd>{sidewalk}{nearbySidewalks !== undefined && ` · 독립 보도와 공유 노드가 있는 way ${nearbySidewalks}개`}</dd></div>
        <div><dt className="font-bold">경사</dt><dd>{describe(["incline"])}</dd></div>
        <div><dt className="font-bold">노면</dt><dd>{describe(["surface"])}</dd></div>
        <div><dt className="font-bold">출입 제한</dt><dd>{describe(accessTags)}{segment.internal && " · 통행 허용 미확인"}</dd></div>
      </dl>
      {crossing && (
        <div className="mt-2 rounded-md bg-amber-50 px-2 py-2 text-amber-950">
          <strong>횡단보도 진입 연석 · 현장 확인 필요</strong>
          {crossing.ends.map(({ nodeId }) => {
            const end = graph.nodes.get(nodeId)?.tags ?? {};
            return <p key={nodeId}>OSM 노드 {nodeId} · 연석 {end.kerb ?? "미확인"} · 높이 {crossingKerbHeight(end) ?? "미확인"}</p>;
          })}
        </div>
      )}
    </section>
  );
}
