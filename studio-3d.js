/**
 * Aero 3D Studio & Live CAD Inspection Engine
 * - ATR 72-600 CATIA V5 STL with automated outward-normal correction (fixing inverted CAD winding)
 *   and real ANSYS Fluent CFD actuator-disk contour textures (Inactive Dark-Blue vs. Active Swirl).
 * - Complete CATIA V5 GE90 High-Bypass Turbofan GLB with concentric axial rotation
 *   of the Spinner + 22 Wide-Chord Fan Blades and LPC/HPC/HPT rotors, X-Ray/Open-Core cutaway,
 *   and full combustor + LPT + exhaust tail cone geometry.
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

/**
 * Verify and fix closed/STL triangle winding so normals always point outward.
 * Prevents the "hollowed-out / inside-out" artifact when CAD STLs export inward winding.
 */
function ensureOutwardNormals(geometry) {
  const pos = geometry.attributes.position;
  if (!pos) return;
  const arr = pos.array;
  let signedVol = 0;
  for (let i = 0; i < arr.length; i += 9) {
    const x1 = arr[i], y1 = arr[i + 1], z1 = arr[i + 2];
    const x2 = arr[i + 3], y2 = arr[i + 4], z2 = arr[i + 5];
    const x3 = arr[i + 6], y3 = arr[i + 7], z3 = arr[i + 8];
    signedVol +=
      (x1 * (y2 * z3 - y3 * z2) +
        y1 * (z2 * x3 - z3 * x2) +
        z1 * (x2 * y3 - x3 * y2)) /
      6.0;
  }
  if (signedVol < 0) {
    for (let i = 0; i < arr.length; i += 9) {
      const tx = arr[i + 3];
      const ty = arr[i + 4];
      const tz = arr[i + 5];
      arr[i + 3] = arr[i + 6];
      arr[i + 4] = arr[i + 7];
      arr[i + 5] = arr[i + 8];
      arr[i + 6] = tx;
      arr[i + 7] = ty;
      arr[i + 8] = tz;
    }
    pos.needsUpdate = true;
  }
  geometry.computeVertexNormals();
}

/**
 * Load Joseph's ANSYS Fluent CFD actuator-disk contour sheet (882x372) and crop into two
 * clean, transparent-background circular CanvasTextures:
 * - inactive: dark-blue/violet radial distribution (left plot: x=112, y=74, 214x214)
 * - active:   vivid orange-yellow-cyan swirl velocity map (right plot: x=559, y=74, 214x214)
 */
function loadActuatorDiskTextures(url, onReady) {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    const cropCircleTexture = (sx, sy, sw, sh) => {
      const size = 512;
      const cvs = document.createElement('canvas');
      cvs.width = size;
      cvs.height = size;
      const ctx = cvs.getContext('2d');
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, size, size);

      const idata = ctx.getImageData(0, 0, size, size);
      const d = idata.data;
      const half = size * 0.5;
      for (let y = 0; y < size; y++) {
        const dy = y - half;
        for (let x = 0; x < size; x++) {
          const dx = x - half;
          const r = Math.hypot(dx, dy) / half;
          const idx = (y * size + x) * 4;
          const red = d[idx], grn = d[idx + 1], blu = d[idx + 2];

          // Cut out outer whitespace + inner spinner hub hole + near-white backdrop
          if (r > 0.985 || r < 0.14 || (red > 240 && grn > 240 && blu > 240)) {
            d[idx + 3] = 0;
          } else {
            let alpha = d[idx + 3];
            if (r > 0.955) {
              alpha = Math.round(alpha * ((0.985 - r) / 0.03));
            } else if (r < 0.165) {
              alpha = Math.round(alpha * ((r - 0.14) / 0.025));
            }
            d[idx + 3] = alpha;
          }
        }
      }
      ctx.putImageData(idata, 0, 0);

      const tex = new THREE.CanvasTexture(cvs);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      tex.needsUpdate = true;
      return tex;
    };

    const inactive = cropCircleTexture(112, 74, 214, 214);
    const active = cropCircleTexture(559, 74, 214, 214);
    onReady({ inactive, active });
  };
  img.src = url;
}

/**
 * Create an actuator-disk CFD assembly (front/aft contour disks + outer rim halo + helical slipstream ribbons)
 * centered accurately on an ATR 72-600 wing-nacelle propeller plane.
 */
function createPropSlipstream(xOffset, yOffset, zCenter, length, radius, spinDir = 1) {
  const group = new THREE.Group();
  group.position.set(xOffset, yOffset, zCenter);

  // Dual proud circular contour faces (±0.105 avoids z-fighting against STL disk spanning Z=[1.36, 1.52])
  const diskGroup = new THREE.Group();
  const diskGeo = new THREE.CircleGeometry(radius, 64);
  const diskMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.94,
    side: THREE.DoubleSide,
    depthWrite: false
  });
  const frontDisk = new THREE.Mesh(diskGeo, diskMat);
  frontDisk.position.z = 0.105;
  const aftDisk = new THREE.Mesh(diskGeo, diskMat);
  aftDisk.position.z = -0.105;
  aftDisk.rotation.y = Math.PI;
  diskGroup.add(frontDisk, aftDisk);
  group.add(diskGroup);

  // Subtle glowing actuator rim halo (shown on active propeller)
  const rimGeo = new THREE.TorusGeometry(radius, 0.02, 12, 64);
  const rimMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.62,
    blending: THREE.AdditiveBlending
  });
  const rim = new THREE.Mesh(rimGeo, rimMat);
  rim.position.z = 0.0;
  group.add(rim);

  // Helical slipstream ribbons trailing aft (-Z over wing-nacelle junction)
  const ribbonGroup = new THREE.Group();
  const strandCount = 6;
  for (let s = 0; s < strandCount; s++) {
    const baseAngle = (s / strandCount) * Math.PI * 2;
    const pts = [];
    const steps = 42;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const angle = baseAngle + spinDir * t * Math.PI * 2.4;
      const r = radius * (0.88 - 0.16 * Math.sin(t * Math.PI * 0.65)) * (0.76 + 0.24 * (s % 2));
      const z = -t * length;
      pts.push(new THREE.Vector3(Math.cos(angle) * r, Math.sin(angle) * r, z));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const tubeGeo = new THREE.TubeGeometry(curve, 48, 0.014, 6, false);
    const tubeMat = new THREE.MeshBasicMaterial({
      color: s % 2 === 0 ? 0x38bdf8 : 0x60a5fa,
      transparent: true,
      opacity: s % 2 === 0 ? 0.56 : 0.34,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    ribbonGroup.add(new THREE.Mesh(tubeGeo, tubeMat));
  }
  group.add(ribbonGroup);

  group.userData = {
    diskGroup,
    diskMat,
    ribbonGroup,
    rim,
    spinDir,
    isActive: true
  };
  return group;
}

/**
 * Create subtle intake & bypass aerodynamic flow ribbons sized for the normalized GE90 GLB.
 */
function createTurbofanFlowRibbons() {
  const flowGroup = new THREE.Group();
  const flowCount = 8;
  for (let i = 0; i < flowCount; i++) {
    const angle = (i / flowCount) * Math.PI * 2;
    const pts = [];
    for (let k = 0; k <= 36; k++) {
      const t = k / 36;
      const z = -3.3 + t * 6.8;
      const swirl = angle + Math.max(0, t - 0.22) * 1.15;
      const r =
        t < 0.22
          ? 1.48 - t * 1.05
          : t < 0.72
            ? 1.24 - Math.sin((t - 0.22) * Math.PI) * 0.16
            : 1.05 - (t - 0.72) * 1.1;
      pts.push(new THREE.Vector3(Math.cos(swirl) * r, Math.sin(swirl) * r, z));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const tube = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 44, 0.012, 6, false),
      new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0x38bdf8 : 0x60a5fa,
        transparent: true,
        opacity: 0.36,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      })
    );
    flowGroup.add(tube);
  }
  return flowGroup;
}

/**
 * Create a military turbofan afterburner Mach-diamond plasma plume aft of the EJ200 nozzle (+Z).
 */
function createAfterburnerPlume(zStart = 2.55, length = 1.75, radius = 0.42) {
  const plume = new THREE.Group();
  plume.position.set(0, 0.05, 0);

  const coreGeo = new THREE.CylinderGeometry(radius * 0.48, 0.02, length * 0.78, 32, 1, true);
  coreGeo.rotateX(Math.PI / 2);
  const coreMat = new THREE.MeshBasicMaterial({
    color: 0xffc66e,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  const core = new THREE.Mesh(coreGeo, coreMat);
  core.position.z = zStart + length * 0.39;

  const outerGeo = new THREE.CylinderGeometry(radius * 0.85, radius * 0.14, length, 32, 1, true);
  outerGeo.rotateX(Math.PI / 2);
  const outerMat = new THREE.MeshBasicMaterial({
    color: 0x60a5fa,
    transparent: true,
    opacity: 0.34,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  const outer = new THREE.Mesh(outerGeo, outerMat);
  outer.position.z = zStart + length * 0.5;

  const diamonds = [];
  for (let i = 0; i < 3; i++) {
    const r = radius * 0.38 * (1 - i * 0.2);
    const dGeo = new THREE.TorusGeometry(r, 0.02, 10, 32);
    const dMat = new THREE.MeshBasicMaterial({
      color: i === 0 ? 0xffdfb0 : 0xa78bfa,
      transparent: true,
      opacity: 0.62 - i * 0.14,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    const dMesh = new THREE.Mesh(dGeo, dMat);
    dMesh.position.z = zStart + 0.34 + i * 0.42;
    plume.add(dMesh);
    diamonds.push(dMesh);
  }

  plume.add(outer, core);
  plume.userData = { core, outer, diamonds };
  return plume;
}

/**
 * Initialize a full Aero Studio 3D Viewport on a given stage element.
 */
export function initAeroStudioViewport(config) {
  const {
    stage,
    loadingEl,
    statusEl,
    sceneType = 'atr72', // 'atr72' | 'turbofan' | 'ej200' | 'hybrid'
    stlUrl = '',
    ge90Url = 'assets/ge90-assembly.glb?v=4',
    ej200Url = 'assets/ej200-assembly.glb?v=1',
    diskMapUrl = 'assets/atr72-disk-distributions.png',
    defaultCutaway = true
  } = config;

  if (!stage) return null;

  const scene = new THREE.Scene();
  const isMobile = window.matchMedia('(pointer: coarse)').matches || window.innerWidth <= 768;
  stage.style.touchAction = 'none';

  const camera = new THREE.PerspectiveCamera(
    38,
    Math.max(stage.clientWidth, 1) / Math.max(stage.clientHeight, 1),
    0.05,
    250
  );

  const renderer = new THREE.WebGLRenderer({
    antialias: !isMobile,
    alpha: true,
    powerPreference: 'high-performance'
  });
  const baseDpr = Math.min(window.devicePixelRatio || 1, isMobile ? 1.2 : 1.75);
  renderer.setPixelRatio(baseDpr);
  renderer.setSize(stage.clientWidth, stage.clientHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  renderer.shadowMap.enabled = !isMobile;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.style.touchAction = 'none';
  stage.insertBefore(renderer.domElement, stage.firstChild);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.78;

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.055;
  controls.minDistance = 3.0;
  controls.maxDistance = 24;
  controls.maxPolarAngle = Math.PI * 0.64;
  const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  controls.autoRotate = !prefersReduced;
  controls.autoRotateSpeed = 0.65;
  controls.target.set(0, 0.1, 0);

  controls.addEventListener('start', () => {
    window.dispatchEvent(new Event('aero-3d-interact-start'));
    if (isMobile) {
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 0.9));
    }
  });
  controls.addEventListener('end', () => {
    window.dispatchEvent(new Event('aero-3d-interact-end'));
    if (isMobile) {
      renderer.setPixelRatio(baseDpr);
    }
  });

  // Studio 3-Point + Aerodynamic Rim Lighting Rig (Current Dark theme)
  const hemi = new THREE.HemisphereLight(0xdbeafe, 0x090e1a, 0.72);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight(0xf8fafc, 2.5);
  keyLight.position.set(9, 13, 9);
  keyLight.castShadow = !isMobile;
  if (!isMobile) {
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.bias = -0.0005;
  }
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0x60a5fa, 2.0);
  rimLight.position.set(-11, 6, -9);
  scene.add(rimLight);

  const cyanFill = new THREE.DirectionalLight(0x38bdf8, 0.95);
  cyanFill.position.set(3, -5, 8);
  scene.add(cyanFill);

  // Reflective Dark-Slate Studio Turntable Floor + Polar Reference Ring
  const floorGroup = new THREE.Group();
  const floorMat = new THREE.MeshStandardMaterial({
    color: 0x070b14,
    metalness: 0.72,
    roughness: 0.32,
    transparent: true,
    opacity: 0.78
  });
  const floorDisk = new THREE.Mesh(new THREE.CircleGeometry(11.5, 72), floorMat);
  floorDisk.rotation.x = -Math.PI / 2;
  floorDisk.position.y = -2.05;
  floorDisk.receiveShadow = true;
  floorGroup.add(floorDisk);

  const grid = new THREE.GridHelper(18, 28, 0x3b82f6, 0x172033);
  grid.position.y = -2.04;
  grid.material.opacity = 0.28;
  grid.material.transparent = true;
  floorGroup.add(grid);

  const telemetryRing = new THREE.Mesh(
    new THREE.RingGeometry(4.65, 4.72, 96),
    new THREE.MeshBasicMaterial({
      color: 0x60a5fa,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide
    })
  );
  telemetryRing.rotation.x = -Math.PI / 2;
  telemetryRing.position.y = -2.03;
  floorGroup.add(telemetryRing);
  scene.add(floorGroup);

  // Shared PBR Material Library (lightweight MeshStandardMaterial on mobile; Physical clearcoat on desktop)
  const makeSurfaceMat = (opts, clearcoat = 0, clearcoatRoughness = 0.2) =>
    isMobile
      ? new THREE.MeshStandardMaterial(opts)
      : new THREE.MeshPhysicalMaterial({ ...opts, clearcoat, clearcoatRoughness });

  const atrMaterials = {
    solid: makeSurfaceMat({
      color: 0xdce6f2,
      metalness: 0.76,
      roughness: 0.26,
      side: THREE.DoubleSide
    }, 0.35, 0.22),
    carbon: makeSurfaceMat({
      color: 0x1e293b,
      metalness: 0.62,
      roughness: 0.34,
      side: THREE.DoubleSide
    }, 0.55, 0.18),
    wireframe: new THREE.MeshStandardMaterial({
      color: 0x60a5fa,
      metalness: 0.25,
      roughness: 0.35,
      wireframe: true
    }),
    xray: makeSurfaceMat({
      color: 0x38bdf8,
      metalness: 0.12,
      roughness: 0.14,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      side: THREE.DoubleSide
    })
  };

  const turboMaterials = {
    nacelle: makeSurfaceMat({
      color: 0xd6e1ee,
      metalness: 0.82,
      roughness: 0.22,
      side: THREE.DoubleSide
    }, 0.45, 0.16),
    fanTitanium: makeSurfaceMat({
      color: 0x4f6179,
      metalness: 0.86,
      roughness: 0.22,
      side: THREE.DoubleSide
    }, 0.5, 0.14),
    coreRotor: makeSurfaceMat({
      color: 0xc9b48f,
      metalness: 0.88,
      roughness: 0.24,
      side: THREE.DoubleSide
    }),
    coreStatic: makeSurfaceMat({
      color: 0x8ea0b6,
      metalness: 0.88,
      roughness: 0.26,
      side: THREE.DoubleSide
    }),
    carbon: makeSurfaceMat({
      color: 0x1e293b,
      metalness: 0.60,
      roughness: 0.34,
      side: THREE.DoubleSide
    }, 0.45, 0.22)
  };

  // Scene Containers
  const atrGroup = new THREE.Group();
  const turboGroup = new THREE.Group();
  const ej200Group = new THREE.Group();
  scene.add(atrGroup, turboGroup, ej200Group);

  let atrMesh = null;
  let slipLeft = null;
  let slipRight = null;
  let diskTextures = null;
  let slipstreamMode = 'oei'; // 'oei' | 'symmetric' | 'off'
  let activeSubject =
    sceneType === 'turbofan' ? 'turbofan' : sceneType === 'ej200' ? 'ej200' : 'atr72';
  let currentLightPreset = 'studio';

  let ge90FlowGroup = null;
  let ge90FanNode = null;
  let ge90CoreRotorsNode = null;
  let ge90CoreStaticNode = null;
  let ge90InnerCasingsNode = null;
  let ge90OuterNacelleNode = null;

  let ej200AfterburnerGroup = null;
  let ej200FanNode = null;
  let ej200CoreRotorsNode = null;
  let ej200NozzleStaticNode = null;
  let ej200CasingsNode = null;

  let ge90CasingMode = defaultCutaway ? 'xray' : 'solid'; // 'solid' | 'xray' | 'hidden'
  let ge90CurrentMatMode = 'solid';

  const RPM_MODES = [
    { scale: 1.0, label: 'Fan: Cruise (1×)', active: true },
    { scale: 2.2, label: 'Fan: Take-Off (2.2×)', active: true },
    { scale: 0.3, label: 'Fan: Slow-Mo (0.3×)', active: true },
    { scale: 0.0, label: 'Fan: Paused (0×)', active: false }
  ];
  let rpmIdx = prefersReduced ? 3 : 0;

  const CAM_PRESETS = {
    atr72: {
      hero: { pos: new THREE.Vector3(6.8, 3.3, 8.0), target: new THREE.Vector3(0, 0.05, 0) },
      nose: { pos: new THREE.Vector3(0.15, 0.85, 10.4), target: new THREE.Vector3(0, 0.05, 0) },
      top: { pos: new THREE.Vector3(0.01, 12.2, 0.2), target: new THREE.Vector3(0, 0, 0) }
    },
    turbofan: {
      hero: { pos: new THREE.Vector3(5.6, 2.2, -5.6), target: new THREE.Vector3(0, 0.05, 0) },
      nose: { pos: new THREE.Vector3(0.08, 0.18, -6.5), target: new THREE.Vector3(0, 0.05, 0) },
      top: { pos: new THREE.Vector3(5.2, 2.0, 5.4), target: new THREE.Vector3(0, 0.05, 0.2) }
    },
    ej200: {
      hero: { pos: new THREE.Vector3(6.2, 2.2, -5.0), target: new THREE.Vector3(0, 0.05, 0.0) },
      nose: { pos: new THREE.Vector3(0.08, 0.18, -5.6), target: new THREE.Vector3(0, 0.05, -0.8) },
      top: { pos: new THREE.Vector3(3.6, 1.3, 4.6), target: new THREE.Vector3(0, 0.05, 2.1) }
    }
  };

  function applyCameraPreset(presetName) {
    const bank = CAM_PRESETS[activeSubject] || CAM_PRESETS.atr72;
    const preset = bank[presetName] || bank.hero;
    camera.position.copy(preset.pos);
    // Pull back slightly on portrait / narrow mobile viewports so long wingspans & engine casings never crop at side edges
    const aspect = Math.max(stage.clientWidth, 1) / Math.max(stage.clientHeight, 1);
    if (aspect < 1.15) {
      const pull = Math.min(1.65, 1.15 / Math.max(aspect, 0.72));
      camera.position.sub(preset.target).multiplyScalar(pull).add(preset.target);
    }
    controls.target.copy(preset.target);
    controls.update();
  }

  function applySlipstreamMode(mode) {
    slipstreamMode = mode;
    if (!slipLeft || !slipRight) return;

    const configureDisk = (grp, enabled, active) => {
      grp.visible = enabled;
      grp.userData.isActive = active;
      grp.userData.ribbonGroup.visible = active;
      grp.userData.rim.visible = active;
      if (diskTextures) {
        grp.userData.diskMat.map = active ? diskTextures.active : diskTextures.inactive;
        grp.userData.diskMat.needsUpdate = true;
      }
    };

    if (mode === 'off') {
      configureDisk(slipLeft, false, false);
      configureDisk(slipRight, false, false);
    } else if (mode === 'symmetric') {
      configureDisk(slipLeft, true, true);
      configureDisk(slipRight, true, true);
    } else {
      // OEI Climb: one engine operative (active swirl velocity map), opposite engine feathered (inactive blue map)
      configureDisk(slipLeft, true, false);
      configureDisk(slipRight, true, true);
    }
  }

  function applyGe90Appearance() {
    const isWire = ge90CurrentMatMode === 'wireframe';
    const isXrayAll = ge90CurrentMatMode === 'xray';
    const isCarbon = ge90CurrentMatMode === 'carbon';

    const setGroupMaterial = (node, defaultMat, visible = true) => {
      if (!node) return;
      node.visible = visible;
      const mat = isWire ? atrMaterials.wireframe : isXrayAll ? atrMaterials.xray : defaultMat;
      node.traverse(ch => {
        if (ch.isMesh) ch.material = mat;
      });
    };

    setGroupMaterial(ge90FanNode, isCarbon ? turboMaterials.carbon : turboMaterials.fanTitanium, true);
    setGroupMaterial(ge90CoreRotorsNode, isCarbon ? turboMaterials.fanTitanium : turboMaterials.coreRotor, true);
    setGroupMaterial(ge90CoreStaticNode, isCarbon ? turboMaterials.fanTitanium : turboMaterials.coreStatic, true);

    const casingVisible = ge90CasingMode !== 'hidden';
    const casingMat =
      isWire
        ? atrMaterials.wireframe
        : isXrayAll || ge90CasingMode === 'xray'
          ? atrMaterials.xray
          : isCarbon
            ? turboMaterials.carbon
            : turboMaterials.nacelle;

    setGroupMaterial(ge90InnerCasingsNode, casingMat, casingVisible);
    setGroupMaterial(ge90OuterNacelleNode, casingMat, casingVisible);

    // Apply matching PBR materials & casing cutaway state to Eurojet EJ200
    setGroupMaterial(ej200FanNode, isCarbon ? turboMaterials.carbon : turboMaterials.fanTitanium, true);
    setGroupMaterial(ej200CoreRotorsNode, isCarbon ? turboMaterials.fanTitanium : turboMaterials.coreRotor, true);
    setGroupMaterial(ej200NozzleStaticNode, isCarbon ? turboMaterials.fanTitanium : turboMaterials.coreStatic, true);
    setGroupMaterial(ej200CasingsNode, casingMat, casingVisible);
  }

  function applyLightingPreset(preset) {
    currentLightPreset = preset;
    if (preset === 'tunnel') {
      scene.environmentIntensity = 0.42;
      keyLight.intensity = 1.35;
      keyLight.color.setHex(0xcbe5ff);
      rimLight.intensity = 3.2;
      rimLight.color.setHex(0x38bdf8);
      cyanFill.intensity = 1.85;
      renderer.toneMappingExposure = 1.24;
    } else {
      scene.environmentIntensity = 0.78;
      keyLight.intensity = 2.5;
      keyLight.color.setHex(0xf8fafc);
      rimLight.intensity = 2.0;
      rimLight.color.setHex(0x60a5fa);
      cyanFill.intensity = 0.95;
      renderer.toneMappingExposure = 1.18;
    }
  }

  function setSubjectVisibility() {
    atrGroup.visible = activeSubject === 'atr72';
    turboGroup.visible = activeSubject === 'turbofan';
    ej200Group.visible = activeSubject === 'ej200';
    applyCameraPreset('hero');
  }

  // Lazy on-demand asset loading per subject (prevents downloading ~21 MB upfront)
  const loadState = { atr72: 'idle', turbofan: 'idle', ej200: 'idle' };
  const LOAD_LABELS = {
    atr72: 'Loading ATR 72-600 3D CAD Studio…',
    turbofan: 'Loading Complete CATIA V5 GE90 Assembly…',
    ej200: 'Loading Complete CATIA V5 Eurojet EJ200…'
  };
  let nearViewport = !('IntersectionObserver' in window);
  let diskStarted = false;

  function showLoader(msg) {
    if (statusEl && msg) statusEl.textContent = msg;
    if (loadingEl) loadingEl.classList.remove('hidden');
  }

  function hideLoader() {
    if (loadingEl) loadingEl.classList.add('hidden');
  }

  function ensureDiskTextures() {
    if (diskStarted || !diskMapUrl) return;
    diskStarted = true;
    loadActuatorDiskTextures(diskMapUrl, texSet => {
      diskTextures = texSet;
      applySlipstreamMode(slipstreamMode);
    });
  }

  function ensureAtrLoaded() {
    if (!stlUrl) {
      loadState.atr72 = 'error';
      return;
    }
    if (loadState.atr72 !== 'idle') return;
    loadState.atr72 = 'loading';
    ensureDiskTextures();
    if (activeSubject === 'atr72') showLoader(LOAD_LABELS.atr72);

    const loader = new STLLoader();
    loader.load(
      stlUrl,
      geometry => {
        geometry.computeBoundingBox();
        const box = geometry.boundingBox;
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);

        const maxDim = Math.max(size.x, size.y, size.z) || 1;
        const scaleFactor = 8.4 / maxDim;
        geometry.translate(-center.x, -center.y, -center.z);
        geometry.scale(scaleFactor, scaleFactor, scaleFactor);

        // Fix inverted STL inward winding before computing smooth outward normals
        ensureOutwardNormals(geometry);

        atrMesh = new THREE.Mesh(geometry, atrMaterials.solid);
        atrMesh.rotation.x = -Math.PI / 2;
        atrMesh.position.y = 0.2;
        atrMesh.castShadow = !isMobile;
        atrMesh.receiveShadow = !isMobile;
        atrGroup.add(atrMesh);

        // Attach twin actuator disks at exact CATIA V5 coordinates (X = ±1.278, Y = -0.082, Z = 1.44)
        slipLeft = createPropSlipstream(-1.28, -0.08, 1.44, 3.8, 0.62, 1);
        slipRight = createPropSlipstream(1.28, -0.08, 1.44, 3.8, 0.62, 1);
        atrGroup.add(slipLeft, slipRight);
        applySlipstreamMode(slipstreamMode);

        loadState.atr72 = 'loaded';
        if (activeSubject === 'atr72') hideLoader();
      },
      xhr => {
        if (activeSubject === 'atr72' && xhr.total > 0 && statusEl) {
          const pct = Math.min(100, Math.round((xhr.loaded / xhr.total) * 100));
          statusEl.textContent = `Loading ATR 72-600 3D CAD Studio (${pct}%)…`;
        }
      },
      err => {
        console.error('STL load error:', err);
        loadState.atr72 = 'error';
        if (activeSubject === 'atr72') showLoader('Unable to load 3D STL geometry.');
      }
    );
  }

  function ensureGe90Loaded() {
    if (!ge90Url) {
      loadState.turbofan = 'error';
      return;
    }
    if (loadState.turbofan !== 'idle') return;
    loadState.turbofan = 'loading';
    if (activeSubject === 'turbofan') showLoader(LOAD_LABELS.turbofan);

    ge90FlowGroup = createTurbofanFlowRibbons();
    ge90FlowGroup.position.y = 0.05;
    turboGroup.add(ge90FlowGroup);

    const gltfLoader = new GLTFLoader();
    gltfLoader.load(
      ge90Url,
      gltf => {
        const model = gltf.scene;
        // Align CATIA V5 Y-axis longitudinal engine horizontally (Spinner -> -Z, Exhaust Cone -> +Z)
        model.rotation.x = Math.PI / 2;
        model.position.y = 0.05;

        model.traverse(child => {
          if (child.isMesh) {
            if (child.geometry && !child.geometry.attributes.normal) {
              child.geometry.computeVertexNormals();
            }
            child.castShadow = false;
            child.receiveShadow = false;
          }
          const name = child.name || '';
          if (name === 'GE90_Fan_Rotor') ge90FanNode = child;
          else if (name === 'GE90_Core_Rotors') ge90CoreRotorsNode = child;
          else if (name === 'GE90_Core_Static') ge90CoreStaticNode = child;
          else if (name === 'GE90_Inner_Casings') ge90InnerCasingsNode = child;
          else if (name === 'GE90_Outer_Nacelle') ge90OuterNacelleNode = child;
        });

        applyGe90Appearance();
        turboGroup.add(model);
        loadState.turbofan = 'loaded';
        if (activeSubject === 'turbofan') hideLoader();
      },
      xhr => {
        if (activeSubject === 'turbofan' && xhr.total > 0 && statusEl) {
          const pct = Math.min(100, Math.round((xhr.loaded / xhr.total) * 100));
          statusEl.textContent = `Loading Complete CATIA V5 GE90 Assembly (${pct}%)…`;
        }
      },
      err => {
        console.error('GE90 GLB load error:', err);
        loadState.turbofan = 'error';
        if (activeSubject === 'turbofan') showLoader('Unable to load GE90 3D assembly.');
      }
    );
  }

  function ensureEj200Loaded() {
    if (!ej200Url) {
      loadState.ej200 = 'error';
      return;
    }
    if (loadState.ej200 !== 'idle') return;
    loadState.ej200 = 'loading';
    if (activeSubject === 'ej200') showLoader(LOAD_LABELS.ej200);

    ej200AfterburnerGroup = createAfterburnerPlume(2.65, 2.05, 0.56);
    ej200Group.add(ej200AfterburnerGroup);

    const ejLoader = new GLTFLoader();
    ejLoader.load(
      ej200Url,
      gltf => {
        const model = gltf.scene;
        // Align longitudinal axis horizontally (Fan Intake -> -Z, Afterburner Nozzle -> +Z)
        model.rotation.x = Math.PI / 2;
        model.position.y = 0.05;

        model.traverse(child => {
          if (child.isMesh) {
            if (child.geometry && !child.geometry.attributes.normal) {
              child.geometry.computeVertexNormals();
            }
            child.castShadow = false;
            child.receiveShadow = false;
          }
          const name = child.name || '';
          if (name === 'EJ200_Fan_Rotor') ej200FanNode = child;
          else if (name === 'EJ200_Core_Rotors') ej200CoreRotorsNode = child;
          else if (name === 'EJ200_Nozzle_Afterburner') ej200NozzleStaticNode = child;
          else if (name === 'EJ200_Casings') ej200CasingsNode = child;
        });

        applyGe90Appearance();
        ej200Group.add(model);
        loadState.ej200 = 'loaded';
        if (activeSubject === 'ej200') hideLoader();
      },
      xhr => {
        if (activeSubject === 'ej200' && xhr.total > 0 && statusEl) {
          const pct = Math.min(100, Math.round((xhr.loaded / xhr.total) * 100));
          statusEl.textContent = `Loading Complete CATIA V5 Eurojet EJ200 (${pct}%)…`;
        }
      },
      err => {
        console.error('EJ200 GLB load error:', err);
        loadState.ej200 = 'error';
        if (activeSubject === 'ej200') showLoader('Unable to load EJ200 3D assembly.');
      }
    );
  }

  function syncSubjectLoading() {
    if (stage.offsetParent === null) return;
    const state = loadState[activeSubject];
    if (state === 'loaded') {
      hideLoader();
      return;
    }
    if (state === 'loading') {
      showLoader(LOAD_LABELS[activeSubject]);
      return;
    }
    if (!nearViewport) return;
    if (activeSubject === 'turbofan') ensureGe90Loaded();
    else if (activeSubject === 'ej200') ensureEj200Loaded();
    else ensureAtrLoaded();
  }

  setSubjectVisibility();
  applyLightingPreset('studio');

  // --- Wire Toolbar & Tab Controls ---
  const card = stage.closest('.cad-viewer-card') || stage.parentElement;

  card.querySelectorAll('[data-cad-mode]').forEach(btn => {
    btn.addEventListener('click', () => {
      card.querySelectorAll('[data-cad-mode]').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const mode = btn.dataset.cadMode;
      ge90CurrentMatMode = mode;
      if (atrMesh) {
        atrMesh.material = atrMaterials[mode] || atrMaterials.solid;
      }
      applyGe90Appearance();
    });
  });

  card.querySelectorAll('[data-casing-mode]').forEach(btn => {
    btn.addEventListener('click', () => {
      card.querySelectorAll('[data-casing-mode]').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      ge90CasingMode = btn.dataset.casingMode;
      applyGe90Appearance();
    });
  });

  card.querySelectorAll('[data-slipstream]').forEach(btn => {
    btn.addEventListener('click', () => {
      card.querySelectorAll('[data-slipstream]').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      applySlipstreamMode(btn.dataset.slipstream);
    });
  });

  const lightBtn = card.querySelector('[data-cad-action="lighting"]');
  if (lightBtn) {
    lightBtn.addEventListener('click', () => {
      const next = currentLightPreset === 'studio' ? 'tunnel' : 'studio';
      applyLightingPreset(next);
      lightBtn.textContent = next === 'tunnel' ? 'Light: Wind Tunnel' : 'Light: Studio PBR';
      lightBtn.classList.toggle('active', next === 'tunnel');
    });
  }

  const cutBtn = card.querySelector('[data-cad-action="cutaway"]');
  if (cutBtn) {
    cutBtn.classList.toggle('active', ge90CasingMode !== 'solid');
    cutBtn.addEventListener('click', () => {
      ge90CasingMode = ge90CasingMode === 'xray' ? 'hidden' : ge90CasingMode === 'hidden' ? 'solid' : 'xray';
      applyGe90Appearance();
      cutBtn.textContent =
        ge90CasingMode === 'xray'
          ? 'Casings: X-Ray'
          : ge90CasingMode === 'hidden'
            ? 'Casings: Open Core'
            : 'Casings: Solid';
      cutBtn.classList.toggle('active', ge90CasingMode !== 'solid');
    });
  }

  const rpmBtn = card.querySelector('[data-cad-action="fan-rpm"]');
  if (rpmBtn) {
    const syncRpmBtn = () => {
      const cur = RPM_MODES[rpmIdx];
      rpmBtn.textContent = cur.label;
      rpmBtn.classList.toggle('active', cur.active);
    };
    syncRpmBtn();
    rpmBtn.addEventListener('click', () => {
      rpmIdx = (rpmIdx + 1) % RPM_MODES.length;
      syncRpmBtn();
    });
  }

  const flowBtn = card.querySelector('[data-cad-action="flow"]');
  if (flowBtn) {
    flowBtn.classList.add('active');
    flowBtn.addEventListener('click', () => {
      if (ge90FlowGroup) {
        ge90FlowGroup.visible = !ge90FlowGroup.visible;
        flowBtn.classList.toggle('active', ge90FlowGroup.visible);
      }
    });
  }

  const abBtn = card.querySelector('[data-cad-action="afterburner"]');
  if (abBtn) {
    abBtn.classList.add('active');
    abBtn.addEventListener('click', () => {
      if (ej200AfterburnerGroup) {
        ej200AfterburnerGroup.visible = !ej200AfterburnerGroup.visible;
        abBtn.classList.toggle('active', ej200AfterburnerGroup.visible);
      }
    });
  }

  card.querySelectorAll('[data-studio-subject]').forEach(btn => {
    btn.addEventListener('click', () => {
      card.querySelectorAll('[data-studio-subject]').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      activeSubject = btn.dataset.studioSubject;
      nearViewport = true;
      setSubjectVisibility();
      syncSubjectLoading();
      const badgeEl = card.querySelector('[data-studio-badge]');
      if (badgeEl) {
        badgeEl.innerHTML =
          activeSubject === 'turbofan'
            ? '<span class="pulse-dot"></span> Live CATIA V5 CAD &middot; Complete GE90 (Rotating Fan)'
            : activeSubject === 'ej200'
              ? '<span class="pulse-dot"></span> Live CATIA V5 CAD &middot; Eurojet EJ200 Afterburning Turbofan'
              : '<span class="pulse-dot"></span> Live 3D CAD &middot; ATR 72-600 + CFD Actuator Disks';
      }
      card.querySelectorAll('[data-only-subject]').forEach(el => {
        el.style.display = el.dataset.onlySubject === activeSubject ? 'inline-flex' : 'none';
      });
    });
  });

  card.querySelectorAll('[data-cam-preset]').forEach(btn => {
    btn.addEventListener('click', () => applyCameraPreset(btn.dataset.camPreset));
  });

  const spinBtn = card.querySelector('[data-cad-action="spin"]');
  if (spinBtn) {
    if (!controls.autoRotate) spinBtn.classList.remove('active');
    spinBtn.addEventListener('click', () => {
      controls.autoRotate = !controls.autoRotate;
      spinBtn.classList.toggle('active', controls.autoRotate);
    });
  }

  const resetBtn = card.querySelector('[data-cad-action="reset"]');
  if (resetBtn) {
    resetBtn.addEventListener('click', () => applyCameraPreset('hero'));
  }

  const snapBtn = card.querySelector('[data-cad-action="snapshot"]');
  if (snapBtn) {
    snapBtn.addEventListener('click', () => {
      renderer.render(scene, camera);
      const dataUrl = renderer.domElement.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `joseph-aero-${activeSubject}-studio.png`;
      a.click();
    });
  }

  const resizeRenderer = () => {
    const w = stage.clientWidth;
    const h = stage.clientHeight;
    if (w > 0 && h > 0) {
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    }
  };
  const ro = new ResizeObserver(resizeRenderer);
  ro.observe(stage);

  let isVisible = !('IntersectionObserver' in window);
  if ('IntersectionObserver' in window) {
    const loadObserver = new IntersectionObserver(
      entries => {
        if (entries.some(e => e.isIntersecting) && stage.offsetParent !== null) {
          nearViewport = true;
          syncSubjectLoading();
        }
      },
      { threshold: 0.01, rootMargin: '140px' }
    );
    loadObserver.observe(stage);

    const renderObserver = new IntersectionObserver(
      entries => {
        isVisible = entries[0]?.isIntersecting ?? true;
      },
      { threshold: 0.01, rootMargin: '40px' }
    );
    renderObserver.observe(stage);
  } else {
    syncSubjectLoading();
  }

  window.addEventListener('aero-visibility-change', () => {
    if (stage.offsetParent !== null) {
      resizeRenderer();
      const rect = stage.getBoundingClientRect();
      if (rect.top < window.innerHeight + 160 && rect.bottom > -160) {
        nearViewport = true;
        isVisible = true;
        syncSubjectLoading();
      }
    }
  });

  const clock = new THREE.Clock();
  function renderLoop() {
    requestAnimationFrame(renderLoop);
    if (!isVisible || document.hidden || stage.offsetParent === null) return;

    const dt = Math.min(clock.getDelta(), 0.05);
    controls.update();

    if (!prefersReduced) {
      // ATR 72-600: rotate ONLY active swirl actuator disks + helical slipstream ribbons
      [slipLeft, slipRight].forEach(slip => {
        if (!slip || !slip.visible || !slip.userData.isActive) return;
        slip.userData.diskGroup.rotation.z += dt * 2.4;
        slip.userData.ribbonGroup.rotation.z += dt * 3.8;
      });

      // GE90: concentric axial rotation of real CATIA V5 Fan Rotor (Spinner + 22 Blades) & Core Rotors
      const rpmScale = RPM_MODES[rpmIdx].scale;
      if (turboGroup.visible && rpmScale > 0) {
        if (ge90FanNode) {
          ge90FanNode.rotation.y += dt * 3.2 * rpmScale;
        }
        if (ge90CoreRotorsNode) {
          ge90CoreRotorsNode.rotation.y += dt * 5.2 * rpmScale;
        }
        if (ge90FlowGroup && ge90FlowGroup.visible) {
          ge90FlowGroup.rotation.z -= dt * 0.45 * rpmScale;
        }
      }

      // Eurojet EJ200: concentric axial rotation + Mach-diamond afterburner shimmer
      if (ej200Group.visible && rpmScale > 0) {
        if (ej200FanNode) {
          ej200FanNode.rotation.y += dt * 3.8 * rpmScale;
        }
        if (ej200CoreRotorsNode) {
          ej200CoreRotorsNode.rotation.y += dt * 6.0 * rpmScale;
        }
        if (ej200AfterburnerGroup && ej200AfterburnerGroup.visible) {
          const pulse = 1.0 + 0.045 * Math.sin(clock.elapsedTime * 14.0);
          ej200AfterburnerGroup.userData.core.scale.set(pulse, 1.0, 1.0 + 0.06 * Math.sin(clock.elapsedTime * 11.0));
          ej200AfterburnerGroup.userData.diamonds.forEach((d, idx) => {
            const dp = 1.0 + 0.08 * Math.sin(clock.elapsedTime * 13.0 - idx * 1.4);
            d.scale.set(dp, dp, 1.0);
          });
        }
      }
    }

    renderer.render(scene, camera);
  }
  renderLoop();

  return { mode: 'studio-pbr', scene, camera, controls };
}
