import type { PedestrianData } from "./pedestrian-graph";
import evidence from "./routing-tag-evidence.json";

const wayTags: Record<number, Record<string, string>> = evidence.ways;
const nodeTags: Record<number, Record<string, string>> = evidence.nodes;

export function withRoutingTags(data: PedestrianData): PedestrianData {
  return {
    ...data,
    ways: data.ways.map((way) => wayTags[way.id] ? { ...way, tags: { ...way.tags, ...wayTags[way.id] } } : way),
    nodes: data.nodes.map((node) => nodeTags[node.id] ? { ...node, tags: { ...node.tags, ...nodeTags[node.id] } } : node),
  };
}
