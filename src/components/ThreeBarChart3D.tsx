import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Box, Eye, EyeOff, Pause, Play, RotateCcw } from 'lucide-react';
import { fmtCompact, fmtDec, fmtInt } from '../lib/format';

export interface ThreeBarSeries {
  key: string;
  label: string;
  color: string;
}

export interface ThreeBarDatum {
  label: string;
  fullLabel?: string;
  values: Record<string, number>;
  highlight?: boolean;
}

interface ThreeBarChart3DProps {
  data: ThreeBarDatum[];
  series: ThreeBarSeries[];
  mode?: 'grouped' | 'stacked';
  unitLabel?: string;
  isDecimal?: boolean;
  height?: number;
  title?: string;
  subtitle?: string;
  /** Optional key highlight (e.g., active selected month label) */
  highlightLabel?: string;
  /** Dark studio backdrop matches Herbacore IndonesiaMap3D */
  showValueCaps?: boolean;
}

interface HoverInfo {
  x: number;
  y: number;
  containerW: number;
  category: string;
  seriesLabel: string;
  color: string;
  value: number;
  totalCategory: number;
}

type CameraPreset = 'iso' | 'front' | 'side' | 'top';

// Reusable module-scope math helpers (zero GC inside animation loop)
const _vec3Target = new THREE.Vector3();
const _vec3Look = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function makeTextTexture(
  text: string,
  opts: {
    color?: string;
    bgColor?: string;
    fontSize?: number;
    fontWeight?: string;
    width?: number;
    height?: number;
    maxAnisotropy?: number;
  } = {}
): THREE.CanvasTexture {
  const w = opts.width ?? 256;
  const h = opts.height ?? 64;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, w, h);
    if (opts.bgColor) {
      ctx.fillStyle = opts.bgColor;
      ctx.beginPath();
      ctx.roundRect(6, 6, w - 12, h - 12, 12);
      ctx.fill();
    }
    ctx.fillStyle = opts.color ?? '#D1FAE5';
    ctx.font = `${opts.fontWeight ?? '700'} ${opts.fontSize ?? 28}px "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, w / 2, h / 2, w - 16);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = opts.maxAnisotropy ?? 4;
  tex.needsUpdate = true;
  return tex;
}

function disposeGroup(group: THREE.Group) {
  group.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    if (mesh.material) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      mats.forEach((m) => {
        const std = m as THREE.MeshStandardMaterial & { map?: THREE.Texture | null };
        if (std.map) std.map.dispose();
        std.dispose();
      });
    }
    const sprite = obj as THREE.Sprite;
    if (sprite.isSprite && sprite.material.map) {
      sprite.material.map.dispose();
      sprite.material.dispose();
    }
  });
}

function getPresetVectors(preset: CameraPreset, spanX: number, maxHeight: number): {
  pos: [number, number, number];
  target: [number, number, number];
} {
  const dist = Math.max(9.5, spanX * 0.92);
  const midY = maxHeight * 0.42;
  switch (preset) {
    case 'front':
      return { pos: [0, midY + 1.2, dist * 1.15], target: [0, midY, 0] };
    case 'side':
      return { pos: [dist * 1.08, midY + 1.4, dist * 0.3], target: [0, midY, 0] };
    case 'top':
      return { pos: [0.01, dist * 1.28, 3.6], target: [0, 0, 0] };
    case 'iso':
    default:
      return { pos: [dist * 0.62, maxHeight * 1.2 + 2.6, dist * 0.92], target: [0, midY * 0.85, 0] };
  }
}

export default function ThreeBarChart3D({
  data,
  series,
  mode = 'grouped',
  unitLabel = '',
  isDecimal = false,
  height = 350,
  title,
  subtitle,
  highlightLabel,
  showValueCaps = true,
}: ThreeBarChart3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [hoverInfo, setHoverInfo] = useState<HoverInfo | null>(null);
  const [preset, setPreset] = useState<CameraPreset>('iso');
  const [autoRotate, setAutoRotate] = useState(false);
  const [dockOpen, setDockOpen] = useState(true);
  const [replayNonce, setReplayNonce] = useState(0);

  // Refs read by Three.js scene without tearing down WebGL context
  const stateRef = useRef({
    preset: 'iso' as CameraPreset,
    transitionActive: false,
    autoRotate: false,
    isSoftwareGl: false,
    spanX: 10,
    maxHeight: 4.5,
  });

  const controlsApiRef = useRef<{
    triggerPreset: (p: CameraPreset) => void;
    setRotate: (v: boolean) => void;
    replayBars: () => void;
  } | null>(null);

  const dataHash = useMemo(
    () =>
      JSON.stringify({
        mode,
        highlightLabel,
        series: series.map((s) => `${s.key}:${s.color}`),
        data: data.map((d) => ({ l: d.label, v: d.values, h: d.highlight })),
        unitLabel,
        replayNonce,
      }),
    [data, series, mode, highlightLabel, unitLabel, replayNonce]
  );

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    stateRef.current.isSoftwareGl = isSoftwareGl;

    const width = Math.max(300, container.clientWidth);
    const viewHeight = Math.max(240, height);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0E1E17');
    scene.fog = new THREE.FogExp2('#0E1E17', 0.022);

    const camera = new THREE.PerspectiveCamera(36, width / viewHeight, 0.1, 120);
    camera.position.set(7.5, 6.2, 10.2);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, viewHeight);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();

    // Procedural studio environment map
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    // Balanced warm/cool 3-point lighting rig
    const hemiLight = new THREE.HemisphereLight('#C7F2E3', '#162821', 0.85);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight('#FFF3E0', 1.8);
    keyLight.position.set(8, 15, 10);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 42;
    keyLight.shadow.camera.left = -12;
    keyLight.shadow.camera.right = 12;
    keyLight.shadow.camera.top = 12;
    keyLight.shadow.camera.bottom = -12;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.025;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#2DD4BF', 0.9);
    rimLight.position.set(-10, 7, -9);
    scene.add(rimLight);

    // Subtle OrbitControls
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.maxPolarAngle = Math.PI * 0.48;
    controls.minPolarAngle = 0.14;
    controls.minDistance = 4.5;
    controls.maxDistance = 32;
    controls.enablePan = false;
    controls.autoRotate = false;
    controls.autoRotateSpeed = 1.4;

    const handleControlStart = () => {
      stateRef.current.transitionActive = false;
    };
    controls.addEventListener('start', handleControlStart);

    // Chart dynamic root group
    const stageGroup = new THREE.Group();
    scene.add(stageGroup);

    // Animation state for rising 3D bars
    interface AnimatedBarItem {
      group: THREE.Group;
      hitMesh: THREE.Mesh;
      shaftMat: THREE.MeshStandardMaterial;
      capMat: THREE.MeshStandardMaterial;
      baseEmissive: THREE.Color;
      targetY: number;
      targetScaleY: number;
      currentProgress: number;
      delay: number;
      hoverBoost: number;
      meta: {
        category: string;
        seriesLabel: string;
        color: string;
        value: number;
        totalCategory: number;
      };
    }

    let animBars: AnimatedBarItem[] = [];
    let hitMeshes: THREE.Mesh[] = [];
    let hoveredMesh: THREE.Mesh | null = null;
    let barClock = 0;
    let barsSettled = false;

    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2(-99, -99);
    let lastPointerEvent: PointerEvent | null = null;
    let lastRayTime = 0;

    // Coalesced render scheduling (software-WebGL safe)
    let frameId = 0;
    let disposed = false;
    let renderBusy = false;
    let renderDirty = false;
    let prevTime = performance.now();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (gl && typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (status === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      } else {
        frameId = window.setTimeout(cb, 80);
      }
    }

    const rebuildChart = () => {
      disposeGroup(stageGroup);
      stageGroup.clear();
      animBars = [];
      hitMeshes = [];
      hoveredMesh = null;
      barClock = 0;
      barsSettled = false;

      if (data.length === 0 || series.length === 0) return;

      const count = data.length;
      const seriesCount = series.length;
      const spacing = count > 8 ? 1.05 : count > 5 ? 1.28 : 1.75;
      const spanX = Math.max(6.2, count * spacing + 1.8);
      const spanZ = mode === 'grouped' ? Math.max(3.6, seriesCount * 1.15 + 1.8) : 3.8;
      const maxBarH = 4.6;

      // Determine scale maximum
      let maxVal = 0;
      for (const d of data) {
        if (mode === 'stacked') {
          const sum = series.reduce((a, s) => a + Math.max(0, d.values[s.key] || 0), 0);
          if (sum > maxVal) maxVal = sum;
        } else {
          for (const s of series) {
            const v = Math.max(0, d.values[s.key] || 0);
            if (v > maxVal) maxVal = v;
          }
        }
      }
      if (maxVal <= 0) maxVal = 1;

      stateRef.current.spanX = spanX;
      stateRef.current.maxHeight = maxBarH;

      // Studio Stage Pedestal (2-layer plinth for rich grounding)
      const baseGeo = new THREE.BoxGeometry(spanX + 0.5, 0.28, spanZ + 0.5);
      const baseMat = new THREE.MeshStandardMaterial({
        color: '#13281F',
        roughness: 0.72,
        metalness: 0.2,
      });
      const baseMesh = new THREE.Mesh(baseGeo, baseMat);
      baseMesh.position.y = -0.15;
      baseMesh.receiveShadow = true;
      stageGroup.add(baseMesh);

      const trimGeo = new THREE.BoxGeometry(spanX + 0.62, 0.05, spanZ + 0.62);
      const trimMat = new THREE.MeshStandardMaterial({
        color: '#0F766E',
        roughness: 0.3,
        metalness: 0.65,
        emissive: '#064E3B',
        emissiveIntensity: 0.35,
      });
      const trimMesh = new THREE.Mesh(trimGeo, trimMat);
      trimMesh.position.y = -0.02;
      stageGroup.add(trimMesh);

      // Floor subtle grid lines (polygonOffset to prevent Z-fighting)
      const gridMat = new THREE.LineBasicMaterial({
        color: '#2C5646',
        transparent: true,
        opacity: 0.45,
      });
      const gridPoints: THREE.Vector3[] = [];
      const zBack = -spanZ * 0.46;
      const zFront = spanZ * 0.46;
      const xLeft = -spanX * 0.48;
      const xRight = spanX * 0.48;

      for (let i = 0; i <= 4; i++) {
        const y = (i / 4) * maxBarH;
        // Back wall horizontal guide line
        gridPoints.push(new THREE.Vector3(xLeft, y, zBack));
        gridPoints.push(new THREE.Vector3(xRight, y, zBack));

        // Left wall guide tick
        gridPoints.push(new THREE.Vector3(xLeft, y, zBack));
        gridPoints.push(new THREE.Vector3(xLeft, y, zFront));

        // Tick label sprite on left-back corner
        if (i > 0) {
          const tickVal = (maxVal * i) / 4;
          const labelText = isDecimal ? fmtDec(tickVal, tickVal < 10 ? 1 : 0) : fmtCompact(tickVal);
          const tex = makeTextTexture(labelText, {
            color: '#99C7B7',
            fontSize: 28,
            width: 160,
            height: 48,
            maxAnisotropy: maxAniso,
          });
          const spMat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
          const sprite = new THREE.Sprite(spMat);
          sprite.position.set(xLeft - 0.85, y, zBack);
          sprite.scale.set(1.4, 0.42, 1);
          stageGroup.add(sprite);
        }
      }
      const gridGeo = new THREE.BufferGeometry().setFromPoints(gridPoints);
      const gridLines = new THREE.LineSegments(gridGeo, gridMat);
      stageGroup.add(gridLines);

      // Subtle translucent back plane for depth readability
      const backPlaneGeo = new THREE.PlaneGeometry(spanX * 0.96, maxBarH);
      const backPlaneMat = new THREE.MeshStandardMaterial({
        color: '#10241C',
        roughness: 0.9,
        metalness: 0.1,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
      });
      const backPlane = new THREE.Mesh(backPlaneGeo, backPlaneMat);
      backPlane.position.set(0, maxBarH * 0.5, zBack - 0.03);
      stageGroup.add(backPlane);

      // Build composite 3-part 3D columns per datum
      const colW = mode === 'stacked' ? Math.min(0.92, spacing * 0.6) : Math.min(0.56, (spacing * 0.68) / Math.max(1, seriesCount * 0.5));
      const colDepth = mode === 'stacked' ? colW : Math.min(0.62, spanZ * 0.25);

      // Shared base geometries per build
      const unitShaftGeo = new THREE.BoxGeometry(colW, 1, colDepth);
      unitShaftGeo.translate(0, 0.5, 0); // Bottom-center pivot!
      const capGeo = new THREE.BoxGeometry(colW * 1.06, 0.06, colDepth * 1.06);
      capGeo.translate(0, 0.03, 0);
      const plinthGeo = new THREE.BoxGeometry(colW * 1.12, 0.07, colDepth * 1.12);
      plinthGeo.translate(0, 0.035, 0);

      data.forEach((d, cIdx) => {
        const xCenter = (cIdx - (count - 1) / 2) * spacing;
        const isHighlighted = Boolean(
          d.highlight || (highlightLabel && d.label.toLowerCase() === highlightLabel.toLowerCase())
        );
        const catTotal = series.reduce((a, s) => a + Math.max(0, d.values[s.key] || 0), 0);

        // X-axis label flat on pedestal front edge
        const labelTex = makeTextTexture(d.label, {
          color: isHighlighted ? '#FDE68A' : '#E2F5EF',
          bgColor: isHighlighted ? 'rgba(217, 119, 6, 0.35)' : undefined,
          fontSize: count > 8 ? 28 : 32,
          width: 220,
          height: 60,
          maxAnisotropy: maxAniso,
        });
        const labelGeo = new THREE.PlaneGeometry(Math.min(1.5, spacing * 0.94), 0.44);
        const labelMat = new THREE.MeshBasicMaterial({
          map: labelTex,
          transparent: true,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -1,
        });
        const labelMesh = new THREE.Mesh(labelGeo, labelMat);
        labelMesh.rotation.x = -Math.PI * 0.5;
        labelMesh.position.set(xCenter, 0.025, spanZ * 0.42);
        stageGroup.add(labelMesh);

        if (mode === 'stacked') {
          let stackY = 0;
          let topSpriteAdded = false;
          series.forEach((s, sIdx) => {
            const rawVal = Math.max(0, d.values[s.key] || 0);
            if (rawVal <= 0) return;
            const h = Math.max(0.06, (rawVal / maxVal) * maxBarH);
            const hexColor = isHighlighted && sIdx === series.length - 1 ? '#F59E0B' : s.color;
            const colGroup = new THREE.Group();
            colGroup.position.set(xCenter, stackY, 0);

            const shaftMat = new THREE.MeshStandardMaterial({
              color: hexColor,
              roughness: 0.34,
              metalness: 0.18,
              emissive: hexColor,
              emissiveIntensity: isHighlighted ? 0.25 : 0.05,
            });
            const shaft = new THREE.Mesh(unitShaftGeo, shaftMat);
            shaft.scale.set(1, h, 1);
            shaft.castShadow = !isSoftwareGl;
            shaft.receiveShadow = true;
            colGroup.add(shaft);

            const capMat = new THREE.MeshStandardMaterial({
              color: '#FFFFFF',
              roughness: 0.18,
              metalness: 0.55,
              transparent: true,
              opacity: 0.28,
            });
            const cap = new THREE.Mesh(capGeo, capMat);
            cap.position.y = h - 0.03;
            colGroup.add(cap);

            // Grounded collar only on bottom segment
            if (stackY === 0) {
              const pMat = new THREE.MeshStandardMaterial({
                color: '#1E3A2F',
                roughness: 0.5,
                metalness: 0.45,
              });
              const plinth = new THREE.Mesh(plinthGeo, pMat);
              colGroup.add(plinth);
            }

            stageGroup.add(colGroup);
            hitMeshes.push(shaft);

            const item: AnimatedBarItem = {
              group: colGroup,
              hitMesh: shaft,
              shaftMat,
              capMat,
              baseEmissive: new THREE.Color(hexColor),
              targetY: stackY,
              targetScaleY: h,
              currentProgress: 0,
              delay: cIdx * 0.055 + sIdx * 0.035,
              hoverBoost: 0,
              meta: {
                category: d.fullLabel || d.label,
                seriesLabel: s.label,
                color: hexColor,
                value: rawVal,
                totalCategory: catTotal,
              },
            };
            shaft.userData.barItem = item;
            animBars.push(item);

            stackY += h + 0.025;
            if (sIdx === series.length - 1 || stackY >= (catTotal / maxVal) * maxBarH) {
              if (showValueCaps && !topSpriteAdded && catTotal > 0) {
                topSpriteAdded = true;
                const valTex = makeTextTexture(
                  isDecimal ? fmtDec(catTotal, catTotal < 10 ? 1 : 0) : fmtCompact(catTotal),
                  {
                    color: '#FFFFFF',
                    bgColor: 'rgba(20, 38, 30, 0.72)',
                    fontSize: 28,
                    width: 150,
                    height: 46,
                    maxAnisotropy: maxAniso,
                  }
                );
                const valMat = new THREE.SpriteMaterial({ map: valTex, transparent: true, depthWrite: false });
                const valSp = new THREE.Sprite(valMat);
                valSp.position.set(xCenter, stackY + 0.34, 0);
                valSp.scale.set(1.02, 0.32, 1);
                stageGroup.add(valSp);
              }
            }
          });
        } else {
          // Grouped mode: arranged cleanly along Z-axis (front-to-back) or side-by-side along X
          const groupAlongZ = seriesCount <= 2;
          series.forEach((s, sIdx) => {
            const rawVal = Math.max(0, d.values[s.key] || 0);
            const h = rawVal > 0 ? Math.max(0.08, (rawVal / maxVal) * maxBarH) : 0.02;
            const zPos = groupAlongZ ? (sIdx - (seriesCount - 1) / 2) * (colDepth + 0.24) : 0;
            const xPos = groupAlongZ
              ? xCenter
              : xCenter + (sIdx - (seriesCount - 1) / 2) * (colW + 0.08);
            const hexColor = isHighlighted && sIdx === seriesCount - 1 ? '#F59E0B' : s.color;

            const colGroup = new THREE.Group();
            colGroup.position.set(xPos, 0, zPos);

            const plinthMat = new THREE.MeshStandardMaterial({
              color: '#1E3A2F',
              roughness: 0.55,
              metalness: 0.45,
            });
            const plinth = new THREE.Mesh(plinthGeo, plinthMat);
            colGroup.add(plinth);

            const shaftMat = new THREE.MeshStandardMaterial({
              color: hexColor,
              roughness: 0.3,
              metalness: 0.22,
              emissive: hexColor,
              emissiveIntensity: isHighlighted ? 0.3 : 0.06,
            });
            const shaft = new THREE.Mesh(unitShaftGeo, shaftMat);
            shaft.scale.set(1, h, 1);
            shaft.castShadow = !isSoftwareGl;
            shaft.receiveShadow = true;
            colGroup.add(shaft);

            const capMat = new THREE.MeshStandardMaterial({
              color: isHighlighted ? '#FDE68A' : '#FFFFFF',
              roughness: 0.16,
              metalness: 0.72,
              transparent: true,
              opacity: isHighlighted ? 0.75 : 0.35,
            });
            const cap = new THREE.Mesh(capGeo, capMat);
            cap.position.y = h - 0.03;
            colGroup.add(cap);

            // Tiny crisp cap label only for front/primary series
            if (showValueCaps && sIdx === seriesCount - 1 && rawVal > 0 && count <= 10) {
              const valTex = makeTextTexture(
                isDecimal ? fmtDec(rawVal, rawVal < 10 ? 1 : 0) : fmtCompact(rawVal),
                {
                  color: isHighlighted ? '#FDE68A' : '#E2F5EF',
                  fontSize: 28,
                  width: 140,
                  height: 44,
                  maxAnisotropy: maxAniso,
                }
              );
              const valMat = new THREE.SpriteMaterial({ map: valTex, transparent: true, depthWrite: false });
              const valSp = new THREE.Sprite(valMat);
              valSp.position.set(0, h + 0.34, 0);
              valSp.scale.set(0.95, 0.3, 1);
              colGroup.add(valSp);
            }

            stageGroup.add(colGroup);
            hitMeshes.push(shaft);

            const item: AnimatedBarItem = {
              group: colGroup,
              hitMesh: shaft,
              shaftMat,
              capMat,
              baseEmissive: new THREE.Color(hexColor),
              targetY: 0,
              targetScaleY: h,
              currentProgress: 0,
              delay: cIdx * 0.055 + sIdx * 0.04,
              hoverBoost: 0,
              meta: {
                category: d.fullLabel || d.label,
                seriesLabel: s.label,
                color: hexColor,
                value: rawVal,
                totalCategory: catTotal,
              },
            };
            shaft.userData.barItem = item;
            animBars.push(item);
          });
        }
      });

      // Set camera preset smoothly
      const targetPreset = getPresetVectors(stateRef.current.preset, spanX, maxBarH);
      camera.position.set(...targetPreset.pos);
      controls.target.set(...targetPreset.target);
      controls.update();
    };

    const runRaycast = () => {
      if (!lastPointerEvent || hitMeshes.length === 0) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((lastPointerEvent.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((lastPointerEvent.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(hitMeshes, false);
      if (hits.length > 0) {
        const hitMesh = hits[0].object as THREE.Mesh;
        hoveredMesh = hitMesh;
        const item = hitMesh.userData.barItem as AnimatedBarItem | undefined;
        if (item) {
          renderer.domElement.style.cursor = 'pointer';
          setHoverInfo({
            x: lastPointerEvent.clientX - rect.left,
            y: lastPointerEvent.clientY - rect.top,
            containerW: rect.width,
            ...item.meta,
          });
          return;
        }
      }
      hoveredMesh = null;
      renderer.domElement.style.cursor = 'grab';
      setHoverInfo(null);
    };

    const handlePointerMove = (e: PointerEvent) => {
      lastPointerEvent = e;
      const now = performance.now();
      if (now - lastRayTime < 40) return;
      lastRayTime = now;
      runRaycast();
      requestRender();
    };

    const handlePointerLeave = () => {
      lastPointerEvent = null;
      hoveredMesh = null;
      setHoverInfo(null);
      requestRender();
    };

    renderer.domElement.addEventListener('pointermove', handlePointerMove);
    renderer.domElement.addEventListener('pointerleave', handlePointerLeave);
    controls.addEventListener('change', () => requestRender());

    function requestRender() {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      const step = (now: number) => {
        if (disposed) return;
        renderDirty = false;
        const dt = Math.min(0.05, Math.max(0.001, (now - prevTime) / 1000));
        prevTime = now;

        let needsMoreFrames = false;

        // 1. Staggered spring rise animation on bars
        if (!barsSettled) {
          barClock += dt;
          let allDone = true;
          for (const b of animBars) {
            const elapsed = Math.max(0, barClock - b.delay);
            const t = Math.min(1, elapsed / 0.65);
            // Smooth easeOutBack subtle overshoot feel
            const c1 = 1.15;
            const c3 = c1 + 1;
            const eased =
              t >= 1 ? 1 : 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
            b.currentProgress = eased;
            const scaleVal = Math.max(0.001, b.targetScaleY * eased);
            b.hitMesh.scale.y = scaleVal;
            const cap = b.group.children.find((c) => c !== b.hitMesh && c.position.y > 0.01);
            if (cap && !(cap instanceof THREE.Sprite)) {
              cap.position.y = Math.max(0.01, scaleVal - 0.03);
            }
            if (mode === 'stacked') {
              b.group.position.y = b.targetY * Math.min(1, eased);
            }
            if (t < 1) allDone = false;
          }
          if (allDone) barsSettled = true;
          else needsMoreFrames = true;
        }

        // 2. Smooth hover glow + subtle lift
        for (const b of animBars) {
          const isHov = hoveredMesh === b.hitMesh;
          const targetBoost = isHov ? 1 : 0;
          if (Math.abs(b.hoverBoost - targetBoost) > 0.01) {
            b.hoverBoost = THREE.MathUtils.damp(b.hoverBoost, targetBoost, 12, dt);
            b.shaftMat.emissiveIntensity = 0.08 + b.hoverBoost * 0.52;
            b.hitMesh.scale.x = 1 + b.hoverBoost * 0.09;
            b.hitMesh.scale.z = 1 + b.hoverBoost * 0.09;
            needsMoreFrames = true;
          }
        }

        // 3. Smooth damped camera preset transitions
        if (stateRef.current.transitionActive) {
          const goal = getPresetVectors(
            stateRef.current.preset,
            stateRef.current.spanX,
            stateRef.current.maxHeight
          );
          _vec3Target.set(...goal.pos);
          _vec3Look.set(...goal.target);
          camera.position.x = THREE.MathUtils.damp(camera.position.x, _vec3Target.x, 6.5, dt);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, _vec3Target.y, 6.5, dt);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, _vec3Target.z, 6.5, dt);
          controls.target.x = THREE.MathUtils.damp(controls.target.x, _vec3Look.x, 6.5, dt);
          controls.target.y = THREE.MathUtils.damp(controls.target.y, _vec3Look.y, 6.5, dt);
          controls.target.z = THREE.MathUtils.damp(controls.target.z, _vec3Look.z, 6.5, dt);

          if (camera.position.distanceTo(_vec3Target) < 0.05) {
            stateRef.current.transitionActive = false;
          } else {
            needsMoreFrames = true;
          }
        }

        if (stateRef.current.autoRotate && !isSoftwareGl) {
          controls.autoRotate = true;
          needsMoreFrames = true;
        } else {
          controls.autoRotate = false;
        }

        controls.update();
        renderer.render(scene, camera);

        const done = () => {
          renderBusy = false;
          if (needsMoreFrames || renderDirty) {
            requestRender();
          }
        };

        if (isSoftwareGl) {
          afterDraw(done);
        } else {
          done();
        }
      };

      if (isSoftwareGl) {
        frameId = window.setTimeout(() => step(performance.now()), 0);
      } else {
        frameId = requestAnimationFrame(step);
      }
    }

    // Build initial chart
    rebuildChart();
    requestRender();

    // Expose control API for dock buttons
    controlsApiRef.current = {
      triggerPreset: (p) => {
        stateRef.current.preset = p;
        stateRef.current.transitionActive = true;
        requestRender();
      },
      setRotate: (v) => {
        stateRef.current.autoRotate = v;
        requestRender();
      },
      replayBars: () => {
        barClock = 0;
        barsSettled = false;
        requestRender();
      },
    };

    // Responsive ResizeObserver
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(260, entry.contentRect.width);
        camera.aspect = w / viewHeight;
        camera.updateProjectionMatrix();
        renderer.setSize(w, viewHeight);
        requestRender();
      }
    });
    ro.observe(container);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      controls.removeEventListener('start', handleControlStart);
      controls.dispose();
      renderer.domElement.removeEventListener('pointermove', handlePointerMove);
      renderer.domElement.removeEventListener('pointerleave', handlePointerLeave);
      disposeGroup(stageGroup);
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      controlsApiRef.current = null;
    };
    // Rebuild cleanly when underlying data signature changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataHash, height, showValueCaps]);

  const handlePreset = (p: CameraPreset) => {
    setPreset(p);
    controlsApiRef.current?.triggerPreset(p);
  };

  const handleToggleRotate = () => {
    setAutoRotate((prev) => {
      const next = !prev;
      controlsApiRef.current?.setRotate(next);
      return next;
    });
  };

  return (
    <div className="relative rounded-2xl overflow-hidden bg-[#0E1E17] border border-[#1E3B2F]">
      {/* Minimal Top Overlay Title (no floating side panels occluding center) */}
      {(title || subtitle) && (
        <div className="px-5 pt-4 pb-2 flex flex-wrap items-center justify-between gap-2">
          <div>
            {title && (
              <h3 className="font-display text-sm sm:text-base font-bold text-white flex items-center gap-2">
                <Box className="w-4 h-4 text-emerald-300 shrink-0" />
                {title}
              </h3>
            )}
            {subtitle && <p className="text-[11px] text-emerald-100/65 mt-0.5">{subtitle}</p>}
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-emerald-100/80">
            {series.slice(0, 5).map((s) => (
              <span key={s.key} className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: s.color }} />
                {s.label}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Isolated WebGL Canvas Mount */}
      <div className="relative w-full" style={{ height }}>
        <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

        {/* Dynamic Hover Tooltip (solid dark surface — zero backdrop-blur over WebGL!) */}
        {hoverInfo && (
          <div
            className="pointer-events-none absolute z-20 px-3 py-2 rounded-xl bg-[#102019] border border-emerald-400/30 text-white shadow-xl text-xs"
            style={{
              left: Math.min(
                Math.max(12, hoverInfo.x + 14),
                Math.max(12, hoverInfo.containerW - 210)
              ),
              top: Math.max(12, hoverInfo.y - 54),
            }}
          >
            <p className="font-bold text-white">{hoverInfo.category}</p>
            <div className="flex items-center gap-1.5 mt-1 text-emerald-100">
              <span
                className="w-2.5 h-2.5 rounded-sm shrink-0"
                style={{ backgroundColor: hoverInfo.color }}
              />
              <span>{hoverInfo.seriesLabel}:</span>
              <span className="font-num font-bold text-white">
                {isDecimal ? fmtDec(hoverInfo.value, 2) : fmtInt(hoverInfo.value)}
                {unitLabel ? ` ${unitLabel}` : ''}
              </span>
            </div>
            {mode === 'stacked' && hoverInfo.totalCategory > 0 && (
              <p className="text-[10px] text-emerald-200/75 font-num mt-0.5">
                Total kategori:{' '}
                {isDecimal ? fmtDec(hoverInfo.totalCategory, 2) : fmtInt(hoverInfo.totalCategory)}
                {unitLabel ? ` ${unitLabel}` : ''}
              </p>
            )}
          </div>
        )}

        {/* Unified Collapsible Bottom Control Dock */}
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 flex flex-col items-center max-w-[95%]">
          <button
            type="button"
            onClick={() => setDockOpen((v) => !v)}
            className="mb-1 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-t-md bg-[#12261D] border border-white/15 border-b-0 text-[10px] font-medium text-emerald-100/80 hover:text-white transition-colors cursor-pointer"
          >
            {dockOpen ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
            {dockOpen ? 'Sembunyikan' : 'Kontrol 3D'}
          </button>

          {dockOpen && (
            <div className="flex items-center gap-1 px-2 py-1.5 rounded-xl bg-[#12261D]/95 border border-white/15 shadow-lg overflow-x-auto max-w-full">
              {(
                [
                  { id: 'iso', label: '3D' },
                  { id: 'front', label: 'Depan' },
                  { id: 'side', label: 'Samping' },
                  { id: 'top', label: 'Atas' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handlePreset(item.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    preset === item.id
                      ? 'bg-[#0F766E] text-white'
                      : 'text-emerald-100/75 hover:text-white hover:bg-white/10'
                  }`}
                >
                  {item.label}
                </button>
              ))}

              <span aria-hidden="true" className="w-px h-4 bg-white/15 mx-1 shrink-0" />

              <button
                type="button"
                onClick={handleToggleRotate}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  autoRotate
                    ? 'bg-amber-500 text-[#14261E]'
                    : 'text-emerald-100/75 hover:text-white hover:bg-white/10'
                }`}
              >
                {autoRotate ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                Putar
              </button>

              <button
                type="button"
                onClick={() => setReplayNonce((n) => n + 1)}
                title="Putar ulang animasi grafik 3D"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold text-emerald-100/75 hover:text-white hover:bg-white/10 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Ulang
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="px-5 py-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px] text-emerald-100/55">
        <span>Geser untuk memutar sudut · Scroll untuk zoom</span>
        <span>Arahkan kursor ke batang untuk nilai detail</span>
      </div>
    </div>
  );
}
