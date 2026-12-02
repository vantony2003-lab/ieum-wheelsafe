import { isOsmCrossing } from "./osm-way-types";
import type { Edge, PedestrianData } from "./pedestrian-graph";

type Approach = { nodeId: number; wayId: number };
export type CrossingConnection = {
  ends: { nodeId: number; approaches: Approach[] }[];
  connected: boolean;
  blocked: boolean;
};

export function findCrossingConnections(data: PedestrianData, edges: Edge[],
  canMeet: (nodeId: number, a: Edge, b: Edge) => boolean) {
  const crossingWays = data.ways.filter((way) => isOsmCrossing(way.tags));
  const crossingIds = new Set(crossingWays.map((way) => way.id));
  const crossings = new Map<number, CrossingConnection>();
  const incident = new Map<number, Edge[]>();
  const byWay = new Map<number, Edge[]>();
  for (const edge of edges) {
    if (crossingIds.has(edge.wayId)) {
      const list = byWay.get(edge.wayId) ?? [];
      list.push(edge);
      byWay.set(edge.wayId, list);
    }
    if (edge.kind !== "walking") continue;
    for (const id of [edge.from, edge.to]) {
      const list = incident.get(id) ?? [];
      list.push(edge);
      incident.set(id, list);
    }
  }
  const excluded = new Set<number>();
  function inspect(way: (typeof crossingWays)[number]): CrossingConnection {
    const ownEdges = byWay.get(way.id) ?? [];
    const blocked = ownEdges.length !== way.nodes.length - 1 || ownEdges.some((edge) => edge.kind !== "walking");
    const endIds = [way.nodes[0], way.nodes[way.nodes.length - 1]];
    const ends = endIds.map((nodeId) => {
      const entry = ownEdges.find((edge) => edge.from === nodeId || edge.to === nodeId);
      const approaches = new Map<string, Approach>();
      if (!entry) return { nodeId, approaches: [] };
      const pending = [{ nodeId, incoming: entry }];
      const visited = new Set<string>();
      while (pending.length) {
        const current = pending.pop();
        const state = `${current.nodeId}:${current.incoming.id}`;
        if (visited.has(state)) continue;
        visited.add(state);
        for (const edge of incident.get(current.nodeId) ?? []) {
          if (edge.wayId === way.id || excluded.has(edge.wayId) || !canMeet(current.nodeId, current.incoming, edge)) continue;
          if (!crossingIds.has(edge.wayId)) {
            approaches.set(`${current.nodeId}:${edge.wayId}`, { nodeId: current.nodeId, wayId: edge.wayId });
          } else {
            pending.push({ nodeId: edge.from === current.nodeId ? edge.to : edge.from, incoming: edge });
          }
        }
      }
      return { nodeId, approaches: [...approaches.values()] };
    });
    const connected = ends[0].approaches.some((first) => ends[1].approaches.some((second) => first.nodeId !== second.nodeId));
    return { ends, connected, blocked };
  }
  let size = -1;
  while (excluded.size !== size) {
    size = excluded.size;
    for (const way of crossingWays) {
      const crossing = inspect(way);
      crossings.set(way.id, crossing);
      if (crossing.blocked || !crossing.connected) excluded.add(way.id);
    }
  }
  return crossings;
}
