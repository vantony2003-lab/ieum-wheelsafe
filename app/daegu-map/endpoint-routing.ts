import { addEdge, distance, findNodePath, inside, pilotBounds, SNAP_LIMIT_METRES, type Coordinate, type Edge, type PedestrianGraph } from "./pedestrian-graph";
import { inspectNetwork, projectToEdge, type Projection } from "./network-inspection";

export type Endpoint = {
  selected: Coordinate;
  status: "outside" | "too-far" | "snapped";
  nearest: Projection | null;
  connection: Projection | null;
  candidates: Projection[];
};

export type RouteResult = ReturnType<ReturnType<typeof prepareRouter>["route"]>;
export type RoutePath = Extract<RouteResult, { status: "route" }>;

const endTolerance = 1e-7;

export function prepareRouter(graph: PedestrianGraph) {
  const walkways = graph.edges.filter((edge) => edge.kind === "walking");
  const topology = inspectNetwork(graph, walkways);
  const vertices = Array.from(graph.endpoints, (id) => graph.nodes.get(id));
  const latitudes = vertices.map((point) => point.lat);
  const longitudes = vertices.map((point) => point.lng);
  const latitudeMargin = SNAP_LIMIT_METRES / distance({ lat: 0, lng: 0 }, { lat: 1, lng: 0 });
  const longitudeMargin = SNAP_LIMIT_METRES / distance({ lat: pilotBounds.north, lng: 0 }, { lat: pilotBounds.north, lng: 1 });
  const coverage = vertices.length ? {
    south: Math.max(pilotBounds.south, Math.min(...latitudes) - latitudeMargin),
    north: Math.min(pilotBounds.north, Math.max(...latitudes) + latitudeMargin),
    west: Math.max(pilotBounds.west, Math.min(...longitudes) - longitudeMargin),
    east: Math.min(pilotBounds.east, Math.max(...longitudes) + longitudeMargin),
  } : pilotBounds;

  function inspect(selected: Coordinate, preferredEdge?: string): Endpoint {
    if (!inside(selected, coverage)) return { selected, status: "outside", nearest: null, connection: null, candidates: [] };
    const longitudeScale = Math.cos(selected.lat * Math.PI / 180);
    let nearest: Projection | null = null;
    const candidates: Projection[] = [];
    for (const edge of walkways) {
      const candidate = { ...projectToEdge(graph, selected, edge, longitudeScale), component: topology.memberships.get(edge.from) };
      if (!nearest || candidate.metres < nearest.metres) nearest = candidate;
      if (candidate.metres <= SNAP_LIMIT_METRES) candidates.push(candidate);
    }
    candidates.sort((a, b) => a.metres - b.metres);
    const connection = candidates.find((candidate) => candidate.edge.id === preferredEdge) ?? candidates[0] ?? null;
    return { selected, status: connection ? "snapped" : "too-far", nearest, connection, candidates };
  }

  function route(startPoint: Coordinate, endPoint: Coordinate, blockedWay?: number, preferred?: { start?: string; end?: string }) {
    const start = inspect(startPoint, preferred?.start);
    const end = inspect(endPoint, preferred?.end);
    const endpoints = { start, end };
    if (start.status === "outside" || end.status === "outside") return { ...endpoints, status: "outside" as const };
    if (start.status !== "snapped" || end.status !== "snapped") return { ...endpoints, status: "unsnapped" as const };

    const { network, ids } = splitWalkways(graph, [start.connection, end.connection]);
    if (ids[0] === ids[1]) return { ...endpoints, status: "same" as const };
    const terminals = { start: start.connection.edge, end: end.connection.edge };
    const result = findNodePath(network, ids[0], ids[1], blockedWay, terminals);
    if (result.status === "route") return { ...endpoints, ...result };
    if (blockedWay !== undefined) return { ...endpoints, status: "blocked" as const };

    // Count stairs only to diagnose why the walking graph disconnected.
    const comparison = new Map(network.neighbors);
    for (const edge of graph.edges) {
      if (edge.kind === "steps" && !edge.restricted) addEdge(comparison, edge);
    }
    const withSteps = findNodePath({ ...network, neighbors: comparison }, ids[0], ids[1], undefined, terminals);
    if (withSteps.status === "route") return { ...endpoints, status: "stairs" as const,
      stairsWayIds: [...new Set(withSteps.edges.filter((edge) => edge.kind === "steps").map((edge) => edge.wayId))] };
    return { ...endpoints, status: start.connection.component === end.connection.component ? "direction" as const : "disconnected" as const };
  }

  return { coverage, segmentCount: walkways.length, inspect, route, topology };
}

function splitWalkways(graph: PedestrianGraph, projections: [Projection, Projection]) {
  const nodes = new Map(graph.nodes);
  const neighbors = new Map(graph.neighbors);
  const splits = new Map<Edge, { id: number; fraction: number }[]>();
  const ids = projections.map(({ edge, fraction, point }, index) => {
    if (fraction <= endTolerance) return edge.from;
    if (fraction >= 1 - endTolerance) return edge.to;
    const positions = splits.get(edge) ?? [];
    const existing = positions.find((position) => Math.abs(position.fraction - fraction) <= endTolerance);
    if (existing) return existing.id;
    const id = -(index + 1);
    nodes.set(id, { ...point, id });
    positions.push({ id, fraction });
    splits.set(edge, positions);
    return id;
  });

  for (const [edge, positions] of splits) {
    for (const id of [edge.from, edge.to]) {
      neighbors.set(id, (neighbors.get(id) ?? []).filter((neighbor) => neighbor.edge.id !== edge.id));
    }
    positions.sort((a, b) => a.fraction - b.fraction);
    const stops = [{ id: edge.from, fraction: 0 }, ...positions, { id: edge.to, fraction: 1 }];
    for (let index = 1; index < stops.length; index++) {
      const from = stops[index - 1];
      const to = stops[index];
      addEdge(neighbors, { ...edge, from: from.id, to: to.id, id: `${edge.id}:${index}`,
        metres: edge.metres * (to.fraction - from.fraction) });
    }
  }
  return { network: { nodes, neighbors, elevations: graph.elevations }, ids };
}
