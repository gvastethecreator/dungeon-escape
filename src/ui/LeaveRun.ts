import { canContinueCampaign, readLocalRunSave } from "../game/LocalRunSave";
import { mapLanguage } from "../systems/BiomeIdentity";
import { COPY } from "./copy";

export const leavePrompt = document.createElement("dialog");
leavePrompt.id = "leave-run";
leavePrompt.setAttribute("aria-labelledby", "leave-title");
document.body.append(leavePrompt);

interface Question {
  title: string;
  /** Only what the player is about to lose. */
  loss?: string;
  leave: string;
  danger?: boolean;
}

function ask({ title, loss, leave, danger = !!loss }: Question, proceed: () => void): void {
  if (leavePrompt.open) return;
  const heading = document.createElement("h2");
  heading.id = "leave-title";
  heading.textContent = title;
  const detail = document.createElement("p");
  detail.textContent = loss ?? "";
  let settled = false;
  const choice = (name: string, label: string, act?: () => void) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = name;
    button.textContent = label;
    button.onclick = () => {
      if (settled) return;
      settled = true;
      leavePrompt.close();
      act?.();
    };
    return button;
  };
  const stay = choice("leave-run__cancel", mapLanguage === "es" ? "Cancelar" : "Cancel");
  const go = choice("leave-run__confirm", leave, proceed);
  go.dataset.danger = String(danger);
  const actions = document.createElement("div");
  actions.className = "leave-run__actions";
  actions.append(stay, go);
  leavePrompt.replaceChildren(...(loss ? [heading, detail, actions] : [heading, actions]));
  leavePrompt.showModal();
  stay.focus();
}

export function confirmRestart(proceed: () => void): void {
  ask(
    mapLanguage === "es"
      ? { title: "¿Reiniciar?", loss: "Perdés el avance de este mapa", leave: "Reiniciar" }
      : { title: "Restart?", loss: "You lose your progress on this map", leave: "Restart" },
    proceed,
  );
}

export function confirmLeave(saved: boolean, proceed: () => void): void {
  const loss = saved ? undefined : COPY.menu.runUnsaved;
  ask(
    mapLanguage === "es"
      ? { title: "¿Volver al menú?", loss, leave: "Salir" }
      : { title: "Return to menu?", loss, leave: "Leave" },
    proceed,
  );
}

/** A new run takes the place of the one that Continue offers. */
export function confirmReplace(proceed: () => void): void {
  if (!canContinueCampaign(readLocalRunSave())) {
    proceed();
    return;
  }
  ask(
    mapLanguage === "es"
      ? { title: "¿Reemplazar tu partida?", leave: "Reemplazar", danger: true }
      : { title: "Replace your saved run?", leave: "Replace", danger: true },
    proceed,
  );
}
