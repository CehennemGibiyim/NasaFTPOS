import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { assetUrl } from "./paths";
import {
  SOLAR_AXIAL_TILT_DEGREES,
  SOLAR_PLANETS,
  solarObjectById,
  type SolarObject,
} from "./solarData";

const DEFAULT_CAMERA = new THREE.Vector3(0, 32, 58);
const DEFAULT_TARGET = new THREE.Vector3(0, 0, 0);
const UP = new THREE.Vector3(0, 1, 0);
const ROTATION_HOURS: Record<string, number> = {
  mercury: 1407.6,
  venus: 5832.5,
  earth: 23.9,
  mars: 24.6,
  jupiter: 9.9,
  saturn: 10.7,
  uranus: 17.2,
  neptune: 16.1,
};

export type SolarSystemSceneOptions = {
  onSelect: (id: string) => void;
  onError: (message: string) => void;
  onTime?: (elapsedDays: number) => void;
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

function orbitPosition(body: SolarObject, angle: number): THREE.Vector3 {
  const inclination = THREE.MathUtils.degToRad(body.orbitInclination);
  const radius = body.orbitRadius;
  return new THREE.Vector3(
    Math.cos(angle) * radius,
    Math.sin(angle) * radius * Math.sin(inclination),
    Math.sin(angle) * radius * Math.cos(inclination),
  );
}

function makeGlowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas 2D is unavailable");
  const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, "rgba(255,255,255,1)");
  gradient.addColorStop(0.18, "rgba(255,244,190,0.95)");
  gradient.addColorStop(0.42, "rgba(255,183,70,0.35)");
  gradient.addColorStop(1, "rgba(255,140,40,0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 128, 128);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function makeSelectionTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas 2D is unavailable");
  context.clearRect(0, 0, 128, 128);
  context.strokeStyle = "rgba(255,255,255,0.85)";
  context.lineWidth = 3;
  context.beginPath();
  context.arc(64, 64, 52, 0, Math.PI * 2);
  context.stroke();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function makeTextTexture(text: string, color: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 128;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas 2D is unavailable");
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.font = "600 72px sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.shadowColor = "rgba(0,0,0,0.95)";
  context.shadowBlur = 12;
  context.fillStyle = color;
  context.fillText(text, canvas.width / 2, canvas.height / 2, canvas.width - 20);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** A visual orrery. Orbital distances and body sizes are intentionally compressed. */
export class SolarSystemScene {
  private readonly container: HTMLElement;
  private readonly options: SolarSystemSceneOptions;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly starGroup = new THREE.Group();
  private readonly gridGroup = new THREE.Group();
  private readonly orbitGroup = new THREE.Group();
  private readonly bodyGroup = new THREE.Group();
  private readonly labelGroup = new THREE.Group();
  private readonly resizeObserver: ResizeObserver;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerDown = { id: -1, x: 0, y: 0 };
  private readonly objectGroups = new Map<string, THREE.Group>();
  private readonly spinGroups = new Map<string, THREE.Group>();
  private readonly positions = new Map<string, THREE.Vector3>();
  private readonly labels = new Map<string, THREE.Sprite>();
  private readonly pickMeshes: { id: string; mesh: THREE.Mesh }[] = [];
  private readonly textures = new Set<THREE.Texture>();
  private readonly materials = new Set<THREE.Material>();
  private readonly geometries = new Set<THREE.BufferGeometry>();
  private selectionRing: THREE.Sprite | null = null;
  private selectedId: string | null = null;
  private focusAnimation: FocusAnimation | null = null;
  private animationFrame = 0;
  private lastFrame = 0;
  private lastTimeNotification = 0;
  private elapsedDays = 0;
  private playing = false;
  private timeScale = 5;
  private disposed = false;

  constructor(container: HTMLElement, options: SolarSystemSceneOptions) {
    this.container = container;
    this.options = options;
    this.scene.background = new THREE.Color("#01030a");
    this.camera = new THREE.PerspectiveCamera(45, 1, 0.05, 400);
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
    this.renderer.domElement.dataset.testid = "solar-system-webgl";
    this.renderer.domElement.setAttribute("aria-label", "Güneş Sistemi modeli; gezegenleri seçin, sürükleyerek döndürün ve tekerlekle yakınlaştırın");
    container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.copy(DEFAULT_TARGET);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.075;
    this.controls.rotateSpeed = 0.55;
    this.controls.zoomSpeed = 0.8;
    this.controls.panSpeed = 0.65;
    this.controls.minDistance = 3;
    this.controls.maxDistance = 120;
    this.controls.update();

    this.scene.add(new THREE.AmbientLight(0x8295b8, 0.7));
    const sunlight = new THREE.PointLight(0xffe5b0, 4.2, 0, 0);
    sunlight.position.set(0, 0, 0);
    this.scene.add(sunlight);
    const fill = new THREE.DirectionalLight(0x7199d8, 0.4);
    fill.position.set(10, 20, 15);
    this.scene.add(fill);

    this.scene.add(this.starGroup, this.gridGroup, this.orbitGroup, this.bodyGroup, this.labelGroup);
    this.buildStarfield();
    this.buildGrid();
    this.buildBodies();
    this.buildSelectionRing();
    this.updateBodyPositions();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();
    this.renderer.domElement.addEventListener("pointerdown", this.handlePointerDown);
    this.renderer.domElement.addEventListener("pointerup", this.handlePointerUp);
    this.renderer.domElement.addEventListener("pointercancel", this.handlePointerCancel);
    this.renderer.domElement.addEventListener("keydown", this.handleKeyDown);
    this.animate();
  }

  setSelected(id: string | null): void {
    this.selectedId = id;
    const body = solarObjectById(id);
    if (this.selectionRing && body) {
      (this.selectionRing.material as THREE.SpriteMaterial).color.set(body.accent);
    }
    this.updateSelectionRing();
  }

  setPlaying(playing: boolean): void {
    this.playing = playing;
  }

  setTimeScale(timeScale: number): void {
    this.timeScale = clamp(timeScale, 0.1, 100);
  }

  setLabelsVisible(visible: boolean): void {
    this.labelGroup.visible = visible;
  }

  setGridVisible(visible: boolean): void {
    this.gridGroup.visible = visible;
    this.orbitGroup.visible = visible;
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

  focus(id: string): void {
    const body = solarObjectById(id);
    if (!body) return;
    const target = id === "sun" ? new THREE.Vector3() : this.positions.get(id)?.clone() ?? new THREE.Vector3();
    const radius = body.visualRadius;
    const offset = new THREE.Vector3(radius * 1.5, radius * 2.4, radius * 5.2);
    this.focusAnimation = {
      fromTarget: this.controls.target.clone(),
      toTarget: target,
      fromPosition: this.camera.position.clone(),
      toPosition: target.clone().add(offset),
      startedAt: performance.now(),
      duration: 650,
    };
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
    this.scene.traverse((child) => {
      if (child instanceof THREE.Mesh || child instanceof THREE.Line || child instanceof THREE.Points) {
        this.geometries.add(child.geometry);
      }
      const material = (child as THREE.Sprite).material;
      if (material) {
        const list = Array.isArray(material) ? material : [material];
        list.forEach((entry) => this.materials.add(entry));
      }
    });
    this.geometries.forEach((geometry) => geometry.dispose());
    this.materials.forEach((material) => material.dispose());
    this.textures.forEach((texture) => texture.dispose());
    this.renderer.dispose();
    if (canvas.parentNode === this.container) this.container.removeChild(canvas);
  }

  private resize(): void {
    if (this.disposed) return;
    const bounds = this.container.getBoundingClientRect();
    const width = Math.max(1, Math.round(bounds.width));
    const height = Math.max(1, Math.round(bounds.height));
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  private loadTexture(path: string): THREE.Texture {
    const texture = new THREE.TextureLoader().load(
      assetUrl(path),
      undefined,
      undefined,
      () => {
        if (!this.disposed) this.options.onError(`Dokü yüklenemedi: ${path}`);
      },
    );
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    this.textures.add(texture);
    return texture;
  }

  private buildStarfield(): void {
    const count = 2400;
    const positions = new Float32Array(count * 3);
    let seed = 0x51a7c3;
    const random = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0x100000000;
    };
    for (let index = 0; index < count; index += 1) {
      const direction = new THREE.Vector3(random() * 2 - 1, random() * 2 - 1, random() * 2 - 1).normalize();
      const distance = 85 + random() * 100;
      positions[index * 3] = direction.x * distance;
      positions[index * 3 + 1] = direction.y * distance;
      positions[index * 3 + 2] = direction.z * distance;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const material = new THREE.PointsMaterial({
      color: 0xb8ccff,
      size: 0.32,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.84,
      depthWrite: false,
    });
    this.geometries.add(geometry);
    this.materials.add(material);
    this.starGroup.add(new THREE.Points(geometry, material));
  }

  private buildGrid(): void {
    const grid = new THREE.GridHelper(80, 16, 0x34506f, 0x34506f);
    grid.position.y = -0.04;
    grid.material.transparent = true;
    grid.material.opacity = 0.11;
    this.geometries.add(grid.geometry);
    this.materials.add(grid.material);
    this.gridGroup.add(grid);
  }

  private buildBodies(): void {
    const sun = solarObjectById("sun");
    if (sun) this.buildBody(sun);
    SOLAR_PLANETS.forEach((body) => this.buildBody(body));
  }

  private buildBody(body: SolarObject): void {
    const positionGroup = new THREE.Group();
    const tiltGroup = new THREE.Group();
    const spinGroup = new THREE.Group();
    tiltGroup.rotation.z = THREE.MathUtils.degToRad(SOLAR_AXIAL_TILT_DEGREES[body.id] ?? 0);
    positionGroup.add(tiltGroup);
    tiltGroup.add(spinGroup);
    this.bodyGroup.add(positionGroup);
    this.objectGroups.set(body.id, positionGroup);
    this.spinGroups.set(body.id, spinGroup);

    if (body.kind !== "star") this.buildOrbit(body);

    const geometry = new THREE.SphereGeometry(body.visualRadius, 48, 32);
    let material: THREE.Material;
    if (body.id === "earth" && body.nightTexture) {
      const day = this.loadTexture(body.texture);
      const night = this.loadTexture(body.nightTexture);
      material = new THREE.ShaderMaterial({
        uniforms: {
          dayMap: { value: day },
          nightMap: { value: night },
        },
        vertexShader: `
          varying vec2 vUv;
          varying vec3 vWorldNormal;
          varying vec3 vWorldPosition;
          void main() {
            vUv = uv;
            vec4 worldPosition = modelMatrix * vec4(position, 1.0);
            vWorldPosition = worldPosition.xyz;
            vWorldNormal = normalize(mat3(modelMatrix) * normal);
            gl_Position = projectionMatrix * viewMatrix * worldPosition;
          }
        `,
        fragmentShader: `
          uniform sampler2D dayMap;
          uniform sampler2D nightMap;
          varying vec2 vUv;
          varying vec3 vWorldNormal;
          varying vec3 vWorldPosition;
          void main() {
            vec3 day = texture2D(dayMap, vUv).rgb;
            vec3 night = texture2D(nightMap, vUv).rgb;
            vec3 sunDirection = normalize(-vWorldPosition);
            float illumination = dot(normalize(vWorldNormal), sunDirection);
            float dayAmount = smoothstep(-0.18, 0.22, illumination);
            vec3 litDay = day * (0.22 + 0.78 * max(illumination, 0.0));
            vec3 color = mix(night * 1.35, litDay, dayAmount);
            gl_FragColor = vec4(color, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }
        `,
      });
    } else {
      const map = this.loadTexture(body.texture);
      material = body.kind === "star"
        ? new THREE.MeshBasicMaterial({ map, toneMapped: false })
        : new THREE.MeshStandardMaterial({
            map,
            roughness: 0.84,
            metalness: 0.02,
            emissive: new THREE.Color(body.accent),
            emissiveIntensity: 0.07,
          });
    }
    this.geometries.add(geometry);
    this.materials.add(material);
    const surface = new THREE.Mesh(geometry, material);
    spinGroup.add(surface);
    this.pickMeshes.push({ id: body.id, mesh: surface });

    if (body.kind !== "star") {
      this.addAtmosphere(body, spinGroup);
      if (body.cloudsTexture || body.atmosphereTexture) this.addClouds(body, spinGroup);
      if (body.ringsTexture || body.ringColor) this.addRings(body, tiltGroup);
    } else {
      this.addSunGlow(positionGroup);
    }

    const label = this.makeLabel(body.name, body.accent);
    this.labelGroup.add(label);
    this.labels.set(body.id, label);
  }

  private buildOrbit(body: SolarObject): void {
    const points: THREE.Vector3[] = [];
    for (let index = 0; index < 256; index += 1) {
      points.push(orbitPosition(body, (index / 256) * Math.PI * 2));
    }
    const geometry = new THREE.BufferGeometry().setFromPoints(points);
    const material = new THREE.LineBasicMaterial({
      color: body.accent,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
    });
    this.geometries.add(geometry);
    this.materials.add(material);
    this.orbitGroup.add(new THREE.LineLoop(geometry, material));
  }

  private addAtmosphere(body: SolarObject, parent: THREE.Group): void {
    const strength = body.kind === "terrestrial" ? (body.id === "earth" || body.id === "venus" ? 0.52 : 0.16) : body.kind === "ice" ? 0.42 : 0.28;
    const material = new THREE.ShaderMaterial({
      uniforms: {
        glowColor: { value: new THREE.Color(body.accent) },
        strength: { value: strength },
      },
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vView;
        void main() {
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          vNormal = normalize(normalMatrix * normal);
          vView = normalize(-mvPosition.xyz);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        uniform vec3 glowColor;
        uniform float strength;
        varying vec3 vNormal;
        varying vec3 vView;
        void main() {
          float rim = pow(1.0 - abs(dot(normalize(vNormal), normalize(vView))), 3.2);
          gl_FragColor = vec4(glowColor, rim * strength);
        }
      `,
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const geometry = new THREE.SphereGeometry(body.visualRadius * 1.075, 48, 32);
    this.geometries.add(geometry);
    this.materials.add(material);
    const atmosphere = new THREE.Mesh(geometry, material);
    atmosphere.renderOrder = 3;
    parent.add(atmosphere);
  }

  private addClouds(body: SolarObject, parent: THREE.Group): void {
    const cloudPath = body.cloudsTexture ?? body.atmosphereTexture;
    if (!cloudPath) return;
    const clouds = this.loadTexture(cloudPath);
    const material = new THREE.MeshStandardMaterial({
      map: clouds,
      alphaMap: clouds,
      transparent: true,
      opacity: body.id === "venus" ? 0.68 : 0.5,
      depthWrite: false,
      roughness: 1,
    });
    const geometry = new THREE.SphereGeometry(body.visualRadius * 1.018, 48, 32);
    this.geometries.add(geometry);
    this.materials.add(material);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.renderOrder = 2;
    parent.add(mesh);
  }

  private addRings(body: SolarObject, parent: THREE.Group): void {
    const inner = body.visualRadius * (body.id === "saturn" ? 1.35 : body.kind === "ice" ? 1.45 : 1.42);
    const outer = body.visualRadius * (body.id === "saturn" ? 2.15 : body.id === "jupiter" ? 1.65 : body.kind === "ice" ? 1.58 : 1.9);
    const geometry = new THREE.RingGeometry(inner, outer, 160, 1);
    const positions = geometry.attributes.position;
    const uv = geometry.attributes.uv;
    for (let index = 0; index < positions.count; index += 1) {
      const x = positions.getX(index);
      const y = positions.getY(index);
      const radius = Math.sqrt(x * x + y * y);
      uv.setXY(index, THREE.MathUtils.clamp((radius - inner) / (outer - inner), 0, 1), 0.5);
    }
    uv.needsUpdate = true;
    const material = body.ringsTexture
      ? new THREE.MeshBasicMaterial({
          map: this.loadTexture(body.ringsTexture),
          transparent: true,
          side: THREE.DoubleSide,
          alphaTest: 0.015,
          depthWrite: false,
        })
      : new THREE.MeshBasicMaterial({
          color: body.ringColor ?? body.accent,
          transparent: true,
          opacity: body.id === "jupiter" ? 0.08 : body.kind === "ice" ? 0.1 : 0.22,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
    this.geometries.add(geometry);
    this.materials.add(material);
    const rings = new THREE.Mesh(geometry, material);
    rings.rotation.x = -Math.PI / 2;
    rings.renderOrder = 1;
    parent.add(rings);
  }

  private addSunGlow(parent: THREE.Group): void {
    const texture = makeGlowTexture();
    this.textures.add(texture);
    const material = new THREE.SpriteMaterial({
      map: texture,
      color: 0xffd36a,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    this.materials.add(material);
    const glow = new THREE.Sprite(material);
    glow.scale.set(8, 8, 1);
    parent.add(glow);
  }

  private makeLabel(text: string, color: string): THREE.Sprite {
    const texture = makeTextTexture(text, color);
    this.textures.add(texture);
    const material = new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.materials.add(material);
    const label = new THREE.Sprite(material);
    label.renderOrder = 30;
    return label;
  }

  private buildSelectionRing(): void {
    const texture = makeSelectionTexture();
    this.textures.add(texture);
    const material = new THREE.SpriteMaterial({
      map: texture,
      color: 0xffd36a,
      transparent: true,
      opacity: 0.65,
      depthTest: false,
      depthWrite: false,
    });
    this.materials.add(material);
    const ring = new THREE.Sprite(material);
    ring.visible = false;
    ring.renderOrder = 20;
    this.scene.add(ring);
    this.selectionRing = ring;
  }

  private updateBodyPositions(): void {
    SOLAR_PLANETS.forEach((body) => {
      const angle = body.initialAngle + (this.elapsedDays / body.orbitalPeriodDays) * Math.PI * 2;
      const position = orbitPosition(body, angle);
      const group = this.objectGroups.get(body.id);
      if (group) group.position.copy(position);
      this.positions.set(body.id, position);
    });
    const sunGroup = this.objectGroups.get("sun");
    if (sunGroup) sunGroup.position.set(0, 0, 0);
    this.positions.set("sun", new THREE.Vector3());
    this.updateSelectionRing();
  }

  private updateSelectionRing(): void {
    if (!this.selectionRing) return;
    if (!this.selectedId) {
      this.selectionRing.visible = false;
      return;
    }
    const body = solarObjectById(this.selectedId);
    const position = this.positions.get(this.selectedId);
    if (!body || !position) {
      this.selectionRing.visible = false;
      return;
    }
    this.selectionRing.position.copy(position);
    const size = body.visualRadius * (body.kind === "star" ? 3 : 2.7);
    this.selectionRing.scale.set(size, size, 1);
    this.selectionRing.visible = true;
  }

  private updateLabels(): void {
    this.camera.updateMatrixWorld();
    const width = Math.max(1, this.renderer.domElement.clientWidth);
    const heightPx = Math.max(1, this.renderer.domElement.clientHeight);
    const screenUp = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion);
    const entries: {
      id: string;
      label: THREE.Sprite;
      rect: { left: number; right: number; top: number; bottom: number };
      priority: number;
    }[] = [];

    this.labels.forEach((label, id) => {
      const body = solarObjectById(id);
      const position = this.positions.get(id);
      if (!body || !position) {
        label.visible = false;
        return;
      }
      const distance = this.camera.position.distanceTo(position);
      const height = clamp(distance * 0.04, 0.22, 3);
      label.position.copy(position).addScaledVector(screenUp, body.visualRadius + height * 0.65);
      label.scale.set(height * 4, height, 1);

      const projected = label.position.clone().project(this.camera);
      const labelDistance = Math.max(0.001, this.camera.position.distanceTo(label.position));
      const pixelsPerUnit = heightPx / (2 * labelDistance * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)));
      const labelWidth = label.scale.x * pixelsPerUnit;
      const labelHeight = label.scale.y * pixelsPerUnit;
      const x = (projected.x + 1) * 0.5 * width;
      const y = (1 - projected.y) * 0.5 * heightPx;
      entries.push({
        id,
        label,
        rect: {
          left: x - labelWidth / 2,
          right: x + labelWidth / 2,
          top: y - labelHeight / 2,
          bottom: y + labelHeight / 2,
        },
        priority: id === this.selectedId ? 0 : body.kind === "star" ? 1 : body.orbitRadius >= 14 ? 2 : 3,
      });
    });

    entries.sort((a, b) => a.priority - b.priority);
    const accepted: typeof entries = [];
    entries.forEach((entry) => {
      const { rect, label } = entry;
      const projected = label.position.clone().project(this.camera);
      const onScreen = projected.z >= -1 && projected.z <= 1 && rect.right >= 0 && rect.left <= width && rect.bottom >= 0 && rect.top <= heightPx;
      const collides = accepted.some((other) =>
        rect.left < other.rect.right + 5 && rect.right > other.rect.left - 5 &&
        rect.top < other.rect.bottom + 5 && rect.bottom > other.rect.top - 5,
      );
      label.visible = onScreen && !collides;
      if (label.visible) accepted.push(entry);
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
    const id = this.pick(event.clientX, event.clientY);
    if (id) this.options.onSelect(id);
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
    }
  };

  private pick(clientX: number, clientY: number): string | null {
    const bounds = this.renderer.domElement.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return null;
    const pointer = new THREE.Vector2(
      ((clientX - bounds.left) / bounds.width) * 2 - 1,
      -((clientY - bounds.top) / bounds.height) * 2 + 1,
    );
    this.scene.updateMatrixWorld(true);
    this.raycaster.setFromCamera(pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.pickMeshes.map((entry) => entry.mesh), false);
    if (!hits.length) return null;
    return this.pickMeshes.find((entry) => entry.mesh === hits[0].object)?.id ?? null;
  }

  private animate = (): void => {
    if (this.disposed) return;
    this.animationFrame = requestAnimationFrame(this.animate);
    const now = performance.now();
    const delta = this.lastFrame ? Math.min((now - this.lastFrame) / 1000, 0.1) : 0;
    this.lastFrame = now;
    if (this.playing) {
      this.elapsedDays += delta * this.timeScale;
      this.updateBodyPositions();
    }
    this.spinGroups.forEach((group, id) => {
      const body = solarObjectById(id);
      if (!body || !this.playing) return;
      const direction = body.id === "venus" || body.id === "uranus" ? -1 : 1;
      const speed = id === "sun" ? 0.025 : 0.08 + 0.12 / Math.max(0.25, (ROTATION_HOURS[id] ?? 24) / 24);
      group.rotation.y += delta * direction * speed;
    });
    if (this.focusAnimation) {
      const animation = this.focusAnimation;
      const progress = clamp((now - animation.startedAt) / animation.duration, 0, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      this.controls.target.lerpVectors(animation.fromTarget, animation.toTarget, eased);
      this.camera.position.lerpVectors(animation.fromPosition, animation.toPosition, eased);
      if (progress >= 1) this.focusAnimation = null;
    }
    if (now - this.lastTimeNotification > 250) {
      this.lastTimeNotification = now;
      this.options.onTime?.(this.elapsedDays);
    }
    this.controls.update();
    this.updateLabels();
    this.renderer.render(this.scene, this.camera);
  };
}
