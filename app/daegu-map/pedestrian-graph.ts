import { isExplicitFootAllowed, isOsmStairway } from "./osm-way-types";
import { findCrossingConnections } from "./crossing-connectivity";

export type Coordinate = { lat: number; lng: number };
type Tags = Record<string, string>;
type OsmNode = Coordinate & { id: number; tags?: Tags };
type OsmWay = { id: number; nodes: number[]; tags: Tags };

export type PedestrianData = {
  source: string;
  checkedAt: string;
  nodes: OsmNode[];
  ways: OsmWay[];
  endpoints: { start: Coordinate; end: Coordinate } | null;
};

type Attribute = "경사" | "경사로" | "연석" | "단차" | "폭" | "노면";
type Elevations = { layer: Set<string>; level: Set<string> };
export type Edge = {
  id: string;
  wayId: number;
  from: number;
  to: number;
  metres: number;
  kind: "walking" | "steps" | "restricted";
  forward: boolean;
  backward: boolean;
  restricted: boolean;
  layer?: string;
  level?: string;
  unknown: Attribute[];
};

export const daeguBounds = { south: 35.55, west: 128.30, north: 36.40, east: 129.02 };
export const pilotBounds = { south: 35.882, west: 128.602, north: 35.901, east: 128.624 };

export function inside(point: Coordinate, bounds: typeof pilotBounds) {
  return point.lat >= bounds.south && point.lat <= bounds.north && point.lng >= bounds.west && point.lng <= bounds.east;
}

export function distance(a: Coordinate, b: Coordinate) {
  const radians = Math.PI / 180;
  const latitude = (b.lat - a.lat) * radians / 2;
  const longitude = (b.lng - a.lng) * radians / 2;
  const value = Math.sin(latitude) ** 2 + Math.cos(a.lat * radians) * Math.cos(b.lat * radians) * Math.sin(longitude) ** 2;
  return 12_742_000 * Math.asin(Math.min(1, Math.sqrt(value)));
}

export const pedestrianHighways = ["footway", "path", "pedestrian", "living_street", "steps", "corridor"] as const;
const walkingWays = new Set<string>(pedestrianHighways);
const denied = new Set(["no", "private", "destination", "customers", "permit", "delivery"]);
const rigidBarriers = new Set(["stile", "turnstile", "kissing_gate", "cycle_barrier", "gate", "lift_gate", "swing_gate",
  "fence", "wall", "retaining_wall", "step"]);

function prohibited(tags?: Tags) {
  return tags && (tags.wheelchair === "no" || denied.has(tags.foot ?? tags.access) || tags.foot === "use_sidepath" ||
    tags.locked === "yes" || tags.motorroad === "yes" ||
    (tags.wheelchair !== "yes" && (rigidBarriers.has(tags.barrier) || tags.kerb === "raised")) ||
    Boolean(tags["access:conditional"] || tags["foot:conditional"] || tags["wheelchair:conditional"]));
}

function unknownTags(tags: Tags, from: OsmNode, to: OsmNode): Attribute[] {
  const unknown: Attribute[] = [];
  if (!tags.incline) unknown.push("경사");
  if (!tags["ramp:wheelchair"] && !tags.ramp) unknown.push("경사로");
  if (!tags.kerb && !from.tags?.kerb && !to.tags?.kerb) unknown.push("연석");
  if (!tags["kerb:height"] && !from.tags?.["kerb:height"] && !to.tags?.["kerb:height"]) unknown.push("단차");
  if (!tags.width && !tags["width:effective"]) unknown.push("폭");
  if (!tags.surface) unknown.push("노면");
  return unknown;
}

function blocksServiceDiagnostic(tags?: Tags) {
  return tags && (
    (tags.barrier && tags.barrier !== "no") || tags.locked === "yes" || tags.motorroad === "yes" ||
    (tags.foot && !isExplicitFootAllowed(tags.foot)) ||
    [tags.sidewalk, tags["sidewalk:both"], tags["sidewalk:left"], tags["sidewalk:right"]].includes("separate")
  );
}

export function buildGraph(data: PedestrianData, options?: { diagnosticServiceWays?: ReadonlySet<number> }) {
  const nodes = new Map(data.nodes.map((node) => [node.id, node]));
  const edges: Edge[] = [];
  const neighbors = new Map<number, { node: number; edge: Edge }[]>();
  const elevations = new Map<number, Elevations>();
  for (const way of data.ways) {
    const tags = way.tags;
    const diagnosticService = tags.highway === "service" && options?.diagnosticServiceWays?.has(way.id);
    if (tags.area === "yes" || tags.highway === "construction") continue;
    if (!walkingWays.has(tags.highway) && !isExplicitFootAllowed(tags.foot) && !diagnosticService) continue;
    for (let index = 1; index < way.nodes.length; index += 1) {
      const a = nodes.get(way.nodes[index - 1]);
      const b = nodes.get(way.nodes[index]);
      if (!a || !b || a.id === b.id) continue;
      const metres = distance(a, b);
      if (metres <= 0) continue;
      const restricted = Boolean(prohibited(tags) || prohibited(a.tags) || prohibited(b.tags) ||
        (diagnosticService && (blocksServiceDiagnostic(tags) || blocksServiceDiagnostic(a.tags) || blocksServiceDiagnostic(b.tags))));
      const kind = isOsmStairway(tags) ? "steps"
        : restricted ? "restricted" : "walking";
      const direction = tags["oneway:foot"];
      const edge: Edge = { id: `${way.id}:${index - 1}`, wayId: way.id, from: a.id, to: b.id,
        metres, kind, restricted, forward: direction !== "-1", backward: direction !== "yes" && direction !== "1",
        layer: tags.layer, level: tags.level,
        unknown: unknownTags(tags, a, b) };
      edges.push(edge);
      if (!restricted && (edge.layer || edge.level)) {
        for (const id of [edge.from, edge.to]) {
          const values = elevations.get(id) ?? { layer: new Set<string>(), level: new Set<string>() };
          if (edge.layer) edge.layer.split(";").forEach((value) => values.layer.add(value));
          if (edge.level) edge.level.split(";").forEach((value) => values.level.add(value));
          elevations.set(id, values);
        }
      }
    }
  }
  const crossingConnections = findCrossingConnections(data, edges, (id, from, to) => compatibleElevation(elevations.get(id), from, to));
  for (const edge of edges) {
    const crossing = crossingConnections.get(edge.wayId);
    if (edge.kind !== "walking") continue;
    if (crossing && (!crossing.connected || crossing.blocked)) {
      edge.kind = "restricted";
      edge.restricted = true;
      continue;
    }
    addEdge(neighbors, edge);
  }
  const endpoints = new Set(edges.filter((edge) => edge.kind === "walking").flatMap((edge) => [edge.from, edge.to]));
  return { nodes, edges, neighbors, endpoints, elevations, crossingConnections };
}

export type PedestrianGraph = ReturnType<typeof buildGraph>;
export const SNAP_LIMIT_METRES = 25;

export function addEdge(neighbors: PedestrianGraph["neighbors"], edge: Edge) {
  if (edge.forward) neighbors.set(edge.from, [...(neighbors.get(edge.from) ?? []), { node: edge.to, edge }]);
  if (edge.backward) neighbors.set(edge.to, [...(neighbors.get(edge.to) ?? []), { node: edge.from, edge }]);
}

export function snap(graph: PedestrianGraph, point: Coordinate) {
  let chosen: { node: OsmNode; metres: number } | null = null;
  for (const id of graph.endpoints) {
    const node = graph.nodes.get(id);
    const metres = distance(node, point);
    if (metres <= SNAP_LIMIT_METRES && (!chosen || metres < chosen.metres)) chosen = { node, metres };
  }
  return chosen;
}

export function findPath(graph: PedestrianGraph, startPoint: Coordinate, endPoint: Coordinate, blockedWay?: number) {
  if (!inside(startPoint, pilotBounds) || !inside(endPoint, pilotBounds)) return { status: "outside" as const };
  const start = snap(graph, startPoint);
  const end = snap(graph, endPoint);
  if (!start || !end) return { status: "unsnapped" as const };
  if (start.node.id === end.node.id) return { status: "same" as const };
  const route = findNodePath(graph, start.node.id, end.node.id, blockedWay);
  return route.status === "route" ? { ...route, snapStart: start.metres, snapEnd: end.metres } : route;
}

function compatibleElevation(values: Elevations | undefined, a?: Edge, b?: Edge) {
  if (!a || !b) return true;
  const compatible = (from: string | undefined, to: string | undefined, count: number) => {
    if (!from || !to) return from === to || count < 2;
    return from.split(";").some((value) => to.split(";").includes(value));
  };
  return compatible(a.layer, b.layer, values?.layer.size ?? 0) && compatible(a.level, b.level, values?.level.size ?? 0);
}

export function findNodePath(graph: Pick<PedestrianGraph, "nodes" | "neighbors" | "elevations">, start: number, end: number, blockedWay?: number,
  terminals?: { start: Edge; end: Edge }) {
  const stateKey = (node: number, edge?: Edge) => `${node}:${edge?.layer ?? ""}:${edge?.level ?? ""}`;
  const firstKey = stateKey(start, terminals?.start);
  const costs = new Map([[firstKey, 0]]);
  const previous = new Map<string, { node: number; key: string; edge: Edge }>();
  const queue = [{ node: start, cost: 0, key: firstKey, edge: terminals?.start }];
  while (queue.length) {
    queue.sort((a, b) => b.cost - a.cost);
    const current = queue.pop();
    if (current.cost !== costs.get(current.key)) continue;
    const elevations = graph.elevations.get(current.node);
    if (current.node === end && compatibleElevation(elevations, current.edge, terminals?.end)) {
      const edges: Edge[] = [];
      const points: Coordinate[] = [graph.nodes.get(end)];
      let key = current.key;
      while (key !== firstKey) {
        const link = previous.get(key);
        edges.push(link.edge);
        points.push(graph.nodes.get(link.node));
        key = link.key;
      }
      return { status: "route" as const, edges: edges.reverse(), points: points.reverse(), metres: current.cost };
    }
    for (const next of graph.neighbors.get(current.node) ?? []) {
      if (next.edge.wayId === blockedWay || !compatibleElevation(elevations, current.edge, next.edge)) continue;
      const cost = current.cost + next.edge.metres;
      const key = stateKey(next.node, next.edge);
      if (cost >= (costs.get(key) ?? Infinity)) continue;
      costs.set(key, cost);
      previous.set(key, { node: current.node, key: current.key, edge: next.edge });
      queue.push({ node: next.node, cost, key, edge: next.edge });
    }
  }
  return { status: "disconnected" as const };
}
