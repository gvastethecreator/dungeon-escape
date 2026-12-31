import { mapLanguage } from "../systems/BiomeIdentity";

export const leavePrompt = document.createElement("dialog");
leavePrompt.id = "leave-run";
leavePrompt.setAttribute("aria-labelledby", "leave-title");
document.body.append(leavePrompt);

export function confirmLeave(restart: boolean, proceed: () => void) {
  if (leavePrompt.open) return;
  const es = mapLanguage === "es";
  const title = document.createElement("h2");
  title.id = "leave-title";
  title.textContent = restart
    ? es
      ? "¿Reiniciar?"
      : "Restart?"
    : es
      ? "¿Volver al menú?"
      : "Return to menu?";
  const lost = document.createElement("p");
  lost.textContent = es ? "Perdés el avance de este mapa" : "You lose your progress on this map";
  let settled = false;
  const stay = document.createElement("button");
  stay.type = "button";
  stay.className = "leave-run__cancel";
  stay.textContent = es ? "Cancelar" : "Cancel";
  stay.onclick = () => {
    if (settled) return;
    settled = true;
    leavePrompt.close();
  };
  const leave = document.createElement("button");
  leave.type = "button";
  leave.className = "leave-run__confirm";
  leave.dataset.danger = String(restart);
  leave.textContent = restart ? (es ? "Reiniciar" : "Restart") : es ? "Salir" : "Leave";
  leave.onclick = () => {
    if (settled) return;
    settled = true;
    leavePrompt.close();
    proceed();
  };
  const actions = document.createElement("div");
  actions.className = "leave-run__actions";
  actions.append(stay, leave);
  leavePrompt.replaceChildren(...(restart ? [title, lost, actions] : [title, actions]));
  leavePrompt.showModal();
  stay.focus();
}
