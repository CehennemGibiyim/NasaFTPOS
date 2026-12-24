import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { assetUrl } from "./paths";
import type { SpaceBody } from "./spaceData";

const RADIUS = 2;
const DEFAULT_CAMERA = new THREE.Vector3(0, 0.25, 6.4);
const SATURN_CAMERA = new THREE.Vector3(0, 1.4, 10.8);

export type SurfacePoint = { lat: number; lon: number };

type CameraFlight = {
  fromDirection: THREE.Vector3;
  rotation: THREE.Quaternion;
  fromDistance: number;
  toDistance: number;
  startedAt: number;
  duration: number;
};

/** Convert geographic coordinates to the UV convention of THREE.SphereGeometry. */
export function latLonToVector3(lat: number, lon: number, radius = RADIUS): THREE.Vector3 {
  const phi = THREE.MathUtils.degToRad(90 - lat);
  const theta = THREE.MathUtils.degToRad(lon + 180);
  const ring = radius * Math.sin(phi);
  return new THREE.Vector3(
    -ring * Math.cos(theta),
    radius * Math.cos(phi),
    ring * Math.sin(theta),
  );
}

export function vector3ToLatLon(vector: THREE.Vector3): SurfacePoint {
  const n = vector.clone().normalize();
  const lat = 90 - THREE.MathUtils.radToDeg(Math.acos(THREE.MathUtils.clamp(n.y, -1, 1)));
  const theta = Math.atan2(n.z, -n.x);
  let lon = THREE.MathUtils.radToDeg(theta) - 180;
  lon = ((lon + 180) % 360 + 360) % 360 - 180;
  return { lat, lon };
}

function makeRingTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas 2D is unavailable");
  context.clearRect(0, 0, 128, 128);
  context.strokeStyle = "rgba(255,255,255,0.98)";
  context.lineWidth = 7;
  context.beginPath();
  context.arc(64, 64, 43, 0, Math.PI * 2);
  context.stroke();
  context.strokeStyle = "rgba(255,255,255,0.25)";
  context.lineWidth = 2;
  context.beginPath();
  context.arc(64, 64, 55, 0, Math.PI * 2);
  context.stroke();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function makeStarfield(): THREE.Points {
  const count = 1400;
  const positions = new Float32Array(count * 3);
  let seed = 0x51a7c3;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  for (let index = 0; index < count; index += 1) {
    const direction = new THREE.Vector3(random() * 2 - 1, random() * 2 - 1, random() * 2 - 1).normalize();
    const distance = 24 + random() * 24;
    positions[index * 3] = direction.x * distance;
    positions[index * 3 + 1] = direction.y * distance;
    positions[index * 3 + 2] = direction.z * distance;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const material = new THREE.PointsMaterial({
    color: 0xb8ccff,
    size: 0.045,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
  });
  return new THREE.Points(geometry, material);
}

function disposeMaterial(material: THREE.Material, textures: Set<THREE.Texture>): void {
  const candidates: unknown[] = [];
  if (material instanceof THREE.MeshStandardMaterial) {
    candidates.push(material.map, material.alphaMap, material.normalMap, material.bumpMap, material.emissiveMap);
  } else if (material instanceof THREE.MeshPhongMaterial) {
    candidates.push(material.map, material.alphaMap, material.normalMap, material.bumpMap, material.specularMap, material.emissiveMap);
  } else if (material instanceof THREE.MeshBasicMaterial) {
    candidates.push(material.map, material.alphaMap);
  } else if (material instanceof THREE.SpriteMaterial) {
    candidates.push(material.map);
  }
  if (material instanceof THREE.ShaderMaterial) {
    Object.values(material.uniforms).forEach((uniform) => candidates.push(uniform.value));
  }
  candidates.flat().forEach((value) => {
    if (value instanceof THREE.Texture) textures.add(value);
  });
  material.dispose();
}

export type SpaceGlobeOptions = {
  onSurfacePick: (point: SurfacePoint) => void;
  onError: (message: string) => void;
};

/** A self-contained, static-asset globe viewer. No remote tile service is used. */
export class SpaceGlobeScene {
  private readonly container: HTMLElement;
  private readonly options: SpaceGlobeOptions;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly bodyGroup = new THREE.Group();
  private readonly gridGroup = new THREE.Group();
  private readonly starGroup = new THREE.Group();
  private readonly markerGroup = new THREE.Group();
  private readonly resizeObserver: ResizeObserver;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerDown = { id: -1, x: 0, y: 0 };
  private surfaceMesh: THREE.Mesh | null = null;
  private marker: THREE.Sprite | null = null;
  private body: SpaceBody | null = null;
  private animation: CameraFlight | null = null;
  private animationFrame = 0;
  private disposed = false;

  constructor(container: HTMLElement, options: SpaceGlobeOptions) {
    this.container = container;
    this.options = options;
    this.scene.background = new THREE.Color("#01030a");
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.05, 120);
    this.camera.position.copy(DEFAULT_CAMERA);
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.domElement.style.display = "block";
    this.renderer.domElement.style.width = "100%";
    this.renderer.domElement.style.height = "100%";
    this.renderer.domElement.style.touchAction = "none";
    this.renderer.domElement.tabIndex = 0;
    this.renderer.domElement.dataset.testid = "space-globe-canvas";
    this.renderer.domElement.setAttribute("aria-label", "Gezegen küresi; sürükleyerek döndürün, tekerlekle yakınlaştırın, yüzeye tıklayın");
    container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.075;
    this.controls.rotateSpeed = 0.55;
    this.controls.zoomSpeed = 0.8;
    this.controls.enablePan = false;
    this.controls.minDistance = 2.65;
    this.controls.maxDistance = 16;
    this.controls.autoRotateSpeed = 0.65;
    this.controls.target.set(0, 0, 0);
    this.controls.update();

    this.scene.add(new THREE.AmbientLight(0x8295b8, 0.72));
    const sun = new THREE.DirectionalLight(0xffffff, 2.25);
    sun.position.set(-4, 3, 5);
    this.scene.add(sun);
    const fill = new THREE.DirectionalLight(0x7199d8, 0.32);
    fill.position.set(4, -2, -3);
    this.scene.add(fill);

    this.starGroup.add(makeStarfield());
    this.scene.add(this.bodyGroup, this.gridGroup, this.starGroup, this.markerGroup);
    this.buildGrid();
    this.buildMarker();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();
    this.renderer.domElement.addEventListener("pointerdown", this.handlePointerDown);
    this.renderer.domElement.addEventListener("pointerup", this.handlePointerUp);
    this.renderer.domElement.addEventListener("pointercancel", this.handlePointerCancel);
    this.renderer.domElement.addEventListener("keydown", this.handleKeyDown);
    this.animate();
  }

  setBody(body: SpaceBody): void {
    if (this.disposed) return;
    this.body = body;
    this.clearGroup(this.bodyGroup);
    this.surfaceMesh = null;
    this.hideMarker();
    this.animation = null;

    const geometry = new THREE.SphereGeometry(RADIUS, 96, 64);
    let material: THREE.Material;
    if (body.id === "earth" && body.nightTexture) {
      const day = this.loadTexture(body.texture);
      const night = this.loadTexture(body.nightTexture);
      material = new THREE.ShaderMaterial({
        uniforms: {
          dayMap: { value: day },
          nightMap: { value: night },
          sunDirection: { value: new THREE.Vector3(-4, 3, 5).normalize() },
        },
        vertexShader: `
          varying vec2 vUv;
          varying vec3 vWorldNormal;
          void main() {
            vUv = uv;
            vWorldNormal = normalize(mat3(modelMatrix) * normal);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform sampler2D dayMap;
          uniform sampler2D nightMap;
          uniform vec3 sunDirection;
          varying vec2 vUv;
          varying vec3 vWorldNormal;
          void main() {
            vec3 day = texture2D(dayMap, vUv).rgb;
            vec3 night = texture2D(nightMap, vUv).rgb;
            float illumination = dot(normalize(vWorldNormal), normalize(sunDirection));
            float dayAmount = smoothstep(-0.18, 0.22, illumination);
            vec3 litDay = day * (0.32 + 0.68 * max(illumination, 0.0));
            vec3 color = mix(night * 1.3, litDay, dayAmount);
            gl_FragColor = vec4(color, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }
        `,
      });
    } else {
      const map = this.loadTexture(body.texture);
      material = new THREE.MeshStandardMaterial({ map, roughness: 0.84, metalness: 0.02 });
    }

    this.surfaceMesh = new THREE.Mesh(geometry, material);
    this.bodyGroup.add(this.surfaceMesh);

    if (body.cloudsTexture) {
      const clouds = this.loadTexture(body.cloudsTexture);
      const cloudMaterial = new THREE.MeshStandardMaterial({
        map: clouds,
        alphaMap: clouds,
        transparent: true,
        opacity: 0.52,
        depthWrite: false,
        roughness: 1,
      });
      const cloudMesh = new THREE.Mesh(new THREE.SphereGeometry(RADIUS * 1.012, 96, 64), cloudMaterial);
      cloudMesh.renderOrder = 2;
      this.bodyGroup.add(cloudMesh);
    }

    if (body.id === "earth") this.addAtmosphere();
    if (body.ringsTexture) this.addRings(body.ringsTexture);
    this.reset();
  }

  setSpin(spin: boolean): void {
    this.controls.autoRotate = spin;
  }

  setGridVisible(visible: boolean): void {
    this.gridGroup.visible = visible;
  }

  zoom(factor: number): void {
    const offset = this.camera.position.clone().sub(this.controls.target);
    const distance = THREE.MathUtils.clamp(offset.length() * factor, this.controls.minDistance, this.controls.maxDistance);
    offset.setLength(distance);
    this.camera.position.copy(this.controls.target).add(offset);
    this.animation = null;
    this.controls.update();
  }

  reset(): void {
    this.animation = null;
    this.controls.target.set(0, 0, 0);
    this.camera.position.copy(this.body?.id === "saturn" ? SATURN_CAMERA : DEFAULT_CAMERA);
    this.controls.update();
  }

  flyToLocation(lat: number, lon: number): void {
    const direction = latLonToVector3(lat, lon).normalize();
    const fromDirection = this.camera.position.clone().sub(this.controls.target).normalize();
    const rotation = new THREE.Quaternion().setFromUnitVectors(fromDirection, direction);
    const distance = this.body?.id === "saturn" ? 7.2 : 4.35;
    this.animation = {
      fromDirection,
      rotation,
      fromDistance: this.camera.position.distanceTo(this.controls.target),
      toDistance: distance,
      startedAt: performance.now(),
      duration: 720,
    };
    this.setMarker(lat, lon);
    this.controls.update();
  }

  setMarker(lat: number, lon: number): void {
    if (!this.marker) return;
    this.marker.position.copy(latLonToVector3(lat, lon, RADIUS * 1.025));
    this.marker.visible = true;
  }

  hideMarker(): void {
    if (this.marker) this.marker.visible = false;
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
    this.clearGroup(this.bodyGroup);
    this.clearGroup(this.gridGroup);
    this.clearGroup(this.starGroup);
    this.clearGroup(this.markerGroup);
    this.renderer.dispose();
    if (canvas.parentNode === this.container) this.container.removeChild(canvas);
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
    return texture;
  }

  private addAtmosphere(): void {
    const material = new THREE.ShaderMaterial({
      uniforms: { glowColor: { value: new THREE.Color("#5ba8ff") } },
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
        varying vec3 vNormal;
        varying vec3 vView;
        void main() {
          float rim = pow(1.0 - abs(dot(normalize(vNormal), normalize(vView))), 3.8);
          gl_FragColor = vec4(glowColor, rim * 0.28);
        }
      `,
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const atmosphere = new THREE.Mesh(new THREE.SphereGeometry(RADIUS * 1.045, 64, 48), material);
    atmosphere.renderOrder = 3;
    this.bodyGroup.add(atmosphere);
  }

  private addRings(path: string): void {
    const inner = RADIUS * 1.35;
    const outer = RADIUS * 2.15;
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
    const texture = this.loadTexture(path);
    const material = new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      side: THREE.DoubleSide,
      alphaTest: 0.015,
      depthWrite: false,
    });
    const rings = new THREE.Mesh(geometry, material);
    rings.rotation.x = -Math.PI / 2;
    rings.rotation.z = 0.12;
    rings.renderOrder = 1;
    this.bodyGroup.add(rings);
  }

  private buildGrid(): void {
    const material = new THREE.LineBasicMaterial({ color: 0x9cc9e8, transparent: true, opacity: 0.28 });
    const addLine = (points: THREE.Vector3[]) => {
      const geometry = new THREE.BufferGeometry().setFromPoints(points);
      this.gridGroup.add(new THREE.Line(geometry, material));
    };
    [-60, -30, 0, 30, 60].forEach((lat) => {
      const points: THREE.Vector3[] = [];
      for (let lon = -180; lon <= 180; lon += 3) points.push(latLonToVector3(lat, lon, RADIUS * 1.004));
      addLine(points);
    });
    for (let lon = -180; lon < 180; lon += 30) {
      const points: THREE.Vector3[] = [];
      for (let lat = -90; lat <= 90; lat += 3) points.push(latLonToVector3(lat, lon, RADIUS * 1.004));
      addLine(points);
    }
    this.gridGroup.visible = false;
  }

  private buildMarker(): void {
    const texture = makeRingTexture();
    const material = new THREE.SpriteMaterial({ map: texture, color: "#ffc46b", transparent: true, depthTest: false, depthWrite: false });
    const marker = new THREE.Sprite(material);
    marker.scale.set(0.24, 0.24, 1);
    marker.renderOrder = 20;
    marker.visible = false;
    this.marker = marker;
    this.markerGroup.add(marker);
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

  private clearGroup(group: THREE.Group): void {
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    const textures = new Set<THREE.Texture>();
    group.traverse((child) => {
      if (child instanceof THREE.Points || child instanceof THREE.Line || child instanceof THREE.Mesh) geometries.add(child.geometry);
      const material = (child as THREE.Sprite).material;
      if (!material) return;
      const list = Array.isArray(material) ? material : [material];
      list.forEach((entry) => {
        materials.add(entry);
        disposeMaterial(entry, textures);
      });
    });
    group.clear();
    geometries.forEach((geometry) => geometry.dispose());
    materials.forEach((material) => material.dispose());
    textures.forEach((texture) => texture.dispose());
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
    if (distance > 5 || !this.surfaceMesh) return;
    const bounds = this.renderer.domElement.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    const pointer = new THREE.Vector2(
      ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
      -((event.clientY - bounds.top) / bounds.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(pointer, this.camera);
    const hit = this.raycaster.intersectObject(this.surfaceMesh, false)[0];
    if (!hit) return;
    const local = this.surfaceMesh.worldToLocal(hit.point.clone());
    const point = vector3ToLatLon(local);
    this.setMarker(point.lat, point.lon);
    this.options.onSurfacePick(point);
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

  private animate = (): void => {
    if (this.disposed) return;
    this.animationFrame = requestAnimationFrame(this.animate);
    if (this.animation) {
      const flight = this.animation;
      const progress = THREE.MathUtils.clamp((performance.now() - flight.startedAt) / flight.duration, 0, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      const step = new THREE.Quaternion().identity().slerp(flight.rotation, eased);
      const direction = flight.fromDirection.clone().applyQuaternion(step);
      const distance = THREE.MathUtils.lerp(flight.fromDistance, flight.toDistance, eased);
      this.camera.position.copy(direction.multiplyScalar(distance));
      this.controls.target.set(0, 0, 0);
      if (progress >= 1) this.animation = null;
    }
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  };
}
