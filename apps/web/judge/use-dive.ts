import { useEffect, type RefObject } from "react";
import { diveAt, follow, frameAt, loadingOrder, nearestLoaded, scrolledThrough } from "./film.ts";

interface Dive {
  section: RefObject<HTMLElement | null>;
  canvas: RefObject<HTMLCanvasElement | null>;
  frames: string[];
  isOn: boolean;
}

/** Flies the camera into the well as the reader scrolls, one rendered frame at a time. */
export function useDive({ section, canvas, frames, isOn }: Dive) {
  useEffect(() => {
    const pinned = section.current;
    const target = canvas.current;
    const context = target?.getContext("2d");
    if (!isOn || !pinned || !target || !context) return;

    const pictures: HTMLImageElement[] = [];
    const isLoaded = frames.map(() => false);
    let isGone = false;
    let request = 0;
    let before = 0;
    let dive = -1;
    let shown = -1;

    const load = async () => {
      const queue = loadingOrder(frames.length);
      const next = async (): Promise<void> => {
        const index = queue.shift();
        if (index === undefined || isGone) return;
        const picture = new Image();
        picture.src = frames[index]!;
        try {
          await picture.decode();
          pictures[index] = picture;
          isLoaded[index] = true;
          wake();
        } catch {
          // A missing frame leaves its neighbour on screen.
        }
        return next();
      };
      await Promise.all(Array.from({ length: 6 }, next));
    };

    const tick = (now: number) => {
      const box = pinned.getBoundingClientRect();
      const wanted = diveAt(scrolledThrough(box.top, box.height, window.innerHeight));
      dive = dive < 0 ? wanted : follow(dive, wanted, Math.min((now - before) / 1000, 0.1));
      before = now;
      pinned.style.setProperty("--dive", dive.toFixed(4));
      pinned.toggleAttribute("data-landed", dive > 0.86);
      pinned.toggleAttribute("data-away", dive > 0.04);

      const index = nearestLoaded(frameAt(dive, frames.length), isLoaded);
      if (index !== null && index !== shown) {
        const picture = pictures[index]!;
        if (target.width !== picture.naturalWidth) {
          target.width = picture.naturalWidth;
          target.height = picture.naturalHeight;
        }
        context.drawImage(picture, 0, 0);
        shown = index;
      }
      // At rest the still or the clip shows instead, so the two never compete.
      target.style.visibility = dive > 0 && shown >= 0 ? "visible" : "hidden";
      request = dive === wanted ? 0 : requestAnimationFrame(tick);
    };

    const wake = () => {
      if (request || isGone) return;
      before = performance.now();
      request = requestAnimationFrame(tick);
    };

    const start = () => void load();
    // The opening clip gets the network first.
    const later = window.setTimeout(start, window.scrollY > 0 ? 0 : 1200);
    window.addEventListener("scroll", wake, { passive: true });
    window.addEventListener("resize", wake);
    wake();
    return () => {
      isGone = true;
      window.clearTimeout(later);
      cancelAnimationFrame(request);
      window.removeEventListener("scroll", wake);
      window.removeEventListener("resize", wake);
      target.style.visibility = "hidden";
    };
  }, [section, canvas, frames, isOn]);
}
