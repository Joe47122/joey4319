/* ============================================================
   Shared Interactive Script — Joseph Komgbenda Portfolio
   1. Full-page mouse-deflected wind-tunnel airflow streamlines
   2. Cursor-tracked liquid glass specular reflection
   3. Project category filter tabs & Experience switcher tabs
   4. Gallery image lightbox viewer
   ============================================================ */

(() => {
  /* ------------------------------------------------------------
     1. INTERACTIVE AIRFLOW STREAMLINES (Mouse pushes & bends lines)
     ------------------------------------------------------------ */
  let canvas = document.getElementById('airflow-canvas');
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.id = 'airflow-canvas';
    document.body.prepend(canvas);
  }
  const isMobileViewport = window.matchMedia('(pointer: coarse)').matches || window.innerWidth <= 768;
  const ctx = canvas.getContext('2d');
  let W = 0, H = 0, dpr = isMobileViewport ? 1 : Math.min(window.devicePixelRatio || 1, 2);

  const NUM_LINES = isMobileViewport ? 9 : 16;
  const NUM_NODES = isMobileViewport ? 20 : 34;
  let lines = [];
  let is3DInteracting = false;
  window.addEventListener('aero-3d-interact-start', () => { is3DInteracting = true; });
  window.addEventListener('aero-3d-interact-end', () => { is3DInteracting = false; });

  // Authentic 1969 NASA Apollo 11 Human Mission Control Recording ("Houston, Tranquility Base here. The Eagle has landed.")
  // Plays once on the first landing every time the SpaceX rocket appears (whether via page reload or switching aircraft).
  let radioHtmlAudio = null;
  let rocketLandingPlayCount = 0;
  try {
    sessionStorage.removeItem('rocket_landing_audio_played');
    radioHtmlAudio = new Audio('assets/touchdown-radio.mp3');
    radioHtmlAudio.preload = 'auto';
    radioHtmlAudio.volume = 0.58;
  } catch (_) {}

  function playTouchdownRadioCallout() {
    if (rocketLandingPlayCount >= 1) return; // play strictly once on the first landing each round the rocket appears
    rocketLandingPlayCount += 1;

    if (radioHtmlAudio) {
      try {
        radioHtmlAudio.currentTime = 0;
        const p = radioHtmlAudio.play();
        if (p && p.catch) {
          p.catch(() => {
            // If browser blocked autoplay before first click, don't count the blocked attempt
            rocketLandingPlayCount = Math.max(0, rocketLandingPlayCount - 1);
          });
        }
      } catch (_) {}
    }
  }

  const pointer = { x: -9999, y: -9999, vx: 0, vy: 0, lastX: -9999, lastY: -9999, lastMoveTime: 0 };

  window.addEventListener('mousemove', e => {
    if (pointer.lastX !== -9999) {
      pointer.vx = (e.clientX - pointer.lastX);
      pointer.vy = (e.clientY - pointer.lastY);
    }
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    pointer.lastX = e.clientX;
    pointer.lastY = e.clientY;
    pointer.lastMoveTime = performance.now();
  });

  window.addEventListener('mouseleave', () => {
    pointer.x = -9999;
    pointer.y = -9999;
  });

  function buildLines() {
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    lines = [];
    const spacing = H / (NUM_LINES + 1);
    for (let i = 0; i < NUM_LINES; i++) {
      const baseY = spacing * (i + 1);
      const nodes = [];
      for (let j = 0; j < NUM_NODES; j++) {
        const x = (W / (NUM_NODES - 1)) * j;
        nodes.push({ x, y: baseY, baseY, vy: 0, glow: 0 });
      }
      lines.push({
        baseY,
        phase: i * 0.45,
        speed: 0.008 + (i % 4) * 0.002,
        nodes
      });
    }
    if (!drone.initialized) {
      drone.x = W * 0.35;
      drone.y = H * 0.35;
      drone.initialized = true;
    }
  }

  // 5 cursor-chasing aerospace vehicles: randomized on every page reload (never repeating the same one twice in a row)
  const CRAFT_TYPES = [
    { id: 'uav',      label: 'UAV',            span: 9.5,  speed: 3.3, turn: 0.068, dualTrail: true },
    { id: 'rocket',   label: 'SpaceX Falcon',  span: 3.2,  speed: 3.7, turn: 0.064, dualTrail: false },
    { id: 'heli',     label: 'Heli',           span: 7.0,  speed: 2.9, turn: 0.082, dualTrail: false },
    { id: 'drone',    label: 'Drone',          span: 7.5,  speed: 3.1, turn: 0.092, dualTrail: true },
    { id: 'airliner', label: 'Airliner',       span: 11.8, speed: 3.0, turn: 0.055, dualTrail: true }
  ];

  let uavEnabled = true;
  let craftIdx = Math.floor(Math.random() * CRAFT_TYPES.length);
  try {
    uavEnabled = localStorage.getItem('uav_enabled') !== 'false';
    const lastIdx = parseInt(sessionStorage.getItem('last_craft_idx'), 10);
    if (!Number.isNaN(lastIdx) && CRAFT_TYPES.length > 1) {
      const candidates = CRAFT_TYPES.map((_, idx) => idx).filter(idx => idx !== lastIdx);
      craftIdx = candidates[Math.floor(Math.random() * candidates.length)];
    }
    sessionStorage.setItem('last_craft_idx', String(craftIdx));
  } catch (_) {}

  const drone = {
    x: 300,
    y: 260,
    vx: 1.4,
    vy: 0.4,
    angle: 0,
    bank: 0,
    trail: [],
    initialized: false,
    // SpaceX Super Heavy Mechazilla Launch Tower Chopstick Catch state (matching video 00:00-00:20)
    mode: 'cruise',       // 'cruise' | 'reentry' | 'chopstick_approach' | 'shutdown_flare' | 'caught'
    chopstickClose: 0,    // 0 (arms wide open) -> 1 (chopsticks closed under upper grid fins)
    gridFinDeploy: 0,     // 0 -> 1 (upper waffle grid fins + catch pins)
    thrustPower: 1,       // 1.35 (diagonal Raptor Mach-diamond jet) -> 0 (MECO)
    gimbalAngle: 0,       // Raptor thrust-vector gimbal angle during pendulum swing into tower
    flareProgress: 0,     // 0 -> 1 (00:16-00:18 golden-orange shutdown flame puff + white side vent)
    rcsPulse: 0,
    padX: 300,
    padY: 300,
    padAlpha: 0,
    touchdownPulse: 0
  };

  // Inject compact liquid-glass Aircraft ON/OFF toggle + cycle button into the top nav bar
  const topNav = document.querySelector('nav.top-pill');
  if (topNav) {
    const toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.className = 'liquid-btn sm uav-toggle-btn';
    toggleBtn.setAttribute('aria-pressed', String(uavEnabled));
    toggleBtn.title = 'Turn the cursor-chasing aircraft on or off';

    const cycleBtn = document.createElement('button');
    cycleBtn.type = 'button';
    cycleBtn.className = 'liquid-btn sm uav-toggle-btn uav-cycle-btn';
    cycleBtn.style.padding = '7px 10px';
    cycleBtn.title = 'Switch aircraft (UAV · Rocket · Helicopter · Quad Drone · Commercial Airliner)';
    cycleBtn.innerHTML = '<span>↻</span>';

    const renderToggleLabel = () => {
      const currentCraft = CRAFT_TYPES[craftIdx];
      toggleBtn.setAttribute('aria-pressed', String(uavEnabled));
      toggleBtn.innerHTML = `<span class="uav-led"></span><span>${currentCraft.label}: ${uavEnabled ? 'ON' : 'OFF'}</span>`;
    };
    renderToggleLabel();

    toggleBtn.addEventListener('click', () => {
      uavEnabled = !uavEnabled;
      try {
        localStorage.setItem('uav_enabled', String(uavEnabled));
      } catch (_) {}
      if (!uavEnabled) {
        drone.trail = [];
      } else {
        rocketLandingPlayCount = 0;
        drone.x = pointer.x > 0 ? pointer.x - 90 : W * 0.35;
        drone.y = pointer.y > 0 ? pointer.y - 60 : H * 0.35;
      }
      renderToggleLabel();
    });

    cycleBtn.addEventListener('click', () => {
      craftIdx = (craftIdx + 1) % CRAFT_TYPES.length;
      uavEnabled = true;
      rocketLandingPlayCount = 0;
      drone.trail = [];
      drone.mode = 'cruise';
      try {
        localStorage.setItem('uav_enabled', 'true');
        sessionStorage.setItem('last_craft_idx', String(craftIdx));
      } catch (_) {}
      renderToggleLabel();
    });

    const ctaBtn = topNav.querySelector('.liquid-btn.primary');
    const rightGroup = document.createElement('div');
    rightGroup.className = 'nav-right-group';
    rightGroup.style.display = '';
    rightGroup.style.alignItems = 'center';
    rightGroup.style.gap = '6px';
    if (ctaBtn) {
      topNav.insertBefore(rightGroup, ctaBtn);
      rightGroup.appendChild(toggleBtn);
      rightGroup.appendChild(cycleBtn);
      rightGroup.appendChild(ctaBtn);
    } else {
      rightGroup.appendChild(toggleBtn);
      rightGroup.appendChild(cycleBtn);
      topNav.appendChild(rightGroup);
    }

    // Enhancement 4: Clean single-row Mobile Nav Drawer toggle (visible <= 768px)
    const mobileBtn = document.createElement('button');
    mobileBtn.type = 'button';
    mobileBtn.className = 'nav-mobile-toggle';
    mobileBtn.setAttribute('aria-label', 'Toggle navigation menu');
    mobileBtn.setAttribute('aria-expanded', 'false');
    mobileBtn.innerHTML = '☰';
    const brandEl = topNav.querySelector('.brand');
    if (brandEl && brandEl.nextSibling) {
      topNav.insertBefore(mobileBtn, brandEl.nextSibling);
    } else {
      topNav.appendChild(mobileBtn);
    }
    mobileBtn.addEventListener('click', () => {
      const open = topNav.classList.toggle('mobile-open');
      mobileBtn.setAttribute('aria-expanded', String(open));
      mobileBtn.innerHTML = open ? '✕' : '☰';
      window.dispatchEvent(new Event('resize'));
    });
  }

  function drawAircraft(ctx, craftId, t, bank) {
    if (craftId === 'uav') {
      // 1. Tailless Swept Flying-Wing UAV
      ctx.scale(1, 1 - Math.abs(bank) * 0.28);
      const glowGrad = ctx.createRadialGradient(-4, 0, 0.5, -4, 0, 11);
      glowGrad.addColorStop(0, 'rgba(104, 182, 148, 0.55)');
      glowGrad.addColorStop(1, 'rgba(104, 182, 148, 0)');
      ctx.fillStyle = glowGrad;
      ctx.beginPath();
      ctx.arc(-4, 0, 11, 0, Math.PI * 2);
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(9.5, 0);
      ctx.lineTo(-5.5, -10.2);
      ctx.lineTo(-8.2, -7.8);
      ctx.lineTo(-3.8, -2.1);
      ctx.lineTo(-6.2, 0);
      ctx.lineTo(-3.8, 2.1);
      ctx.lineTo(-8.2, 7.8);
      ctx.lineTo(-5.5, 10.2);
      ctx.closePath();
      ctx.fillStyle = 'rgba(15, 24, 34, 0.88)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(104, 182, 148, 0.78)';
      ctx.lineWidth = 1.1;
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(5.2, 0);
      ctx.lineTo(-2.5, 0);
      ctx.strokeStyle = 'rgba(238, 242, 248, 0.65)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

    } else if (craftId === 'rocket') {
      // 2. SpaceX Starship Super Heavy Booster (Dark stainless/carbon silhouette, upper grid fins & catch pins, gimbaled Raptor Mach-diamond beam + 00:16-00:18 golden shutdown puff)
      const thrust = drone.thrustPower;
      const flare = drone.flareProgress;

      // A) High-velocity Raptor Mach-diamond landing beam (00:01 - 00:15 in video)
      if (thrust > 0.05 && drone.mode !== 'shutdown_flare' && drone.mode !== 'caught') {
        ctx.save();
        ctx.translate(-11.2, 0);
        ctx.rotate(drone.gimbalAngle || 0);

        const beamLen = (18.5 + Math.sin(t * 1.1) * 3.2) * thrust;
        // Outer rose-amber-emerald supersonic exhaust plume
        const plumeGrad = ctx.createLinearGradient(0, 0, -beamLen, 0);
        plumeGrad.addColorStop(0, 'rgba(255, 245, 220, 0.98)');
        plumeGrad.addColorStop(0.28, 'rgba(255, 165, 110, 0.92)');
        plumeGrad.addColorStop(0.65, 'rgba(235, 120, 145, 0.58)');
        plumeGrad.addColorStop(1, 'rgba(104, 182, 148, 0)');

        ctx.beginPath();
        ctx.moveTo(0, -1.6);
        ctx.lineTo(-beamLen, 0);
        ctx.lineTo(0, 1.6);
        ctx.closePath();
        ctx.fillStyle = plumeGrad;
        ctx.fill();

        // Razor-sharp white-hot Mach diamond core
        ctx.beginPath();
        ctx.moveTo(0, -0.85);
        ctx.lineTo(-beamLen * 0.62, 0);
        ctx.lineTo(0, 0.85);
        ctx.closePath();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
        ctx.fill();
        ctx.restore();
      }

      // B) Flickering Golden-Orange Raptor Shutdown Flame Puff & White Cryo Side Vent (00:16 - 00:19 in video)
      if (drone.mode === 'shutdown_flare' || (drone.mode === 'caught' && flare > 0.02)) {
        const puffScale = Math.sin(flare * Math.PI);
        if (puffScale > 0.04) {
          ctx.save();
          ctx.translate(-11.4, 0);
          // Rolling golden-orange shutdown fireball below nozzle
          const r1 = 3.6 + puffScale * 5.2;
          const fireGrad = ctx.createRadialGradient(-r1 * 0.7, 0.6, 0.4, -r1 * 0.8, 0.6, r1 * 1.35);
          fireGrad.addColorStop(0, 'rgba(255, 245, 175, 0.96)');
          fireGrad.addColorStop(0.45, 'rgba(255, 148, 38, 0.88)');
          fireGrad.addColorStop(0.8, 'rgba(215, 68, 22, 0.5)');
          fireGrad.addColorStop(1, 'rgba(215, 68, 22, 0)');
          ctx.fillStyle = fireGrad;
          ctx.beginPath();
          ctx.arc(-r1 * 0.65, Math.sin(t * 0.7) * 1.1, r1 * 1.2, 0, Math.PI * 2);
          ctx.arc(-r1 * 1.35, -0.8 + Math.cos(t * 0.8) * 1.1, r1 * 0.85, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // White cryogenic methane/LOX side vent cloud on the left/lower side of the booster (00:14 - 00:20 in video)
        const ventA = Math.min(1, puffScale * 1.3 + 0.18);
        ctx.fillStyle = `rgba(225, 236, 248, ${(ventA * 0.55).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(-8.5, -4.4 - (1 - puffScale) * 2.5, 2.2, 3.8 + (1 - puffScale) * 2.2, -0.3, 0, Math.PI * 2);
        ctx.fill();
      }

      // C) Super Heavy Booster Cylindrical Body (-11.2 base to +9.2 upper dome, +12.4 nose tip)
      ctx.beginPath();
      ctx.moveTo(12.6, 0);
      ctx.quadraticCurveTo(10.8, -2.5, 7.6, -2.6);
      ctx.lineTo(-11.2, -2.5);
      ctx.lineTo(-11.2, 2.5);
      ctx.lineTo(7.6, 2.6);
      ctx.quadraticCurveTo(10.8, 2.5, 12.6, 0);
      ctx.closePath();
      ctx.fillStyle = '#141c27';
      ctx.fill();
      ctx.strokeStyle = 'rgba(205, 222, 242, 0.82)';
      ctx.lineWidth = 1.05;
      ctx.stroke();

      // Metallic stainless-steel specular highlight along the fuselage spine + hot-stage ring
      ctx.beginPath();
      ctx.moveTo(-10.8, -0.9);
      ctx.lineTo(8.5, -0.9);
      ctx.strokeStyle = 'rgba(238, 245, 255, 0.38)';
      ctx.lineWidth = 1.1;
      ctx.stroke();

      // Hot-staging ring collar near top (+6.2)
      ctx.beginPath();
      ctx.moveTo(6.2, -2.6);
      ctx.lineTo(6.2, 2.6);
      ctx.strokeStyle = 'rgba(104, 182, 148, 0.85)';
      ctx.lineWidth = 1.25;
      ctx.stroke();

      // D) 4 Deployed Waffle Grid Fins + Lifting Catch Pins below hot-stage ring (+4.6)
      const gf = 1.8 + drone.gridFinDeploy * 2.4;
      ctx.beginPath();
      ctx.rect(4.2, -2.6 - gf, 1.9, gf);
      ctx.rect(4.2, 2.6, 1.9, gf);
      ctx.fillStyle = '#0d131c';
      ctx.fill();
      ctx.strokeStyle = 'rgba(104, 182, 148, 0.92)';
      ctx.lineWidth = 0.95;
      ctx.stroke();

      // Cold-gas RCS thruster puffs at upper booster during initial flip
      if (drone.rcsPulse > 0.05) {
        ctx.beginPath();
        ctx.moveTo(8.6, -2.8);
        ctx.lineTo(9.6, -2.8 - 5.2 * drone.rcsPulse);
        ctx.strokeStyle = `rgba(225, 245, 255, ${(drone.rcsPulse * 0.72).toFixed(2)})`;
        ctx.lineWidth = 1.15;
        ctx.stroke();
      }

    } else if (craftId === 'heli') {
      // 3. Helicopter in Side-Elevation Profile View (upright with skids at bottom, cabin + glass cockpit, tailboom + tail rotor, and top horizontal rotor mast)
      const rSpeed = typeof drone.rotorSpeed === 'number' ? drone.rotorSpeed : 1;
      drone.rotorAngle = (drone.rotorAngle || 0) + 0.36 * rSpeed;

      const facing = drone.heliFacing || 1;
      const pitch = drone.heliPitch || 0;
      ctx.save();
      ctx.scale(facing, 1);
      ctx.rotate(pitch);

      // A) Landing Skids & Vertical Struts beneath cabin (skids sit at y = +5.2)
      ctx.beginPath();
      // Front & rear vertical struts
      ctx.moveTo(3.2, 2.2);
      ctx.lineTo(3.6, 5.2);
      ctx.moveTo(-1.8, 2.2);
      ctx.lineTo(-2.2, 5.2);
      // Horizontal skid tube + curved front toe
      ctx.moveTo(-4.8, 5.2);
      ctx.lineTo(5.8, 5.2);
      ctx.quadraticCurveTo(7.2, 5.2, 7.6, 3.9);
      ctx.strokeStyle = 'rgba(180, 202, 228, 0.85)';
      ctx.lineWidth = 1.15;
      ctx.lineCap = 'round';
      ctx.stroke();

      // B) Slender Tailboom & Swept Vertical Tail Fin (extending left from cabin)
      ctx.beginPath();
      ctx.moveTo(-3.2, -1.5);
      ctx.lineTo(-12.4, -1.1);
      ctx.lineTo(-13.8, -4.8);
      ctx.lineTo(-12.2, -4.8);
      ctx.lineTo(-10.8, -0.3);
      ctx.lineTo(-3.2, 0.5);
      ctx.closePath();
      ctx.fillStyle = 'rgba(15, 24, 34, 0.94)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(104, 182, 148, 0.84)';
      ctx.lineWidth = 1.05;
      ctx.stroke();

      // Side-view Tail Rotor at rear fin (-12.7, -3.1)
      ctx.save();
      ctx.translate(-12.7, -3.1);
      ctx.beginPath();
      ctx.arc(0, 0, 2.4, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(104, 182, 148, ${(0.18 + 0.25 * rSpeed).toFixed(3)})`;
      ctx.lineWidth = 0.75;
      ctx.stroke();
      ctx.rotate(drone.rotorAngle * 1.8);
      ctx.beginPath();
      ctx.moveTo(-2.2, 0);
      ctx.lineTo(2.2, 0);
      ctx.moveTo(0, -2.2);
      ctx.lineTo(0, 2.2);
      ctx.strokeStyle = 'rgba(238, 245, 255, 0.82)';
      ctx.lineWidth = 0.9;
      ctx.stroke();
      ctx.restore();

      // C) Side-Profile Teardrop Fuselage Cabin
      ctx.beginPath();
      ctx.moveTo(8.6, 0.4);
      ctx.quadraticCurveTo(8.2, -2.7, 2.5, -2.8);
      ctx.lineTo(-3.4, -2.2);
      ctx.quadraticCurveTo(-5.0, -1.2, -4.2, 1.4);
      ctx.quadraticCurveTo(-2.2, 2.7, 3.8, 2.6);
      ctx.quadraticCurveTo(8.4, 2.4, 8.6, 0.4);
      ctx.closePath();
      ctx.fillStyle = 'rgba(15, 24, 34, 0.95)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(104, 182, 148, 0.88)';
      ctx.lineWidth = 1.1;
      ctx.stroke();

      // Translucent Stratosphere-Blue Front Cockpit Canopy Window
      ctx.beginPath();
      ctx.moveTo(7.9, 0.3);
      ctx.quadraticCurveTo(7.4, -2.1, 3.0, -2.2);
      ctx.lineTo(3.0, 0.5);
      ctx.closePath();
      ctx.fillStyle = 'rgba(96, 165, 250, 0.38)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.65)';
      ctx.lineWidth = 0.8;
      ctx.stroke();

      // D) Vertical Main Rotor Mast & Hub on top of cabin (x = 1.0, y = -2.8 to -5.5)
      ctx.beginPath();
      ctx.moveTo(1.0, -2.8);
      ctx.lineTo(1.0, -5.5);
      ctx.strokeStyle = 'rgba(205, 222, 242, 0.88)';
      ctx.lineWidth = 1.35;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(1.0, -5.6, 1.3, 0, Math.PI * 2);
      ctx.fillStyle = '#e2e8f0';
      ctx.fill();

      // E) Side-View Main Rotor Blades sweeping horizontally across the mast top (y = -5.6)
      if (rSpeed > 0.04) {
        ctx.beginPath();
        ctx.ellipse(1.0, -5.6, 11.8, 0.95, 0, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(104, 182, 148, ${(0.12 + 0.22 * rSpeed).toFixed(3)})`;
        ctx.lineWidth = 0.75;
        ctx.stroke();
      }

      for (let b = 0; b < 4; b++) {
        const bAng = drone.rotorAngle + (b * Math.PI) / 2;
        const tipX = 1.0 + Math.cos(bAng) * 11.8;
        const tipY = -5.6 + Math.sin(bAng) * 0.85;
        ctx.beginPath();
        ctx.moveTo(1.0, -5.6);
        ctx.lineTo(tipX, tipY);
        ctx.strokeStyle = 'rgba(241, 245, 249, 0.88)';
        ctx.lineWidth = 1.25;
        ctx.lineCap = 'round';
        ctx.stroke();
      }

      ctx.restore();

    } else if (craftId === 'drone') {
      // 4. Small Quadcopter Drone with 4 spinning micro-rotors
      const arms = [
        [5.8, -5.8],
        [5.8, 5.8],
        [-5.8, -5.8],
        [-5.8, 5.8]
      ];
      ctx.beginPath();
      arms.forEach(([ax, ay]) => {
        ctx.moveTo(0, 0);
        ctx.lineTo(ax, ay);
      });
      ctx.strokeStyle = 'rgba(160, 182, 210, 0.75)';
      ctx.lineWidth = 1.3;
      ctx.stroke();

      // 4 spinning rotor discs
      arms.forEach(([ax, ay], idx) => {
        ctx.beginPath();
        ctx.arc(ax, ay, 3.6, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(104, 182, 148, 0.14)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(104, 182, 148, 0.65)';
        ctx.lineWidth = 0.85;
        ctx.stroke();

        const bAng = t * 0.55 * (idx % 2 === 0 ? 1 : -1);
        ctx.beginPath();
        ctx.moveTo(ax - Math.cos(bAng) * 3.1, ay - Math.sin(bAng) * 3.1);
        ctx.lineTo(ax + Math.cos(bAng) * 3.1, ay + Math.sin(bAng) * 3.1);
        ctx.strokeStyle = 'rgba(238, 242, 248, 0.75)';
        ctx.lineWidth = 0.9;
        ctx.stroke();
      });

      // Central avionics pod
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(-3.4, -2.4, 6.8, 4.8, 2) : ctx.rect(-3.4, -2.4, 6.8, 4.8);
      ctx.fillStyle = 'rgba(15, 24, 34, 0.95)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(104, 182, 148, 0.85)';
      ctx.lineWidth = 1.1;
      ctx.stroke();

    } else {
      // 5. Commercial Aircraft (ATR 72-600 / Twin-Engine Airliner planform)
      ctx.scale(1, 1 - Math.abs(bank) * 0.25);

      // Main wings + horizontal tailplane
      ctx.beginPath();
      // Main wing
      ctx.moveTo(3.2, 0);
      ctx.lineTo(-1.2, -12.2);
      ctx.lineTo(-3.4, -12.0);
      ctx.lineTo(-1.8, 0);
      ctx.lineTo(-3.4, 12.0);
      ctx.lineTo(-1.2, 12.2);
      ctx.closePath();
      // Tailplane
      ctx.moveTo(-7.2, 0);
      ctx.lineTo(-9.8, -4.6);
      ctx.lineTo(-11.0, -4.4);
      ctx.lineTo(-9.6, 0);
      ctx.lineTo(-11.0, 4.4);
      ctx.lineTo(-9.8, 4.6);
      ctx.closePath();
      ctx.fillStyle = 'rgba(15, 24, 34, 0.9)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(104, 182, 148, 0.78)';
      ctx.lineWidth = 1.05;
      ctx.stroke();

      // Twin wing-mounted engine nacelles
      ctx.beginPath();
      ctx.rect(-0.2, -6.2, 4.2, 1.6);
      ctx.rect(-0.2, 4.6, 4.2, 1.6);
      ctx.fillStyle = 'rgba(104, 182, 148, 0.5)';
      ctx.fill();

      // Fuselage tube
      ctx.beginPath();
      ctx.moveTo(11.5, 0);
      ctx.quadraticCurveTo(8.5, -2.0, 4.5, -2.0);
      ctx.lineTo(-7.5, -1.7);
      ctx.lineTo(-11.2, 0);
      ctx.lineTo(-7.5, 1.7);
      ctx.lineTo(4.5, 2.0);
      ctx.quadraticCurveTo(8.5, 2.0, 11.5, 0);
      ctx.closePath();
      ctx.fillStyle = 'rgba(20, 30, 44, 0.96)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(238, 242, 248, 0.85)';
      ctx.lineWidth = 1.05;
      ctx.stroke();
    }
  }

  function drawRocketHoldingPod(ctx, px, py, alpha, chopstickClose, touchdownPulse) {
    if (alpha <= 0.01) return;
    ctx.save();
    // Anchor at (px, py) where the booster hangs at x = px, y = py (with its upper grid fins caught at y = py - 5)
    ctx.translate(px, py);

    // Subtle telemetry confirmation pulse + 1990s Mission Control Radio HUD caption when Chopsticks lock onto the booster
    if (touchdownPulse > 0.01) {
      const r = 10 + (1 - touchdownPulse) * 28;
      ctx.beginPath();
      ctx.arc(0, -5, r, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(104, 182, 148, ${(touchdownPulse * 0.6).toFixed(3)})`;
      ctx.lineWidth = 1.1;
      ctx.stroke();
    }
    if (chopstickClose > 0.9) {
      ctx.font = '500 10px "IBM Plex Mono", monospace';
      ctx.fillStyle = `rgba(104, 182, 148, ${(alpha * 0.92).toFixed(3)})`;
      ctx.fillText('📻 "WE HAVE TOUCHDOWN"', 12, -4);
    }

    // Mechazilla Launch Integration Tower stands to the left of the catch center (x = -15 to -9, y = -20 to +28)
    const txL = -15.5;
    const txR = -9.5;
    const tyTop = -20;
    const tyBot = 28;

    // Ground launch pad base plinth under the tower
    ctx.beginPath();
    ctx.moveTo(-21, tyBot);
    ctx.lineTo(14, tyBot);
    ctx.strokeStyle = `rgba(104, 182, 148, ${(alpha * 0.55).toFixed(3)})`;
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Vertical lattice tower columns
    ctx.fillStyle = `rgba(12, 19, 28, ${(alpha * 0.88).toFixed(3)})`;
    ctx.fillRect(txL, tyTop, txR - txL, tyBot - tyTop);

    ctx.beginPath();
    ctx.rect(txL, tyTop, txR - txL, tyBot - tyTop);
    // Internal X-bracing truss latticework (8 bays up the tower)
    const bays = 7;
    const bayH = (tyBot - tyTop) / bays;
    for (let b = 0; b < bays; b++) {
      const y0 = tyTop + b * bayH;
      const y1 = y0 + bayH;
      ctx.moveTo(txL, y0);
      ctx.lineTo(txR, y1);
      ctx.moveTo(txR, y0);
      ctx.lineTo(txL, y1);
    }
    ctx.strokeStyle = `rgba(165, 190, 218, ${(alpha * 0.72).toFixed(3)})`;
    ctx.lineWidth = 0.9;
    ctx.stroke();

    // Top tower crown & lightning mast
    ctx.beginPath();
    ctx.moveTo(txL - 1, tyTop);
    ctx.lineTo(txR + 2.5, tyTop);
    ctx.moveTo((txL + txR) * 0.5, tyTop);
    ctx.lineTo((txL + txR) * 0.5, tyTop - 5.5);
    ctx.strokeStyle = `rgba(220, 234, 248, ${(alpha * 0.85).toFixed(3)})`;
    ctx.lineWidth = 1.1;
    ctx.stroke();

    // Mechazilla Horizontal Chopstick Catch Arms extending right from upper tower (y = -5)
    const armY = -5.2;
    const armReachX = 7.2 - chopstickClose * 1.4;
    ctx.beginPath();
    // Upper diagonal suspension cable from tower top to chopstick tip
    ctx.moveTo(txR, tyTop + 2.5);
    ctx.lineTo(armReachX - 1.5, armY - 1.2);
    // Main horizontal chopstick catch beams (front & back rails)
    ctx.moveTo(txR - 1, armY - 1.3);
    ctx.lineTo(armReachX, armY - 0.6);
    ctx.moveTo(txR - 1, armY + 1.5);
    ctx.lineTo(armReachX, armY + 0.8);
    // Lower diagonal support strut under chopstick carriage
    ctx.moveTo(txR, armY + 6.5);
    ctx.lineTo(-2.5, armY + 1.2);
    ctx.strokeStyle = `rgba(104, 182, 148, ${(alpha * 0.95).toFixed(3)})`;
    ctx.lineWidth = 1.25;
    ctx.stroke();

    // Glowing green catch-lock indicator beacon on the chopstick tip
    ctx.fillStyle = chopstickClose > 0.85
      ? `rgba(104, 182, 148, ${alpha.toFixed(3)})`
      : `rgba(255, 200, 110, ${(alpha * 0.9).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(0, armY, 1.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function drawHelipad(ctx, px, py, alpha, isLanded, touchdownPulse, t) {
    if (alpha <= 0.01) return;
    ctx.save();
    // Anchor at (px, py) where the top surface of the side-elevation helipad sits at y = 0
    ctx.translate(px, py);

    // Expanding horizontal ground-effect rotor-wash ring on touchdown
    if (touchdownPulse > 0.01) {
      const rx = 20 + (1 - touchdownPulse) * 18;
      const ry = 3.2 + (1 - touchdownPulse) * 2.5;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(52, 211, 153, ${(touchdownPulse * 0.65 * alpha).toFixed(3)})`;
      ctx.lineWidth = 1.1;
      ctx.stroke();
    }

    // Elevated helipad support truss legs beneath the deck (y = +2 to +7)
    ctx.beginPath();
    ctx.moveTo(-13, 2.2);
    ctx.lineTo(-10, 7.2);
    ctx.moveTo(13, 2.2);
    ctx.lineTo(10, 7.2);
    ctx.moveTo(-6, 2.5);
    ctx.lineTo(0, 7.2);
    ctx.moveTo(6, 2.5);
    ctx.lineTo(0, 7.2);
    ctx.moveTo(-14, 7.2);
    ctx.lineTo(14, 7.2);
    ctx.strokeStyle = `rgba(148, 163, 184, ${(alpha * 0.52).toFixed(3)})`;
    ctx.lineWidth = 0.95;
    ctx.stroke();

    // Side-elevation perspective Helipad deck rim & thickness
    ctx.beginPath();
    ctx.ellipse(0, 1.8, 20.5, 3.8, 0, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(8, 13, 22, ${(alpha * 0.92).toFixed(3)})`;
    ctx.fill();

    // Top landing deck surface (foreshortened side-view ellipse)
    ctx.beginPath();
    ctx.ellipse(0, 0, 20.5, 3.8, 0, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(15, 23, 38, ${(alpha * 0.94).toFixed(3)})`;
    ctx.fill();
    ctx.strokeStyle = isLanded
      ? `rgba(52, 211, 153, ${(alpha * 0.9).toFixed(3)})`
      : `rgba(160, 195, 235, ${(alpha * 0.72).toFixed(3)})`;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Foreshortened perspective "H" marking painted on the top deck surface
    ctx.beginPath();
    ctx.moveTo(-5.5, -1.6);
    ctx.lineTo(-4.2, 1.6);
    ctx.moveTo(4.2, -1.6);
    ctx.lineTo(5.5, 1.6);
    ctx.moveTo(-4.8, 0);
    ctx.lineTo(4.8, 0);
    ctx.strokeStyle = `rgba(241, 245, 249, ${(alpha * 0.85).toFixed(3)})`;
    ctx.lineWidth = 1.35;
    ctx.lineCap = 'round';
    ctx.stroke();

    // Perimeter deck edge beacon lights (amber during descent, locked emerald green once landed & rotor stopped)
    for (let i = 0; i < 6; i++) {
      const ang = (i * Math.PI) / 3;
      const lx = Math.cos(ang) * 18.8;
      const ly = Math.sin(ang) * 3.2;
      ctx.beginPath();
      ctx.arc(lx, ly, 1.15, 0, Math.PI * 2);
      ctx.fillStyle = isLanded
        ? `rgba(52, 211, 153, ${(alpha * 0.98).toFixed(3)})`
        : `rgba(251, 191, 36, ${(alpha * (0.55 + 0.35 * Math.sin(t * 0.15 + i))).toFixed(3)})`;
      ctx.fill();
    }

    ctx.restore();
  }

  let t = 0;
  let lastAirflowFrame = 0;
  function animate(now = 0) {
    requestAnimationFrame(animate);
    if (document.hidden || is3DInteracting) return;
    if (isMobileViewport && now - lastAirflowFrame < 32) return;
    lastAirflowFrame = now;
    t += 1;
    ctx.clearRect(0, 0, W, H);

    pointer.vx *= 0.88;
    pointer.vy *= 0.88;
    const influenceRadius = 155;
    const currentCraft = CRAFT_TYPES[craftIdx];
    const idleMs = performance.now() - pointer.lastMoveTime;
    const isPointerIdle = pointer.x > -1000 && idleMs > 520;

    if (uavEnabled) {
      const hasPointer = pointer.x > -1000 && pointer.y > -1000;

      // Exact SpaceX Super Heavy Mechazilla Chopstick Tower Catch choreography (from uploaded video 00:00-00:20)
      if (currentCraft.id === 'rocket' && isPointerIdle) {
        if (drone.mode === 'cruise') {
          drone.mode = 'reentry';
          // Position the Mechazilla tower catch point near the stopped cursor
          drone.padX = Math.max(60, Math.min(W - 60, pointer.x));
          drone.padY = Math.max(95, Math.min(H - 55, pointer.y + 22));
          // Start booster up and to the right of the tower so it descends diagonally down-left into the chopsticks (00:01-00:08)
          drone.x = Math.min(W - 30, drone.padX + 54);
          drone.y = Math.max(30, drone.padY - 76);
          drone.angle = -Math.PI * 0.15; // sideways entry (00:00)
          drone.flareProgress = 0;
        }

        drone.padAlpha = Math.min(1, drone.padAlpha + 0.065);
        drone.gridFinDeploy = Math.min(1, drone.gridFinDeploy + 0.07);

        const vertAngle = -Math.PI / 2; // straight upright (↑)
        const diagTiltAngle = -Math.PI * 0.63; // ~23° tilted back (nose up-left, Raptor beam firing down-right as in 00:03-00:09)

        if (drone.mode === 'reentry') {
          // 00:00 - 00:06: Pitch from sideways drop into the 23° tilted diagonal vector-braking descent toward the tower top
          const approachX = drone.padX + 20;
          const approachY = drone.padY - 34;
          const dx = approachX - drone.x;
          const dy = approachY - drone.y;
          const dist = Math.hypot(dx, dy);

          drone.x += dx * 0.065;
          drone.y += dy * 0.065;

          let aDiff = diagTiltAngle - drone.angle;
          while (aDiff > Math.PI) aDiff -= Math.PI * 2;
          while (aDiff < -Math.PI) aDiff += Math.PI * 2;
          drone.angle += aDiff * 0.11;
          drone.gimbalAngle = -0.18; // Raptor gimbaled to push tail under
          drone.rcsPulse = Math.min(1, Math.abs(aDiff) * 1.4);
          drone.thrustPower = 1.35;  // long bright Mach-diamond Raptor beam
          drone.chopstickClose = 0;

          if (dist < 14) {
            drone.mode = 'chopstick_approach';
          }
        } else if (drone.mode === 'chopstick_approach') {
          // 00:07 - 00:15: Translate diagonally down-left into the open Chopstick arms while gimbaling upright to vertical (-PI/2)
          const dx = drone.padX - drone.x;
          const dy = drone.padY - drone.y;
          const dist = Math.hypot(dx, dy);

          drone.x += dx * 0.095;
          drone.y += dy * 0.095;

          // Swing lower booster like a pendulum from 23° diagonal tilt into dead vertical (-PI/2) as it enters the chopsticks
          const progress = Math.max(0, Math.min(1, 1 - dist / 38));
          const targetAng = diagTiltAngle + (vertAngle - diagTiltAngle) * progress;
          let aDiff = targetAng - drone.angle;
          while (aDiff > Math.PI) aDiff -= Math.PI * 2;
          while (aDiff < -Math.PI) aDiff += Math.PI * 2;
          drone.angle += aDiff * 0.18;

          // Visible Raptor gimbal steering right then centering
          drone.gimbalAngle = (1 - progress) * 0.26;
          drone.thrustPower = 1.25 - progress * 0.35;
          drone.rcsPulse = 0.2;
          drone.chopstickClose = Math.max(0, (progress - 0.35) / 0.65);

          if (dist < 1.4 && Math.abs(vertAngle - drone.angle) < 0.06) {
            drone.x = drone.padX;
            drone.y = drone.padY;
            drone.angle = vertAngle;
            drone.gimbalAngle = 0;
            drone.chopstickClose = 1;
            drone.touchdownPulse = 1;
            drone.flareProgress = 0.02;
            drone.mode = 'shutdown_flare';
            playTouchdownRadioCallout();
          }
        } else if (drone.mode === 'shutdown_flare') {
          // 00:16 - 00:18: Caught in chopsticks! Raptor beam collapses into flickering golden-orange shutdown flame puff + white side vent
          drone.x = drone.padX;
          drone.y = drone.padY;
          drone.angle = vertAngle;
          drone.chopstickClose = 1;
          drone.thrustPower = Math.max(0, drone.thrustPower - 0.08);
          drone.flareProgress = Math.min(1, drone.flareProgress + 0.024);
          drone.touchdownPulse = Math.max(0, drone.touchdownPulse - 0.03);
          if (drone.trail.length > 0) drone.trail.shift();

          if (drone.flareProgress >= 1) {
            drone.mode = 'caught';
          }
        } else if (drone.mode === 'caught') {
          // 00:19 - 00:20+: Hanging suspended vertically inside the Mechazilla Chopsticks well above the ground pad
          drone.x = drone.padX;
          drone.y = drone.padY;
          drone.angle = vertAngle;
          drone.thrustPower = 0;
          drone.chopstickClose = 1;
          drone.rcsPulse = 0;
          drone.flareProgress = Math.max(0, drone.flareProgress - 0.02);
          drone.touchdownPulse = Math.max(0, drone.touchdownPulse - 0.025);
          if (drone.trail.length > 0) drone.trail.shift();
        }

        // Record Raptor exhaust wake trail during approach
        if (drone.mode === 'reentry' || drone.mode === 'chopstick_approach') {
          const tailX = drone.x - Math.cos(drone.angle) * 11;
          const tailY = drone.y - Math.sin(drone.angle) * 11;
          drone.trail.push({ x: tailX, y: tailY, lx: tailX, ly: tailY, rx: tailX, ry: tailY });
          if (drone.trail.length > 22) drone.trail.shift();
        }
      } else if (currentCraft.id === 'heli' && isPointerIdle) {
        // Side-view Helicopter Helipad approach, vertical descent just above the mouse pointer, and full rotor stop
        if (drone.mode === 'cruise') {
          drone.mode = 'heli_approach';
          // Position the Helipad deck just above the mouse pointer
          drone.padX = Math.max(45, Math.min(W - 45, pointer.x));
          drone.padY = Math.max(55, Math.min(H - 35, pointer.y - 16));
        }

        drone.padAlpha = Math.min(1, drone.padAlpha + 0.065);

        // Skids sit at y = +5.2 below helicopter origin, so target helicopter center is (padX, padY - 5.2)
        const targetX = drone.padX;
        const targetY = drone.padY - 5.2;
        const dx = targetX - drone.x;
        const dy = targetY - drone.y;
        const dist = Math.hypot(dx, dy);

        if (drone.mode === 'heli_approach') {
          drone.x += dx * 0.068;
          drone.y += dy * 0.068;
          drone.rotorSpeed = 1;

          if (Math.abs(dx) > 4) {
            drone.heliFacing = dx >= 0 ? 1 : -1;
          }
          // Flare level in side view as it settles onto the helipad
          drone.heliPitch = (drone.heliPitch || 0) * 0.85;
          drone.angle = 0;
          drone.bank = 0;

          if (drone.trail.length > 0 && t % 2 === 0) drone.trail.shift();

          if (dist < 1.2) {
            drone.x = targetX;
            drone.y = targetY;
            drone.heliPitch = 0;
            drone.touchdownPulse = 1;
            drone.mode = 'heli_landed';
          }
        } else if (drone.mode === 'heli_landed') {
          drone.x = targetX;
          drone.y = targetY;
          drone.angle = 0;
          drone.bank = 0;
          drone.heliPitch = 0;
          // Bring the main rotor and tail rotor blades to a complete stop (0) after touchdown
          drone.rotorSpeed = Math.max(0, (typeof drone.rotorSpeed === 'number' ? drone.rotorSpeed : 1) * 0.91 - 0.008);
          drone.touchdownPulse = Math.max(0, drone.touchdownPulse - 0.025);
          if (drone.trail.length > 0) drone.trail.shift();
        }
      } else {
        // Normal active flight chasing cursor across streamlines
        drone.mode = 'cruise';
        drone.rotorSpeed = Math.min(1, (typeof drone.rotorSpeed === 'number' ? drone.rotorSpeed : 0.2) + 0.07);
        drone.chopstickClose = Math.max(0, drone.chopstickClose - 0.08);
        drone.gridFinDeploy = Math.max(0, drone.gridFinDeploy - 0.06);
        drone.thrustPower = 1;
        drone.gimbalAngle = 0;
        drone.flareProgress = 0;
        drone.rcsPulse = 0;
        drone.padAlpha = Math.max(0, drone.padAlpha - 0.07);
        drone.touchdownPulse = 0;

        const targetX = hasPointer ? pointer.x : (W * 0.5 + Math.cos(t * 0.012) * (W * 0.28));
        const targetY = hasPointer ? pointer.y : (H * 0.42 + Math.sin(t * 0.024) * (H * 0.16));

        const toDx = targetX - drone.x;
        const toDy = targetY - drone.y;
        const toDist = Math.hypot(toDx, toDy);

        let desiredAngle = Math.atan2(toDy, toDx);
        if (toDist < 48) {
          desiredAngle += 1.15;
        }

        let angleDiff = desiredAngle - drone.angle;
        while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
        while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;

        drone.angle += angleDiff * currentCraft.turn;
        drone.bank = drone.bank * 0.85 + Math.max(-0.55, Math.min(0.55, angleDiff * 1.4)) * 0.15;

        const cruiseSpeed = Math.min(currentCraft.speed, Math.max(1.3, toDist * 0.023));
        drone.vx = Math.cos(drone.angle) * cruiseSpeed;
        drone.vy = Math.sin(drone.angle) * cruiseSpeed;
        drone.x += drone.vx;
        drone.y += drone.vy;

        // Keep side-view helicopter oriented upright, facing left/right with subtle forward cyclic pitch
        if (Math.abs(drone.vx) > 0.25) {
          drone.heliFacing = drone.vx >= 0 ? 1 : -1;
        }
        const targetPitch = Math.max(-0.22, Math.min(0.22, (Math.abs(drone.vx) / currentCraft.speed) * 0.16));
        drone.heliPitch = (drone.heliPitch || 0) * 0.86 + targetPitch * 0.14;

        const wingSpan = currentCraft.span * (1 - Math.abs(drone.bank) * 0.25);
        const perpX = -Math.sin(drone.angle);
        const perpY = Math.cos(drone.angle);
        const tailX = drone.x - Math.cos(drone.angle) * 6;
        const tailY = drone.y - Math.sin(drone.angle) * 6;

        drone.trail.push({
          x: tailX,
          y: tailY,
          lx: tailX + perpX * wingSpan,
          ly: tailY + perpY * wingSpan,
          rx: tailX - perpX * wingSpan,
          ry: tailY - perpY * wingSpan
        });
        if (drone.trail.length > 34) drone.trail.shift();
      }
    }

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const nodes = line.nodes;
      let maxGlow = 0;

      for (let j = 0; j < nodes.length; j++) {
        const n = nodes[j];
        const wave = Math.sin(j * 0.22 + t * line.speed + line.phase) * 4.5;
        const targetY = n.baseY + wave;

        const dx = n.x - pointer.x;
        const dy = n.y - pointer.y;
        const dist = Math.hypot(dx, dy);

        if (dist < influenceRadius) {
          const falloff = Math.pow(1 - dist / influenceRadius, 2);
          const pushDir = dy === 0 ? 1 : dy / dist;
          n.vy += (pushDir * 2.8 + pointer.vy * 0.16) * falloff;
          n.glow = Math.min(1, n.glow + falloff * 0.35);
        }

        if (uavEnabled) {
          const uDx = n.x - drone.x;
          const uDy = n.y - drone.y;
          const uDist = Math.hypot(uDx, uDy);
          if (uDist < 72) {
            const uFall = Math.pow(1 - uDist / 72, 2);
            const uDir = uDy === 0 ? 1 : uDy / uDist;
            n.vy += (uDir * 1.15 + drone.vy * 0.12) * uFall;
            n.glow = Math.min(1, n.glow + uFall * 0.28);
          }
        }

        const spring = (targetY - n.y) * 0.055;
        n.vy = (n.vy + spring) * 0.86;
        n.y += n.vy;
        n.glow *= 0.92;
        if (n.glow > maxGlow) maxGlow = n.glow;
      }

      ctx.beginPath();
      ctx.moveTo(nodes[0].x, nodes[0].y);
      for (let j = 1; j < nodes.length - 1; j++) {
        const xc = (nodes[j].x + nodes[j + 1].x) * 0.5;
        const yc = (nodes[j].y + nodes[j + 1].y) * 0.5;
        ctx.quadraticCurveTo(nodes[j].x, nodes[j].y, xc, yc);
      }
      const last = nodes[nodes.length - 1];
      ctx.lineTo(last.x, last.y);

      const alpha = 0.065 + maxGlow * 0.28;
      ctx.strokeStyle = maxGlow > 0.05
        ? `rgba(104, 182, 148, ${alpha.toFixed(3)})`
        : `rgba(160, 182, 210, ${alpha.toFixed(3)})`;
      ctx.lineWidth = 1 + maxGlow * 0.9;
      ctx.stroke();
    }

    if (uavEnabled) {
      if (drone.trail.length > 2) {
        for (let k = 1; k < drone.trail.length; k++) {
          const p0 = drone.trail[k - 1];
          const p1 = drone.trail[k];
          const frac = k / drone.trail.length;
          ctx.strokeStyle = `rgba(104, 182, 148, ${(frac * 0.24).toFixed(3)})`;
          ctx.lineWidth = currentCraft.dualTrail ? 0.85 : 1.35;
          ctx.beginPath();
          if (currentCraft.dualTrail) {
            ctx.moveTo(p0.lx, p0.ly);
            ctx.lineTo(p1.lx, p1.ly);
            ctx.moveTo(p0.rx, p0.ry);
            ctx.lineTo(p1.rx, p1.ry);
          } else {
            ctx.moveTo(p0.x, p0.y);
            ctx.lineTo(p1.x, p1.y);
          }
          ctx.stroke();
        }
      }

      if (currentCraft.id === 'rocket' && drone.padAlpha > 0.01) {
        drawRocketHoldingPod(ctx, drone.padX, drone.padY, drone.padAlpha, drone.chopstickClose, drone.touchdownPulse);
      } else if (currentCraft.id === 'heli' && drone.padAlpha > 0.01) {
        drawHelipad(ctx, drone.padX, drone.padY, drone.padAlpha, drone.mode === 'heli_landed', drone.touchdownPulse, t);
      }

      ctx.save();
      ctx.translate(drone.x, drone.y);
      ctx.rotate(currentCraft.id === 'heli' ? 0 : drone.angle);
      drawAircraft(ctx, currentCraft.id, t, drone.bank);
      ctx.restore();
    }
  }

  window.addEventListener('resize', buildLines);
  buildLines();
  if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    requestAnimationFrame(animate);
  }

  /* ------------------------------------------------------------
     1B. PROCEDURAL APPLE-STYLE REFRACTIVE LIQUID GLASS SVG FILTERS
     Generates a smooth convex bezel displacement map so desktop
     Chromium backdrop-filter optically bends & splits RGB edges.
     ------------------------------------------------------------ */
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const supportsFineHover = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  const isDesktopChromium =
    !isMobileViewport &&
    !prefersReducedMotion &&
    /Chrome|Edg/.test(navigator.userAgent) &&
    !/Firefox/.test(navigator.userAgent);

  if (isDesktopChromium && !document.getElementById('liquid-glass-svg-defs')) {
    try {
      const makeSdfDispMap = (w, h, radius, bezelPx) => {
        const mapCanvas = document.createElement('canvas');
        mapCanvas.width = w;
        mapCanvas.height = h;
        const mCtx = mapCanvas.getContext('2d');
        const imgData = mCtx.createImageData(w, h);
        const d = imgData.data;

        const halfW = w * 0.5;
        const halfH = h * 0.5;
        const r = Math.min(radius, halfW - 1, halfH - 1);
        const sdf = (px, py) => {
          const qx = Math.abs(px - halfW) - (halfW - r);
          const qy = Math.abs(py - halfH) - (halfH - r);
          const outD = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
          const inD = Math.min(Math.max(qx, qy), 0);
          return -(outD + inD - r);
        };

        for (let y = 0; y < h; y++) {
          const py = y + 0.5;
          for (let x = 0; x < w; x++) {
            const px = x + 0.5;
            const sd = sdf(px, py);
            let dx = 0;
            let dy = 0;
            if (sd > 0 && sd < bezelPx) {
              const t = sd / bezelPx;
              const nxx = sdf(px + 1.0, py) - sdf(px - 1.0, py);
              const nyy = sdf(px, py + 1.0) - sdf(px, py - 1.0);
              const nlen = Math.hypot(nxx, nyy) || 1;
              const nx = nxx / nlen;
              const ny = nyy / nlen;
              const u = 1 - t;
              const slope = u / Math.sqrt(Math.max(0.08, 1 - u * u));
              const edgeFade = Math.min(1, sd / 1.5);
              const mag = Math.min(1, slope * 0.62) * edgeFade;
              dx = nx * mag;
              dy = ny * mag;
            }
            const idx = (y * w + x) * 4;
            d[idx] = Math.max(0, Math.min(255, Math.round(128 + dx * 127)));
            d[idx + 1] = Math.max(0, Math.min(255, Math.round(128 + dy * 127)));
            d[idx + 2] = 0;
            d[idx + 3] = 255;
          }
        }
        mCtx.putImageData(imgData, 0, 0);
        return mapCanvas.toDataURL('image/png');
      };

      const pillMap = makeSdfDispMap(256, 64, 31, 16);
      const roundMap = makeSdfDispMap(128, 128, 63, 26);
      const cardMap = makeSdfDispMap(256, 256, 28, 30);

      const svgNS = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(svgNS, 'svg');
      svg.id = 'liquid-glass-svg-defs';
      svg.setAttribute('width', '0');
      svg.setAttribute('height', '0');
      svg.setAttribute('aria-hidden', 'true');
      svg.style.cssText = 'position:fixed;width:0;height:0;overflow:hidden;pointer-events:none;';

      const buildGlassFilter = (id, mapUrl, scales, blurStd) => `
        <filter id="${id}" x="0%" y="0%" width="100%" height="100%" color-interpolation-filters="sRGB">
          <feGaussianBlur in="SourceGraphic" stdDeviation="${blurStd}" result="soft"/>
          <feImage href="${mapUrl}" preserveAspectRatio="none" result="dispMap"/>
          <feDisplacementMap in="soft" in2="dispMap" scale="${scales[0]}" xChannelSelector="R" yChannelSelector="G" result="dispR"/>
          <feColorMatrix in="dispR" type="matrix" values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="chanR"/>
          <feDisplacementMap in="soft" in2="dispMap" scale="${scales[1]}" xChannelSelector="R" yChannelSelector="G" result="dispG"/>
          <feColorMatrix in="dispG" type="matrix" values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0" result="chanG"/>
          <feDisplacementMap in="soft" in2="dispMap" scale="${scales[2]}" xChannelSelector="R" yChannelSelector="G" result="dispB"/>
          <feColorMatrix in="dispB" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0" result="chanB"/>
          <feBlend in="chanR" in2="chanG" mode="screen" result="rg"/>
          <feBlend in="rg" in2="chanB" mode="screen" result="rgbOut"/>
        </filter>`;

      svg.innerHTML = `<defs>${buildGlassFilter('lg-refract-pill', pillMap, [28, 24, 20], 0.25)}${buildGlassFilter('lg-refract-round', roundMap, [26, 22, 18], 0.2)}${buildGlassFilter('lg-refract-card', cardMap, [22, 18.5, 15], 0.45)}</defs>`;
      document.body.appendChild(svg);
      document.documentElement.classList.add('has-svg-refract');
    } catch (_) {}
  }

  /* ------------------------------------------------------------
     2. GPU-COMPOSITED LIQUID-GLASS SPECULAR TRACKING (NO PARENT CSS VAR RECALC)
     ------------------------------------------------------------ */

  if (supportsFineHover && !prefersReducedMotion) {
    document.querySelectorAll('.liquid-glass').forEach(card => {
      const spec = document.createElement('span');
      spec.className = 'glass-specular';
      spec.setAttribute('aria-hidden', 'true');
      card.insertBefore(spec, card.firstChild);

      let rafId = 0;
      let targetX = 0;
      let targetY = 0;

      card.addEventListener('pointermove', e => {
        const r = card.getBoundingClientRect();
        targetX = e.clientX - r.left;
        targetY = e.clientY - r.top;
        if (!rafId) {
          rafId = requestAnimationFrame(() => {
            spec.style.transform = `translate3d(${targetX.toFixed(1)}px, ${targetY.toFixed(1)}px, 0)`;
            rafId = 0;
          });
        }
      });
    });
  }

  /* ------------------------------------------------------------
     3. UPGRADE B: RUBBER-DOCK DUAL-EDGE SPRING PILL + FILTER & EXPERIENCE TABS
     ------------------------------------------------------------ */
  function attachSlidingPill(container, itemSelector, activeSelector) {
    if (window.D3MotionUI && window.D3MotionUI.attachRubberPill) {
      return window.D3MotionUI.attachRubberPill(container, itemSelector, activeSelector);
    }
    if (!container) return null;
    const items = Array.from(container.querySelectorAll(itemSelector));
    if (items.length === 0) return null;

    container.classList.add('has-sliding-pill');
    const indicator = document.createElement('span');
    indicator.className = 'sliding-pill-indicator';
    indicator.setAttribute('aria-hidden', 'true');
    container.insertBefore(indicator, container.firstChild);

    const moveTo = (el, instant = false) => {
      if (!el) return;
      const cRect = container.getBoundingClientRect();
      const eRect = el.getBoundingClientRect();
      const x = eRect.left - cRect.left;
      if (instant) {
        indicator.style.transition = 'none';
      }
      indicator.style.width = `${eRect.width.toFixed(1)}px`;
      indicator.style.height = `${eRect.height.toFixed(1)}px`;
      indicator.style.top = `${(eRect.top - cRect.top).toFixed(1)}px`;
      indicator.style.transform = `translate3d(${x.toFixed(1)}px, 0, 0)`;
      indicator.style.opacity = '1';
      if (instant) {
        indicator.getBoundingClientRect(); // flush layout
        indicator.style.transition = '';
      }
    };

    const getActive = () => container.querySelector(activeSelector) || items[0];
    requestAnimationFrame(() => moveTo(getActive(), true));
    window.addEventListener('resize', () => moveTo(getActive(), true));

    if (supportsFineHover) {
      items.forEach(item => {
        item.addEventListener('mouseenter', () => moveTo(item, false));
      });
      container.addEventListener('mouseleave', () => moveTo(getActive(), false));
    }

    return { moveTo, getActive };
  }

  // Sliding pill on floating top navigation bar
  attachSlidingPill(document.querySelector('.nav-tabs'), '.nav-tab', '.nav-tab.active, .nav-tab[aria-current="page"]');

  // Sliding pill on project / CAD filter bars
  document.querySelectorAll('.filter-bar').forEach(bar => {
    const controller = attachSlidingPill(bar, '.filter-pill', '.filter-pill.active');
    bar.querySelectorAll('.filter-pill').forEach(pill => {
      pill.addEventListener('click', () => {
        bar.querySelectorAll('.filter-pill').forEach(p => p.classList.remove('active'));
        pill.classList.add('active');
        if (controller) controller.moveTo(pill, false);
        const cat = pill.dataset.filter;
        document.querySelectorAll('[data-cat]').forEach(card => {
          card.style.display = (cat === 'all' || card.dataset.cat === cat) ? '' : 'none';
        });
        window.dispatchEvent(new Event('aero-visibility-change'));
      });
    });
  });

  // Sliding pill on 3D Studio subject / casing toggle tabs
  document.querySelectorAll('.studio-subject-tabs').forEach(bar => {
    const controller = attachSlidingPill(bar, '.studio-tab-btn', '.studio-tab-btn.active');
    bar.querySelectorAll('.studio-tab-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        bar.querySelectorAll('.studio-tab-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        if (controller) controller.moveTo(btn, false);
      });
    });
  });

  // Experience tabs with blur-masked crossfade
  document.querySelectorAll('.exp-tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const target = document.getElementById('exp-' + btn.dataset.exp);
      if (!target || target.classList.contains('active')) return;
      const current = document.querySelector('.exp-panel.active');

      document.querySelectorAll('.exp-tab-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');

      const activateTarget = () => {
        document.querySelectorAll('.exp-panel').forEach(p => {
          p.classList.remove('active', 'is-switching');
        });
        target.classList.add('active');
      };

      if (current && !prefersReducedMotion) {
        current.classList.add('is-switching');
        setTimeout(activateTarget, 110);
      } else {
        activateTarget();
      }
    });
  });

  /* ------------------------------------------------------------
     4. SINGLE SUBTLE GLASS-TAP ACOUSTIC CLICK + HAPTICS
     ------------------------------------------------------------ */
  let audioCtx = null;
  let lastTapTime = 0;

  function triggerSingleSubtleTap(ac, isPrimary) {
    const now = ac.currentTime + 0.002;
    const osc = ac.createOscillator();
    const gain = ac.createGain();

    // Single soft, brief tempered-glass micro-tap (22ms duration, subtle volume, zero echo)
    osc.type = 'sine';
    const startFreq = isPrimary ? 1920 : 1720;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(1080, now + 0.022);

    gain.gain.setValueAtTime(0.0005, now);
    gain.gain.linearRampToValueAtTime(0.052, now + 0.0018);
    gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.023);

    osc.connect(gain).connect(ac.destination);
    osc.start(now);
    osc.stop(now + 0.025);
  }

  function playGlassTap(isPrimary = false, clientX = null, clientY = null) {
    const nowMs = performance.now();
    if (nowMs - lastTapTime < 350) return; // strict single-tap guard: never double-tap
    lastTapTime = nowMs;

    if (navigator.vibrate) {
      try { navigator.vibrate(5); } catch (_) {}
    }

    if (clientX !== null && clientY !== null) {
      const ripple = document.createElement('span');
      ripple.className = 'glass-tap-ripple';
      ripple.style.left = clientX + 'px';
      ripple.style.top = clientY + 'px';
      document.body.appendChild(ripple);
      setTimeout(() => ripple.remove(), 440);
    }

    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!audioCtx) audioCtx = new AC();

      if (audioCtx.state === 'suspended') {
        audioCtx.resume().then(() => {
          triggerSingleSubtleTap(audioCtx, isPrimary);
        }).catch(() => {});
      } else {
        triggerSingleSubtleTap(audioCtx, isPrimary);
      }
    } catch (_) {}
  }

  const TAP_SELECTOR = 'a, button, .liquid-btn, .nav-tab, .filter-pill, .exp-tab-btn, .spec-pill-card, .arc-card, .gallery figure';

  // Bind ONLY to pointerdown so a click can never fire two taps (on press + release)
  document.addEventListener('pointerdown', e => {
    const target = e.target.closest(TAP_SELECTOR);
    if (!target) return;
    playGlassTap(target.classList.contains('primary'), e.clientX, e.clientY);
  });

  /* ------------------------------------------------------------
     5. UPGRADE A: DIRECTLY DRAGGABLE 3D ROLLING HERO PANORAMA
        (1:1 Pointer Tracking + Apple Momentum Physics + Click Hysteresis)
     ------------------------------------------------------------ */
  const arcTrack = document.querySelector('.hero-arc-track');
  const arcCards = arcTrack ? Array.from(arcTrack.querySelectorAll('.arc-card')) : [];
  if (arcCards.length > 0) {
    let arcOffset = 0;
    let arcHoverIdx = -1;
    let isArcHovered = false;
    let isDragging = false;
    let dragMoved = false;
    let dragStartX = 0;
    let lastDragX = 0;
    let lastDragTime = 0;
    let momentumVel = 0; // normalized offset units per frame
    const BASE_DRIFT = 0.00026;

    arcTrack.addEventListener('mouseenter', () => { isArcHovered = true; });
    arcTrack.addEventListener('mouseleave', () => { isArcHovered = false; arcHoverIdx = -1; });

    arcCards.forEach((card, idx) => {
      card.addEventListener('mouseenter', () => { arcHoverIdx = idx; });
      card.addEventListener('mouseleave', () => { if (arcHoverIdx === idx) arcHoverIdx = -1; });
      // Prevent link navigation if the user just dragged the panorama past 10px hysteresis
      card.addEventListener('click', e => {
        if (dragMoved) {
          e.preventDefault();
          e.stopPropagation();
        }
      });
    });

    arcTrack.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      isDragging = true;
      dragMoved = false;
      dragStartX = e.clientX;
      lastDragX = e.clientX;
      lastDragTime = performance.now();
      momentumVel = 0;
      arcTrack.classList.add('is-dragging');
      try { arcTrack.setPointerCapture(e.pointerId); } catch (_) {}
    });

    arcTrack.addEventListener('pointermove', e => {
      if (!isDragging) return;
      const now = performance.now();
      const dxTotal = e.clientX - dragStartX;
      if (Math.abs(dxTotal) > 10) {
        dragMoved = true;
      }
      const dx = e.clientX - lastDragX;
      const dt = Math.max(8, now - lastDragTime);
      const trackW = arcTrack.clientWidth || 1050;
      const deltaOffset = -(dx / (trackW * 1.45));
      arcOffset = (arcOffset + deltaOffset + 10) % 1;

      // Track instantaneous release velocity scaled to ~16.6ms frame
      const instVel = deltaOffset * (16.6 / dt);
      momentumVel = momentumVel * 0.45 + instVel * 0.55;

      lastDragX = e.clientX;
      lastDragTime = now;
    });

    const endDrag = e => {
      if (!isDragging) return;
      isDragging = false;
      arcTrack.classList.remove('is-dragging');
      try { arcTrack.releasePointerCapture(e.pointerId); } catch (_) {}
      // Clamp peak flick velocity so it glides gracefully with Apple exponential decay
      momentumVel = Math.max(-0.025, Math.min(0.025, momentumVel));
      setTimeout(() => { dragMoved = false; }, 50);
    };
    arcTrack.addEventListener('pointerup', endDrag);
    arcTrack.addEventListener('pointercancel', endDrag);

    function renderPanoramaFrame() {
      const N = arcCards.length;
      const trackW = arcTrack.clientWidth || 1050;
      const spreadX = Math.min(620, trackW * 0.56);

      for (let i = 0; i < N; i++) {
        const card = arcCards[i];
        let u = ((i / N) - arcOffset) % 1;
        if (u < -0.5) u += 1;
        if (u >= 0.5) u -= 1;

        const theta = u * 2.44;
        const x = Math.sin(theta) * spreadX;
        const baseZ = -Math.cos(theta) * 140 + 15;
        const isHot = !isDragging && i === arcHoverIdx;
        const hoverBoostZ = isHot ? 38 : 0;
        const hoverScale = isHot ? 1.06 : 0.94;
        const z = baseZ + hoverBoostZ;
        const rotY = -theta * 30;
        const y = Math.cos(theta) * 14 - 8;

        const edgeDist = 0.5 - Math.abs(u);
        const alpha = Math.max(0, Math.min(1, edgeDist * 5.2));

        card.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, ${z.toFixed(1)}px) rotateY(${rotY.toFixed(1)}deg) scale(${hoverScale})`;
        card.style.opacity = isHot ? '1' : (alpha * 0.92).toFixed(2);
        card.style.pointerEvents = alpha > 0.25 ? 'auto' : 'none';
      }
    }

    let isPanoramaVisible = true;
    const panoramaRoot = arcTrack.closest('.hero-panorama') || arcTrack;
    if ('IntersectionObserver' in window) {
      const pObs = new IntersectionObserver(
        entries => {
          isPanoramaVisible = entries[0]?.isIntersecting ?? true;
        },
        { threshold: 0.01 }
      );
      pObs.observe(panoramaRoot);
    }

    function animatePanorama() {
      requestAnimationFrame(animatePanorama);
      if (!isPanoramaVisible || document.hidden || is3DInteracting) return;
      if (!isDragging) {
        if (Math.abs(momentumVel) > 0.00018) {
          // Apple exponential-decay momentum handoff
          arcOffset = (arcOffset + momentumVel + 10) % 1;
          momentumVel *= 0.94;
        } else {
          momentumVel = 0;
          const speed = isArcHovered ? 0 : BASE_DRIFT;
          arcOffset = (arcOffset + speed) % 1;
        }
      }
      renderPanoramaFrame();
    }

    renderPanoramaFrame();
    if (!prefersReducedMotion) {
      requestAnimationFrame(animatePanorama);
    }
  }

  /* ------------------------------------------------------------
     6. GALLERY IMAGE LIGHTBOX (SMOOTH MATERIALIZE & DISMISS)
     ------------------------------------------------------------ */
  const figures = document.querySelectorAll('.gallery figure');
  if (figures.length > 0) {
    const modal = document.createElement('div');
    modal.className = 'lightbox-backdrop';
    modal.innerHTML = `
      <div class="lightbox-inner liquid-glass">
        <img src="" alt="">
        <div class="lightbox-caption"></div>
      </div>
    `;
    document.body.appendChild(modal);
    const modalImg = modal.querySelector('img');
    const modalCap = modal.querySelector('.lightbox-caption');

    figures.forEach(fig => {
      fig.addEventListener('click', () => {
        const img = fig.querySelector('img');
        const cap = fig.querySelector('figcaption');
        if (!img) return;
        modalImg.src = img.src;
        modalImg.alt = img.alt;
        modalCap.textContent = cap ? cap.textContent : img.alt;
        modal.classList.add('open');
      });
    });

    modal.addEventListener('click', () => modal.classList.remove('open'));
    window.addEventListener('keydown', e => {
      if (e.key === 'Escape') modal.classList.remove('open');
    });
  }

  /* ------------------------------------------------------------
     7. UPGRADE D: GPU-ACCELERATED CLIP-PATH SCROLL REVEALS
     ------------------------------------------------------------ */
  const revealTargets = document.querySelectorAll('.stat-card, .proj-card, .process-card, .gallery figure');
  if (revealTargets.length > 0 && !prefersReducedMotion && 'IntersectionObserver' in window) {
    revealTargets.forEach((el, idx) => {
      el.classList.add('reveal-clip');
      el.style.setProperty('--reveal-delay', `${(idx % 3) * 55}ms`);
    });

    const revealObserver = new IntersectionObserver((entries, obs) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          obs.unobserve(entry.target);
        }
      });
    }, { threshold: 0.08, rootMargin: '0px 0px -36px 0px' });

    revealTargets.forEach(el => revealObserver.observe(el));
  }

  /* ------------------------------------------------------------
     8. ENHANCEMENT 3: ONE-CLICK COPY EMAIL + SONNER GLASS TOAST
     ------------------------------------------------------------ */
  let activeToastTimer = null;
  function showGlassToast(message) {
    let toast = document.querySelector('.glass-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.className = 'glass-toast';
      toast.setAttribute('role', 'status');
      toast.setAttribute('aria-live', 'polite');
      toast.addEventListener('click', () => toast.classList.remove('show'));
      document.body.appendChild(toast);
    }
    toast.innerHTML = `<span class="toast-dot"></span><span>${message}</span>`;
    requestAnimationFrame(() => toast.classList.add('show'));
    clearTimeout(activeToastTimer);
    activeToastTimer = setTimeout(() => {
      toast.classList.remove('show');
    }, 3200);
  }

  document.querySelectorAll('[data-copy-email]').forEach(btn => {
    btn.addEventListener('click', () => {
      const email = btn.dataset.copyEmail;
      if (!email) return;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(email).then(() => {
          showGlassToast(`Copied ${email} to clipboard`);
        }).catch(() => {
          showGlassToast(`Email: ${email}`);
        });
      } else {
        const ta = document.createElement('textarea');
        ta.value = email;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        try { document.execCommand('copy'); } catch (_) {}
        ta.remove();
        showGlassToast(`Copied ${email} to clipboard`);
      }
    });
  });

  /* ------------------------------------------------------------
     9. RESUME FLEET AIRCRAFT ORIGIN-AWARE HOVER / TAP POPOVER
     ------------------------------------------------------------ */
  const fleetChips = document.querySelectorAll('.fleet-chip');
  if (fleetChips.length > 0) {
    const popover = document.createElement('div');
    popover.className = 'fleet-popover';
    popover.setAttribute('role', 'tooltip');
    popover.innerHTML = `
      <img src="" alt="">
      <div class="fleet-popover-meta">
        <div class="fleet-popover-title"></div>
        <div class="fleet-popover-sub"></div>
      </div>
    `;
    document.body.appendChild(popover);

    const popImg = popover.querySelector('img');
    const popTitle = popover.querySelector('.fleet-popover-title');
    const popSub = popover.querySelector('.fleet-popover-sub');
    let activeChip = null;

    // Preload all 6 fleet photos silently so first hover is instantaneous
    fleetChips.forEach(chip => {
      if (chip.dataset.fleetImg) {
        const pre = new Image();
        pre.src = chip.dataset.fleetImg;
      }
    });

    const showForChip = chip => {
      const r = chip.getBoundingClientRect();
      const popW = 268;
      const popH = 208;
      const margin = 12;

      popImg.src = chip.dataset.fleetImg || '';
      popImg.alt = chip.dataset.fleetTitle || chip.textContent.trim();
      popTitle.textContent = chip.dataset.fleetTitle || chip.textContent.trim();
      popSub.textContent = chip.dataset.fleetSub || '';

      let left = r.left + r.width / 2 - popW / 2;
      left = Math.max(margin, Math.min(window.innerWidth - popW - margin, left));

      let top = r.top - popH - 10;
      if (top < margin) {
        top = r.bottom + 10;
        popover.style.transformOrigin = 'top center';
      } else {
        popover.style.transformOrigin = 'bottom center';
      }

      popover.style.left = `${left.toFixed(1)}px`;
      popover.style.top = `${top.toFixed(1)}px`;
      popover.classList.add('open');

      fleetChips.forEach(c => c.classList.remove('is-active'));
      chip.classList.add('is-active');
      activeChip = chip;
    };

    const hidePopover = () => {
      popover.classList.remove('open');
      fleetChips.forEach(c => c.classList.remove('is-active'));
      activeChip = null;
    };

    fleetChips.forEach(chip => {
      if (supportsFineHover) {
        chip.addEventListener('mouseenter', () => showForChip(chip));
        chip.addEventListener('mouseleave', hidePopover);
      }
      chip.addEventListener('focus', () => showForChip(chip));
      chip.addEventListener('blur', hidePopover);
      chip.addEventListener('click', e => {
        e.stopPropagation();
        if (activeChip === chip && popover.classList.contains('open')) {
          hidePopover();
        } else {
          showForChip(chip);
        }
      });
    });

    document.addEventListener('click', e => {
      if (!e.target.closest('.fleet-chip')) hidePopover();
    });
    window.addEventListener('scroll', hidePopover, { passive: true });
    window.addEventListener('keydown', e => {
      if (e.key === 'Escape') hidePopover();
    });
  }

  /* ------------------------------------------------------------
     10. D3 MOTION PRO SPRING PHYSICS LAYER (Magnetic Buttons,
         Tabular Odometer Counters, Crossfade Copy, Cmd+K Palette)
     ------------------------------------------------------------ */
  if (window.D3MotionUI && window.D3MotionUI.initAfterNav) {
    window.D3MotionUI.initAfterNav();
  }
})();
