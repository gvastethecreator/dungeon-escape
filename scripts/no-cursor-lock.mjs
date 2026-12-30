// One preload for Playwright and Selenium BiDi. Install in each new document.
(() => {
  let locked = null;
  const change = () => document.dispatchEvent(new Event("pointerlockchange"));
  const fixed = (target, name, value) =>
    Object.defineProperty(target, name, { value, writable: false, configurable: false });
  function request() {
    locked = this;
    queueMicrotask(change);
    return Promise.resolve();
  }
  function exit() {
    if (!locked) return;
    locked = null;
    queueMicrotask(change);
  }
  const current = () => locked;
  const refuse = () =>
    Promise.reject(new DOMException("Fullscreen disabled for tests", "NotAllowedError"));
  const fullscreen = [
    "requestFullscreen",
    "webkitRequestFullscreen",
    "webkitRequestFullScreen",
    "mozRequestFullScreen",
  ].filter((key) => key in Element.prototype);
  for (const key of fullscreen) fixed(Element.prototype, key, refuse);
  fixed(Element.prototype, "requestPointerLock", request);
  fixed(Document.prototype, "exitPointerLock", exit);
  Object.defineProperty(Document.prototype, "pointerLockElement", {
    get: current,
    configurable: false,
  });
  Object.defineProperty(window, "__cursorLockIsFake", {
    get: () =>
      Element.prototype.requestPointerLock === request &&
      (document.getElementById("scene") ?? Element.prototype).requestPointerLock === request &&
      document.exitPointerLock === exit &&
      Object.getOwnPropertyDescriptor(Document.prototype, "pointerLockElement")?.get === current &&
      fullscreen.every((key) => Element.prototype[key] === refuse),
    configurable: false,
  });
})();
