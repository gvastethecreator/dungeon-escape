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
  const stay = document.createElement("button");
  stay.textContent = es ? "Cancelar" : "Cancel";
  stay.onclick = () => leavePrompt.close();
  const leave = document.createElement("button");
  leave.textContent = restart ? (es ? "Reiniciar" : "Restart") : es ? "Salir" : "Leave";
  leave.onclick = () => {
    leavePrompt.close();
    proceed();
  };
  leavePrompt.replaceChildren(title, detail, stay, leave);
  leavePrompt.showModal();
  stay.focus();
}
