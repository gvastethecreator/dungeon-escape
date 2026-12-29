const NON_TEXT_INPUT_TYPES = new Set([
  "button",
  "checkbox",
  "color",
  "file",
  "hidden",
  "image",
  "radio",
  "range",
  "reset",
  "submit",
]);

function resolveElement(target: EventTarget | null): Element | null {
  if (!target || typeof target !== "object") return null;
  if ("closest" in target && typeof target.closest === "function") return target as Element;
  if ("parentElement" in target) {
    const parent = (target as { parentElement?: unknown }).parentElement;
    if (parent && typeof parent === "object" && "closest" in parent) return parent as Element;
  }
  return null;
}

/** True only for real editable text controls that need caret, selection, and copy/paste. */
export function isEditableTextTarget(target: EventTarget | null): boolean {
  const element = resolveElement(target);
  if (!element) return false;
  const editable = element.closest(
    'input, textarea, [contenteditable]:not([contenteditable="false"])',
  );
  if (!editable) return false;
  if (editable.hasAttribute("disabled")) return false;
  const tag = editable.tagName.toUpperCase();
  if (tag === "TEXTAREA") return true;
  if (tag === "INPUT") {
    const type = (editable.getAttribute("type") ?? "text").trim().toLowerCase();
    return !NON_TEXT_INPUT_TYPES.has(type);
  }
  return true;
}

const installedDocuments = new WeakSet<Document>();

/**
 * Prevent accidental text selection, Ctrl+A highlight, and image/text drag ghosts
 * across game HUD, menus, and top-layer dialogs while preserving native editing
 * inside actual text fields (e.g. player name, seed, readonly config).
 */
export function installUiSurfaceGuard(doc: Document = document): () => void {
  if (installedDocuments.has(doc)) return () => undefined;
  installedDocuments.add(doc);

  const onSelectStart = (event: Event): void => {
    if (!isEditableTextTarget(event.target)) event.preventDefault();
  };

  const onDragStart = (event: DragEvent): void => {
    if (!isEditableTextTarget(event.target)) event.preventDefault();
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
    if (event.key.toLowerCase() !== "a" && event.code !== "KeyA") return;
    if (isEditableTextTarget(event.target) || isEditableTextTarget(doc.activeElement)) return;
    event.preventDefault();
  };

  const onPointerDown = (event: PointerEvent): void => {
    if (isEditableTextTarget(event.target)) return;
    const selection = doc.defaultView?.getSelection?.();
    if (!selection || selection.isCollapsed) return;
    if (!isEditableTextTarget(selection.anchorNode)) selection.removeAllRanges();
  };

  doc.addEventListener("selectstart", onSelectStart, true);
  doc.addEventListener("dragstart", onDragStart, true);
  doc.addEventListener("keydown", onKeyDown, true);
  doc.addEventListener("pointerdown", onPointerDown, true);

  return () => {
    installedDocuments.delete(doc);
    doc.removeEventListener("selectstart", onSelectStart, true);
    doc.removeEventListener("dragstart", onDragStart, true);
    doc.removeEventListener("keydown", onKeyDown, true);
    doc.removeEventListener("pointerdown", onPointerDown, true);
  };
}
