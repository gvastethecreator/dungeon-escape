import { loadReport } from "../ui/LoadRecovery";
import { ITEM_RULES } from "../game/ItemRules";
import { SHOTGUN_SHELLS } from "../game/Shotgun";
import type { PlayTools } from "./PlayTools";
import css from "./panel.css?inline";
type Api = ReturnType<PlayTools["commands"]>;
function el<K extends keyof HTMLElementTagNameMap>(tag: K, text = "") {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}
function normalize(text: string) {
  return text.trim().toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
}

export class Panel {
  private host = el("aside");
  private root = this.host.attachShadow({ mode: "open" });
  private search = el("input");
  private list = el("section");
  private status = el("footer");
  private pause: HTMLButtonElement;
  private tabs = el("nav");
  private page = 0;
  private graph = el("canvas");
  private metrics = el("pre");
  private reflect: ((s: ReturnType<Api["state"]>) => void)[] = [];
  private es: boolean;
  private map = el("select");
  private seed = el("input");
  private floor = el("input");
  constructor(
    private a: Api,
    es: boolean,
  ) {
    this.es = es;
    const t = (en: string, spanish: string) => (es ? spanish : en);
    const title = el("header");
    const button = (label: string, action: () => unknown) => {
      const btn = el("button", label);
      btn.onclick = async () => {
        try {
          const result = await action();
          this.sync();
          this.status.textContent = label + (typeof result === "number" ? " · " + result : "");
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
    const select = <T extends string>(values: readonly T[], labels?: string[]) => {
      const input = el("select");
      values.forEach((v, i) => input.append(new Option(labels?.[i] ?? v, v)));
      return input;
    };
    const toggle = (
      label: string,
      read: (s: ReturnType<Api["state"]>) => boolean,
      write: (value: boolean) => void,
    ) => {
      const b = button(label, () => {
        write(!read(a.state()));
      });
      const sync = (s: ReturnType<Api["state"]>) => b.setAttribute("aria-pressed", String(read(s)));
      this.reflect.push(sync);
      return b;
    };
    const flag = (name: keyof ReturnType<Api["state"]>["flags"], label: string) =>
      toggle(
        label,
        (s) => s.flags[name],
        (on) => a.flag(name, on),
      );
    const look = (name: keyof ReturnType<Api["state"]>["look"], label: string) =>
      toggle(
        label,
        (s) => s.look[name],
        (on) => a.look(name, on),
      );
    const flight = (mode: "free" | "fly", label: string) =>
      toggle(
        label,
        (s) => s.flight === mode,
        (on) => {
          a.flight(on ? mode : "walk");
          this.update();
        },
      );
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
    row(
      button(t("Hole", "Agujero"), () => a.jump("hole")),
      button(t("Hidden room", "Sala oculta"), () => a.jump("cache")),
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
    row(flight("free", t("Free camera", "Cámara libre")), flight("fly", t("Fly", "Volar")));
    group(t("Player", "Jugador"));
    const health = number(100, 1);
    row(
      field("HP", health),
      button(t("Set health", "Fijar vida"), () => a.health(+health.value)),
      button(t("All keys", "Todas las llaves"), a.keys),
    );
    const hearts = number(5, 0.5),
      speed = number(1, 0.1, 10),
      shells = number(SHOTGUN_SHELLS, 0, SHOTGUN_SHELLS + ITEM_RULES.spareLimit);
    hearts.step = "0.5";
    health.removeAttribute("max");
    hearts.removeAttribute("max");
    speed.step = "0.25";
    row(
      flag("invincible", t("Invincible", "Invencible")),
      field("♥", hearts),
      button(t("Hearts", "Corazones"), () => a.hearts(+hearts.value)),
    );
    row(
      button(t("Torch on", "Encender"), () => a.torch("on")),
      button(t("Off", "Apagar"), () => a.torch("off")),
      button(t("Fresh torch", "Antorcha nueva"), () => a.torch("fresh")),
    );
    row(
      el(
        "span",
        t(
          "At 25% or less, pass a wall torch to take it. One third of the starting time, no protection. Caged lamps stay fixed.",
          "Con un 25 % o menos, recogés antorchas al pasar. Duran un tercio de la inicial, sin protección. Los faroles con rejas son fijos.",
        ),
      ),
    );
    row(
      button(t("Shotgun", "Escopeta"), () => a.give("shotgun")),
      field(t("Count", "Cantidad"), shells),
      button(t("Shells", "Cartuchos"), () => a.shells(+shells.value)),
    );
    const item = select(
      a.catalog.items,
      es
        ? [
            "Tiempo congelado",
            "Bendición del sol",
            "Pulso",
            "Marca",
            "Escopeta",
            "Huevo de fénix",
            "Mapa",
            "Sandalias",
            "Claridad",
            "Enjambre",
            "Lentitud",
            "Frenesí",
            "Oscuridad",
            "Espejo",
            "Giro",
            "Curación",
            "Cartucho",
            "Caja",
          ]
        : undefined,
    );
    row(
      field(t("Item or power", "Objeto o poder"), item),
      button(t("Give", "Dar"), () => a.give(item.value as (typeof a.catalog.items)[number])),
    );
    row(
      field("×", speed),
      button(t("Speed", "Velocidad"), () => a.speed(+speed.value)),
    );
    group(t("Creatures", "Criaturas"));
    const species = select(a.catalog.species),
      count = number(1, 1, 60),
      distance = number(4, 0.5, 80);
    row(
      field(t("Species", "Especie"), species),
      field(t("Count", "Cantidad"), count),
      field("m", distance),
    );
    row(
      button(t("Spawn", "Crear"), () =>
        a.spawn(species.value as (typeof a.catalog.species)[number], +count.value, +distance.value),
      ),
      button(t("Kill all", "Eliminar todas"), a.kill),
    );
    row(
      flag("freeze", t("Freeze", "Congelar")),
      flag("ignore", t("Ignore player", "Ignorar jugador")),
    );
    row(look("routes", t("Routes", "Rutas")), look("view", t("View", "Mirada")));
    group(t("Look", "Vista"));
    row(
      button("WebGL2", () => a.renderer("webgl2")),
      button("WebGPU", () => a.renderer("webgpu")),
    );
    row(
      look("fog", t("Fog", "Niebla")),
      look("darkness", t("Darkness", "Oscuridad")),
      look("lights", t("Lights", "Luces")),
    );
    row(
      look("particles", t("Particles", "Partículas")),
      look("shadows", t("Shadows", "Sombras")),
      look("post", t("Post FX", "Efectos")),
    );
    row(
      look("wireframe", t("Wireframe", "Malla")),
      look("collision", t("Collision", "Colisión")),
      look("hud", "HUD"),
    );
    row(
      toggle(
        t("Slow motion", "Cámara lenta") + " ×¼",
        (s) => s.scale !== 1,
        (on) => a.slow(on ? 0.25 : 1),
      ),
      button(t("Step frame", "Un cuadro"), a.step),
    );
    const effect = select(
      a.catalog.effects,
      es
        ? [
            "Enemigo",
            "Fuego",
            "Hielo",
            "Veneno",
            "Pinchos",
            "Evento",
            "Daño",
            "Sacudida",
            "Transición",
            "Muerte",
            "Resultados",
          ]
        : undefined,
    );
    row(
      field(t("Effect", "Efecto"), effect),
      button(t("Trigger", "Activar"), () =>
        a.effect(effect.value as (typeof a.catalog.effects)[number]),
      ),
    );
    const sound = select(a.catalog.sounds);
    row(
      field(t("Sound", "Sonido"), sound),
      button(t("Play", "Reproducir"), () => a.sound(sound.value)),
    );
    group(t("Measure", "Medir"));
    const showReport = el("textarea");
    showReport.readOnly = true;
    showReport.hidden = true;
    showReport.setAttribute("aria-label", t("Load history", "Registro de cargas"));
    row(
      button(t("Copy load log", "Copiar registro de cargas"), async () => {
        showReport.value = loadReport();
        showReport.hidden = false;
        showReport.select();
        try {
          await navigator.clipboard.writeText(showReport.value);
        } catch {
          showReport.focus();
          showReport.select();
        }
      }),
    );
    row(showReport);
    this.graph.width = 372;
    this.graph.height = 100;
    row(this.graph);
    row(this.metrics);
    row(
      button(t("Reset", "Reiniciar datos"), a.reset),
      button(t("Export JSON", "Exportar JSON"), () => {
        const link = el("a");
        link.href = URL.createObjectURL(
          new Blob([JSON.stringify(a.state(), null, 2)], { type: "application/json" }),
        );
        link.download = "dungeon.json";
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      }),
    );
    this.pause = button("", () => {
      a.pause(!a.state().paused);
    });
    const sync = (s: ReturnType<Api["state"]>) =>
      (this.pause.textContent = s.paused ? t("Resume", "Continuar") : t("Pause", "Pausar"));
    this.reflect.push(sync);
    const foot = el("div");
    foot.append(this.status, this.pause);
    const notice = el(
      "p",
      t(
        "Saving and leaderboards are off until you reload.",
        "Sin guardado ni clasificación hasta recargar la página.",
      ),
    );
    this.root.append(el("style", css), title, notice, this.search, this.tabs, this.list, foot);
    this.host.setAttribute("aria-label", t("Play tools", "Pruebas"));
    this.host.hidden = true;
    document.body.append(this.host);
  }
  private sync() {
    const s = this.a.state();
    for (const reflect of this.reflect) reflect(s);
    return s;
  }
  update() {
    if (!this.graph.offsetWidth) return;
    const s = this.a.measure(),
      c = this.graph.getContext("2d")!;
    c.clearRect(0, 0, 372, 100);
    c.fillStyle = "#444";
    c.fillRect(0, 66, 372, 1);
    for (const [i, v] of s.frames.entries()) {
      c.fillStyle = v > 34 ? "#f69" : "#ccc";
      c.fillRect(i * 2, 100, 1, -2 * v);
    }
    const es = this.es;
    this.metrics.textContent = [
      s.backend + "   " + s.ms.toFixed(1) + " ms   max " + s.worst.toFixed(1) + " ms",
      s.calls +
        (es ? " dibujos    " : " calls    ") +
        s.triangles +
        " tris    " +
        (s.programs ?? "—") +
        (es ? " programas" : " programs"),
      s.geometries +
        " geo   " +
        s.textures +
        " tex   " +
        (s.heapBytes ? (s.heapBytes / 1048576).toFixed(1) + " MiB" : "—"),
      s.lights +
        (es ? " luces    " : " lights    ") +
        s.creatures +
        (es ? " criaturas" : " actors"),
      ...s.hitches.slice(-5).map(
        (h) =>
          Math.round(h.at) +
          "   " +
          h.gap.toFixed(1) +
          " ms   " +
          (es
            ? ((
                {
                  loading: "carga",
                  hidden: "pestaña oculta",
                  programs: "programas",
                  render: "dibujo",
                  update: "simulación",
                } as Record<string, string>
              )[h.cause] ?? "sin atribuir")
            : h.cause),
      ),
    ].join("\n");
  }
  gamepad(bits: number) {
    const active = this.root.activeElement;
    if (bits & 1 && active instanceof HTMLButtonElement) active.click();
    if (bits & 0x3000)
      this.key(new KeyboardEvent("keydown", { key: "Tab", shiftKey: !!(bits & 0x1000) }));
    if (bits & 0xc000) {
      const step = bits & 0x4000 ? -1 : 1;
      if (active instanceof HTMLSelectElement)
        active.selectedIndex = (active.selectedIndex + step + active.length) % active.length;
      else if (active instanceof HTMLInputElement && active.type === "number") active.stepUp(step);
      else this.key(new KeyboardEvent("keydown", { key: "Tab", shiftKey: step < 0 }));
    }
  }
  error(e: unknown) {
    this.status.textContent = String(e);
  }
  show(on: boolean) {
    if (on) (document.querySelector("dialog[open]:modal") ?? document.body).append(this.host);
    this.host.hidden = !on;
    if (!on) return;
    const s = this.sync();
    this.map.value = s.map;
    this.seed.value = s.seed;
    this.floor.value = String(s.floor);
    this.status.textContent = s.map + " · " + s.seed;
    this.search.value = "";
    this.filter();
    this.search.focus();
    this.search.select();
  }
  private filter() {
    const q = normalize(this.search.value);
    for (const [i, btn] of [...this.tabs.children].entries())
      btn.setAttribute("aria-pressed", String(!q && this.page === i));
    for (const row of this.list.querySelectorAll("div")) {
      row.hidden = q
        ? !normalize(row.textContent).includes(q) &&
          ![...row.querySelectorAll("option")].some((o) => normalize(o.value).includes(q))
        : Number(row.dataset.page) !== this.page;
    }
  }
  key(e: KeyboardEvent) {
    const active = this.root.activeElement;
    if (e.code === "Slash" && active?.tagName !== "INPUT") {
      e.preventDefault();
      this.search.focus();
    }
    if (e.key === "Enter" && active === this.search) {
      e.preventDefault();
      const q = normalize(this.search.value);
      if (!q || e.repeat || e.isComposing) return;
      const buttons = [
        ...this.list.querySelectorAll<HTMLButtonElement>("div:not([hidden]) button"),
        this.pause,
      ];
      const options = [...this.list.querySelectorAll("div:not([hidden]) select option")];
      for (const exact of [true, false]) {
        const matches = (label: string) =>
          exact ? normalize(label) === q : normalize(label).includes(q);
        const button = buttons.find((b) => matches(b.textContent));
        if (button) return button.click();
        const option = options.find(
          (o) => matches(o.textContent) || matches(o.getAttribute("value") ?? ""),
        );
        if (option instanceof HTMLOptionElement) {
          option.selected = true;
          option.closest("select")?.focus();
          return;
        }
      }
    }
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
