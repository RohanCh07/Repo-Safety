/** The X-ray picture: the slider moves the line, and it passes over once when it comes into view. */
export function setupScanner(stage: HTMLElement, slider: HTMLInputElement) {
  const set = (percent: number) => stage.style.setProperty("--wipe", `${percent}%`);
  const rest = restingPoint(stage);
  slider.value = String(rest);
  set(rest);
  let animation = 0;

  slider.addEventListener("input", () => {
    cancelAnimationFrame(animation);
    set(Number(slider.value));
  });
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  set(0);
  const seen = new IntersectionObserver(
    ([entry]) => {
      if (!entry?.isIntersecting) return;
      seen.disconnect();
      const start = performance.now();
      const step = (now: number) => {
        const t = Math.min(1, (now - start) / 1600);
        set(rest * (1 - (1 - t) ** 3));
        if (t < 1) animation = requestAnimationFrame(step);
      };
      animation = requestAnimationFrame(step);
    },
    { threshold: 0.25 },
  );
  seen.observe(stage);
}

/** Stop just after the warnings, but always leave some of the plain list to see. */
function restingPoint(stage: HTMLElement): number {
  const box = stage.getBoundingClientRect();
  const end = Math.max(...[...stage.querySelectorAll(".threat")].map((el) => el.getBoundingClientRect().right));
  return Math.round(Math.min(80, Math.max(50, ((end - box.left + 40) / box.width) * 100)));
}
