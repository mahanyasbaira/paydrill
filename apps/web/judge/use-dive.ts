import { useEffect, useRef, type RefObject } from "react";
import { openDiveFrames } from "./dive-frames.ts";
import { DIVE_SIZE } from "./film-files.ts";
import { diveAt, follow, frameAt, scrolledThrough, type Layout } from "./film.ts";

interface Dive {
  section: RefObject<HTMLElement | null>;
  canvas: RefObject<HTMLCanvasElement | null>;
  layout: Layout;
  frames: string[];
  isOn: boolean;
}

/** The opening clip gets the network this long, unless the reader scrolls first. */
const HEAD_START_MS = 1200;

/** Never more than two pixels for each one in the layout, and never more than the file has. */
function sizeFor(target: HTMLCanvasElement, layout: Layout) {
  const full = DIVE_SIZE[layout];
  const width = Math.min(full.width, Math.round(target.clientWidth * Math.min(window.devicePixelRatio, 2))) || full.width;
  return { width, height: Math.round((width * full.height) / full.width) };
}

/** Flies the camera into the well as the reader scrolls, one rendered frame at a time. */
export function useDive({ section, canvas, layout, frames, isOn }: Dive) {
  const hasBegun = useRef(false);

  useEffect(() => {
    const pinned = section.current;
    const target = canvas.current;
    const context = target?.getContext("2d", { alpha: false });
    if (!isOn || !pinned || !target || !context) return;

    // Set on the two things that use it, because on the section it would restyle everything inside.
    const movers = pinned.querySelectorAll<HTMLElement>(".opening, .lamp");
    const size = sizeFor(target, layout);
    // Changing shops halfway keeps the last picture up until the same view of the other shop is ready.
    let isOldPicture = target.style.visibility === "visible";
    let isNear = false;
    let request = 0;
    let before = 0;
    let dive = -1;
    let shown = -1;

    const draw = (wanted: number) => {
      const found = store.nearest(wanted);
      if (!found || found.index === shown) return;
      if (isOldPicture && Math.abs(found.index - wanted) > 2) return;
      if (target.width !== size.width || target.height !== size.height) Object.assign(target, size);
      context.drawImage(found.picture, 0, 0);
      shown = found.index;
      isOldPicture = false;
    };

    const tick = (now: number) => {
      const box = pinned.getBoundingClientRect();
      const wanted = diveAt(scrolledThrough(box.top, box.height, window.innerHeight));
      const last = dive;
      dive = dive < 0 ? wanted : follow(dive, wanted, Math.min((now - before) / 1000, 0.1));
      before = now;
      if (dive !== last) {
        for (const mover of movers) mover.style.setProperty("--dive", dive.toFixed(4));
        pinned.toggleAttribute("data-landed", dive > 0.86);
        pinned.toggleAttribute("data-away", dive > 0.04);
      }

      const index = frameAt(dive, frames.length);
      store.lookAt(index);
      // At rest the still or the clip shows instead, so the two never compete.
      if (dive === 0) {
        isOldPicture = false;
        shown = -1;
      } else draw(index);
      target.style.visibility = dive > 0 && (shown >= 0 || isOldPicture) ? "visible" : "hidden";
      request = dive === wanted ? 0 : requestAnimationFrame(tick);
    };

    const wake = () => {
      if (request) return;
      before = performance.now();
      request = requestAnimationFrame(tick);
    };

    const store = openDiveFrames(frames, size, wake);

    const begin = () => {
      hasBegun.current = true;
      window.clearTimeout(later);
      if (isNear) store.setAwake(true);
    };
    const onScroll = () => {
      if (!hasBegun.current) begin();
      wake();
    };
    const later = window.setTimeout(begin, hasBegun.current || window.scrollY > 0 ? 0 : HEAD_START_MS);

    const watcher = new IntersectionObserver(
      ([entry]) => {
        isNear = entry?.isIntersecting ?? false;
        if (hasBegun.current) store.setAwake(isNear);
      },
      { rootMargin: "100% 0px" },
    );
    watcher.observe(pinned);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", wake);
    wake();
    return () => {
      store.close();
      watcher.disconnect();
      window.clearTimeout(later);
      cancelAnimationFrame(request);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", wake);
    };
  }, [section, canvas, layout, frames, isOn]);

  // Asking for less motion partway leaves nothing hidden.
  useEffect(() => {
    const pinned = section.current;
    const target = canvas.current;
    if (!isOn || !pinned || !target) return;
    return () => {
      target.style.visibility = "hidden";
      pinned.removeAttribute("data-landed");
      pinned.removeAttribute("data-away");
      for (const mover of pinned.querySelectorAll<HTMLElement>(".opening, .lamp")) mover.style.removeProperty("--dive");
    };
  }, [section, canvas, isOn]);
}
