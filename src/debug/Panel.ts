import type { PlayTools } from "./PlayTools";
import css from "./panel.css?inline";
type Api = ReturnType<PlayTools["commands"]>;
function el<K extends keyof HTMLElementTagNameMap>(tag: K, text = "") {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}
export class Panel {
  private host = el("aside");
  private root = this.host.attachShadow({ mode: "open" });
  private search = el("input");
  private list = el("section");
  private status = el("footer");
  private tabs = el("nav");
  private page = 0;
  private map = el("select");
  private seed = el("input");
  private floor = el("input");
  constructor(
    private a: Api,
    es: boolean,
  ) {
    const t = (en: string, spanish: string) => (es ? spanish : en);
    const title = el("header");
    const button = (label: string, action: () => unknown) => {
      const btn = el("button", label);
      btn.onclick = async () => {
        try {
          await action();
          this.status.textContent = "✓  " + label;
        } catch (error) {
          this.error(error);
        }
      };
      return btn;
    };
    const field = (label: string, node: HTMLElement) => {
      node.setAttribute("aria-label", label);
      const wrap = el("label", label);
      wrap.append(node);
      return wrap;
    };
    const number = (value: number, min = 0, max = 100) => {
      const n = el("input");
      n.type = "number";
      n.min = String(min);
      n.max = String(max);
      n.value = String(value);
      return n;
    };
    title.append(
      el("strong", "F1  /  " + t("Play tools", "Pruebas")),
      button(t("Close", "Cerrar") + "  ×", a.close),
    );
    this.search.type = "search";
    this.search.placeholder = t("Find a command", "Buscar comando") + "   /";
    this.search.oninput = () => this.filter();
    const row = (...nodes: HTMLElement[]) => {
      const div = el("div");
      div.dataset.page = String(this.tabs.childElementCount - 1);
      div.append(...nodes);
      this.list.append(div);
    };
    const group = (label: string) => {
      const i = this.tabs.childElementCount;
      this.tabs.append(
        button(label, () => {
          this.page = i;
          this.search.value = "";
          this.filter();
        }),
      );
    };
    group(t("Go", "Ir"));
    for (const id of a.state().maps) this.map.append(new Option(id, id));
    this.floor = number(0);
    row(
      field(t("Map", "Mapa"), this.map),
      field(t("Seed", "Semilla"), this.seed),
      field(t("Floor", "Piso"), this.floor),
    );
    row(
      button(t("Load map", "Cargar mapa"), () =>
        a.go(this.map.value as ReturnType<Api["state"]>["map"], this.seed.value, +this.floor.value),
      ),
      button(t("Restart", "Reiniciar"), a.restart),
      button(t("Next", "Siguiente"), a.next),
    );
    const index = number(0, 0, 999);
    row(field(t("Jump to · index from 0", "Saltar a · índice desde 0"), index));
    row(
      ...(["gate", "chest", "key", "heart", "room"] as const).map((key, i) =>
        button(
          t(
            ["Gate", "Chest", "Key", "Heart", "Room"][i],
            ["Puerta", "Cofre", "Llave", "Corazón", "Sala"][i],
          ),
          () => a.jump(key, +index.value),
        ),
      ),
    );
    row(
      button(t("Save position", "Guardar lugar"), a.save),
      button(t("Return", "Volver"), a.back),
      button(t("Copy link", "Copiar enlace"), () => navigator.clipboard.writeText(a.link())),
    );
    group(t("Player", "Jugador"));
    const health = number(100, 1);
    row(
      field("HP", health),
      button(t("Set health", "Fijar vida"), () => a.health(+health.value)),
      button(t("All keys", "Todas las llaves"), a.keys),
    );
    const pause = button("", () => {
      a.pause(!a.state().paused);
      sync();
    });
    const sync = () =>
      (pause.textContent = a.state().paused ? t("Resume", "Continuar") : t("Pause", "Pausar"));
    sync();
    const foot = el("div");
    foot.append(this.status, pause);
    this.root.append(el("style", css), title, this.search, this.tabs, this.list, foot);
    this.host.hidden = true;
    document.body.append(this.host);
  }
  error(e: unknown) {
    this.status.textContent = String(e);
  }
  show(on: boolean) {
    this.host.hidden = !on;
    if (!on) return;
    const s = this.a.state();
    this.map.value = s.map;
    this.seed.value = s.seed;
    this.floor.value = String(s.floor);
    this.status.textContent = s.map + " · " + s.seed;
    this.filter();
    this.search.focus();
    this.search.select();
  }
  private filter() {
    const q = this.search.value.trim().toLowerCase();
    for (const [i, btn] of [...this.tabs.children].entries())
      btn.setAttribute("aria-pressed", String(!q && this.page === i));
    for (const row of this.list.querySelectorAll("div")) {
      row.hidden = q
        ? !row.textContent.toLowerCase().includes(q)
        : Number(row.dataset.page) !== this.page;
    }
  }
  key(e: KeyboardEvent) {
    const active = this.root.activeElement;
    if (e.code === "Slash" && active?.tagName !== "INPUT") {
      e.preventDefault();
      this.search.focus();
    }
    if (e.key === "Enter" && active === this.search)
      this.list.querySelector<HTMLButtonElement>("div:not([hidden]) button")?.click();
    if (e.key === "Tab") {
      e.preventDefault();
      const nodes = [...this.root.querySelectorAll<HTMLElement>("button,input,select")].filter(
        (n) => n.offsetWidth,
      );
      nodes[
        (nodes.indexOf(active as HTMLElement) + (e.shiftKey ? -1 : 1) + nodes.length) % nodes.length
      ]?.focus();
    }
  }
}
