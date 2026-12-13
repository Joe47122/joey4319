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

let cachedSmokePuffTexture = null;

/**
 * Generate a soft organic multi-lobe cloud puff CanvasTexture for volumetric air & exhaust smoke.
 * Smooth Gaussian falloff reaches zero alpha well inside the border so billboards never show seams.
 */
function getSmokePuffTexture() {
  if (cachedSmokePuffTexture) return cachedSmokePuffTexture;
  const size = 128;
  const cvs = document.createElement('canvas');
  cvs.width = size;
  cvs.height = size;
  const ctx = cvs.getContext('2d');
  const half = size * 0.5;

  const lobes = [
    [0.50, 0.50, 0.42, 0.85],
    [0.40, 0.43, 0.30, 0.50],
    [0.60, 0.45, 0.29, 0.48],
    [0.45, 0.60, 0.29, 0.46],
    [0.57, 0.58, 0.27, 0.44],
    [0.48, 0.37, 0.25, 0.42],
    [0.37, 0.54, 0.23, 0.42]
  ];
  for (const [cxF, cyF, rF, aPeak] of lobes) {
    const cx = cxF * size;
    const cy = cyF * size;
    const rad = rF * size;
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
    g.addColorStop(0, `rgba(255, 255, 255, ${aPeak})`);
    g.addColorStop(0.50, `rgba(248, 252, 255, ${(aPeak * 0.52).toFixed(3)})`);
    g.addColorStop(1, 'rgba(240, 248, 255, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  // Smooth circular edge falloff mask ensuring alpha == 0 near quad edges
  ctx.globalCompositeOperation = 'destination-in';
  const mask = ctx.createRadialGradient(half, half, half * 0.1, half, half, half * 0.94);
  mask.addColorStop(0, 'rgba(255, 255, 255, 1)');
  mask.addColorStop(0.62, 'rgba(255, 255, 255, 0.72)');
  mask.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = mask;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(cvs);
  tex.needsUpdate = true;
  cachedSmokePuffTexture = tex;
  return tex;
}

/**
 * Shared volumetric soft-particle airflow & wind-tunnel smoke shader system.
 */
function createVolumetricSmokeSystem(count, numStreams, evalParticleFn) {
  const group = new THREE.Group();
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const alphas = new Float32Array(count);
  const angles = new Float32Array(count);

  const perStream = Math.max(1, Math.ceil(count / numStreams));
  const state = new Array(count);
  for (let i = 0; i < count; i++) {
    const streamIdx = i % numStreams;
    const slot = Math.floor(i / numStreams);
    state[i] = {
      streamIdx,
      t: ((slot + Math.random() * 0.45) / perStream) % 1.0,
      baseTheta: (streamIdx / numStreams) * Math.PI * 2 + (Math.random() - 0.5) * 0.12,
      thetaOffset: 0,
      radialFrac: 0.25 + ((streamIdx * 0.37 + Math.random() * 0.35) % 0.72),
      speedMult: 0.90 + Math.random() * 0.20,
      swirlMult: 0.90 + Math.random() * 0.20,
      angle: Math.random() * Math.PI * 2,
      spinRate: (Math.random() - 0.5) * 1.1,
      phase: streamIdx * 0.8 + Math.random() * 1.2,
      seed: i / count
    };
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
  geo.setAttribute('aAngle', new THREE.BufferAttribute(angles, 1));

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTex: { value: getSmokePuffTexture() },
      uFocalScale: { value: 560.0 }
    },
    vertexShader: `
      attribute float aSize;
      attribute float aAlpha;
      attribute float aAngle;
      attribute vec3 aColor;
      varying float vAlpha;
      varying float vAngle;
      varying vec3 vColor;
      uniform float uFocalScale;
      void main() {
        vAlpha = aAlpha;
        vAngle = aAngle;
        vColor = aColor;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = clamp(aSize * (uFocalScale / max(1.0, -mvPosition.z)), 2.5, 138.0);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      uniform sampler2D uTex;
      varying float vAlpha;
      varying float vAngle;
      varying vec3 vColor;
      void main() {
        vec2 uv = gl_PointCoord - vec2(0.5);
        float c = cos(vAngle);
        float s = sin(vAngle);
        vec2 ruv = vec2(uv.x * c - uv.y * s, uv.x * s + uv.y * c) + vec2(0.5);
        vec4 tex = texture2D(uTex, ruv);
        float a = tex.a * vAlpha;
        if (a < 0.003) discard;
        gl_FragColor = vec4(vColor, a);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  group.add(points);

  const cTmp = new THREE.Color();
  const update = (dt, rpmScale, focalScale = 560.0) => {
    mat.uniforms.uFocalScale.value = focalScale;
    const drive = 0.22 + 0.78 * Math.min(2.4, Math.max(0.0, rpmScale));
    for (let i = 0; i < count; i++) {
      const p = state[i];
      evalParticleFn(p, dt, drive, cTmp, i);
      const i3 = i * 3;
      positions[i3] = p.x;
      positions[i3 + 1] = p.y;
      positions[i3 + 2] = p.z;
      colors[i3] = cTmp.r;
      colors[i3 + 1] = cTmp.g;
      colors[i3 + 2] = cTmp.b;
      sizes[i] = p.size;
      alphas[i] = p.alpha;
      angles[i] = p.angle;
    }
    geo.attributes.position.needsUpdate = true;
    geo.attributes.aColor.needsUpdate = true;
    geo.attributes.aSize.needsUpdate = true;
    geo.attributes.aAlpha.needsUpdate = true;
    geo.attributes.aAngle.needsUpdate = true;
  };

  // Populate initial frame immediately so first render is never empty
  update(0.016, 1.0, 560.0);
  group.userData = { update, points };
  return group;
}

/**
 * GE90 volumetric swirling intake air, 10 coherent bypass smoke filaments, and trailing wake smoke.
 */
function createTurbofanSmokeSystem(isMobile) {
  const count = isMobile ? 260 : 620;
  const cIntake = new THREE.Color(0xedf5ff);
  const cBypass = new THREE.Color(0xbfe0ff);
  const cWake = new THREE.Color(0x94adc7);

  return createVolumetricSmokeSystem(count, 10, (p, dt, drive, outColor) => {
    const isBypass = p.seed < 0.70;
    p.t = (p.t + dt * (isBypass ? 0.18 : 0.22) * p.speedMult * drive) % 1.0;
    const t = p.t;
    p.thetaOffset += dt * 0.45 * drive;
    p.angle += dt * p.spinRate * drive;

    // Helical twist accumulates downstream of fan plane (t > 0.16)
    const swirlTurn = Math.max(0.0, t - 0.16) * (isBypass ? 2.45 : 3.2) * p.swirlMult;
    const theta = p.baseTheta + swirlTurn + p.thetaOffset;

    const z = -4.20 + t * (isBypass ? 10.0 : 10.2);
    let r;
    let eddy = 0;
    if (isBypass) {
      if (t < 0.20) {
        const u = t / 0.20;
        r = (1.56 - u * 0.36) * (0.42 + 0.58 * p.radialFrac);
      } else if (t < 0.62) {
        r = 0.85 + 0.53 * p.radialFrac;
      } else {
        const u = (t - 0.62) / 0.38;
        r = (0.85 + 0.53 * p.radialFrac) * (1.0 + u * 0.36);
        eddy = Math.sin(u * 8.0 + p.phase) * 0.14 * u;
      }
    } else {
      if (t < 0.22) {
        r = 0.52 * p.radialFrac;
      } else if (t < 0.70) {
        r = 0.20 + 0.34 * p.radialFrac;
      } else {
        const u = (t - 0.70) / 0.30;
        r = 0.22 + 0.40 * p.radialFrac + u * 0.66;
        eddy = Math.cos(u * 9.0 + p.phase) * 0.16 * u;
      }
    }

    p.x = Math.cos(theta) * r + eddy;
    p.y = Math.sin(theta) * r - eddy * 0.65;
    p.z = z;

    if (t < 0.24) {
      outColor.copy(cIntake).lerp(cBypass, t / 0.24);
    } else if (t < 0.64) {
      outColor.copy(cBypass);
    } else {
      outColor.copy(cBypass).lerp(cWake, (t - 0.64) / 0.36);
    }

    p.size = (isBypass ? 0.28 : 0.34) + Math.pow(t, 1.2) * (isBypass ? 1.10 : 1.16);
    const fadeIn = Math.min(1.0, t / 0.12);
    const fadeOut = Math.pow(Math.max(0.0, 1.0 - t), 1.35);
    p.alpha = fadeIn * fadeOut * (isBypass ? 0.36 : 0.40);
  });
}

/**
 * Eurojet EJ200 volumetric swirling intake air + realistic nozzle exhaust smoke wake (zero 2D cones/rings).
 */
function createEj200SmokeSystem(isMobile) {
  const count = isMobile ? 260 : 620;
  const cAir = new THREE.Color(0xeef5ff);
  const cBypass = new THREE.Color(0xb6d6f8);
  const cThroat = new THREE.Color(0xe4ecf5);
  const cSmokeMid = new THREE.Color(0xa6b7cc);
  const cSmokeTail = new THREE.Color(0x6b7d94);

  return createVolumetricSmokeSystem(count, 8, (p, dt, drive, outColor) => {
    const isExhaust = p.seed >= 0.42;
    p.t = (p.t + dt * (isExhaust ? 0.27 : 0.21) * p.speedMult * drive) % 1.0;
    const t = p.t;
    p.thetaOffset += dt * (isExhaust ? 0.38 : 0.52) * drive;
    p.angle += dt * p.spinRate * (isExhaust ? 1.35 : 0.95) * drive;

    if (!isExhaust) {
      // 8 coherent swirling intake & bypass air filaments around pointed Spinner (-3.0) through LPC (+2.8)
      const swirlTurn = Math.max(0.0, t - 0.16) * 2.85 * p.swirlMult;
      const theta = p.baseTheta + swirlTurn + p.thetaOffset;
      const z = -4.10 + t * 7.50;
      let r;
      if (t < 0.18) {
        const u = t / 0.18;
        r = (0.76 - u * 0.22) * (0.36 + 0.64 * p.radialFrac);
      } else if (t < 0.85) {
        r = 0.24 + 0.38 * p.radialFrac;
      } else {
        const u = (t - 0.85) / 0.15;
        r = (0.24 + 0.38 * p.radialFrac) * (1.0 + u * 0.26);
      }
      p.x = Math.cos(theta) * r;
      p.y = Math.sin(theta) * r;
      p.z = z;

      outColor.copy(cAir).lerp(cBypass, Math.min(1.0, t * 1.25));
      p.size = 0.20 + t * 0.36;
      const fadeIn = Math.min(1.0, t / 0.12);
      const fadeOut = Math.pow(Math.max(0.0, 1.0 - t), 1.35);
      p.alpha = fadeIn * fadeOut * 0.34;
    } else {
      // Volumetric jet exhaust smoke plume trailing aft of variable nozzle (+2.80 -> +7.00)
      const swirlTurn = t * 1.65 * p.swirlMult;
      const theta = p.baseTheta + swirlTurn + p.thetaOffset;
      const z = 2.80 + t * 4.20;
      const spread = 0.16 + Math.pow(t, 1.15) * 0.78;
      const r = (0.10 + p.radialFrac * 0.24) + spread * (0.35 + 0.65 * p.radialFrac);
      const curlX = Math.sin(t * 9.5 + p.phase) * 0.18 * t;
      const curlY = Math.cos(t * 8.5 + p.phase) * 0.18 * t;

      p.x = Math.cos(theta) * r + curlX;
      p.y = Math.sin(theta) * r + curlY;
      p.z = z;

      if (t < 0.36) {
        outColor.copy(cThroat).lerp(cSmokeMid, t / 0.36);
      } else {
        outColor.copy(cSmokeMid).lerp(cSmokeTail, (t - 0.36) / 0.64);
      }

      p.size = 0.36 + Math.pow(t, 1.1) * 1.19;
      const fadeIn = Math.min(1.0, t / 0.08);
      const fadeOut = Math.pow(Math.max(0.0, 1.0 - t), 1.35);
      p.alpha = fadeIn * fadeOut * 0.46;
    }
  });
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

    ge90FlowGroup = createTurbofanSmokeSystem(isMobile);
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

    ej200AfterburnerGroup = createEj200SmokeSystem(isMobile);
    ej200AfterburnerGroup.position.y = 0.05;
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

      const focalScale = Math.max(stage.clientHeight, 320) / (2.0 * Math.tan((camera.fov * Math.PI) / 360.0));

      // GE90: concentric axial rotation of real CATIA V5 Fan Rotor (Spinner + 22 Blades) & Core Rotors + volumetric smoke
      const rpmScale = RPM_MODES[rpmIdx].scale;
      if (turboGroup.visible) {
        if (rpmScale > 0) {
          if (ge90FanNode) {
            ge90FanNode.rotation.y += dt * 3.2 * rpmScale;
          }
          if (ge90CoreRotorsNode) {
            ge90CoreRotorsNode.rotation.y += dt * 5.2 * rpmScale;
          }
        }
        if (ge90FlowGroup && ge90FlowGroup.visible) {
          ge90FlowGroup.userData.update(dt, Math.max(rpmScale, 0.15), focalScale);
        }
      }

      // Eurojet EJ200: concentric axial rotation + volumetric swirling air & exhaust smoke
      if (ej200Group.visible) {
        if (rpmScale > 0) {
          if (ej200FanNode) {
            ej200FanNode.rotation.y += dt * 3.8 * rpmScale;
          }
          if (ej200CoreRotorsNode) {
            ej200CoreRotorsNode.rotation.y += dt * 6.0 * rpmScale;
          }
        }
        if (ej200AfterburnerGroup && ej200AfterburnerGroup.visible) {
          ej200AfterburnerGroup.userData.update(dt, Math.max(rpmScale, 0.15), focalScale);
        }
      }
    }

    renderer.render(scene, camera);
  }
  renderLoop();

  return { mode: 'studio-pbr', scene, camera, controls };
}
