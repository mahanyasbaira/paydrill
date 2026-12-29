import { framesToHold, loadingOrder, nearestLoaded } from "./film.ts";

/** Decoded pictures are large, so only this much is held at once. An iPad closes a page that keeps all of them. */
const ROOM_BYTES = 256 * 1024 * 1024;
const DOWNLOADS = 6;
const DECODES = 3;

/** The compressed files, kept so that changing back to a shop needs no network. */
const files = new Map<string, Promise<Blob | null>>();

function download(url: string): Promise<Blob | null> {
  const known = files.get(url);
  if (known) return known;
  const file = fetch(url).then(
    (response) => (response.ok ? response.blob() : null),
    () => null,
  );
  files.set(url, file);
  // A failed one can be tried again next time.
  void file.then((blob) => blob ?? files.delete(url));
  return file;
}

export interface DiveFrames {
  /** Says which frame the reader is on, so it and its neighbours are ready. */
  lookAt: (index: number) => void;
  nearest: (index: number) => { index: number; picture: ImageBitmap } | null;
  /** Loads everything. Asleep, it keeps only the frame it's looking at. */
  setAwake: (isAwake: boolean) => void;
  close: () => void;
}

/** Downloads the dive, and decodes off the main thread the part of it the reader is near. */
export function openDiveFrames(urls: string[], size: { width: number; height: number }, onReady: () => void): DiveFrames {
  const room = Math.floor(ROOM_BYTES / (size.width * size.height * 4));
  const blobs: (Blob | null)[] = urls.map(() => null);
  const pictures: (ImageBitmap | null)[] = urls.map(() => null);
  const decoding = new Set<number>();
  let queue = loadingOrder(urls.length);
  let lanes = 0;
  let centre = 0;
  let isAwake = false;
  let isClosed = false;

  const toHold = () => framesToHold(centre, urls.length, isAwake ? room : 1);

  const fetchOne = async (index: number) => {
    if (blobs[index]) return;
    blobs[index] = await download(urls[index]!);
    decodeNext();
  };

  const runLane = async () => {
    lanes++;
    while (isAwake && !isClosed && queue.length > 0) await fetchOne(queue.shift()!);
    lanes--;
  };

  const decode = async (index: number, blob: Blob) => {
    decoding.add(index);
    try {
      const picture = await createImageBitmap(blob, { resizeWidth: size.width, resizeHeight: size.height, resizeQuality: "high" });
      if (isClosed || !toHold().includes(index)) picture.close();
      else {
        pictures[index] = picture;
        onReady();
      }
    } catch {
      // A broken frame leaves its neighbour on screen.
      blobs[index] = null;
    }
    decoding.delete(index);
    decodeNext();
  };

  const decodeNext = () => {
    if (isClosed) return;
    for (const index of toHold()) {
      if (decoding.size >= DECODES) return;
      const blob = blobs[index];
      if (blob && !pictures[index] && !decoding.has(index)) void decode(index, blob);
    }
  };

  const letGo = (isWanted: (index: number) => boolean) => {
    pictures.forEach((picture, index) => {
      if (!picture || isWanted(index)) return;
      picture.close();
      pictures[index] = null;
    });
  };

  const settle = () => {
    const wanted = new Set(toHold());
    letGo((index) => wanted.has(index));
    void fetchOne(centre);
    decodeNext();
  };

  return {
    lookAt(index) {
      if (index === centre) return;
      centre = index;
      settle();
    },
    nearest(index) {
      const found = nearestLoaded(index, pictures.map(Boolean));
      return found === null ? null : { index: found, picture: pictures[found]! };
    },
    setAwake(next) {
      if (isClosed) return;
      isAwake = next;
      settle();
      if (isAwake) for (let lane = lanes; lane < DOWNLOADS; lane++) void runLane();
    },
    close() {
      isClosed = true;
      queue = [];
      letGo(() => false);
    },
  };
}
