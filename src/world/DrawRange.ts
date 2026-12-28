import type { BufferAttribute } from "three";

// Effects pack active vertices or instances at the start of a fixed-size buffer.
export function markDrawnRange(attribute: BufferAttribute, count: number): void {
  attribute.clearUpdateRanges();
  attribute.addUpdateRange(0, count * attribute.itemSize);
  attribute.needsUpdate = true;
}
