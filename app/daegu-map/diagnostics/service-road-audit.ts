import { prepareRouter, type RouteResult } from "../endpoint-routing";
import { buildGraph, type PedestrianData } from "../pedestrian-graph";
import evidence from "./service-road-evidence.json";

export const serviceEvidence = evidence;
export const serviceRoadIds = new Set(serviceEvidence.ways.map((way) => way.id));

export function createServiceRouter(data: PedestrianData) {
  const nodes = new Map(data.nodes.map((node) => [node.id, node]));
  for (const node of serviceEvidence.nodes) nodes.set(node.id, node);
  const ways = new Map(data.ways.map((way) => [way.id, way]));
  for (const way of serviceEvidence.ways) ways.set(way.id, way);
  const graph = buildGraph({ ...data, nodes: [...nodes.values()], ways: [...ways.values()] }, { diagnosticServiceWays: serviceRoadIds });
  return { graph, router: prepareRouter(graph) };
}

export function canCheckServiceRoads(baseline?: RouteResult) {
  return baseline && baseline.status !== "route" && baseline.status !== "outside" && baseline.status !== "same";
}

export function findUnverifiedRoute(router: ReturnType<typeof prepareRouter>, baseline: RouteResult, blockedWay?: number) {
  if (!canCheckServiceRoads(baseline)) return null;
  const preferred = { start: baseline.start.connection?.edge.id, end: baseline.end.connection?.edge.id };
  const result = router.route(baseline.start.selected, baseline.end.selected, blockedWay, preferred);
  if (result.status !== "route" ||
      (preferred.start && result.start.connection?.edge.id !== preferred.start) ||
      (preferred.end && result.end.connection?.edge.id !== preferred.end) ||
      !result.edges.some((edge) => serviceRoadIds.has(edge.wayId))) return null;
  return result;
}

export function compareServiceRoads(data: PedestrianData) {
  const baseGraph = buildGraph(data);
  const baseRouter = prepareRouter(baseGraph);
  const { start, end } = data.endpoints;
  const baseline = baseRouter.route(start, end);
  const { graph, router } = createServiceRouter(data);
  const route = findUnverifiedRoute(router, baseline);
  const usedWays = route ? [...new Set(route.edges.filter((edge) => serviceRoadIds.has(edge.wayId)).map((edge) => edge.wayId))] : [];
  const leaveOneOut = usedWays.map((wayId) => {
    const alternative = findUnverifiedRoute(router, baseline, wayId);
    return { wayId, metres: alternative?.metres ?? null };
  });
  const endpointsKept = route && route.start.connection?.edge.id === baseline.start.connection?.edge.id &&
    route.end.connection?.edge.id === baseline.end.connection?.edge.id;

  return { baseGraph, baseRouter, baseline, graph, router, route, usedWays, leaveOneOut, endpointsKept };
}
