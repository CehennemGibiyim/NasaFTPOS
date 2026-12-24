import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { assetUrl } from "./paths";
import type { GalaxyView } from "./spaceData";

function makeStars(): THREE.Points {
  const count = 900;
  const positions = new Float32Array(count * 3);
  let seed = 0x2f6e2b1;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  for (let index = 0; index < count; index += 1) {
    const direction = new THREE.Vector3(random() * 2 - 1, random() * 2 - 1, random() * 2 - 1).normalize();
    const distance = 20 + random() * 25;
    positions[index * 3] = direction.x * distance;
    positions[index * 3 + 1] = direction.y * distance;
    positions[index * 3 + 2] = direction.z * distance;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  return new THREE.Points(geometry, new THREE.PointsMaterial({ color: 0xb8ccff, size: 0.04, transparent: true, opacity: 0.7, depthWrite: false }));
}

export type GalaxySurfaceOptions = {
  onError: (message: string) => void;
};

/** Photo/artist-map inspection on a tilted plane, not a fictitious spherical galaxy. */
export class GalaxySurfaceScene {
  private readonly container: HTMLElement;
  private readonly options: GalaxySurfaceOptions;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly imageGroup = new THREE.Group();
  private readonly starGroup = new THREE.Group();
  private view: GalaxyView | null = null;
  private animationFrame = 0;
  private disposed = false;

  constructor(container: HTMLElement, options: GalaxySurfaceOptions) {
    this.container = container;
    this.options = options;
    this.scene.background = new THREE.Color("#01030a");
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.05, 100);
    this.camera.position.set(0, 0, 8.5);
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.domElement.style.display = "block";
    this.renderer.domElement.style.width = "100%";
    this.renderer.domElement.style.height = "100%";
    this.renderer.domElement.style.touchAction = "none";
    this.renderer.domElement.tabIndex = 0;
    this.renderer.domElement.dataset.testid = "galaxy-surface-canvas";
    this.renderer.domElement.setAttribute("aria-label", "Galaksi görüntü incelemesi; sürükleyerek döndürün, tekerlekle yakınlaştırın");
    container.appendChild(this.renderer.domElement);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.075;
    this.controls.rotateSpeed = 0.5;
    this.controls.zoomSpeed = 0.8;
    this.controls.enablePan = true;
    this.controls.screenSpacePanning = true;
    this.controls.minDistance = 2.2;
    this.controls.maxDistance = 18;
    this.controls.autoRotateSpeed = 0.55;
    this.controls.target.set(0, 0, 0);
    this.controls.update();
    this.starGroup.add(makeStars());
    this.scene.add(this.starGroup, this.imageGroup);
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();
    this.renderer.domElement.addEventListener("keydown", this.handleKeyDown);
    this.animate();
  }

  private readonly resizeObserver: ResizeObserver;

  setView(view: GalaxyView): void {
    if (this.disposed) return;
    this.view = view;
    this.clearImage();
    const texture = new THREE.TextureLoader().load(
      assetUrl(view.image),
      undefined,
      undefined,
      () => {
        if (!this.disposed) this.options.onError(`Galaksi görseli yüklenemedi: ${view.image}`);
      },
    );
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    const material = new THREE.ShaderMaterial({
      uniforms: { imageMap: { value: texture } },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D imageMap;
        varying vec2 vUv;
        void main() {
          vec4 texel = texture2D(imageMap, vUv);
          float brightness = max(texel.r, max(texel.g, texel.b));
          float alpha = smoothstep(0.006, 0.075, brightness);
          gl_FragColor = vec4(texel.rgb, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const aspect = view.id === "andromeda" ? 4096 / 1536 : 1;
    const width = view.id === "andromeda" ? 10 : 8.4;
    const geometry = new THREE.PlaneGeometry(width, width / aspect);
    const image = new THREE.Mesh(geometry, material);
    image.renderOrder = 2;
    this.imageGroup.add(image);
    this.imageGroup.rotation.set(view.id === "milkyway" ? -0.16 : -0.28, 0, view.id === "andromeda" ? -0.08 : 0.04);
    this.reset();
  }

  setSpin(spin: boolean): void {
    this.controls.autoRotate = spin;
  }

  zoom(factor: number): void {
    const offset = this.camera.position.clone().sub(this.controls.target);
    const distance = THREE.MathUtils.clamp(offset.length() * factor, this.controls.minDistance, this.controls.maxDistance);
    offset.setLength(distance);
    this.camera.position.copy(this.controls.target).add(offset);
    this.controls.update();
  }

  reset(): void {
    this.controls.target.set(0, 0, 0);
    this.camera.position.set(0, 0, this.view?.id === "andromeda" ? 10.5 : 11.8);
    this.controls.update();
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.animationFrame);
    this.resizeObserver.disconnect();
    this.renderer.domElement.removeEventListener("keydown", this.handleKeyDown);
    this.controls.dispose();
    this.clearImage();
    this.clearGroup(this.starGroup);
    this.renderer.dispose();
    const canvas = this.renderer.domElement;
    if (canvas.parentNode === this.container) this.container.removeChild(canvas);
  }

  private clearImage(): void {
    this.clearGroup(this.imageGroup);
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
        if (entry instanceof THREE.ShaderMaterial) {
          Object.values(entry.uniforms).forEach((uniform) => {
            if (uniform.value instanceof THREE.Texture) textures.add(uniform.value);
          });
        } else if (entry instanceof THREE.MeshBasicMaterial || entry instanceof THREE.SpriteMaterial) {
          if (entry.map) textures.add(entry.map);
        }
      });
    });
    group.clear();
    geometries.forEach((geometry) => geometry.dispose());
    materials.forEach((material) => material.dispose());
    textures.forEach((texture) => texture.dispose());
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
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  };
}
