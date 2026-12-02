import { distance, type Coordinate, type Edge, type PedestrianGraph } from "./pedestrian-graph";

export type Projection = { point: Coordinate; edge: Edge; fraction: number; metres: number; component: number };
export type Gap = {
  from: { point: Coordinate; nodeId?: number; wayId: number; component: number };
  to: { point: Coordinate; wayId: number; component: number };
  metres: number;
};

function crossing(a: Coordinate, b: Coordinate, c: Coordinate, d: Coordinate) {
  const abX = b.lng - a.lng;
  const abY = b.lat - a.lat;
  const cdX = d.lng - c.lng;
  const cdY = d.lat - c.lat;
  const cross = abX * cdY - abY * cdX;
  if (cross === 0) return null;
  const acX = c.lng - a.lng;
  const acY = c.lat - a.lat;
  const alongAB = (acX * cdY - acY * cdX) / cross;
  const alongCD = (acX * abY - acY * abX) / cross;
  if (alongAB < 0 || alongAB > 1 || alongCD < 0 || alongCD > 1) return null;
  return { lat: a.lat + alongAB * abY, lng: a.lng + alongAB * abX };
}

export function projectToEdge(graph: PedestrianGraph, selected: Coordinate, edge: Edge, longitudeScale: number) {
  const from = graph.nodes.get(edge.from);
  const to = graph.nodes.get(edge.to);
  const dx = (to.lng - from.lng) * longitudeScale;
  const dy = to.lat - from.lat;
  const along = ((selected.lng - from.lng) * longitudeScale * dx + (selected.lat - from.lat) * dy) / (dx * dx + dy * dy);
  const fraction = Math.max(0, Math.min(1, along));
  const point = { lat: from.lat + fraction * (to.lat - from.lat), lng: from.lng + fraction * (to.lng - from.lng) };
  return { point, edge, fraction, metres: distance(selected, point) };
}

export function inspectNetwork(graph: PedestrianGraph, walkways: Edge[]) {
  const incident = new Map<number, Edge[]>();
  for (const edge of walkways) {
    for (const id of [edge.from, edge.to]) {
      const edges = incident.get(id) ?? [];
      edges.push(edge);
      incident.set(id, edges);
    }
  }

  const visited = new Set<number>();
  const groups: { nodes: number[]; edges: Edge[] }[] = [];
  for (const start of [...incident.keys()].sort((a, b) => a - b)) {
    if (visited.has(start)) continue;
    const nodes = [start];
    visited.add(start);
    const edges = new Set<Edge>();
    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i];
      for (const edge of incident.get(node) ?? []) {
        edges.add(edge);
        const other = edge.from === node ? edge.to : edge.from;
        if (visited.has(other)) continue;
        visited.add(other);
        nodes.push(other);
      }
    }
    groups.push({ nodes, edges: [...edges] });
  }
  groups.sort((a, b) => b.nodes.length - a.nodes.length || a.nodes[0] - b.nodes[0]);
  const memberships = new Map<number, number>();
  groups.forEach(({ nodes }, i) => nodes.forEach((node) => memberships.set(node, i + 1)));
  const components = groups.map(({ nodes, edges }, i) => ({ id: i + 1, nodes: nodes.length, segments: edges.length }));
  const nearbyCache = new Map<number, Gap[]>();

  function gapAt(nodeId: number, edges: Edge[], limit: number) {
    const point = graph.nodes.get(nodeId);
    const component = memberships.get(nodeId);
    const longitudeScale = Math.cos(point.lat * Math.PI / 180);
    const latitudeMargin = limit / 110_000;
    const longitudeMargin = latitudeMargin / longitudeScale;
    let closest: Gap | null = null;
    for (const edge of edges) {
      const other = memberships.get(edge.from);
      if (component === other) continue;
      const from = graph.nodes.get(edge.from);
      const to = graph.nodes.get(edge.to);
      if (point.lat < Math.min(from.lat, to.lat) - latitudeMargin || point.lat > Math.max(from.lat, to.lat) + latitudeMargin ||
          point.lng < Math.min(from.lng, to.lng) - longitudeMargin || point.lng > Math.max(from.lng, to.lng) + longitudeMargin) continue;
      const projection = projectToEdge(graph, point, edge, longitudeScale);
      if (projection.metres > limit || (closest && projection.metres >= closest.metres)) continue;
      closest = {
        from: { point, nodeId, wayId: incident.get(nodeId)[0].wayId, component },
        to: { point: projection.point, wayId: edge.wayId, component: other },
        metres: projection.metres,
      };
    }
    return closest;
  }

  function nearbyGaps(component: number) {
    const cached = nearbyCache.get(component);
    if (cached) return cached;
    const gaps = groups[component - 1].nodes
      .filter((node) => incident.get(node)?.length === 1)
      .flatMap((node) => {
        const gap = gapAt(node, walkways, 25);
        return gap ? [gap] : [];
      })
      .sort((a, b) => a.metres - b.metres);
    nearbyCache.set(component, gaps);
    return gaps;
  }

  const pairCache = new Map<string, Gap | null>();
  function nearestGap(first: number, second: number) {
    if (first === second) return null;
    const key = [first, second].sort((a, b) => a - b).join(":");
    const cached = pairCache.get(key);
    if (cached !== undefined) return cached;
    for (const a of groups[first - 1].edges) {
      for (const b of groups[second - 1].edges) {
        const point = crossing(graph.nodes.get(a.from), graph.nodes.get(a.to), graph.nodes.get(b.from), graph.nodes.get(b.to));
        if (!point) continue;
        const gap = { from: { point, wayId: a.wayId, component: first }, to: { point, wayId: b.wayId, component: second }, metres: 0 };
        pairCache.set(key, gap);
        return gap;
      }
    }
    let best: Gap | null = null;
    for (const [a, b] of [[first, second], [second, first]]) {
      for (const node of groups[a - 1].nodes) {
        const candidate = gapAt(node, groups[b - 1].edges, best?.metres ?? Infinity);
        if (candidate && (!best || candidate.metres < best.metres)) best = candidate;
      }
    }
    pairCache.set(key, best);
    return best;
  }

  return { components, memberships, nearbyGaps, nearestGap };
}
