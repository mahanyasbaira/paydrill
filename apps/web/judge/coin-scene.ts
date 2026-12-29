import {
  ACESFilmicToneMapping,
  CanvasTexture,
  CircleGeometry,
  Color,
  DirectionalLight,
  Group,
  LatheGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  ShadowMaterial,
  SRGBColorSpace,
  Vector2,
  WebGLRenderer,
} from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { groupDigits } from "../src/lib/amount.ts";
import { COIN, coinAt, creditedAt, duration, LEDGER, RECORDED_AT, SHOP, type Stage } from "./coin-motion.ts";

export interface Take {
  shop: string;
  paid: number;
  credited: number;
  landed: boolean;
}

export interface CoinScene {
  play(take: Take, isStill: boolean): void;
  dispose(): void;
}

const WIDE: Stage = { ledgerX: -5.4, shopX: 5.4 };
const NARROW: Stage = { ledgerX: -3.7, shopX: 3.7 };
const INK = "#1d1d1f";
const PAPER = "#ffffff";
const GOOD = "#5fe07f";
const BAD = "#ff7a72";
const FONT = '-apple-system, BlinkMacSystemFont, "Inter Variable", system-ui, sans-serif';

/** The part of the canvas that is free of text, in pixels from its top. */
export interface Clearing {
  top: number;
  bottom: number;
}

/** Draws only while the coin is moving, so a finished scene costs nothing. */
export function createCoinScene(canvas: HTMLCanvasElement, findClearing: () => Clearing): CoinScene {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.toneMapping = ACESFilmicToneMapping;

  const scene = new Scene();
  const environment = new PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.03);
  scene.environment = environment.texture;
  const sun = new DirectionalLight(PAPER, 2.4);
  sun.position.set(-5, 13, 9);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.radius = 5;
  Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 10, bottom: -6 });
  scene.add(sun);

  const floor = new Mesh(new PlaneGeometry(80, 40), new ShadowMaterial({ color: new Color("#5a3a00"), opacity: 0.34 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const ledger = block(LEDGER, PAPER);
  const ledgerSign = sign(LEDGER.width - 0.5, LEDGER.height - 0.36);
  ledgerSign.mesh.position.z = LEDGER.depth / 2 + 0.01;
  ledger.add(ledgerSign.mesh);

  const shop = block(SHOP, INK);
  const shopSign = sign(SHOP.width - 0.6, LEDGER.height - 0.36);
  shopSign.mesh.position.set(0, 0, SHOP.depth / 2 + 0.01);
  shop.add(shopSign.mesh);
  // The slot the coin rolls into. The naive shop's is too small for this one.
  const slot = new Mesh(new RoundedBoxGeometry(0.06, 1, 0.42, 4, 0.03), new MeshBasicMaterial({ color: "#000000" }));
  slot.position.x = -SHOP.width / 2;
  const frame = new Mesh(new RoundedBoxGeometry(0.05, 1, 0.74, 4, 0.02), new MeshStandardMaterial({ color: "#c9cace", metalness: 1, roughness: 0.3 }));
  frame.position.x = -SHOP.width / 2 + 0.005;
  shop.add(frame, slot);

  const coin = new Group();
  coin.add(createCoin());
  scene.add(ledger, shop, coin);

  const camera = new PerspectiveCamera(24, 1, 1, 100);
  let stage: Stage = WIDE;
  let take: Take | null = null;
  let now = 0;
  let frameId = 0;

  function resize() {
    const { clientWidth, clientHeight } = canvas;
    if (!clientWidth || !clientHeight) return;
    const isNarrow = clientWidth < 720;
    stage = isNarrow ? NARROW : WIDE;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(clientWidth, clientHeight, false);
    camera.aspect = clientWidth / clientHeight;
    const { top, bottom } = findClearing();
    // As big as fits both across the page and between the text and the controls.
    const pixelsPerUnit = Math.min(clientWidth / (isNarrow ? 12.4 : 17.5), (bottom - top) / 5.4);
    const distance = clientHeight / pixelsPerUnit / 2 / Math.tan((camera.fov * Math.PI) / 360);
    const middle = (bottom - clientHeight / 2) / pixelsPerUnit - 1.15;
    camera.position.set(-distance * 0.05, middle + distance * 0.33, distance * 0.95);
    camera.lookAt(0, middle, 0);
    camera.updateProjectionMatrix();
    draw();
  }

  function draw() {
    if (!take) return;
    const { landed, paid, credited, shop: name } = take;
    const pose = coinAt(now, landed, stage);
    coin.position.set(pose.x, pose.y, pose.z);
    // It tips towards the viewer, so the face stays readable on the ground.
    coin.rotation.set(-pose.tip, 0, pose.roll, "XYZ");
    coin.visible = !pose.isInside;
    ledger.position.set(stage.ledgerX, LEDGER.height / 2, 0);
    shop.position.set(stage.shopX, SHOP.height / 2, 0);

    const slotHeight = landed ? 2.3 : 1.25;
    for (const part of [slot, frame]) {
      part.scale.y = slotHeight + (part === frame ? 0.32 : 0);
      part.position.y = slotHeight / 2 + 0.02 - SHOP.height / 2;
    }

    const isRecorded = now >= RECORDED_AT;
    ledgerSign.write("Stellar recorded", isRecorded ? groupDigits(BigInt(paid)) : "", INK, INK);
    const isOver = now >= duration(landed);
    shopSign.write(`${name} credited`, groupDigits(BigInt(creditedAt(now, landed, credited))), PAPER, isOver ? (landed ? GOOD : BAD) : PAPER);
    renderer.render(scene, camera);
  }

  function play(next: Take, isStill: boolean) {
    cancelAnimationFrame(frameId);
    take = next;
    resize();
    const end = duration(next.landed);
    if (isStill) {
      now = end;
      return draw();
    }
    let began: number | null = null;
    const step = (time: number) => {
      began ??= time;
      now = Math.min(end, (time - began) / 1000);
      draw();
      if (now < end) frameId = requestAnimationFrame(step);
    };
    frameId = requestAnimationFrame(step);
  }

  const watcher = new ResizeObserver(resize);
  watcher.observe(canvas);
  resize();

  return {
    play,
    dispose() {
      cancelAnimationFrame(frameId);
      watcher.disconnect();
      environment.dispose();
      renderer.dispose();
    },
  };
}

function block({ width, height, depth }: typeof LEDGER, color: string): Mesh {
  const mesh = new Mesh(new RoundedBoxGeometry(width, height, depth, 6, 0.22), new MeshStandardMaterial({ color, roughness: 0.36, metalness: 0, envMapIntensity: color === INK ? 0.45 : 1 }));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** Text on the front of a block, drawn sharply on a canvas of its own. */
function sign(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * 220);
  canvas.height = Math.round(height * 220);
  const pen = canvas.getContext("2d")!;
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  const mesh = new Mesh(new PlaneGeometry(width, height), new MeshBasicMaterial({ map: texture, transparent: true, toneMapped: false }));
  let last = "";
  const write = (text: string, weight: number, size: number, baseline: number) => {
    pen.font = `${weight} ${size}px ${FONT}`;
    const fitted = Math.min(size, (size * (canvas.width - 40)) / pen.measureText(text).width);
    pen.font = `${weight} ${fitted}px ${FONT}`;
    pen.fillText(text, 20, baseline);
  };
  return {
    mesh,
    write(label: string, amount: string, color: string, amountColor: string) {
      const key = [label, amount, amountColor].join();
      if (key === last) return;
      last = key;
      pen.clearRect(0, 0, canvas.width, canvas.height);
      pen.textBaseline = "alphabetic";
      pen.fillStyle = color;
      write(label, 500, 84, 110);
      pen.fillStyle = amountColor;
      write(amount, 700, 168, 280);
      texture.needsUpdate = true;
    },
  };
}

function createCoin(): Group {
  const { radius, thickness } = COIN;
  const half = thickness / 2;
  // Half the profile of a coin with a raised rim, turned around its axis.
  const profile = [
    [0, half - 0.035],
    [radius * 0.84, half - 0.035],
    [radius * 0.87, half],
    [radius * 0.965, half],
    [radius, half - 0.035],
    [radius, -half + 0.035],
    [radius * 0.965, -half],
    [radius * 0.87, -half],
    [radius * 0.84, -half + 0.035],
    [0, -half + 0.035],
  ].map(([x, y]) => new Vector2(x, y));
  const silver = new MeshStandardMaterial({ color: "#e4e6ea", metalness: 1, roughness: 0.2 });
  const body = new Mesh(new LatheGeometry(profile, 128), silver);
  body.rotation.x = Math.PI / 2;
  body.castShadow = true;

  const faceMaterial = new MeshStandardMaterial({ map: faceTexture(), metalness: 0.85, roughness: 0.34 });
  const group = new Group();
  group.add(body);
  for (const side of [1, -1]) {
    const face = new Mesh(new CircleGeometry(radius * 0.84, 96), faceMaterial);
    if (side < 0) face.rotation.y = Math.PI;
    face.position.z = side * (half - 0.03);
    group.add(face);
  }
  return group;
}

/** The code of the test asset, struck into the coin: a dark cut with a light lower edge. */
function faceTexture(): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1024;
  const pen = canvas.getContext("2d")!;
  pen.fillStyle = "#dfe2e7";
  pen.fillRect(0, 0, 1024, 1024);
  pen.textAlign = "center";
  pen.textBaseline = "middle";
  pen.font = `800 300px ${FONT}`;
  pen.lineWidth = 14;
  for (const [color, offset] of [
    ["#ffffff", 7],
    ["#5b6068", 0],
  ] as const) {
    pen.fillStyle = pen.strokeStyle = color;
    pen.fillText("DRILL", 512, 526 + offset, 760);
    pen.beginPath();
    pen.arc(512, 512 + offset, 436, 0, Math.PI * 2);
    pen.stroke();
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}
