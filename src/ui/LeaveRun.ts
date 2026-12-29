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
      ? "¿Reiniciar este mapa?"
      : "Restart this map?"
    : es
      ? "¿Volver al menú?"
      : "Return to menu?";
  const detail = document.createElement("p");
  detail.textContent = restart
    ? es
      ? "Perderás el avance de este mapa."
      : "Progress on this map will be lost."
    : es
      ? "La partida se guarda en este dispositivo."
      : "Your run saves on this device.";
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
  leavePrompt.replaceChildren(title, detail, actions);
  leavePrompt.showModal();
  stay.focus();
}
