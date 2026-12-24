import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { KIND_COLOR, type SkyObject } from "./skyMap";

/** One scene unit is 0.1 parsec for catalogued stars. */
const STAR_SCALE = 0.1;
const DIRECTION_SHELL_RADIUS = 280;
const DEFAULT_CAMERA = new THREE.Vector3(-136.2, -77, 162.3);
const DEFAULT_TARGET = new THREE.Vector3(0, 0, 0);
const UP = new THREE.Vector3(0, 1, 0);

export type GalaxySceneOptions = {
  onPick: (object: SkyObject) => void;
};

type Pickable = {
  object: SkyObject;
  position: THREE.Vector3;
  priority: number;
};

type FocusAnimation = {
  fromTarget: THREE.Vector3;
  toTarget: THREE.Vector3;
  fromPosition: THREE.Vector3;
  toPosition: THREE.Vector3;
  startedAt: number;
  duration: number;
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Equatorial J2000 direction in a y-up Three.js coordinate system. */
function direction(ra: number, dec: number): THREE.Vector3 {
  const raRad = THREE.MathUtils.degToRad(ra);
  const decRad = THREE.MathUtils.degToRad(dec);
  const cosDec = Math.cos(decRad);
  return new THREE.Vector3(
    cosDec * Math.cos(raRad),
    Math.sin(decRad),
    -cosDec * Math.sin(raRad),
  );
}

function starPosition(object: SkyObject): THREE.Vector3 {
  const distancePc = Math.max(0, object.distancePc ?? 0);
  return direction(object.ra, object.dec).multiplyScalar(distancePc * STAR_SCALE);
}

function structurePosition(object: SkyObject): THREE.Vector3 {
  // Keep the catalog distance as metadata, but compress deep-sky radial
  // distances for a usable single-scene visualization. Unknown distances stay
  // on the direction shell rather than receiving an invented position.
  if (object.distancePc === null) {
    return direction(object.ra, object.dec).multiplyScalar(DIRECTION_SHELL_RADIUS);
  }
  const compressedRadius = 35 * Math.log10(1 + Math.max(0, object.distancePc) / 100);
  return direction(object.ra, object.dec).multiplyScalar(compressedRadius);
}

function objectPosition(object: SkyObject): THREE.Vector3 {
  return object.kind === "star" ? starPosition(object) : structurePosition(object);
}

function structureScale(object: SkyObject): { x: number; y: number } {
  const base = structureSize(object);
  if (object.kind !== "galaxy") return { x: base, y: base };
  const major = object.angularSizeArcmin ?? 0;
  const minor = object.minorAxisArcmin ?? major;
  const ratio = major > 0 && minor > 0 ? clamp(minor / major, 0.25, 1) : 0.72;
  return { x: base * 1.35, y: base * ratio };
}

function starColor(object: SkyObject): THREE.Color {
  if (object.id === "HYG-Sol") return new THREE.Color("#ffe6a3");
  const ci = object.colorIndex ?? 0.6;
  if (ci < 0.05) return new THREE.Color("#b9d5ff");
  if (ci < 0.35) return new THREE.Color("#e4efff");
  if (ci < 0.8) return new THREE.Color("#fff4d6");
  if (ci < 1.25) return new THREE.Color("#ffd09a");
  return new THREE.Color("#ff9b78");
}

function starSize(object: SkyObject): number {
  if (object.id === "HYG-Sol") return 10;
  const magnitude = object.magnitude ?? 8;
  return clamp(4.8 - magnitude * 0.32, 1.1, 5.8);
}

function structureSize(object: SkyObject): number {
  const magnitude = object.magnitude ?? 9;
  const angularSize = Math.min(7, (object.angularSizeArcmin ?? 0) / 60);
  return clamp((2.3 + Math.max(0, 8 - magnitude) * 0.35 + angularSize) * 2.5, 6, 28);
}

function makeGlowTexture(kind: "star" | "galaxy" | "nebula" | "cluster"): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas 2D is unavailable");
  const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, "rgba(255,255,255,1)");
  gradient.addColorStop(0.12, "rgba(255,255,255,0.95)");
  gradient.addColorStop(0.35, "rgba(255,255,255,0.38)");
  gradient.addColorStop(1, "rgba(255,255,255,0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 128, 128);
  if (kind === "galaxy") {
    // A marker, not a photograph or a claimed galaxy morphology.
    context.globalCompositeOperation = "lighter";
    context.strokeStyle = "rgba(255,255,255,0.28)";
    context.lineWidth = 3;
    context.beginPath();
    context.ellipse(64, 64, 43, 18, -0.35, 0, Math.PI * 2);
    context.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function makeRingTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas 2D is unavailable");
  context.strokeStyle = "rgba(255,255,255,0.95)";
  context.lineWidth = 5;
  context.beginPath();
  context.arc(64, 64, 48, 0, Math.PI * 2);
  context.stroke();
  context.strokeStyle = "rgba(255,255,255,0.25)";
  context.lineWidth = 2;
  context.beginPath();
  context.arc(64, 64, 57, 0, Math.PI * 2);
  context.stroke();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function makeTextTexture(text: string, color = "#dceaff"): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 768;
  canvas.height = 128;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas 2D is unavailable");
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.font = "500 72px sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.shadowColor = "rgba(0,0,0,0.95)";
  context.shadowBlur = 10;
  context.fillStyle = color;
  context.fillText(text, canvas.width / 2, canvas.height / 2, canvas.width - 20);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function makeGalacticBasis(): { x: THREE.Vector3; y: THREE.Vector3; z: THREE.Vector3 } {
  // IAU J2000 galactic north pole and galactic centre direction. These are
  // directions, not a claim that the catalogue contains Milky Way star positions.
  const z = direction(192.85948, 27.12825).normalize();
  const centre = direction(266.4051, -28.936175);
  const x = centre.addScaledVector(z, -centre.dot(z)).normalize();
  const y = new THREE.Vector3().crossVectors(z, x).normalize();
  return { x, y, z };
}

export class GalaxyScene {
  private readonly container: HTMLElement;
  private readonly onPick: (object: SkyObject) => void;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly starGroup = new THREE.Group();
  private readonly structureGroup = new THREE.Group();
  private readonly gridGroup = new THREE.Group();
  private readonly labelGroup = new THREE.Group();
  private readonly textures = new Set<THREE.Texture>();
  private readonly materials = new Set<THREE.Material>();
  private readonly geometries = new Set<THREE.BufferGeometry>();
  private readonly pickables: Pickable[] = [];
  private readonly resizeObserver: ResizeObserver;
  private readonly pointerDown = { id: -1, x: 0, y: 0 };
  private readonly basis = makeGalacticBasis();
  private catalog: SkyObject[] = [];
  private selected: SkyObject | null = null;
  private selectionRing: THREE.Sprite | null = null;
  private animationFrame = 0;
  private focusAnimation: FocusAnimation | null = null;
  private spin = false;
  private directionsVisible = true;
  private disposed = false;
  private viewportHeight = 1;

  constructor(container: HTMLElement, options: GalaxySceneOptions) {
    this.container = container;
    this.onPick = options.onPick;
    this.scene.background = new THREE.Color("#02040c");
    this.camera = new THREE.PerspectiveCamera(48, 1, 0.05, 3000);
    this.camera.position.copy(DEFAULT_CAMERA);
    this.camera.up.copy(UP);
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.domElement.style.display = "block";
    this.renderer.domElement.style.width = "100%";
    this.renderer.domElement.style.height = "100%";
    this.renderer.domElement.style.touchAction = "none";
    this.renderer.domElement.tabIndex = 0;
    this.renderer.domElement.setAttribute("aria-label", "3B Samanyolu WebGL haritası; sürükleyerek döndürün, tekerlekle yakınlaştırın");
    this.renderer.domElement.dataset.testid = "galaxy-webgl";
    container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.copy(DEFAULT_TARGET);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.075;
    this.controls.rotateSpeed = 0.55;
    this.controls.zoomSpeed = 0.8;
    this.controls.panSpeed = 0.65;
    this.controls.minDistance = 2;
    this.controls.maxDistance = 700;
    this.controls.update();

    this.scene.add(this.starGroup, this.structureGroup, this.gridGroup, this.labelGroup);
    this.buildGrid();
    this.buildSunMarker();
    this.buildSelectionRing();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();
    this.renderer.domElement.addEventListener("pointerdown", this.handlePointerDown);
    this.renderer.domElement.addEventListener("pointerup", this.handlePointerUp);
    this.renderer.domElement.addEventListener("pointercancel", this.handlePointerCancel);
    this.renderer.domElement.addEventListener("keydown", this.handleKeyDown);
    this.animate();
  }

  setObjects(objects: SkyObject[]): void {
    this.catalog = objects;
    this.clearGroup(this.starGroup);
    this.clearGroup(this.structureGroup);
    this.clearGroup(this.labelGroup);
    this.pickables.length = 0;
    this.buildStars(objects.filter((object) => object.kind === "star"));
    this.buildStructures(objects.filter((object) => object.kind !== "star"));
    this.buildLabels(objects);
    this.structureGroup.visible = this.directionsVisible;
    this.updateSelectionRing();
  }

  setSelected(object: SkyObject | null): void {
    this.selected = object;
    this.updateSelectionRing();
    this.buildLabels(this.catalog);
    if (object) this.focusObject(object);
  }

  setDirectionsVisible(visible: boolean): void {
    this.directionsVisible = visible;
    this.structureGroup.visible = visible;
    // Star labels remain useful when deep-sky markers are hidden.
    this.labelGroup.children.forEach((label) => {
      label.visible = visible || label.userData.objectKind === "star";
    });
    this.updateSelectionRing();
  }

  setGridVisible(visible: boolean): void {
    this.gridGroup.visible = visible;
  }

  setSpin(spin: boolean): void {
    this.spin = spin;
  }

  zoom(factor: number): void {
    const offset = this.camera.position.clone().sub(this.controls.target);
    const distance = clamp(offset.length() * factor, this.controls.minDistance, this.controls.maxDistance);
    offset.setLength(distance);
    this.camera.position.copy(this.controls.target).add(offset);
    this.focusAnimation = null;
    this.controls.update();
  }

  reset(): void {
    this.focusAnimation = null;
    this.controls.target.copy(DEFAULT_TARGET);
    this.camera.position.copy(DEFAULT_CAMERA);
    this.controls.update();
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.animationFrame);
    this.resizeObserver.disconnect();
    const canvas = this.renderer.domElement;
    canvas.removeEventListener("pointerdown", this.handlePointerDown);
    canvas.removeEventListener("pointerup", this.handlePointerUp);
    canvas.removeEventListener("pointercancel", this.handlePointerCancel);
    canvas.removeEventListener("keydown", this.handleKeyDown);
    this.controls.dispose();
    this.clearGroup(this.starGroup);
    this.clearGroup(this.structureGroup);
    this.clearGroup(this.gridGroup);
    this.clearGroup(this.labelGroup);
    if (this.selectionRing) this.scene.remove(this.selectionRing);
    this.textures.forEach((texture) => texture.dispose());
    this.materials.forEach((material) => material.dispose());
    this.geometries.forEach((geometry) => geometry.dispose());
    this.renderer.dispose();
    if (canvas.parentNode === this.container) this.container.removeChild(canvas);
  }

  private resize(): void {
    if (this.disposed) return;
    const bounds = this.container.getBoundingClientRect();
    const width = Math.max(1, Math.round(bounds.width));
    const height = Math.max(1, Math.round(bounds.height));
    this.camera.aspect = width / height;
    this.viewportHeight = height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  private buildStars(objects: SkyObject[]): void {
    const positioned = objects.filter((object) => object.distancePc !== null);
    if (!positioned.length) return;
    const positions = new Float32Array(positioned.length * 3);
    const colors = new Float32Array(positioned.length * 3);
    const sizes = new Float32Array(positioned.length);
    positioned.forEach((object, index) => {
      const position = starPosition(object);
      positions[index * 3] = position.x;
      positions[index * 3 + 1] = position.y;
      positions[index * 3 + 2] = position.z;
      const color = starColor(object);
      colors[index * 3] = color.r;
      colors[index * 3 + 1] = color.g;
      colors[index * 3 + 2] = color.b;
      sizes[index] = starSize(object);
      this.pickables.push({ object, position: position.clone(), priority: 0 });
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("aColor", new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
    const material = new THREE.ShaderMaterial({
      uniforms: { uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) } },
      vertexShader: `
        attribute float aSize;
        attribute vec3 aColor;
        varying vec3 vColor;
        uniform float uPixelRatio;
        void main() {
          vColor = aColor;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = clamp(aSize * uPixelRatio * (150.0 / max(1.0, -mvPosition.z)), 1.0, 9.0);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        void main() {
          float d = distance(gl_PointCoord, vec2(0.5));
          float alpha = smoothstep(0.5, 0.04, d);
          gl_FragColor = vec4(vColor, alpha * 0.72);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });
    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    this.geometries.add(geometry);
    this.materials.add(material);
    this.starGroup.add(points);
  }

  private buildStructures(objects: SkyObject[]): void {
    const textures = new Map<string, THREE.CanvasTexture>();
    const materials = new Map<string, THREE.SpriteMaterial>();
    objects.forEach((object) => {
      const kind = object.kind === "galaxy" ? "galaxy" : object.kind === "cluster" ? "cluster" : "nebula";
      if (!textures.has(kind)) {
        const texture = makeGlowTexture(kind);
        textures.set(kind, texture);
        this.textures.add(texture);
      }
      if (!materials.has(kind)) {
        const material = new THREE.SpriteMaterial({
          map: textures.get(kind),
          color: KIND_COLOR[object.kind],
          transparent: true,
          opacity: 0.92,
          depthWrite: false,
          blending: THREE.NormalBlending,
        });
        materials.set(kind, material);
        this.materials.add(material);
      }
      const sprite = new THREE.Sprite(materials.get(kind)!);
      const position = structurePosition(object);
      sprite.position.copy(position);
      const size = structureScale(object);
      sprite.scale.set(size.x, size.y, 1);
      sprite.userData.objectId = object.id;
      sprite.userData.baseSizeX = size.x;
      sprite.userData.baseSizeY = size.y;
      sprite.renderOrder = 5;
      this.structureGroup.add(sprite);
      this.pickables.push({ object, position: position.clone(), priority: 1 });
    });
  }

  private buildGrid(): void {
    const material = new THREE.LineBasicMaterial({ color: "#34506f", transparent: true, opacity: 0.28 });
    this.materials.add(material);
    const radii = [25, 50, 75, 100];
    radii.forEach((radius) => {
      const points: THREE.Vector3[] = [];
      for (let index = 0; index <= 128; index++) {
        const angle = (index / 128) * Math.PI * 2;
        points.push(this.basis.x.clone().multiplyScalar(Math.cos(angle) * radius)
          .addScaledVector(this.basis.y, Math.sin(angle) * radius));
      }
      const geometry = new THREE.BufferGeometry().setFromPoints(points);
      this.geometries.add(geometry);
      const line = new THREE.Line(geometry, material);
      this.gridGroup.add(line);
    });
    const linePoints: THREE.Vector3[] = [];
    for (let index = 0; index < 12; index++) {
      const angle = (index / 12) * Math.PI * 2;
      const end = this.basis.x.clone().multiplyScalar(Math.cos(angle) * 100)
        .addScaledVector(this.basis.y, Math.sin(angle) * 100);
      linePoints.push(new THREE.Vector3(0, 0, 0), end);
    }
    const geometry = new THREE.BufferGeometry().setFromPoints(linePoints);
    this.geometries.add(geometry);
    this.gridGroup.add(new THREE.LineSegments(geometry, material));

    const centrePosition = this.basis.x.clone().multiplyScalar(DIRECTION_SHELL_RADIUS);
    const centreTexture = makeTextTexture("Merkez yönü", "#ffc27d");
    this.textures.add(centreTexture);
    const centreMaterial = new THREE.SpriteMaterial({ map: centreTexture, transparent: true, depthTest: false, depthWrite: false, toneMapped: false });
    this.materials.add(centreMaterial);
    const centreLabel = new THREE.Sprite(centreMaterial);
    centreLabel.position.copy(centrePosition);
    centreLabel.userData.textAnchor = centrePosition.clone();
    centreLabel.userData.screenOffset = { x: 0, y: -42 };
    centreLabel.scale.set(32, 5.3, 1);
    centreLabel.userData.textLabel = true;
    centreLabel.renderOrder = 30;
    this.gridGroup.add(centreLabel);
  }

  private buildSunMarker(): void {
    const texture = makeGlowTexture("star");
    this.textures.add(texture);
    const material = new THREE.SpriteMaterial({
      map: texture,
      color: "#ffe2a0",
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.materials.add(material);
    const sun = new THREE.Sprite(material);
    sun.scale.set(7, 7, 1);
    this.gridGroup.add(sun);
    const labelTexture = makeTextTexture("Güneş", "#ffe2a0");
    this.textures.add(labelTexture);
    const labelMaterial = new THREE.SpriteMaterial({ map: labelTexture, transparent: true, depthTest: false, depthWrite: false, toneMapped: false });
    this.materials.add(labelMaterial);
    const label = new THREE.Sprite(labelMaterial);
    const sunAnchor = new THREE.Vector3(0, 0, 0);
    label.position.copy(sunAnchor);
    label.userData.textAnchor = sunAnchor;
    label.userData.screenOffset = { x: 0, y: 34 };
    label.renderOrder = 30;
    label.scale.set(27, 4.5, 1);
    label.userData.textLabel = true;
    this.gridGroup.add(label);
  }

  private buildSelectionRing(): void {
    const texture = makeRingTexture();
    this.textures.add(texture);
    const material = new THREE.SpriteMaterial({
      map: texture,
      color: "#ff9a3c",
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    this.materials.add(material);
    const ring = new THREE.Sprite(material);
    ring.visible = false;
    ring.renderOrder = 10;
    this.scene.add(ring);
    this.selectionRing = ring;
  }

  private buildLabels(objects: SkyObject[]): void {
    this.clearGroup(this.labelGroup);
    const featured = new Set([
      "OpenNGC-NGC0224", "OpenNGC-NGC1976", "OpenNGC-Mel022", "OpenNGC-NGC0598",
      "OpenNGC-NGC5194", "OpenNGC-NGC4594",
    ]);
    const selectedStructure = this.selected && this.selected.kind !== "star";
    objects.filter((object) => selectedStructure
      ? object.id === this.selected?.id
      : featured.has(object.id) || object.id === this.selected?.id).forEach((object) => {
      const texture = makeTextTexture(object.name, object.kind === "star" ? "#fff0c2" : "#dceaff");
      this.textures.add(texture);
      const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false, toneMapped: false });
      this.materials.add(material);
      const label = new THREE.Sprite(material);
      const position = objectPosition(object);
      label.position.copy(position).add(new THREE.Vector3(0, object.kind === "star" ? 4 : 7, 0));
      label.scale.set(object.kind === "star" ? 24 : 34, object.kind === "star" ? 4 : 5.7, 1);
      label.userData.textLabel = true;
      label.userData.objectKind = object.kind;
      label.visible = this.directionsVisible || object.kind === "star";
      label.renderOrder = 20;
      this.labelGroup.add(label);
    });
  }

  private updateSelectionRing(): void {
    if (!this.selectionRing) return;
    if (!this.selected || (!this.directionsVisible && this.selected.kind !== "star")) {
      this.selectionRing.visible = false;
      return;
    }
    const position = objectPosition(this.selected);
    this.selectionRing.position.copy(position);
    const size = this.selected.kind === "star" ? 5 : structureSize(this.selected) * 1.25;
    this.selectionRing.userData.baseSize = size;
    this.selectionRing.scale.set(size, size, 1);
    this.selectionRing.visible = true;
  }

  private focusObject(object: SkyObject): void {
    const target = objectPosition(object);
    const isStar = object.kind === "star";
    const offset = isStar ? new THREE.Vector3(7, 5, 10) : target.clone().normalize().multiplyScalar(-32);
    this.focusAnimation = {
      fromTarget: this.controls.target.clone(),
      toTarget: target,
      fromPosition: this.camera.position.clone(),
      toPosition: target.clone().add(offset),
      startedAt: performance.now(),
      duration: 520,
    };
  }

  private clearGroup(group: THREE.Group): void {
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    const textures = new Set<THREE.Texture>();
    group.traverse((child) => {
      if (child instanceof THREE.Points || child instanceof THREE.Line || child instanceof THREE.Mesh) {
        geometries.add(child.geometry);
      }
      const material = (child as THREE.Sprite).material;
      if (material) {
        const list = Array.isArray(material) ? material : [material];
        list.forEach((entry) => {
          materials.add(entry);
          if (entry instanceof THREE.SpriteMaterial && entry.map) textures.add(entry.map);
          if (entry instanceof THREE.MeshBasicMaterial && entry.map) textures.add(entry.map);
          if (entry instanceof THREE.LineBasicMaterial && entry.map) textures.add(entry.map);
        });
      }
    });
    group.clear();
    geometries.forEach((geometry) => {
      this.geometries.delete(geometry);
      geometry.dispose();
    });
    materials.forEach((material) => {
      this.materials.delete(material);
      material.dispose();
    });
    textures.forEach((texture) => {
      this.textures.delete(texture);
      texture.dispose();
    });
  }

  private handlePointerDown = (event: PointerEvent): void => {
    if (event.button !== 0) return;
    this.pointerDown.id = event.pointerId;
    this.pointerDown.x = event.clientX;
    this.pointerDown.y = event.clientY;
  };

  private handlePointerUp = (event: PointerEvent): void => {
    if (this.pointerDown.id !== event.pointerId) return;
    const distance = Math.hypot(event.clientX - this.pointerDown.x, event.clientY - this.pointerDown.y);
    this.pointerDown.id = -1;
    if (distance > 5) return;
    const object = this.pick(event.clientX, event.clientY);
    if (object) this.onPick(object);
  };

  private handlePointerCancel = (): void => {
    this.pointerDown.id = -1;
  };

  private handleKeyDown = (event: KeyboardEvent): void => {
    if (event.key === "+" || event.key === "=") {
      event.preventDefault();
      this.zoom(0.82);
    } else if (event.key === "-") {
      event.preventDefault();
      this.zoom(1.22);
    } else if (event.key.toLowerCase() === "r") {
      event.preventDefault();
      this.reset();
    } else if (event.key.startsWith("Arrow")) {
      event.preventDefault();
      const offset = this.camera.position.clone().sub(this.controls.target);
      const angle = event.key === "ArrowLeft" ? 0.08 : event.key === "ArrowRight" ? -0.08 : 0;
      if (angle) offset.applyAxisAngle(UP, angle);
      if (event.key === "ArrowUp" || event.key === "ArrowDown") {
        const right = new THREE.Vector3().crossVectors(offset, UP).normalize();
        offset.applyAxisAngle(right, event.key === "ArrowUp" ? 0.08 : -0.08);
      }
      this.camera.position.copy(this.controls.target).add(offset);
      this.controls.update();
    }
  };

  private pick(clientX: number, clientY: number): SkyObject | null {
    const bounds = this.renderer.domElement.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return null;
    const cameraDirection = this.camera.getWorldDirection(new THREE.Vector3());
    let best: { object: SkyObject; distance: number; priority: number } | null = null;
    for (const { object, position, priority } of this.pickables) {
      if (object.kind !== "star" && !this.directionsVisible) continue;
      const toObject = position.clone().sub(this.camera.position);
      if (toObject.dot(cameraDirection) <= 0) continue;
      const projected = position.clone().project(this.camera);
      if (projected.z < -1 || projected.z > 1) continue;
      const x = bounds.left + (projected.x + 1) * bounds.width / 2;
      const y = bounds.top + (1 - projected.y) * bounds.height / 2;
      const distance = Math.hypot(clientX - x, clientY - y);
      if (distance > 24) continue;
      if (!best || distance < best.distance - 3 || (Math.abs(distance - best.distance) <= 3 && priority > best.priority)) {
        best = { object, distance, priority };
      }
    }
    return best ? best.object : null;
  }

  private updateSpriteScales(): void {
    const distanceScale = (position: THREE.Vector3) => clamp(this.camera.position.distanceTo(position) / 450, 0.12, 1.4);
    this.structureGroup.children.forEach((child) => {
      const baseX = child.userData.baseSizeX as number | undefined;
      const baseY = child.userData.baseSizeY as number | undefined;
      if (!baseX || !baseY) return;
      const scale = distanceScale(child.position);
      child.scale.set(baseX * scale, baseY * scale, 1);
    });
    if (this.selectionRing?.visible) {
      const baseSize = this.selectionRing.userData.baseSize as number | undefined;
      if (baseSize) {
        const scale = baseSize * distanceScale(this.selectionRing.position);
        this.selectionRing.scale.set(scale, scale, 1);
      }
    }
    this.camera.updateMatrixWorld();
    const cameraRight = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0);
    const cameraUp = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 1);
    const updateText = (child: THREE.Object3D) => {
      if (!child.userData.textLabel) return;
      const anchor = child.userData.textAnchor as THREE.Vector3 | undefined;
      const offset = child.userData.screenOffset as { x: number; y: number } | undefined;
      const labelPosition = anchor ?? child.position;
      const distance = this.camera.position.distanceTo(labelPosition);
      if (anchor && offset) {
        // Pixel offsets stay stable while the camera rotates. The anchor remains
        // at the actual object/direction; only the text is moved aside.
        const worldPerPixel = (2 * distance * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2))) / this.viewportHeight;
        child.position.copy(anchor)
          .addScaledVector(cameraRight, offset.x * worldPerPixel)
          .addScaledVector(cameraUp, -offset.y * worldPerPixel);
      }
      // Keep text at a roughly constant screen size at every camera distance.
      const height = clamp(distance * 0.04, 0.4, 50);
      child.scale.set(height * 6, height, 1);
    };
    this.labelGroup.children.forEach(updateText);
    this.gridGroup.children.forEach(updateText);
  }

  private animate = (): void => {
    if (this.disposed) return;
    this.animationFrame = requestAnimationFrame(this.animate);
    if (this.focusAnimation) {
      const animation = this.focusAnimation;
      const progress = clamp((performance.now() - animation.startedAt) / animation.duration, 0, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      this.controls.target.lerpVectors(animation.fromTarget, animation.toTarget, eased);
      this.camera.position.lerpVectors(animation.fromPosition, animation.toPosition, eased);
      if (progress >= 1) this.focusAnimation = null;
    }
    if (this.spin && !this.focusAnimation) {
      const offset = this.camera.position.clone().sub(this.controls.target);
      offset.applyAxisAngle(UP, 0.0025);
      this.camera.position.copy(this.controls.target).add(offset);
    }
    this.controls.update();
    this.updateSpriteScales();
    this.renderer.render(this.scene, this.camera);
  };
}
