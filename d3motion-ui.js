/* ============================================================
   D3 Motion Pro Interactive Runtime — Joseph Komgbenda Portfolio
   Powered by d3motion-pro spring physics (Euler sub-stepped 1/120s):
   1. Rubber-dock dual-edge spring pills (lead 620/36 + trail 190/19)
   2. Magnetic spring buttons (follow 900/50 + settle 280/22)
   3. Tabular odometer spring stat counters (zero layout jitter)
   4. Crossfade (xswap) copy-email button with animated SVG checkmark
   5. Studio Command Palette (Cmd/Ctrl+K) with spring row glider
   ============================================================ */
(() => {
  'use strict';

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const mix = (a, b, p) => a + (b - a) * p;

  // From-rest damped spring (zeta ~0.55, normalized to 1 at p=1)
  const sprRaw = p =>
    1 - Math.exp(-6.5 * p) * (Math.cos(9.86 * p) + (6.5 / 9.86) * Math.sin(9.86 * p));
  const springCurve = p => (p <= 0 ? 0 : p >= 1 ? 1 : sprRaw(p) / sprRaw(1));

  const SPRING_PRESETS = {
    follow: { stiffness: 900, damping: 50 },
    settle: { stiffness: 280, damping: 22 },
    soft:   { stiffness: 260, damping: 24 },
    lead:   { stiffness: 620, damping: 36 },
    trail:  { stiffness: 190, damping: 19 },
    pop:    { stiffness: 520, damping: 16 },
    fade:   { stiffness: 420, damping: 32 },
  };

  function createSpring(initial = 0, preset = 'settle') {
    const base = typeof preset === 'string' ? (SPRING_PRESETS[preset] || SPRING_PRESETS.settle) : preset;
    const cfg = { stiffness: base.stiffness, damping: base.damping };
    let x = initial;
    let v = 0;
    let target = initial;

    return {
      get value() { return x; },
      get velocity() { return v; },
      get target() { return target; },
      setTarget(next, overridePreset) {
        target = next;
        if (overridePreset) {
          const c = typeof overridePreset === 'string' ? SPRING_PRESETS[overridePreset] : overridePreset;
          if (c) {
            cfg.stiffness = c.stiffness;
            cfg.damping = c.damping;
          }
        }
      },
      snap(next) {
        x = next;
        target = next;
        v = 0;
      },
      step(dt = 1 / 60) {
        const clampedDt = Math.min(dt, 0.05);
        const steps = Math.max(1, Math.ceil(clampedDt / (1 / 120)));
        const h = clampedDt / steps;
        for (let i = 0; i < steps; i++) {
          const force = -cfg.stiffness * (x - target) - cfg.damping * v;
          v += force * h;
          x += v * h;
        }
        return x;
      },
      isSettled(eps = 0.05) {
        return Math.abs(x - target) < eps && Math.abs(v) < eps * 2;
      }
    };
  }

  /* ------------------------------------------------------------
     1. RUBBER-DOCK DUAL-EDGE SPRING SLIDING PILL
        Leading edge moves with lead (620, 36), trailing edge follows
        with trail (190, 19) for authentic liquid elastic stretch.
     ------------------------------------------------------------ */
  function attachRubberPill(container, itemSelector, activeSelector) {
    if (!container) return null;
    const items = Array.from(container.querySelectorAll(itemSelector));
    if (items.length === 0) return null;

    container.classList.add('has-sliding-pill');
    let indicator = container.querySelector(':scope > .sliding-pill-indicator');
    if (!indicator) {
      indicator = document.createElement('span');
      indicator.className = 'sliding-pill-indicator';
      indicator.setAttribute('aria-hidden', 'true');
      container.insertBefore(indicator, container.firstChild);
    }

    const leftSp = createSpring(0, 'settle');
    const rightSp = createSpring(0, 'settle');
    const topSp = createSpring(0, 'soft');
    const heightSp = createSpring(0, 'soft');
    let rafId = 0;
    let lastTs = 0;
    let initialized = false;

    const applyRect = (l, r, t, h) => {
      const w = Math.max(12, r - l);
      indicator.style.transform = `translate3d(${l.toFixed(2)}px, ${t.toFixed(2)}px, 0)`;
      indicator.style.width = `${w.toFixed(2)}px`;
      indicator.style.height = `${Math.max(12, h).toFixed(2)}px`;
      indicator.style.top = '0px';
      indicator.style.left = '0px';
      indicator.style.opacity = '1';
    };

    const tick = now => {
      const dt = lastTs ? (now - lastTs) / 1000 : 1 / 60;
      lastTs = now;
      const l = leftSp.step(dt);
      const r = rightSp.step(dt);
      const t = topSp.step(dt);
      const h = heightSp.step(dt);
      applyRect(l, r, t, h);
      if (!leftSp.isSettled() || !rightSp.isSettled() || !topSp.isSettled() || !heightSp.isSettled()) {
        rafId = requestAnimationFrame(tick);
      } else {
        applyRect(leftSp.target, rightSp.target, topSp.target, heightSp.target);
        rafId = 0;
        lastTs = 0;
      }
    };

    const moveTo = (el, instant = false) => {
      if (!el) return;
      const cRect = container.getBoundingClientRect();
      const eRect = el.getBoundingClientRect();
      if (eRect.width < 1 || eRect.height < 1) return;

      const targetL = eRect.left - cRect.left;
      const targetR = targetL + eRect.width;
      const targetT = eRect.top - cRect.top;
      const targetH = eRect.height;

      if (instant || !initialized || reducedMotion) {
        if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
        leftSp.snap(targetL);
        rightSp.snap(targetR);
        topSp.snap(targetT);
        heightSp.snap(targetH);
        applyRect(targetL, targetR, targetT, targetH);
        initialized = true;
        return;
      }

      const movingRight = targetL > leftSp.value;
      const sameRow = Math.abs(targetT - topSp.value) < 6;
      if (sameRow) {
        leftSp.setTarget(targetL, movingRight ? 'trail' : 'lead');
        rightSp.setTarget(targetR, movingRight ? 'lead' : 'trail');
      } else {
        leftSp.setTarget(targetL, 'soft');
        rightSp.setTarget(targetR, 'soft');
      }
      topSp.setTarget(targetT, 'soft');
      heightSp.setTarget(targetH, 'soft');

      if (!rafId) {
        lastTs = 0;
        rafId = requestAnimationFrame(tick);
      }
    };

    const getActive = () => container.querySelector(activeSelector) || items[0];
    requestAnimationFrame(() => moveTo(getActive(), true));
    window.addEventListener('resize', () => moveTo(getActive(), true));

    if (finePointer) {
      items.forEach(item => {
        item.addEventListener('mouseenter', () => moveTo(item, false));
      });
      container.addEventListener('mouseleave', () => moveTo(getActive(), false));
    }

    return { moveTo, getActive };
  }

  /* ------------------------------------------------------------
     2. MAGNETIC SPRING BUTTONS (follow 900/50 -> settle 280/22)
     ------------------------------------------------------------ */
  function initMagneticButtons() {
    if (!finePointer || reducedMotion) return;
    const targets = document.querySelectorAll('.liquid-btn.primary, .hero-cta-pill, .footer-icon-btn');
    targets.forEach(el => {
      const sx = createSpring(0, 'follow');
      const sy = createSpring(0, 'follow');
      let raf = 0;
      let last = 0;

      const step = now => {
        const dt = last ? (now - last) / 1000 : 1 / 60;
        last = now;
        const x = sx.step(dt);
        const y = sy.step(dt);
        el.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)`;
        if (!sx.isSettled(0.04) || !sy.isSettled(0.04)) {
          raf = requestAnimationFrame(step);
        } else {
          if (sx.target === 0 && sy.target === 0) el.style.transform = '';
          raf = 0;
          last = 0;
        }
      };

      const start = () => {
        if (!raf) {
          last = 0;
          raf = requestAnimationFrame(step);
        }
      };

      el.addEventListener('pointermove', e => {
        const r = el.getBoundingClientRect();
        const dx = clamp((e.clientX - (r.left + r.width * 0.5)) / (r.width * 0.5), -1, 1);
        const dy = clamp((e.clientY - (r.top + r.height * 0.5)) / (r.height * 0.5), -1, 1);
        const pull = el.classList.contains('footer-icon-btn') ? 5.5 : 6.5;
        sx.setTarget(dx * pull, 'follow');
        sy.setTarget(dy * pull, 'follow');
        start();
      });

      el.addEventListener('pointerleave', () => {
        sx.setTarget(0, 'settle');
        sy.setTarget(0, 'settle');
        start();
      });
    });
  }

  /* ------------------------------------------------------------
     3. TABULAR SPRING ODOMETER COUNTERS (Zero Layout Jitter)
     ------------------------------------------------------------ */
  function initTabularCounters() {
    if (reducedMotion || !('IntersectionObserver' in window)) return;
    const stats = document.querySelectorAll('.stat-val');
    if (!stats.length) return;

    const animateStat = el => {
      // Find first text node containing a clean integer/signed number
      const textNode = Array.from(el.childNodes).find(n => n.nodeType === 3 && /\d/.test(n.textContent));
      if (!textNode) return;
      const raw = textNode.textContent;
      const match = raw.match(/^(.*?)(\d[\d,]*)(.*)$/);
      if (!match) return;
      const prefix = match[1];
      const numStr = match[2];
      const suffix = match[3];
      const hasComma = numStr.includes(',');
      const targetVal = parseInt(numStr.replace(/,/g, ''), 10);
      if (!Number.isFinite(targetVal) || targetVal === 0) return;

      const startVal = targetVal >= 100 ? Math.round(targetVal * 0.65) : 0;
      const dur = 760;
      const t0 = performance.now();

      const frame = now => {
        const p = clamp((now - t0) / dur);
        const eased = springCurve(p);
        const cur = Math.round(mix(startVal, targetVal, clamp(eased, 0, 1.03)));
        const clampedCur = p >= 1 ? targetVal : Math.min(targetVal, Math.max(0, cur));
        const formatted = hasComma ? clampedCur.toLocaleString('en-US') : String(clampedCur);
        textNode.textContent = `${prefix}${formatted}${suffix}`;
        if (p < 1) requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    };

    const obs = new IntersectionObserver((entries, o) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          animateStat(entry.target);
          o.unobserve(entry.target);
        }
      });
    }, { threshold: 0.35 });

    stats.forEach(el => obs.observe(el));
  }

  /* ------------------------------------------------------------
     4. CROSSFADE (XSWAP) COPY-TO-CLIPBOARD BUTTON
        Never snaps text at 50%: layers idle & copied states and
        crossfades opacity with an animated pathLength="1" check.
     ------------------------------------------------------------ */
  function initCrossfadeCopyButtons() {
    document.querySelectorAll('[data-copy-email]').forEach(btn => {
      if (btn.dataset.d3CopyInit) return;
      btn.dataset.d3CopyInit = '1';
      const label = btn.textContent.trim() || 'Copy Email';
      btn.classList.add('d3-copy-btn');
      btn.innerHTML = `
        <span class="d3-xswap-layer d3-xswap-idle">${label}</span>
        <span class="d3-xswap-layer d3-xswap-done" aria-hidden="true">
          <svg class="d3-check-svg" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">
            <path pathLength="1" d="M3.2 8.4 6.6 11.8 13.0 4.6"/>
          </svg>
          <span>Copied</span>
        </span>`;

      let resetTimer = 0;
      btn.addEventListener('click', () => {
        btn.classList.add('is-copied');
        clearTimeout(resetTimer);
        resetTimer = setTimeout(() => btn.classList.remove('is-copied'), 1750);
      });
    });
  }

  /* ------------------------------------------------------------
     5. STUDIO COMMAND PALETTE (Cmd/Ctrl+K) WITH SPRING ROW GLIDER
     ------------------------------------------------------------ */
  function initCommandPalette() {
    const COMMANDS = [
      { group: 'Navigation', label: 'Home & Hero Overview', hint: 'index.html', href: 'index.html' },
      { group: 'Live 3D Studio', label: 'ATR 72-600 CAD + ANSYS CFD Disks', hint: '3D Viewer', href: 'index.html#aero-studio', subject: 'atr72' },
      { group: 'Live 3D Studio', label: 'GE90 High-Bypass Turbofan (2,013 parts)', hint: '3D Viewer', href: 'index.html#aero-studio', subject: 'turbofan' },
      { group: 'Live 3D Studio', label: 'Eurojet EJ200 Military Turbofan', hint: '3D Viewer', href: 'index.html#aero-studio', subject: 'ej200' },
      { group: 'Case Studies', label: 'ATR 72-600 Propeller Slipstream Thesis', hint: 'CFD / RANS', href: 'project-atr72.html' },
      { group: 'Case Studies', label: 'Carter Fusion 260 Business Jet Concept', hint: 'Aircraft Design', href: 'project-carter260.html' },
      { group: 'Case Studies', label: 'Tailless Flying-Wing UAV (AVL & BEM)', hint: 'Aerodynamics', href: 'project-uav.html' },
      { group: 'Navigation', label: 'All Engineering Projects', hint: 'projects.html', href: 'projects.html' },
      { group: 'Navigation', label: 'Full 3D CAD & Propulsion Gallery', hint: 'cad-portfolio.html', href: 'cad-portfolio.html' },
      { group: 'Navigation', label: 'Curriculum Vitae & Resume PDF', hint: 'resume.html', href: 'resume.html' },
      { group: 'Contact', label: 'Copy Email (komgbendajoseph6@gmail.com)', hint: 'Clipboard', action: 'copy-email' },
      { group: 'Contact', label: 'Open LinkedIn Profile', hint: 'External', href: 'https://www.linkedin.com/in/joseph-komgbenda-38bb41287/', external: true },
      { group: 'Contact', label: 'Open GitHub (@Joe47122)', hint: 'External', href: 'https://github.com/Joe47122', external: true },
    ];

    // Add sleek Cmd+K trigger pill into navbar right group
    const rightGroup = document.querySelector('nav.top-pill .nav-right-group');
    let openBtn = null;
    if (rightGroup) {
      openBtn = document.createElement('button');
      openBtn.type = 'button';
      openBtn.className = 'liquid-btn sm cmd-k-trigger';
      openBtn.setAttribute('aria-label', 'Open quick command palette');
      openBtn.title = 'Quick navigation (Ctrl+K / ⌘K)';
      const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
      openBtn.innerHTML = `<kbd>${isMac ? '⌘K' : 'Ctrl K'}</kbd>`;
      rightGroup.insertBefore(openBtn, rightGroup.firstChild);
    }

    const backdrop = document.createElement('div');
    backdrop.className = 'cmd-backdrop';
    backdrop.setAttribute('aria-hidden', 'true');
    backdrop.innerHTML = `
      <div class="cmd-modal" role="dialog" aria-modal="true" aria-label="Quick navigation">
        <div class="cmd-search-row">
          <svg class="cmd-search-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="9" cy="9" r="5.8"/><path d="m13.5 13.5 3.6 3.6"/></svg>
          <input type="text" class="cmd-input" placeholder="Jump to 3D engine, thesis, CAD gallery, or contact…" autocomplete="off" spellcheck="false" />
          <kbd class="cmd-esc">ESC</kbd>
        </div>
        <div class="cmd-list" role="listbox">
          <span class="cmd-row-glider" aria-hidden="true"></span>
          <div class="cmd-rows"></div>
        </div>
        <div class="cmd-footer">
          <span><kbd>↑</kbd><kbd>↓</kbd> Navigate</span>
          <span><kbd>↵</kbd> Open</span>
          <span><kbd>ESC</kbd> Close</span>
        </div>
      </div>`;
    document.body.appendChild(backdrop);

    const input = backdrop.querySelector('.cmd-input');
    const listWrap = backdrop.querySelector('.cmd-list');
    const rowsWrap = backdrop.querySelector('.cmd-rows');
    const glider = backdrop.querySelector('.cmd-row-glider');

    let filtered = COMMANDS.slice();
    let activeIdx = 0;
    const gliderY = createSpring(0, 'soft');
    const gliderH = createSpring(40, 'soft');
    let gliderRaf = 0;
    let gliderLast = 0;

    const moveGlider = (rowEl, instant = false) => {
      if (!rowEl) {
        glider.style.opacity = '0';
        return;
      }
      const lRect = listWrap.getBoundingClientRect();
      const rRect = rowEl.getBoundingClientRect();
      const y = rRect.top - lRect.top + listWrap.scrollTop;
      const h = rRect.height;
      glider.style.opacity = '1';
      if (instant || reducedMotion) {
        if (gliderRaf) { cancelAnimationFrame(gliderRaf); gliderRaf = 0; }
        gliderY.snap(y);
        gliderH.snap(h);
        glider.style.transform = `translate3d(0, ${y.toFixed(1)}px, 0)`;
        glider.style.height = `${h.toFixed(1)}px`;
        return;
      }
      gliderY.setTarget(y, 'soft');
      gliderH.setTarget(h, 'soft');
      if (!gliderRaf) {
        gliderLast = 0;
        const tick = now => {
          const dt = gliderLast ? (now - gliderLast) / 1000 : 1 / 60;
          gliderLast = now;
          const cy = gliderY.step(dt);
          const ch = gliderH.step(dt);
          glider.style.transform = `translate3d(0, ${cy.toFixed(1)}px, 0)`;
          glider.style.height = `${ch.toFixed(1)}px`;
          if (!gliderY.isSettled(0.2) || !gliderH.isSettled(0.2)) {
            gliderRaf = requestAnimationFrame(tick);
          } else {
            gliderRaf = 0;
          }
        };
        gliderRaf = requestAnimationFrame(tick);
      }
    };

    const runCommand = cmd => {
      if (!cmd) return;
      close();
      if (cmd.action === 'copy-email') {
        const email = 'komgbendajoseph6@gmail.com';
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(email).catch(() => {});
        }
        const existingBtn = document.querySelector('[data-copy-email]');
        if (existingBtn) existingBtn.click();
        return;
      }
      if (cmd.subject) {
        const tabBtn = document.querySelector(`[data-studio-subject="${cmd.subject}"]`);
        if (tabBtn) {
          tabBtn.click();
          const sec = document.getElementById('aero-studio');
          if (sec) sec.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth' });
          return;
        }
      }
      if (cmd.external) {
        window.open(cmd.href, '_blank', 'noopener');
      } else if (cmd.href) {
        window.location.href = cmd.href;
      }
    };

    const renderRows = (instant = false) => {
      rowsWrap.innerHTML = '';
      if (!filtered.length) {
        rowsWrap.innerHTML = '<div class="cmd-empty">No matching engineering pages or actions.</div>';
        glider.style.opacity = '0';
        return;
      }
      activeIdx = Math.max(0, Math.min(activeIdx, filtered.length - 1));
      filtered.forEach((cmd, idx) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'cmd-row' + (idx === activeIdx ? ' is-active' : '');
        btn.setAttribute('role', 'option');
        btn.setAttribute('aria-selected', String(idx === activeIdx));
        btn.innerHTML = `
          <span class="cmd-row-main">
            <span class="cmd-row-group">${cmd.group}</span>
            <span class="cmd-row-label">${cmd.label}</span>
          </span>
          <span class="cmd-row-hint">${cmd.hint}</span>`;
        btn.addEventListener('mouseenter', () => {
          activeIdx = idx;
          syncActiveRow(false);
        });
        btn.addEventListener('click', () => runCommand(cmd));
        rowsWrap.appendChild(btn);
      });
      requestAnimationFrame(() => {
        const activeEl = rowsWrap.children[activeIdx];
        moveGlider(activeEl, instant);
      });
    };

    const syncActiveRow = (scrollIntoView = true) => {
      const rows = rowsWrap.children;
      for (let i = 0; i < rows.length; i++) {
        const on = i === activeIdx;
        rows[i].classList.toggle('is-active', on);
        rows[i].setAttribute('aria-selected', String(on));
      }
      const el = rows[activeIdx];
      if (el) {
        if (scrollIntoView) el.scrollIntoView({ block: 'nearest' });
        moveGlider(el, false);
      }
    };

    const open = () => {
      backdrop.classList.add('open');
      backdrop.setAttribute('aria-hidden', 'false');
      input.value = '';
      filtered = COMMANDS.slice();
      activeIdx = 0;
      renderRows(true);
      requestAnimationFrame(() => input.focus());
    };

    const close = () => {
      backdrop.classList.remove('open');
      backdrop.setAttribute('aria-hidden', 'true');
    };

    if (openBtn) openBtn.addEventListener('click', open);
    backdrop.addEventListener('click', e => {
      if (e.target === backdrop) close();
    });

    input.addEventListener('input', () => {
      const q = input.value.trim().toLowerCase();
      filtered = q
        ? COMMANDS.filter(c => `${c.group} ${c.label} ${c.hint}`.toLowerCase().includes(q))
        : COMMANDS.slice();
      activeIdx = 0;
      renderRows(true);
    });

    window.addEventListener('keydown', e => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (backdrop.classList.contains('open')) close();
        else open();
        return;
      }
      if (!backdrop.classList.contains('open')) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (filtered.length) {
          activeIdx = (activeIdx + 1) % filtered.length;
          syncActiveRow(true);
        }
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (filtered.length) {
          activeIdx = (activeIdx - 1 + filtered.length) % filtered.length;
          syncActiveRow(true);
        }
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (filtered[activeIdx]) runCommand(filtered[activeIdx]);
      }
    });
  }

  window.D3MotionUI = Object.freeze({
    SPRING_PRESETS,
    createSpring,
    attachRubberPill,
    initAfterNav() {
      initMagneticButtons();
      initTabularCounters();
      initCrossfadeCopyButtons();
      initCommandPalette();
    }
  });
})();
