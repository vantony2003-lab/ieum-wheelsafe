import { projectToEdge } from "../network-inspection";
import { isOsmCrossing, isOsmStairway } from "../osm-way-types";
import type { Coordinate, PedestrianData, PedestrianGraph } from "../pedestrian-graph";
import accessEvidence from "./access-connection-evidence.json";
import evidence from "./crossing-source-evidence.json";

type Way = PedestrianData["ways"][number];
export type AuditState = "linked" | "gap" | "obstacle" | "unknown";
type AuditItem = {
  id: string; state: AuditState; point: Coordinate; wayIds: number[]; nodeIds: number[];
  detail: string; priority: number;
};
export const accessConnectionEvidence = accessEvidence;
export const sidewalkConnectionEvidence = new Map(accessEvidence.gaps.map((item) => [item.id, item]));
const crossingEvidence = new Map(accessEvidence.crossings.map((item) => [item.id, item]));
const feet = ["footway", "path", "pedestrian", "living_street", "corridor"];
const GAP_LIMIT_METRES = 8;
const accessKeys = ["foot", "access", "wheelchair", "foot:conditional", "access:conditional", "wheelchair:conditional"];
export const crossingKerbHeight = (tags: Record<string, string>) => tags["kerb:height"] ?? (tags.barrier === "kerb" ? tags.height : undefined);
const endpointIds = (way: Way) => [way.nodes[0], way.nodes[way.nodes.length - 1]];
const hasLayerEvidence = (way: Way) => Boolean(way.tags.layer || way.tags.level || way.tags.bridge === "yes" || way.tags.tunnel === "yes");
export const describeTags = (tags: Record<string, string>, keys: string[]) =>
  keys.filter((key) => tags[key]).map((key) => `${key}=${tags[key]}`).join(" · ") || "미확인";

export function buildCrossingAudit(data: PedestrianData, graph: PedestrianGraph) {
  const byWay = new Map(data.ways.map((way) => [way.id, way]));
  const sidewalks = data.ways.filter((way) => way.tags.footway === "sidewalk");
  const sidewalkIds = new Set(sidewalks.map((way) => way.id));
  const wayAt = new Map<number, Way[]>();
  for (const way of data.ways) {
    for (const id of new Set(way.nodes)) {
      const list = wayAt.get(id) ?? [];
      list.push(way);
      wayAt.set(id, list);
    }
  }
  const crossings = data.ways.filter((way) => isOsmCrossing(way.tags)).map((way) => {
    const connection = graph.crossingConnections.get(way.id);
    const points = way.nodes.map((id) => graph.nodes.get(id)).filter(Boolean);
    const ends = endpointIds(way).map((id, index) => {
      const tags = graph.nodes.get(id)?.tags ?? {};
      const adjacent = (wayAt.get(id) ?? []).filter((other) => other.id !== way.id);
      return {
        id, tags, height: crossingKerbHeight(tags), way: adjacent.filter((other) => feet.includes(other.tags.highway) && !isOsmCrossing(other.tags)),
        approaches: connection?.ends[index]?.approaches ?? [], stairs: adjacent.filter((other) => isOsmStairway(other.tags)).map((other) => other.id),
      };
    });
    const osmShared = ends.every((end) => end.way.length > 0);
    const routable = Boolean(connection?.connected && !connection.blocked);
    const obstacleTags = way.nodes.flatMap((id) => {
      const tags = graph.nodes.get(id)?.tags;
      return tags?.barrier && tags.barrier !== "no" && tags.barrier !== "kerb" ?
        [{ id, label: `barrier=${tags.barrier}` }] : [];
    });
    if (way.tags.barrier && way.tags.barrier !== "no") obstacleTags.push({ id: way.nodes[0], label: `way barrier=${way.tags.barrier}` });
    const missing = {
      kerb: ends.some((end) => !end.tags.kerb),
      height: ends.some((end) => !end.height),
      incline: !way.tags.incline,
      surface: !way.tags.surface,
      obstacle: !obstacleTags.length && way.tags.barrier !== "no",
      access: !accessKeys.some((key) => way.tags[key] || ends.some((end) => end.tags[key])),
    };
    const state: AuditState = connection?.blocked || obstacleTags.length ? "obstacle" : !osmShared ? "gap" : routable ? "linked" : "unknown";
    const detail = connection?.blocked ? "횡단보도 선분에 통행 제한 또는 불완전한 원본 형상" :
      obstacleTags.length ? "횡단보도 위 장애물 태그 기록" :
      !osmShared ? "한쪽 끝에 공유 보행로 노드가 없음" :
      !routable && crossingEvidence.get(way.id)?.kind === "area" ? "한쪽이 광장 면의 경계에 닿습니다. 그 접점에서 이어지는 선형 접근로는 확인되지 않았습니다." :
      !routable ? "공유 노드는 있지만 연결 가능한 선형 보행 접근로 미확인" : "양끝이 공유 노드로 보행로에 연결됨";
    const issue: AuditItem = { id: `cross-${way.id}`, state, point: points[Math.floor(points.length / 2)],
      wayIds: [way.id], nodeIds: ends.map((end) => end.id), detail,
      priority: state === "obstacle" ? 0 : state === "gap" ? 1 : !routable ? 2 : ends.some((end) => end.stairs.length) ? 4 : 5 };
    return { way, points, ends, osmShared, routable, missing, obstacleTags, issue };
  });

  const sidewalkEdges = graph.edges.filter((edge) => sidewalkIds.has(edge.wayId) && edge.kind === "walking");
  const issues: AuditItem[] = [];
  for (const sidewalk of sidewalks) {
    for (const id of new Set(endpointIds(sidewalk))) {
      const point = graph.nodes.get(id);
      if (!point || wayAt.get(id)?.some((way) => way.id !== sidewalk.id && (feet.includes(way.tags.highway) || isOsmCrossing(way.tags)))) continue;
      const longitudeScale = Math.cos(point.lat * Math.PI / 180);
      let nearest: ReturnType<typeof projectToEdge> | null = null;
      for (const edge of sidewalkEdges) {
        if (edge.wayId === sidewalk.id) continue;
        const projection = projectToEdge(graph, point, edge, longitudeScale);
        if (projection.metres <= GAP_LIMIT_METRES && (!nearest || projection.metres < nearest.metres)) nearest = projection;
      }
      if (!nearest) continue;
      const other = byWay.get(nearest.edge.wayId);
      const layered = hasLayerEvidence(sidewalk) || hasLayerEvidence(other);
      const identifier = `side-${sidewalk.id}-${id}`;
      const review = sidewalkConnectionEvidence.get(identifier);
      const state = review?.type === "A" ? "gap" : review?.type === "B" || review?.type === "C" ? "obstacle" : "unknown";
      issues.push({ id: identifier, state, point,
        wayIds: [sidewalk.id, other.id], nodeIds: [id, nearest.edge.from, nearest.edge.to],
        detail: `보도 간격 ${nearest.metres.toFixed(1)}m · 공유 노드 없음${layered ? " · 층위/구조 태그 있음" : ""}. ${review?.reason ?? "원본 확인이 더 필요합니다."}`,
        priority: state === "obstacle" ? 3 : state === "gap" ? 4 : 6 });
    }
  }
  for (const grade of evidence.gradeCrossings) {
    const tags = grade.tags.flatMap(({ id, tags }) => {
      const structure = describeTags(tags, ["layer", "level", "bridge", "tunnel"]);
      return structure === "미확인" ? [] : [`OSM ${id} ${structure}`];
    }).join(" · ");
    issues.push({ id: `level-${grade.wayIds.join("-")}`, state: "obstacle", point: grade.point, wayIds: grade.wayIds,
      nodeIds: grade.nodeIds, priority: 3, detail: `지도상 교차 · 공유 노드 없음 · ${tags}` });
  }
  return {
    crossings, sidewalkPoints: sidewalks.map((way) => way.nodes.map((id) => graph.nodes.get(id)).filter(Boolean)),
    issues: [...crossings.map((record) => record.issue), ...issues].sort((a, b) => a.priority - b.priority || a.wayIds[0] - b.wayIds[0]),
  };
}
