import type { GateRhythm } from "../world/GateRhythm";
import { mapLanguage } from "../systems/BiomeIdentity";
import "./GateMurmur.css";

export function createGateMurmur(hud: HTMLElement) {
  const caption = document.createElement("span");
  caption.className = "gate-murmur";
  caption.hidden = true;
  caption.textContent =
    mapLanguage === "es" ? "[Murmullos ininteligibles]" : "[Unintelligible murmurs]";
  hud.append(caption);
  return (rhythm?: GateRhythm) => {
    const hidden = !rhythm?.breath;
    if (hidden !== caption.hidden) caption.hidden = hidden;
  };
}
