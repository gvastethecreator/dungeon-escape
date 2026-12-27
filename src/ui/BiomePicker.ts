import { showMetal } from "./Patina";
import { isBiomeUnlocked, type PlayerProfile } from "../game/PlayerProfile";
import { listBiomeIdentities, type BiomeId } from "../systems/BiomeIdentity";
import { biomeHoverColor, biomeIconSrc } from "../systems/BiomeUi";
import { crossThreshold } from "./Threshold";

function formatStarLabel(count: number): string {
  if (count <= 0) return "—";
  if (count <= 5) return "★".repeat(count);
  return `★ ${count}`;
}

export function renderBiomePicker(
  grid: HTMLElement,
  playerProfile: PlayerProfile,
  select: (id: BiomeId) => void,
): void {
  const fragment = document.createDocumentFragment();
  for (const [rank, biome] of listBiomeIdentities().entries()) {
    const button = document.createElement("button");
    const icon = document.createElement("img");
    const label = document.createElement("span");
    const stars = document.createElement("span");
    const count = playerProfile.clears[biome.id] ?? 0;
    const unlocked = isBiomeUnlocked(playerProfile, biome.id);
    button.type = "button";
    button.className = "biome-picker-option";
    button.dataset.biomeId = biome.id;
    button.dataset.campaignRank = String(rank + 1);
    button.dataset.locked = String(!unlocked);
    button.disabled = !unlocked;
    button.style.setProperty("--biome-hover", biomeHoverColor(biome.id));
    icon.className = "biome-picker-option__icon";
    icon.src = biomeIconSrc(biome.id);
    icon.alt = "";
    icon.width = 32;
    icon.height = 32;
    icon.decoding = "async";
    icon.draggable = false;
    label.className = "biome-picker-option__name";
    stars.className =
      count > 0 ? "biome-picker-option__stars" : "biome-picker-option__stars is-empty";
    label.textContent = biome.label;
    stars.textContent = unlocked
      ? count > 0
        ? formatStarLabel(count)
        : `LEVEL ${String(rank + 1).padStart(2, "0")}`
      : "LOCKED";
    stars.title = unlocked
      ? count > 0
        ? `${count} clear${count === 1 ? "" : "s"}`
        : `Campaign level ${rank + 1}`
      : `Clear level ${rank} to unlock`;
    button.setAttribute(
      "aria-label",
      unlocked ? `${biome.label}, level ${rank + 1}` : `${biome.label}, locked`,
    );
    button.append(icon, label, stars);
    button.addEventListener("click", () => {
      showMetal(biome.id);
      document.body.dataset.biomeId = biome.id;
      crossThreshold(button);
      select(biome.id);
    });
    fragment.append(button);
  }
  const focused = grid.contains(document.activeElement)
    ? (document.activeElement as HTMLElement).dataset.biomeId
    : undefined;
  grid.replaceChildren(fragment);
  if (focused) grid.querySelector<HTMLButtonElement>('[data-biome-id="' + focused + '"]')?.focus();
}
