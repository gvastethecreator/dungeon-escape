export type SpecialRoomIdentity = "lake" | "grave" | "treasure" | "shrine" | "elite" | "boss";

export interface SpecialRoomTraits {
  type: string;
  lake?: boolean;
  grave?: boolean;
}

const SPECIAL_TYPES = new Set<SpecialRoomIdentity>(["treasure", "shrine", "elite", "boss"]);

export function resolveSpecialRoomIdentity(traits: SpecialRoomTraits): SpecialRoomIdentity | null {
  if (traits.lake) return "lake";
  if (traits.grave) return "grave";
  const type = traits.type.toLowerCase();
  return SPECIAL_TYPES.has(type as SpecialRoomIdentity) ? (type as SpecialRoomIdentity) : null;
}
