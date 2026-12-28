// The browser fires this query again when zoom or the monitor's scale changes.
function setTypeScale(): void {
  const ratio = window.devicePixelRatio;
  document.documentElement.style.setProperty("--type-dpr", String(ratio));
  window.matchMedia(`(resolution: ${ratio}dppx)`).addEventListener("change", setTypeScale, {
    once: true,
  });
}

setTypeScale();
