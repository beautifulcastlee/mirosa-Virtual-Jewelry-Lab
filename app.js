/**
 * Mirosa — Virtual Jewelry Lab
 * Core Application Engine (Vanilla JS + Matter.js + GSAP)
 */

document.addEventListener('DOMContentLoaded', () => {
  // Initialize Lucide icons
  if (typeof lucide !== 'undefined') {
    lucide.createIcons();
  }

  // --- Constants & Configurations ---
  let SLOT_COUNT = 32;
  let BEAD_PILE_SIZE = 40;

  // Bead Image Preloader
  const beadImages = [];
  const beadImageSrcs = [
    'assets/1 (1).png',
    'assets/1 (9).png',
    'assets/1 (10).png',
    'assets/1 (11).png',
    'assets/1 (12).png',
    'assets/1 (13).png',
    'assets/1 (14).png',
    'assets/1 (15).png',
    'assets/1 (17).png',
    'assets/1 (18).png',
    'assets/1 (22).png',
    'assets/1 (29).png',
    'assets/1 (31).png',
    'assets/1 (32).png',
    'assets/1 (33).png',
    'assets/1 (34).png',
    'assets/1 (35).png',
    'assets/1 (40).png',
    'assets/1 (41).png',
    'assets/2 (1).png',
    'assets/2 (2).png',
    'assets/2 (3).png',
    'assets/2 (4).png',
    'assets/2 (5).png',
    'assets/2 (6).png',
    'assets/2 (7).png',
    'assets/2 (8).png',
    'assets/2 (9).png',
    'assets/2 (10).png',
    'assets/2 (11).png',
    'assets/2 (12).png',
    'assets/2 (13).png',
    'assets/2 (14).png',
    'assets/2 (15).png',
    'assets/2 (16).png'
  ];

  function preloadImages() {
    beadImageSrcs.forEach((src) => {
      const img = new Image();
      img.src = src;
      beadImages.push(img);
    });
  }
  preloadImages();

  // OneEuroFilter class for hand tracking coordinate smoothing
  class OneEuroFilter {
    constructor(freq, mincutoff = 1.0, beta = 0.0, dcutoff = 1.0) {
      this.freq = freq;
      this.mincutoff = mincutoff;
      this.beta = beta;
      this.dcutoff = dcutoff;
      this.x = null;
      this.dx = 0;
      this.lastTime = null;
    }

    filter(value, timestamp) {
      if (this.x === null) {
        this.x = value;
        this.lastTime = timestamp || Date.now();
        return value;
      }
      const currentTime = timestamp || Date.now();
      const dt = (currentTime - this.lastTime) / 1000;
      this.lastTime = currentTime;
      if (dt <= 0) return this.x;

      const dvalue = (value - this.x) / dt;
      const alphaD = this.smoothingFactor(dt, this.dcutoff);
      this.dx = this.dx + alphaD * (dvalue - this.dx);

      const cutoff = this.mincutoff + this.beta * Math.abs(this.dx);
      const alpha = this.smoothingFactor(dt, cutoff);
      this.x = this.x + alpha * (value - this.x);
      return this.x;
    }

    smoothingFactor(dt, cutoff) {
      const r = 2 * Math.PI * cutoff * dt;
      return r / (r + 1);
    }
  }

  // Refined Brand Color Palette from Gemstone & Glass Bead Reference Images
  const PALETTE = [
    { name: 'lapisPeriwinkle', base: '#879fe6', light: '#b0c2f7', dark: '#5e75bf' },
    { name: 'deepEggplant', base: '#502263', light: '#7b4b8f', dark: '#2d0f3b' },
    { name: 'coralRed', base: '#e63535', light: '#f76a6a', dark: '#b31515' },
    { name: 'rosePink', base: '#fca3c6', light: '#ffd1e4', dark: '#d6749b' },
    { name: 'oliveJade', base: '#8a9657', light: '#b0bc7f', dark: '#616c35' },
    { name: 'pearlWhite', base: '#fcf8f2', light: '#ffffff', dark: '#ded3c3' },
    { name: 'amberOrange', base: '#f5a623', light: '#ffd27d', dark: '#b8750a' },
    { name: 'opalineBlue', base: '#bde3f2', light: '#e1f4fc', dark: '#8bc0d9' },
    { name: 'turquoise', base: '#3ca8b3', light: '#79c8d1', dark: '#1e7b85' }
  ];

  // --- State Variables ---
  let scene = 'landing'; // 'landing' | 'transition' | 'customizing' | 'completed'
  let W = window.innerWidth;
  let H = window.innerHeight;
  const DIAL_OFFSET = 220;

  // Selection dial slide up transition state
  let dialTransition = { y: H };

  // Webcam AR Try-On state variables
  let isCameraActive = false;
  let isARLoading = false;
  
  let selectedSlotIndex = 0; // Top slot selected by default
  let hoveredSlotIndex = null; // Track currently hovered empty slot
  const dialState = { angle: 0 };
  let targetDialIndex = 0;
  let dialBeads = [];
  let flyingBeads = [];
  
  let lastClickTime = 0;
  let lastClickedSlotIdx = null;
  let lastClickedSlot = null;
  let activeGrabSlot = null;
  let grabStartX = 0;
  let grabStartY = 0;
  let grabbedBody = null;
  let isDraggingDial = false;
  let dragStartY = 0;
  let dragStartAngle = 0;

  let faceLandmarker = null;
  let poseLandmarker = null;
  let isTryOnMode = true;
  let isWebcamExpanded = false;
  let necklaceRotationOffset = 0;
  let necklaceRadiusScale = { value: 1.0 };
  let necklaceCenterYPercent = { value: 0.5 };
  let tryOnScaleMultiplier = 0.52;
  let tryOnYOffsetMultiplier = 0.35;

  const webcamCanvas = document.getElementById('webcam-canvas');
  const webcamCtx = webcamCanvas.getContext('2d');

  let neckFilterX = null;
  let neckFilterY = null;
  let neckFilterScale = null;
  let neckFilterAngle = null;
  let cameraStream = null;
  let activeDetectionLoop = false;

  const canvas = document.getElementById('app-canvas');
  const ctx = canvas.getContext('2d');
  canvas.width = W;
  canvas.height = H;
  canvas.style.touchAction = 'none'; // Prevent scroll on touch devices

  let slots = [];
  let sparkles = [];

  // Matter.js Physics Variables
  const { Engine, World, Bodies, Body, Composite, Mouse, MouseConstraint } = Matter;
  let engine, world;
  let mouseConstraint;
  let floor, leftWall, rightWall;

  // --- Dynamic Slot Count Adjustment ---
  function updateSlotCount(newCount) {
    if (newCount === SLOT_COUNT) return;
    
    const oldCount = SLOT_COUNT;
    SLOT_COUNT = newCount;
    
    // Update counter text
    updateCounter();

    // If slot count decreases, make excess beads fall physically
    if (newCount < oldCount) {
      for (let i = newCount; i < oldCount; i++) {
        if (slots[i] && slots[i].bead) {
          const beadData = slots[i].bead;
          slots[i].bead = null;
          
          // Spawn physical body on floor
          const body = createPhysicsBodyFromBead(slots[i].x, slots[i].y, beadData);
          if (body) {
            Body.setVelocity(body, { x: (Math.random() - 0.5) * 2, y: 1 });
            World.add(world, body);
          }
        }
      }
      slots.splice(newCount);
    }
    
    // Recalculate target positions for the remaining/new slots
    const centerY = H / 2;
    let necklaceRadius = Math.min(W, H) * 0.23;
    if (necklaceRadius < 150) necklaceRadius = 150;
    if (necklaceRadius > 220) necklaceRadius = 220;

    for (let i = 0; i < SLOT_COUNT; i++) {
      const targetAngle = (i / SLOT_COUNT) * Math.PI * 2 - Math.PI / 2 + necklaceRotationOffset;
      const targetX = W * 0.5 + Math.cos(targetAngle) * necklaceRadius;
      const targetY = centerY + Math.sin(targetAngle) * necklaceRadius;
      const targetAngleRot = targetAngle + Math.PI;

      if (i < slots.length) {
        // Smoothly tween existing slots to their new positions
        gsap.to(slots[i], {
          x: targetX,
          y: targetY,
          targetX: targetX,
          targetY: targetY,
          targetAngle: targetAngleRot,
          duration: 0.5,
          ease: 'power2.out'
        });
        if (slots[i].bead) {
          gsap.to(slots[i].bead, {
            x: targetX,
            y: targetY,
            angle: targetAngleRot,
            duration: 0.5,
            ease: 'power2.out'
          });
        }
      } else {
        // Add new slot
        slots.push({
          x: targetX,
          y: targetY,
          rx: 0.5,
          ry: 0.5,
          targetX: targetX,
          targetY: targetY,
          targetAngle: targetAngleRot,
          scale: 1,
          baseRadius: 10,
          bead: null
        });
        const newSlot = slots[i];
        gsap.fromTo(newSlot, { scale: 0.1 }, { scale: 1, duration: 0.5, ease: 'back.out(1.5)' });
      }
    }
  }

  // --- Slot Initialization ---
  function initSlots() {
    slots = [];
    const centerY = H / 2;
    let necklaceRadius = Math.min(W, H) * 0.23;
    if (necklaceRadius < 150) necklaceRadius = 150;
    if (necklaceRadius > 220) necklaceRadius = 220;

    for (let i = 0; i < SLOT_COUNT; i++) {
      const targetAngle = (i / SLOT_COUNT) * Math.PI * 2 - Math.PI / 2; // Start from top
      const targetX = W * 0.5 + Math.cos(targetAngle) * necklaceRadius; // Centered
      const targetY = centerY + Math.sin(targetAngle) * necklaceRadius;

      slots.push({
        x: targetX,
        y: targetY,
        rx: 0.5 + Math.cos(targetAngle) * 0.23,
        ry: 0.5 + Math.sin(targetAngle) * 0.23,
        targetX: targetX,
        targetY: targetY,
        targetAngle: targetAngle + Math.PI, // Radial alignment
        scale: 0, // Start hidden, pops sequentially during transition
        baseRadius: 8.5,
        bead: null
      });
    }
  }

  // --- Initialize Selection Dial Beads using Preloaded PNG Images ---
  function initDialBeads() {
    dialBeads = [];
    beadImages.forEach((img, idx) => {
      dialBeads.push({
        type: 'image',
        image: img,
        index: idx,
        size: { radius: 13 }
      });
    });
    // Reset dial angle/state
    dialState.angle = 0;
    targetDialIndex = 0;
  }

  // --- Place Selected Dial Bead into Currently Selected Slot ---
  function placeActiveBead() {
    if (selectedSlotIndex === null) return;
    const slot = slots[selectedSlotIndex];

    // Compute active bead index (closest to center Y = H/2)
    const dTheta = 0.13;
    let activeBeadIndex = Math.round(-dialState.angle / dTheta);
    activeBeadIndex = Math.max(0, Math.min(dialBeads.length - 1, activeBeadIndex));
    const beadData = dialBeads[activeBeadIndex];
    if (!beadData) return;

    // Source coords: Center of the dial
    const R_dial = H * 0.9;
    const dialCenterX = W + R_dial - DIAL_OFFSET;
    const activeBeadX = dialCenterX - R_dial;
    const activeBeadY = H / 2;

    const tempBead = {
      type: beadData.type,
      image: beadData.image,
      color: beadData.color,
      size: beadData.size,
      x: activeBeadX,
      y: activeBeadY,
      angle: 0,
      scale: 2.0
    };

    flyingBeads.push(tempBead);

    // Position transition
    gsap.to(tempBead, {
      x: slot.x,
      y: slot.y,
      angle: slot.targetAngle,
      duration: 0.65,
      ease: 'power3.inOut'
    });

    // Size transition with scale pop
    gsap.to(tempBead, {
      scale: 1.0,
      duration: 0.65,
      ease: 'back.out(1.2)',
      onComplete: () => {
        const idx = flyingBeads.indexOf(tempBead);
        if (idx !== -1) flyingBeads.splice(idx, 1);

        slot.bead = {
          type: beadData.type,
          image: beadData.image,
          color: beadData.color,
          size: beadData.size,
          x: slot.x,
          y: slot.y,
          angle: slot.targetAngle,
          scale: 1.0
        };

        updateCounter();
        checkCompletion();

        // Bounce slot visually on snap
        gsap.fromTo(slot, { scale: 1.35 }, { scale: 1, duration: 0.35, ease: 'power2.out' });
      }
    });

    // Auto-advance to the next empty slot clockwise
    let nextIndex = null;
    for (let step = 1; step <= SLOT_COUNT; step++) {
      const checkIdx = (selectedSlotIndex + step) % SLOT_COUNT;
      if (!slots[checkIdx].bead) {
        nextIndex = checkIdx;
        break;
      }
    }
    selectedSlotIndex = nextIndex;
  }

  // --- Matter.js Physics Engine Init ---
  function initPhysics() {
    engine = Engine.create({
      gravity: { y: 0.95 }
    });
    world = engine.world;

    updateBoundaries();

    // Create Mouse constraint for drag operations
    const mouse = Mouse.create(canvas);
    mouseConstraint = MouseConstraint.create(engine, {
      mouse: mouse,
      constraint: {
        stiffness: 0.12,
        render: { visible: false }
      }
    });

    World.add(world, mouseConstraint);

    // Disable standard wheel listeners to prevent event warnings
    mouseConstraint.mouse.element.removeEventListener('mousewheel', mouseConstraint.mouse.mousewheel);
    mouseConstraint.mouse.element.removeEventListener('DOMMouseScroll', mouseConstraint.mouse.mousewheel);

    // Handle Drag End to Snap Bead to Slot
    Matter.Events.on(mouseConstraint, 'enddrag', (event) => {
      const body = event.body;
      if (body && body.beadData) {
        let nearestSlot = null;
        let minDistance = Infinity;

        // Find nearest empty slot
        slots.forEach(slot => {
          if (!slot.bead) {
            const dist = Math.hypot(body.position.x - slot.x, body.position.y - slot.y);
            if (dist < minDistance) {
              minDistance = dist;
              nearestSlot = slot;
            }
          }
        });

        const snapThreshold = 45; // Magnet snap threshold in pixels
        if (nearestSlot && minDistance < snapThreshold) {
          // Snap Bead: Remove body from physical world, transfer state to slot
          World.remove(world, body);

          nearestSlot.bead = {
            type: body.beadData.type,
            color: body.beadData.color,
            size: body.beadData.originalSize, // original small size
            x: body.position.x,
            y: body.position.y,
            angle: body.angle,
            scale: 1.5, // starts at 1.5 scale (matching floor size)
            image: body.beadData.image
          };

          updateCounter();

          // Tween into exact circular slot coordinates while shrinking to scale 1.0!
          gsap.to(nearestSlot.bead, {
            x: nearestSlot.x,
            y: nearestSlot.y,
            angle: nearestSlot.targetAngle,
            scale: 1.0, // shrink to original size
            duration: 0.45,
            ease: 'back.out(1.5)',
            onComplete: checkCompletion
          });

          // Elegant slot bounce micro-animation
          gsap.fromTo(nearestSlot, { scale: 1.35 }, { scale: 1, duration: 0.35, ease: 'power2.out' });
        }
      }
    });

    // Run Engine
    const runner = Matter.Runner.create();
    Matter.Runner.run(runner, engine);
  }

  // --- Dynamic boundaries for window dimensions ---
  function updateBoundaries() {
    const thickness = 100;

    if (floor) World.remove(world, floor);
    if (leftWall) World.remove(world, leftWall);
    if (rightWall) World.remove(world, rightWall);

    floor = Bodies.rectangle(W / 2, H + thickness / 2, W * 2, thickness, { isStatic: true, friction: 0.3 });
    leftWall = Bodies.rectangle(-thickness / 2, H / 2, thickness, H * 2, { isStatic: true });
    rightWall = Bodies.rectangle(W + thickness / 2, H / 2, thickness, H * 2, { isStatic: true });

    World.add(world, [floor, leftWall, rightWall]);
  }

  // --- Create Single Physical Bead Body ---
  function createBeadBody(x, y) {
    const colorObj = PALETTE[Math.floor(Math.random() * PALETTE.length)];
    const rand = Math.random();
    const scale = 1.5; // Beads on the floor are 1.5x larger for easy grab
    let body;

    if (rand < 0.4) {
      // 1. Circle shape
      const origRadius = 11 + Math.random() * 4; // Original: 11px ~ 15px
      const radius = origRadius * scale;         // Floor: 16.5px ~ 22.5px
      body = Bodies.circle(x, y, radius, {
        restitution: 0.3,
        friction: 0.15,
        density: 0.001
      });
      body.beadData = { type: 'circle', color: colorObj, size: { radius }, originalSize: { radius: origRadius } };
    } else if (rand < 0.7) {
      // 2. Square shape
      const origSize = 22 + Math.random() * 5; // Original: 22px ~ 27px
      const size = origSize * scale;           // Floor: 33px ~ 40.5px
      body = Bodies.rectangle(x, y, size, size, {
        chamfer: { radius: 6 },
        restitution: 0.2,
        friction: 0.15,
        density: 0.001
      });
      body.beadData = { type: 'square', color: colorObj, size: { w: size, h: size }, originalSize: { w: origSize, h: origSize } };
    } else {
      // 3. Capsule shape
      const origW = 32 + Math.random() * 6; // Original: 32px ~ 38px
      const origH = 15 + Math.random() * 3; // Original: 15px ~ 18px
      const w = origW * scale;              // Floor: 48px ~ 57px
      const h = origH * scale;              // Floor: 22.5px ~ 27px
      body = Bodies.rectangle(x, y, w, h, {
        chamfer: { radius: h / 2 - 1 },
        restitution: 0.2,
        friction: 0.15,
        density: 0.001
      });
      body.beadData = { type: 'capsule', color: colorObj, size: { w, h }, originalSize: { w: origW, h: origH } };
    }

    return body;
  }

  // --- Populate Physical Bead Pile ---
  function spawnBeadPile(count) {
    const bodies = [];
    for (let i = 0; i < count; i++) {
      const x = W / 2 + (Math.random() - 0.5) * (W * 0.75);
      const y = -50 - Math.random() * 350; // Staggered drop cascade
      bodies.push(createBeadBody(x, y));
    }
    World.add(world, bodies);
  }

  // --- Helper to Create Physics Bead Body ---
  function createPhysicsBodyFromBead(x, y, beadData) {
    const { type, color, size, image } = beadData;
    const scale = 1.5;
    let body;

    if (type === 'image') {
      const radius = 13 * scale;
      body = Bodies.circle(x, y, radius, {
        restitution: 0.3,
        friction: 0.15,
        density: 0.001
      });
      body.beadData = { type, color, size: { radius }, originalSize: { radius: 13 }, image };
    } else if (type === 'circle') {
      const radius = size.radius * scale;
      body = Bodies.circle(x, y, radius, {
        restitution: 0.3,
        friction: 0.15,
        density: 0.001
      });
      body.beadData = { type, color, size: { radius }, originalSize: size };
    } else if (type === 'square') {
      const w = size.w * scale;
      const h = size.h * scale;
      body = Bodies.rectangle(x, y, w, h, {
        chamfer: { radius: 6 },
        restitution: 0.2,
        friction: 0.15,
        density: 0.001
      });
      body.beadData = { type, color, size: { w, h }, originalSize: size };
    } else if (type === 'capsule') {
      const w = size.w * scale;
      const h = size.h * scale;
      body = Bodies.rectangle(x, y, w, h, {
        chamfer: { radius: h / 2 - 1 },
        restitution: 0.2,
        friction: 0.15,
        density: 0.001
      });
      body.beadData = { type, color, size: { w, h }, originalSize: size };
    }

    return body;
  }

  // --- Clone Bead From Slot ---
  function cloneBeadFromSlot(slot) {
    if (!slot || !slot.bead) return;
    const beadData = slot.bead;
    const newBody = createPhysicsBodyFromBead(slot.x, slot.y, beadData);
    if (newBody) {
      Body.setVelocity(newBody, { x: (Math.random() - 0.5) * 2, y: -5 });
      World.add(world, newBody);

      // Visual feedback / sparkle on slot
      for (let i = 0; i < 8; i++) {
        sparkles.push({
          x: slot.x,
          y: slot.y,
          vx: (Math.random() - 0.5) * 3,
          vy: (Math.random() - 0.5) * 3 - 2,
          size: 2 + Math.random() * 3,
          alpha: 1,
          decay: 0.02 + Math.random() * 0.02,
          color: '#ffffff'
        });
      }
    }
  }

  // --- Un-snapping Bead on MouseDown / Grab Start ---
  function handleInteractionStart(clientX, clientY) {
    if (scene !== 'customizing' && scene !== 'completed') return;

    let clickedSlot = null;
    let minDistance = 24; // Interaction radius

    slots.forEach(slot => {
      if (slot.bead) {
        const dist = Math.hypot(clientX - slot.x, clientY - slot.y);
        if (dist < minDistance) {
          minDistance = dist;
          clickedSlot = slot;
        }
      }
    });

    if (clickedSlot) {
      // Double click detection
      const now = Date.now();
      if (now - lastClickTime < 300 && clickedSlot === lastClickedSlot) {
        cloneBeadFromSlot(clickedSlot);
        activeGrabSlot = null;
        lastClickTime = 0;
        lastClickedSlot = null;
        return;
      }
      lastClickTime = now;
      lastClickedSlot = clickedSlot;

      // Set drag-to-unsnap threshold variables (do not detach yet)
      activeGrabSlot = clickedSlot;
      grabStartX = clientX;
      grabStartY = clientY;
    }
  }

  function handleInteractionMove(clientX, clientY) {
    if (activeGrabSlot && activeGrabSlot.bead) {
      const dist = Math.hypot(clientX - grabStartX, clientY - grabStartY);
      if (dist > 15) { // Unsnap threshold
        const slot = activeGrabSlot;
        
        // Spawn sparkles
        for (let i = 0; i < 8; i++) {
          sparkles.push({
            x: slot.x,
            y: slot.y,
            vx: (Math.random() - 0.5) * 3,
            vy: (Math.random() - 0.5) * 3 - 2,
            size: 2 + Math.random() * 3,
            alpha: 1,
            decay: 0.02 + Math.random() * 0.02,
            color: '#ffffff'
          });
        }

        slot.bead = null;
        activeGrabSlot = null; // clear grab state
        updateCounter();
      }
    }
  }

  function handleInteractionEnd() {
    activeGrabSlot = null;
  }

  // Bind mouse/touch interactions to canvas
  canvas.addEventListener('mousedown', (e) => {
    const rect = canvas.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const clickY = e.clientY - rect.top;

    if (scene === 'customizing' || scene === 'completed') {
      // 1. Check if any dial bead is clicked
      const dTheta = 0.13;
      const R_dial = H * 0.9;
      const dialCenterX = W + R_dial - DIAL_OFFSET;
      const dialCenterY = H / 2;

      let clickedBeadIdx = null;
      let minBeadDist = 40; // Max click allowance distance

      dialBeads.forEach((bead, i) => {
        const baseAngle = dialState.angle + i * dTheta;
        const gap = 0.08;
        const k = 15;
        const beadAngle = baseAngle + gap * Math.tanh(baseAngle * k);

        const bx = dialCenterX - Math.cos(beadAngle) * R_dial;
        const by = dialCenterY + Math.sin(beadAngle) * R_dial + dialTransition.y;

        const dist = Math.hypot(clickX - bx, clickY - by);
        if (dist < minBeadDist) {
          minBeadDist = dist;
          clickedBeadIdx = i;
        }
      });

      if (clickedBeadIdx !== null) {
        const activeBeadIndex = Math.max(0, Math.min(dialBeads.length - 1, Math.round(-dialState.angle / dTheta)));
        if (clickedBeadIdx === activeBeadIndex) {
          placeActiveBead();
        } else {
          targetDialIndex = clickedBeadIdx;
          const targetAngle = -targetDialIndex * dTheta;
          gsap.to(dialState, {
            angle: targetAngle,
            duration: 0.45,
            ease: 'power2.out',
            overwrite: 'auto'
          });
        }
        return;
      }

      // 2. Check slot selection
      let clickedSlotIdx = null;
      let minDistance = 24;
      slots.forEach((slot, idx) => {
        const dist = Math.hypot(clickX - slot.x, clickY - slot.y);
        if (dist < minDistance) {
          minDistance = dist;
          clickedSlotIdx = idx;
        }
      });

      if (clickedSlotIdx !== null) {
        const now = Date.now();
        if (now - lastClickTime < 300 && clickedSlotIdx === lastClickedSlotIdx) {
          // Double click: Clear bead
          slots[clickedSlotIdx].bead = null;
          selectedSlotIndex = clickedSlotIdx;
          updateCounter();
          lastClickTime = 0;
          lastClickedSlotIdx = null;
          return;
        }
        lastClickTime = now;
        lastClickedSlotIdx = clickedSlotIdx;
        selectedSlotIndex = clickedSlotIdx;

      }
    }

    handleInteractionStart(clickX, clickY);
  });

  canvas.addEventListener('mousemove', (e) => {
    const rect = canvas.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const clickY = e.clientY - rect.top;

    let isPointer = false;

    // Detect if hovering over any empty slot
    let newHoveredSlotIdx = null;
    if (scene === 'customizing' || scene === 'completed') {
      let minDistance = 24; // Interaction radius
      slots.forEach((slot, idx) => {
        if (!slot.bead) {
          const dist = Math.hypot(clickX - slot.x, clickY - slot.y);
          if (dist < minDistance) {
            minDistance = dist;
            newHoveredSlotIdx = idx;
          }
        }
      });
    }
    hoveredSlotIndex = newHoveredSlotIdx;

    if (hoveredSlotIndex !== null) {
      isPointer = true;
    }

    // Check if hovering over the active center dial bead
    if (scene === 'customizing' && !isPointer) {
      const dTheta = 0.13;
      const R_dial = H * 0.9;
      const dialCenterX = W + R_dial - DIAL_OFFSET;
      const dialCenterY = H / 2;
      const activeBeadIndex = Math.max(0, Math.min(dialBeads.length - 1, Math.round(-dialState.angle / dTheta)));

      const baseAngle = dialState.angle + activeBeadIndex * dTheta;
      const gap = 0.08;
      const k = 15;
      const beadAngle = baseAngle + gap * Math.tanh(baseAngle * k);

      const bx = dialCenterX - Math.cos(beadAngle) * R_dial;
      const by = dialCenterY + Math.sin(beadAngle) * R_dial + dialTransition.y;

      const dist = Math.hypot(clickX - bx, clickY - by);
      if (dist < 40) {
        isPointer = true;
      }
    }

    // Check if hovering over physical beads on floor
    if (world && !isPointer) {
      const bodies = Composite.allBodies(world).filter(b => b.beadData && !b.isStatic);
      for (let i = 0; i < bodies.length; i++) {
        const body = bodies[i];
        const dist = Math.hypot(clickX - body.position.x, clickY - body.position.y);
        const radius = (body.beadData.size && body.beadData.size.radius) || 20;
        if (dist < radius) {
          isPointer = true;
          break;
        }
      }
    }

    canvas.style.cursor = isPointer ? 'pointer' : 'default';

    handleInteractionMove(clickX, clickY);
  });

  canvas.addEventListener('mouseleave', () => {
    hoveredSlotIndex = null;
    canvas.style.cursor = 'default';
  });

  canvas.addEventListener('touchstart', (e) => {
    if (e.touches.length > 0) {
      const rect = canvas.getBoundingClientRect();
      const clickX = e.touches[0].clientX - rect.left;
      const clickY = e.touches[0].clientY - rect.top;

      if (scene === 'customizing' || scene === 'completed') {
        // 1. Check if any dial bead is touched/tapped
        const dTheta = 0.13;
        const R_dial = H * 0.9;
        const dialCenterX = W + R_dial - DIAL_OFFSET;
        const dialCenterY = H / 2;

        let clickedBeadIdx = null;
        let minBeadDist = 40; // Max tap allowance distance

        dialBeads.forEach((bead, i) => {
          const baseAngle = dialState.angle + i * dTheta;
          const gap = 0.08;
          const k = 15;
          const beadAngle = baseAngle + gap * Math.tanh(baseAngle * k);

          const bx = dialCenterX - Math.cos(beadAngle) * R_dial;
          const by = dialCenterY + Math.sin(beadAngle) * R_dial + dialTransition.y;

          const dist = Math.hypot(clickX - bx, clickY - by);
          if (dist < minBeadDist) {
            minBeadDist = dist;
            clickedBeadIdx = i;
          }
        });

        if (clickedBeadIdx !== null) {
          const activeBeadIndex = Math.max(0, Math.min(dialBeads.length - 1, Math.round(-dialState.angle / dTheta)));
          if (clickedBeadIdx === activeBeadIndex) {
            placeActiveBead();
          } else {
            targetDialIndex = clickedBeadIdx;
            const targetAngle = -targetDialIndex * dTheta;
            gsap.to(dialState, {
              angle: targetAngle,
              duration: 0.45,
              ease: 'power2.out',
              overwrite: 'auto'
            });
          }
          return;
        }

        // 2. Drag dial start (only if no bead was directly tapped)
        if (clickX > W * 0.7) {
          isDraggingDial = true;
          dragStartY = clickY;
          dragStartAngle = dialState.angle;
          return;
        }

        // Slot select check
        let clickedSlotIdx = null;
        let minDistance = 24;
        slots.forEach((slot, idx) => {
          const dist = Math.hypot(clickX - slot.x, clickY - slot.y);
          if (dist < minDistance) {
            minDistance = dist;
            clickedSlotIdx = idx;
          }
        });

        if (clickedSlotIdx !== null) {
          const now = Date.now();
          if (now - lastClickTime < 300 && clickedSlotIdx === lastClickedSlotIdx) {
            slots[clickedSlotIdx].bead = null;
            selectedSlotIndex = clickedSlotIdx;
            updateCounter();
            lastClickTime = 0;
            lastClickedSlotIdx = null;
            return;
          }
          lastClickTime = now;
          lastClickedSlotIdx = clickedSlotIdx;
          selectedSlotIndex = clickedSlotIdx;

        }
      }

      handleInteractionStart(clickX, clickY);
    }
  }, { passive: true });

  canvas.addEventListener('touchmove', (e) => {
    if (e.touches.length > 0) {
      const rect = canvas.getBoundingClientRect();
      const clickX = e.touches[0].clientX - rect.left;
      const clickY = e.touches[0].clientY - rect.top;

      if (isDraggingDial) {
        const dy = clickY - dragStartY;
        const R_dial = H * 0.9;
        const dTheta = 0.13;
        dialState.angle = dragStartAngle + (dy / R_dial);
        const minAngle = - (dialBeads.length - 1) * dTheta;
        dialState.angle = Math.max(minAngle, Math.min(0, dialState.angle));
      }

      handleInteractionMove(clickX, clickY);
    }
  }, { passive: true });

  function snapDial() {
    const dTheta = 0.13;
    let nearestIndex = Math.round(-dialState.angle / dTheta);
    nearestIndex = Math.max(0, Math.min(dialBeads.length - 1, nearestIndex));
    targetDialIndex = nearestIndex;
    const targetAngle = -targetDialIndex * dTheta;
    gsap.to(dialState, {
      angle: targetAngle,
      duration: 0.45,
      ease: 'power2.out',
      overwrite: 'auto'
    });
  }

  window.addEventListener('mouseup', () => {
    if (isDraggingDial) {
      snapDial();
    }
    isDraggingDial = false;
    handleInteractionEnd();
  });
  window.addEventListener('touchend', () => {
    if (isDraggingDial) {
      snapDial();
    }
    isDraggingDial = false;
    handleInteractionEnd();
  });

  // --- Rendering Loop ---
  function drawBeadVisual(x, y, angle, beadData, isSnapped, scale = 1.0, isGrabbed = false, isActiveDial = false) {
    const { type, color, size } = beadData;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);

    // Draw selection glow outline behind the bead
    if (isGrabbed || isActiveDial) {
      ctx.save();
      if (isActiveDial) {
        // Neon glow: bright white shadow with high blur radius
        ctx.shadowColor = 'rgba(255, 255, 255, 0.95)';
        ctx.shadowBlur = 24;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
        ctx.lineWidth = 4.0;
      } else {
        ctx.shadowColor = 'rgba(255, 255, 255, 0.9)';
        ctx.shadowBlur = 18;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
        ctx.lineWidth = 3.5;
      }
      
      const extraOffset = isActiveDial ? 3 : 2;
      const cornerRadius = isActiveDial ? 8 : 6;
      
      if (type === 'image') {
        ctx.beginPath();
        ctx.arc(0, 0, (13 * scale) + extraOffset, 0, Math.PI * 2);
        ctx.stroke();
      } else if (type === 'circle') {
        ctx.beginPath();
        ctx.arc(0, 0, (size.radius * scale) + extraOffset, 0, Math.PI * 2);
        ctx.stroke();
      } else if (type === 'square') {
        ctx.beginPath();
        const w = size.w * scale;
        const h = size.h * scale;
        ctx.roundRect(-w / 2 - extraOffset, -h / 2 - extraOffset, w + extraOffset * 2, h + extraOffset * 2, cornerRadius);
        ctx.stroke();
      } else if (type === 'capsule') {
        ctx.beginPath();
        const w = size.w * scale;
        const h = size.h * scale;
        ctx.roundRect(-w / 2 - extraOffset, -h / 2 - extraOffset, w + extraOffset * 2, h + extraOffset * 2, (h + extraOffset * 2) / 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Apply luxurious subtle shadow
    ctx.shadowColor = 'rgba(0, 0, 0, 0.13)';
    ctx.shadowBlur = isSnapped ? 5 : 8;
    ctx.shadowOffsetY = isSnapped ? 2 : 4;

    let beadGrad;

    if (type === 'image') {
      const img = beadData.image;
      if (img && img.complete && img.naturalWidth !== 0) {
        const d = 30 * scale;
        ctx.drawImage(img, -d / 2, -d / 2, d, d);
      } else {
        ctx.fillStyle = '#cccccc';
        ctx.beginPath();
        ctx.arc(0, 0, 13 * scale, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (type === 'circle') {
      const r = size.radius * scale;
      // High-end glass gem radial gradient
      beadGrad = ctx.createRadialGradient(-r * 0.2, -r * 0.2, 1, 0, 0, r);
      beadGrad.addColorStop(0, color.light);
      beadGrad.addColorStop(0.35, color.base);
      beadGrad.addColorStop(1, color.dark);

      ctx.fillStyle = beadGrad;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();

      // Shiny glare glint
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = 'rgba(255, 255, 255, 0.38)';
      ctx.beginPath();
      ctx.arc(-r * 0.3, -r * 0.3, r * 0.22, 0, Math.PI * 2);
      ctx.fill();

    } else if (type === 'square') {
      const w = size.w * scale;
      const h = size.h * scale;
      beadGrad = ctx.createRadialGradient(-w * 0.1, -h * 0.1, 2, 0, 0, w * 0.75);
      beadGrad.addColorStop(0, color.light);
      beadGrad.addColorStop(0.35, color.base);
      beadGrad.addColorStop(1, color.dark);

      ctx.fillStyle = beadGrad;
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2, w, h, 6);
      ctx.fill();

      // Shiny glint
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = 'rgba(255, 255, 255, 0.38)';
      ctx.beginPath();
      ctx.arc(-w * 0.22, -h * 0.22, w * 0.15, 0, Math.PI * 2);
      ctx.fill();

    } else if (type === 'capsule') {
      const w = size.w * scale;
      const h = size.h * scale;
      beadGrad = ctx.createRadialGradient(-w * 0.1, 0, 2, 0, 0, w * 0.65);
      beadGrad.addColorStop(0, color.light);
      beadGrad.addColorStop(0.35, color.base);
      beadGrad.addColorStop(1, color.dark);

      ctx.fillStyle = beadGrad;
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2, w, h, h / 2);
      ctx.fill();

      // Oval glint for capsule
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = 'rgba(255, 255, 255, 0.38)';
      ctx.beginPath();
      ctx.ellipse(-w * 0.22, -h * 0.15, w * 0.12, h * 0.15, Math.PI / 4, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  function updateAndDrawSparkles() {
    // Generate sparkle particle near necklace circle
    if (Math.random() < 0.38) {
      let necklaceRadius = Math.min(W, H) * 0.23;
      if (necklaceRadius < 150) necklaceRadius = 150;
      if (necklaceRadius > 220) necklaceRadius = 220;

      const angle = Math.random() * Math.PI * 2;
      const r = necklaceRadius + (Math.random() - 0.5) * 20;

      sparkles.push({
        x: W / 2 + Math.cos(angle) * r,
        y: H / 2 + Math.sin(angle) * r,
        vx: (Math.random() - 0.5) * 0.7,
        vy: -0.3 - Math.random() * 0.7,
        size: 1.5 + Math.random() * 3,
        alpha: 1,
        decay: 0.006 + Math.random() * 0.007,
        color: Math.random() < 0.6 ? '#d4af37' : '#ffffff' // Gold or white sparkles
      });
    }

    // Process sparkles
    for (let i = sparkles.length - 1; i >= 0; i--) {
      const p = sparkles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.alpha -= p.decay;

      if (p.alpha <= 0) {
        sparkles.splice(i, 1);
        continue;
      }

      ctx.save();
      ctx.globalAlpha = p.alpha;
      ctx.fillStyle = p.color;
      ctx.shadowColor = p.color;
      ctx.shadowBlur = 4;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawCanvas(isDownloading = false) {
    ctx.clearRect(0, 0, W, H);

    if (isTryOnMode && isWebcamExpanded) {
      return; // Skip rendering on main canvas during fullscreen AR try-on
    }

    // 1. Draw Radial Background Gradient
    const grad = ctx.createRadialGradient(W / 2, H / 2, 10, W / 2, H / 2, Math.max(W, H) * 0.85);
    grad.addColorStop(0, '#fafafa');
    grad.addColorStop(1, '#ebebeb');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Dynamic slot coordinates update based on completed scale multiplier
    if (scene !== 'landing') {
      let baseRadius = Math.min(W, H) * 0.23;
      if (baseRadius < 150) baseRadius = 150;
      if (baseRadius > 220) baseRadius = 220;

      const r = baseRadius * necklaceRadiusScale.value;
      const centerY = isDownloading ? H / 2 : H * necklaceCenterYPercent.value;

      slots.forEach((slot, i) => {
        const targetAngle = (i / SLOT_COUNT) * Math.PI * 2 - Math.PI / 2 + necklaceRotationOffset;
        slot.x = W * 0.5 + Math.cos(targetAngle) * r;
        slot.y = centerY + Math.sin(targetAngle) * r;
        if (slot.bead) {
          slot.bead.x = slot.x;
          slot.bead.y = slot.y;
        }
      });
    }

    // 2. Draw Necklace Thread Path (Removed solid line circle, keeping completed aura only)
    if (scene !== 'landing') {
      let baseRadius = Math.min(W, H) * 0.23;
      if (baseRadius < 150) baseRadius = 150;
      if (baseRadius > 220) baseRadius = 220;
      const currentRadius = baseRadius * necklaceRadiusScale.value;
      const centerY = isDownloading ? H / 2 : H * necklaceCenterYPercent.value;

      // Draw gold completion aura behind necklace
      if (scene === 'completed') {
        ctx.save();
        ctx.shadowColor = 'rgba(197, 168, 128, 0.55)';
        ctx.shadowBlur = 24 + Math.sin(Date.now() * 0.005) * 8;
        ctx.strokeStyle = 'rgba(197, 168, 128, 0.35)';
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.arc(W / 2, centerY, currentRadius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();

        // Render "finished!" directly below the bottom of the necklace loop
        ctx.save();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillStyle = '#aaaaaa'; // Light grey color
        ctx.font = "800 32px 'Inter', -apple-system, sans-serif"; // Previously used bold sans-serif
        
        // Add previously used letter-spacing (0.08em)
        if ('letterSpacing' in ctx) {
          ctx.letterSpacing = '2.5px';
        }
        
        // Draw lowercase "finished!" under the bottom of the necklace loop
        ctx.fillText("finished!", W / 2, centerY + currentRadius + 35);
        ctx.restore();
      }
    }

    // 3. Draw Slots
    if (scene !== 'landing') {
      const allFilled = slots.every(s => s.bead !== null);
      slots.forEach((slot, i) => {
        let isSelected = (scene === 'customizing' && i === selectedSlotIndex && !allFilled);
        let isHovered = (scene === 'customizing' && i === hoveredSlotIndex && !allFilled);
        
        let targetScale = isSelected ? 1.3 : (isHovered ? 1.25 : 1.0);
        
        if (slot.visualScale === undefined) slot.visualScale = 1.0;
        slot.visualScale += (targetScale - slot.visualScale) * 0.15;

        const currentScale = (50 / SLOT_COUNT) * slot.scale * slot.visualScale;
        if (!slot.bead) {
          ctx.save();
          let fillColor = 'rgba(215, 215, 215, 0.55)';
          if (isHovered || isSelected) {
            fillColor = 'rgba(130, 130, 130, 0.95)';
          }
          ctx.fillStyle = fillColor;
          ctx.beginPath();
          const baseR = (scene === 'landing' || scene === 'transition') ? (slot.baseRadius || 10) : 8.5;
          const radius = baseR * currentScale;
          ctx.arc(slot.x, slot.y, radius, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        } else {
          // Draw bead attached to slot (use slot.bead.scale for visual shrinking animation)
          const currentBeadScale = (50 / SLOT_COUNT) * (slot.bead.scale || 1.0) * slot.visualScale;
          drawBeadVisual(slot.bead.x, slot.bead.y, slot.bead.angle, slot.bead, true, currentBeadScale);
        }
      });
    }

    // 3.5 Draw Right Curved Bead Selection Dial
    if (scene === 'customizing') {
      const dTheta = 0.13;
      const R_dial = H * 0.9;
      const dialCenterX = W + R_dial - DIAL_OFFSET;
      const dialCenterY = H / 2;

      const activeBeadIndex = Math.max(0, Math.min(dialBeads.length - 1, Math.round(-dialState.angle / dTheta)));
      const rollAngle = (dialTransition.y / H) * Math.PI * 4;

      dialBeads.forEach((bead, i) => {
        const baseAngle = dialState.angle + i * dTheta;
        
        // Magnetic Spacing: Push neighbors away from center (baseAngle = 0)
        const gap = 0.08;
        const k = 15;
        const beadAngle = baseAngle + gap * Math.tanh(baseAngle * k);

        const x = dialCenterX - Math.cos(beadAngle) * R_dial;
        const y = dialCenterY + Math.sin(beadAngle) * R_dial + dialTransition.y;

        if (x > W + 100 || y < -100 || y > H + 100) return;

        const angleDiff = Math.abs(beadAngle);
        const factor = Math.max(0, Math.cos(Math.min(Math.PI / 2, angleDiff * 3.0)));
        const scale = 1.0 + factor * 3.3; // center active zooms to 4.3x

        const isActive = (i === activeBeadIndex);
        drawBeadVisual(x, y, rollAngle, bead, false, scale, false, isActive);
      });

      // Active selection arrow indicator (2x larger)
      ctx.save();
      ctx.fillStyle = 'rgba(144, 144, 144, 0.45)';
      ctx.beginPath();
      ctx.moveTo(W - 24, H / 2 - 10 + dialTransition.y);
      ctx.lineTo(W - 40, H / 2 + dialTransition.y);
      ctx.lineTo(W - 24, H / 2 + 10 + dialTransition.y);
      ctx.fill();
      ctx.restore();
    }

    // 3.8 Draw Flying Beads
    if (scene === 'customizing' || scene === 'completed') {
      flyingBeads.forEach(bead => {
        drawBeadVisual(bead.x, bead.y, bead.angle, bead, true, bead.scale, false);
      });
    }

    // 3.9 Draw Matter.js Physics Bodies
    if (world) {
      const bodies = Composite.allBodies(world).filter(b => b.beadData && !b.isStatic);
      bodies.forEach(body => {
        const isGrabbed = (mouseConstraint.body === body || grabbedBody === body);
        let scale = 1.0;
        if (isGrabbed) {
          let necklaceRadius = Math.min(W, H) * 0.23;
          if (necklaceRadius < 150) necklaceRadius = 150;
          if (necklaceRadius > 220) necklaceRadius = 220;

          const distToCenter = Math.hypot(body.position.x - W * 0.5, body.position.y - H / 2);
          if (distToCenter < necklaceRadius + 80) {
            scale = 2.0; // expand when near the slots
          }
        }
        ctx.save();
        ctx.globalAlpha = body.opacity !== undefined ? body.opacity : 1.0;
        drawBeadVisual(body.position.x, body.position.y, body.angle, body.beadData, false, scale, isGrabbed);
        ctx.restore();
      });
    }



    // 5. Sparkles
    if (sparkles.length > 0) {
      updateAndDrawSparkles();
    }


  }

  function animationLoop() {
    drawCanvas(false);
    requestAnimationFrame(animationLoop);
  }

  // --- Scene Transition Logic (Logo Clicked) ---
  function startTransition() {
    if (scene !== 'landing') return;
    scene = 'transition';
    canvas.style.cursor = 'default';

    // Fade out HTML Brand Container
    const brandContainer = document.getElementById('brand-container');
    brandContainer.classList.add('fade-out');

    // Smoothly pop slots sequentially to form a necklace
    slots.forEach((slot, i) => {
      slot.x = slot.targetX;
      slot.y = slot.targetY;
      slot.scale = 0;

      // Premium scale pop stagger effect (clockwise from top)
      gsap.fromTo(slot, 
        { scale: 0 },
        {
          scale: 1,
          duration: 0.75,
          ease: 'back.out(1.5)',
          delay: i * 0.042, // sequential clockwise arrival
          onComplete: () => {
            if (i === slots.length - 1) {
              startCustomizing();
            }
          }
        }
      );
    });
  }

  function startCustomizing() {
    scene = 'customizing';
    initDialBeads();
    selectedSlotIndex = 0;

    // Fade in top header brand text
    const headerBrand = document.getElementById('header-brand-container');
    headerBrand.classList.remove('hidden');
    setTimeout(() => {
      headerBrand.classList.add('visible');
    }, 50);

    // Fade and slide in left menu panel
    const leftMenu = document.getElementById('left-menu-panel');
    leftMenu.classList.remove('hidden');
    setTimeout(() => {
      leftMenu.classList.add('visible');
      // Stagger entrance of individual buttons from top to bottom
      gsap.fromTo('#left-menu-panel .menu-btn',
        { opacity: 0, y: -20 },
        {
          opacity: 1,
          y: 0,
          duration: 0.6,
          stagger: 0.15,
          ease: 'back.out(1.7)',
          overwrite: 'auto'
        }
      );
    }, 50);

    // Reset and slide up the right curved bead selection dial
    dialTransition.y = H;
    gsap.to(dialTransition, {
      y: 0,
      duration: 1.2,
      ease: 'power3.out',
      overwrite: 'auto'
    });

    // Preload AR models asynchronously in the background as soon as customizing opens
    initARTracking(true);
  }

  // --- Real-time Quantity UI Update ---
  function updateCounter() {
    const count = slots.filter(s => s.bead !== null).length;
    const currentCountEl = document.getElementById('current-count');
    const totalCountEl = document.querySelector('.total-count');
    if (currentCountEl) currentCountEl.textContent = count;
    if (totalCountEl) totalCountEl.textContent = SLOT_COUNT;
  }

  // --- Completion Check & Overlay ---
  function checkCompletion() {
    // Disabled completion transitions as requested.
  }

  function resetNecklace() {
    if (scene !== 'customizing' && scene !== 'completed') return;

    necklaceRotationOffset = 0;
    selectedSlotIndex = 0;

    // Clear all slot beads
    slots.forEach(slot => {
      slot.bead = null;
    });

    // Reset slots scale value instantly
    gsap.killTweensOf(necklaceRadiusScale);
    necklaceRadiusScale.value = 1.0;
    gsap.killTweensOf(necklaceCenterYPercent);
    necklaceCenterYPercent.value = 0.5;

    updateCounter();
    checkCompletion();

    // Trigger sweet visual bounce on slots
    slots.forEach((slot, i) => {
      slot.scale = 1;
      gsap.fromTo(slot, { scale: 0.1 }, { scale: 1, duration: 0.5, delay: i * 0.006, ease: 'back.out(1.8)' });
    });
  }

  // Temporary test helper to fill slots and trigger completion overlay
  window.__fillSlots = () => {
    slots.forEach(slot => {
      slot.bead = {
        type: 'circle',
        color: { light: '#fff', base: '#ccc', dark: '#999' },
        size: { radius: 10 },
        scale: 1,
        x: slot.x,
        y: slot.y,
        angle: 0
      };
    });
    updateCounter();
    checkCompletion();
  };

  // --- Controls: Download Image ---
  function downloadNecklace() {
    if (scene !== 'customizing' && scene !== 'completed') return;

    drawCanvas(true);

    const link = document.createElement('a');
    link.download = 'mirosa-necklace.png';
    link.href = canvas.toDataURL('image/png');
    link.click();

    drawCanvas(false);
  }

  function resetFinished() {
    resetNecklace();
  }

  function finishedCamTryOn() {
    if (!isCameraActive) {
      toggleCameraMode(true);
    }
    if (!isWebcamExpanded) {
      toggleWebcamExpand();
    }
  }

  const btnCamera = document.getElementById('btn-camera');
  if (btnCamera) btnCamera.addEventListener('click', toggleCameraMode);

  const btnReset = document.getElementById('btn-reset');
  if (btnReset) btnReset.addEventListener('click', resetNecklace);

  const btnDownload = document.getElementById('btn-download');
  if (btnDownload) btnDownload.addEventListener('click', downloadNecklace);

  const btnFinishedDownload = document.getElementById('btn-finished-download');
  if (btnFinishedDownload) btnFinishedDownload.addEventListener('click', downloadNecklace);

  const btnFinishedReset = document.getElementById('btn-finished-reset');
  if (btnFinishedReset) btnFinishedReset.addEventListener('click', resetFinished);

  const btnFinishedCam = document.getElementById('btn-finished-cam');
  if (btnFinishedCam) btnFinishedCam.addEventListener('click', finishedCamTryOn);

  const btnWebcamExpand = document.getElementById('btn-webcam-expand');
  if (btnWebcamExpand) btnWebcamExpand.addEventListener('click', toggleWebcamExpand);

  const btnWebcamCapture = document.getElementById('btn-webcam-capture');
  if (btnWebcamCapture) btnWebcamCapture.addEventListener('click', captureARPhoto);

  // Real-time Try-on Adjustments Event Listeners
  const btnWebcamAdjust = document.getElementById('btn-webcam-adjust');
  const webcamAdjustPanel = document.getElementById('webcam-adjust-panel');
  const sliderTryonScale = document.getElementById('slider-tryon-scale');
  const sliderTryonY = document.getElementById('slider-tryon-y');

  if (btnWebcamAdjust && webcamAdjustPanel) {
    btnWebcamAdjust.addEventListener('click', () => {
      btnWebcamAdjust.classList.toggle('active');
      webcamAdjustPanel.classList.toggle('active');
      webcamAdjustPanel.classList.toggle('hidden');
      if (typeof lucide !== 'undefined') {
        lucide.createIcons();
      }
    });
  }

  if (sliderTryonScale) {
    sliderTryonScale.addEventListener('input', (e) => {
      tryOnScaleMultiplier = parseFloat(e.target.value);
    });
  }

  if (sliderTryonY) {
    sliderTryonY.addEventListener('input', (e) => {
      tryOnYOffsetMultiplier = parseFloat(e.target.value);
    });
  }

  // Adjust Try-on necklace size using mouse wheel over webcam canvas
  webcamCanvas.addEventListener('wheel', (e) => {
    if (!isTryOnMode) return;
    e.preventDefault();
    const change = e.deltaY < 0 ? 0.05 : -0.05;
    tryOnScaleMultiplier = Math.max(0.8, Math.min(2.2, tryOnScaleMultiplier + change));
    // Update slider UI value to match
    if (sliderTryonScale) {
      sliderTryonScale.value = tryOnScaleMultiplier.toFixed(2);
    }
  }, { passive: false });

  // --- Webcam Hand Tracking & AR Try On Controls ---
  // --- Webcam AR Try On Controls & Models Loader ---
  async function initARTracking(isPreload = false) {
    if (faceLandmarker && poseLandmarker) return;
    if (isARLoading) return;

    isARLoading = true;
    const loader = document.getElementById('webcam-loader');
    if (loader && !isPreload) loader.classList.add('active');

    try {
      const visionModule = await import("https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision/vision_bundle.mjs");
      const { FilesetResolver, FaceLandmarker, PoseLandmarker } = visionModule;

      const vision = await FilesetResolver.forVisionTasks(
        "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision/wasm"
      );

      faceLandmarker = await FaceLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",
          delegate: "GPU"
        },
        runningMode: "VIDEO",
        outputFaceBlendshapes: false,
        outputFacialTransformationMatrixes: false
      });

      poseLandmarker = await PoseLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task",
          delegate: "GPU"
        },
        runningMode: "VIDEO"
      });

      console.log("AR models loaded successfully.");
    } catch (err) {
      console.error("Failed to load AR models:", err);
      if (!isPreload) {
        alert("AR 모델을 로드하지 못했습니다. 인터넷 연결 상태를 확인하고 다시 시도해주세요.");
      }
      isCameraActive = false;
      const btnCamera = document.getElementById('btn-camera');
      const webcamContainer = document.getElementById('webcam-container');
      if (btnCamera) btnCamera.classList.remove('active');
      if (webcamContainer) webcamContainer.classList.remove('visible');
    } finally {
      isARLoading = false;
      if (loader) loader.classList.remove('active');
    }
  }

  async function toggleCameraMode(forceTryOn = false) {
    const btnCamera = document.getElementById('btn-camera');
    const webcamContainer = document.getElementById('webcam-container');
    
    if (forceTryOn === true) {
      isCameraActive = true;
      btnCamera.classList.add('active');
      webcamContainer.classList.remove('hidden');
      document.body.classList.add('camera-active');
      // Small tick delay to let display:block register before opacity transition
      requestAnimationFrame(() => {
        webcamContainer.classList.add('visible');
      });
      document.getElementById('completion-overlay').classList.remove('active');

      resizeWebcamCanvas();
      await initARTracking();
      if (faceLandmarker && poseLandmarker) {
        startCamera();
      }
      return;
    }

    if (isCameraActive) {
      isCameraActive = false;
      btnCamera.classList.remove('active');
      webcamContainer.classList.remove('visible');
      document.body.classList.remove('camera-active');
      
      // Delay display:none (hidden) until opacity fade transition completes (500ms)
      setTimeout(() => {
        if (!isCameraActive) {
          webcamContainer.classList.add('hidden');
        }
      }, 500);
      
      if (scene === 'completed') {
        checkCompletion();
      } else {
        document.getElementById('completion-overlay').classList.remove('active');
      }

      if (btnWebcamAdjust && webcamAdjustPanel) {
        btnWebcamAdjust.classList.remove('active');
        webcamAdjustPanel.classList.remove('active');
        webcamAdjustPanel.classList.add('hidden');
      }
      
      if (isWebcamExpanded) {
        toggleWebcamExpand();
      }
      
      stopCamera();
    } else {
      isCameraActive = true;
      btnCamera.classList.add('active');
      webcamContainer.classList.remove('hidden');
      document.body.classList.add('camera-active');
      requestAnimationFrame(() => {
        webcamContainer.classList.add('visible');
      });
      
      document.getElementById('completion-overlay').classList.remove('active');

      resizeWebcamCanvas();
      await initARTracking();
      if (faceLandmarker && poseLandmarker) {
        startCamera();
      }
    }
  }

  async function startCamera() {
    const videoElement = document.getElementById('webcam-video');
    try {
      cameraStream = await navigator.mediaDevices.getUserMedia({
        video: { width: 640, height: 480, facingMode: 'user' },
        audio: false
      });
      videoElement.srcObject = cameraStream;

      videoElement.onloadedmetadata = () => {
        const aspect = videoElement.videoWidth / videoElement.videoHeight;
        const container = document.getElementById('webcam-container');
        if (container) {
          container.style.aspectRatio = aspect;
          if (!isWebcamExpanded) {
            container.style.width = '360px';
            container.style.height = 'auto';
          } else {
            container.style.width = '60vw';
            container.style.height = 'auto';
          }
        }
      };

      await videoElement.play();
      activeDetectionLoop = true;
      runDetectionLoop();
    } catch (err) {
      console.error("Camera access failed:", err);
      isCameraActive = false;
      const btnCamera = document.getElementById('btn-camera');
      const webcamContainer = document.getElementById('webcam-container');
      if (btnCamera) btnCamera.classList.remove('active');
      if (webcamContainer) {
        webcamContainer.classList.remove('visible');
        webcamContainer.classList.add('hidden');
      }
      document.body.classList.remove('camera-active');
    }
  }

  function stopCamera() {
    activeDetectionLoop = false;
    if (cameraStream) {
      cameraStream.getTracks().forEach(track => track.stop());
      cameraStream = null;
    }
    const videoElement = document.getElementById('webcam-video');
    if (videoElement) {
      videoElement.srcObject = null;
    }
    webcamCtx.clearRect(0, 0, webcamCanvas.width, webcamCanvas.height);

    // Reset container style values to collapse it
    const container = document.getElementById('webcam-container');
    if (container) {
      container.style.aspectRatio = '';
      container.style.width = '';
      container.style.height = '';
    }
  }

  function runDetectionLoop() {
    const videoElement = document.getElementById('webcam-video');
    if (!activeDetectionLoop || !isCameraActive || !videoElement) return;

    if (videoElement.readyState >= 2) {
      const timestamp = performance.now();
      try {
        if (faceLandmarker && poseLandmarker) {
          const faceResults = faceLandmarker.detectForVideo(videoElement, timestamp);
          const poseResults = poseLandmarker.detectForVideo(videoElement, timestamp);
          processARNecklace(faceResults, poseResults);
        }
      } catch (err) {
        console.error("AR process frame error:", err);
      }
    }

    requestAnimationFrame(runDetectionLoop);
  }

  function processARNecklace(faceResults, poseResults) {
    const videoElement = document.getElementById('webcam-video');
    if (!isCameraActive) return;

    webcamCtx.clearRect(0, 0, webcamCanvas.width, webcamCanvas.height);

    let faceLandmarks = null;
    if (faceResults && faceResults.faceLandmarks && faceResults.faceLandmarks.length > 0) {
      faceLandmarks = faceResults.faceLandmarks[0];
    }

    let poseLandmarks = null;
    if (poseResults && poseResults.landmarks && poseResults.landmarks.length > 0) {
      poseLandmarks = poseResults.landmarks[0];
    }

    const hasPose = poseLandmarks && poseLandmarks[11] && poseLandmarks[12];
    const hasFace = faceLandmarks && faceLandmarks[152] && faceLandmarks[234] && faceLandmarks[454] && faceLandmarks[10];

    if (!hasPose && !hasFace) return;

    let rawNeckX, rawNeckY, scaleIndicator, rawAngle;

    if (hasPose && hasFace) {
      const shL = poseLandmarks[11];
      const shR = poseLandmarks[12];
      const chin = faceLandmarks[152];
      const cheekL = faceLandmarks[234];
      const cheekR = faceLandmarks[454];

      const shMidX = (shL.x + shR.x) / 2;
      const shMidY = (shL.y + shR.y) / 2;
      const shDist = Math.hypot(shL.x - shR.x, shL.y - shR.y);

      const t = tryOnYOffsetMultiplier;
      rawNeckX = chin.x + (shMidX - chin.x) * t;
      rawNeckY = chin.y + (shMidY - chin.y) * t;

      scaleIndicator = shDist * 0.45;

      const shAngle = Math.atan2(shL.y - shR.y, shL.x - shR.x);
      const hdAngle = Math.atan2(cheekL.y - cheekR.y, cheekL.x - cheekR.x);
      rawAngle = shAngle * 0.7 + hdAngle * 0.3;

    } else if (hasFace) {
      const chin = faceLandmarks[152];
      const forehead = faceLandmarks[10];
      const cheekL = faceLandmarks[234];
      const cheekR = faceLandmarks[454];

      const faceWidth = Math.hypot(cheekL.x - cheekR.x, cheekL.y - cheekR.y);
      const faceHeight = Math.hypot(forehead.x - chin.x, forehead.y - chin.y);

      rawNeckX = (cheekL.x + cheekR.x) / 2;
      rawNeckY = chin.y + faceHeight * tryOnYOffsetMultiplier;
      scaleIndicator = faceWidth;
      rawAngle = Math.atan2(cheekL.y - cheekR.y, cheekL.x - cheekR.x);

    } else {
      const shL = poseLandmarks[11];
      const shR = poseLandmarks[12];
      const shMidX = (shL.x + shR.x) / 2;
      const shMidY = (shL.y + shR.y) / 2;
      const shDist = Math.hypot(shL.x - shR.x, shL.y - shR.y);

      const dx = shL.x - shR.x;
      const dy = shL.y - shR.y;
      const len = Math.hypot(dx, dy);
      const dirX = dx / len;
      const dirY = dy / len;
      const upX = dirY;
      const upY = -dirX;

      rawNeckX = shMidX + upX * (shDist * tryOnYOffsetMultiplier * 0.5);
      rawNeckY = shMidY + upY * (shDist * tryOnYOffsetMultiplier * 0.5);
      scaleIndicator = shDist * 0.45;
      rawAngle = Math.atan2(dy, dx);
    }

    if (!neckFilterX || !neckFilterY || !neckFilterScale || !neckFilterAngle) {
      neckFilterX = new OneEuroFilter(30, 0.95, 0.015);
      neckFilterY = new OneEuroFilter(30, 0.95, 0.015);
      neckFilterScale = new OneEuroFilter(30, 0.45, 0.005);
      neckFilterAngle = new OneEuroFilter(30, 0.5, 0.01);
    }

    const filteredNeckX = neckFilterX.filter(rawNeckX);
    const filteredNeckY = neckFilterY.filter(rawNeckY);
    const filteredScale = neckFilterScale.filter(scaleIndicator);
    const filteredAngle = neckFilterAngle.filter(rawAngle);

    const canvasW = webcamCanvas.width;
    const canvasH = webcamCanvas.height;

    const neckX = filteredNeckX * canvasW;
    const neckY = filteredNeckY * canvasH;
    const arRadius = filteredScale * canvasW * tryOnScaleMultiplier;

    drawARNecklace(neckX, neckY, arRadius, filteredAngle);
  }

  function drawARNecklace(centerX, centerY, radius, rollAngle) {
    // 인물이 똑바로 있거나 움직일 때 목걸이가 비틀려 돌아가지 않도록 수평으로 완벽 고정합니다. (사진처럼 수평 피팅)
    const finalAngle = 0.0;

    // 기본적으로 적용되는 목걸이 크기가 붕 뜨지 않도록 30% 축소 적용 (radius * 0.70)
    const radiusH = radius * 0.70;
    // 목걸이가 동그랗게 목을 감싸도록 세로 반경 지정
    const radiusV = radiusH * 0.68;

    // Double try-on bead rendering scale dynamically linked to radiusH (base scale multiplier increased to 1.50).
    const currentScale = (30 / SLOT_COUNT) * (radiusH / (Math.min(W, H) * 0.23)) * 1.50;

    const cosA = Math.cos(finalAngle);
    const sinA = Math.sin(finalAngle);

    const points = [];
    
    // 6시(Math.PI/2) 중심 좌우로 더 깊게 감싸는 영역(약 224도 범위) 설정
    const centerAngle = Math.PI / 2;
    const angleHalfWidth = 1.95; // 1.95 라디안(약 112도)을 양쪽으로 적용하여 목 뒤쪽 초입까지 둥글게 덮음
    
    for (let i = 0; i < SLOT_COUNT; i++) {
      // 메인 캔버스에서의 12시가 -Math.PI/2, 6시가 Math.PI/2
      const targetAngle = (i / SLOT_COUNT) * Math.PI * 2 - Math.PI / 2;
      
      let normAngle = targetAngle % (Math.PI * 2);
      if (normAngle < -Math.PI) normAngle += Math.PI * 2;
      if (normAngle > Math.PI) normAngle -= Math.PI * 2;

      // 6시 방향(centerAngle) 기준 각도차 계산 [-Math.PI, Math.PI]
      let diff = targetAngle - centerAngle;
      while (diff < -Math.PI) diff += Math.PI * 2;
      while (diff > Math.PI) diff -= Math.PI * 2;

      // 6시(앞쪽 중심) 기준 좌우 112도 영역 이외의 목 뒤쪽 정중앙은 가림
      let visible = Math.abs(diff) <= angleHalfWidth;

      if (!visible) {
        continue;
      }

      // Smoothly fade out beads as they approach the back edges of the neck to prevent sudden pops
      let alpha = 1.0;
      const fadeStart = 1.3;
      if (Math.abs(diff) > fadeStart) {
        alpha = Math.max(0, 1 - (Math.abs(diff) - fadeStart) / (angleHalfWidth - fadeStart));
      }

      // 화면에서 제작한 비즈 위치와 미러링된 웹캠 비즈 위치가 1:1로 일치하도록 각도를 좌우 대칭 변환 (Math.PI - normAngle)
      const theta = Math.PI - normAngle;

      const dx = Math.cos(theta) * radiusH;
      const dy = Math.sin(theta) * radiusV;

      // 회전 변환
      const slotX = centerX + (dx * cosA - dy * sinA);
      const slotY = centerY + (dx * sinA + dy * cosA);

      // 접선 벡터 계산 (대칭 변환된 theta 기준)
      const dX_dTheta = -radiusH * Math.sin(theta);
      const dY_dTheta = radiusV * Math.cos(theta);

      const tx = dX_dTheta * cosA - dY_dTheta * sinA;
      const ty = dX_dTheta * sinA + dY_dTheta * cosA;
      const slotAngle = Math.atan2(ty, tx);

      points.push({
        index: i,
        x: slotX,
        y: slotY,
        angle: slotAngle,
        alpha: alpha,
        visible: true,
        slot: slots[i]
      });
    }

    // 6시 정중앙(인덱스 16번)에 가장 가까운 비즈부터 culling 기준점 설정하여 턱밑 배치를 예쁘게 고정
    let frontIndex = 0;
    let minDiff = Infinity;
    points.forEach((p, idx) => {
      const d = Math.abs(p.index - 16);
      if (d < minDiff) {
        minDiff = d;
        frontIndex = idx;
      }
    });

    // Calibrate spacing threshold to 19.2 * currentScale to allow tighter fitting and prevent gaps
    const overlapThreshold = 19.2 * currentScale;

    if (points.length > 0) {
      // 1. 시계 방향 culling
      let refPoint = points[frontIndex];
      for (let step = 1; step < points.length; step++) {
        const idx = (frontIndex + step) % points.length;
        const p = points[idx];
        if (!p.visible) continue;

        const dist = Math.hypot(p.x - refPoint.x, p.y - refPoint.y);
        if (dist < overlapThreshold) {
          p.visible = false;
        } else {
          refPoint = p;
        }
      }

      // 2. 반시계 방향 culling
      refPoint = points[frontIndex];
      for (let step = 1; step < points.length; step++) {
        const idx = (frontIndex - step + points.length) % points.length;
        const p = points[idx];
        if (!p.visible) continue;

        const dist = Math.hypot(p.x - refPoint.x, p.y - refPoint.y);
        if (dist < overlapThreshold) {
          p.visible = false;
        } else {
          refPoint = p;
        }
      }
    }

    // Render front U-shape beads
    points.forEach(p => {
      if (!p.visible) return;

      webcamCtx.save();
      webcamCtx.globalAlpha = p.alpha;

      if (!p.slot.bead) {
        webcamCtx.fillStyle = 'rgba(215, 215, 215, 0.55)';
        webcamCtx.beginPath();
        webcamCtx.arc(p.x, p.y, 10 * currentScale, 0, Math.PI * 2);
        webcamCtx.fill();
      } else {
        drawBeadVisualOnWebcam(p.x, p.y, p.angle, p.slot.bead, currentScale);
      }
      webcamCtx.restore();
    });
  }

  function drawBeadVisualOnWebcam(x, y, angle, beadData, arScale) {
    const { type, color, size } = beadData;
    webcamCtx.save();
    webcamCtx.translate(x, y);
    webcamCtx.rotate(angle);

    webcamCtx.shadowColor = 'rgba(0, 0, 0, 0.13)';
    webcamCtx.shadowBlur = 5 * arScale;
    webcamCtx.shadowOffsetY = 2 * arScale;

    let beadGrad;

    if (type === 'image') {
      const img = beadData.image;
      if (img && img.complete && img.naturalWidth !== 0) {
        const d = 30 * arScale;
        webcamCtx.drawImage(img, -d / 2, -d / 2, d, d);
      } else {
        webcamCtx.fillStyle = '#cccccc';
        webcamCtx.beginPath();
        webcamCtx.arc(0, 0, 13 * arScale, 0, Math.PI * 2);
        webcamCtx.fill();
      }
    } else if (type === 'circle') {
      const r = size.radius * arScale;
      beadGrad = webcamCtx.createRadialGradient(-r * 0.2, -r * 0.2, 1, 0, 0, r);
      beadGrad.addColorStop(0, color.light);
      beadGrad.addColorStop(0.35, color.base);
      beadGrad.addColorStop(1, color.dark);

      webcamCtx.fillStyle = beadGrad;
      webcamCtx.beginPath();
      webcamCtx.arc(0, 0, r, 0, Math.PI * 2);
      webcamCtx.fill();

      webcamCtx.shadowColor = 'transparent';
      webcamCtx.fillStyle = 'rgba(255, 255, 255, 0.38)';
      webcamCtx.beginPath();
      webcamCtx.arc(-r * 0.3, -r * 0.3, r * 0.22, 0, Math.PI * 2);
      webcamCtx.fill();

    } else if (type === 'square') {
      const w = size.w * arScale;
      const h = size.h * arScale;
      beadGrad = webcamCtx.createRadialGradient(-w * 0.1, -h * 0.1, 2, 0, 0, w * 0.75);
      beadGrad.addColorStop(0, color.light);
      beadGrad.addColorStop(0.35, color.base);
      beadGrad.addColorStop(1, color.dark);

      webcamCtx.fillStyle = beadGrad;
      webcamCtx.beginPath();
      webcamCtx.roundRect(-w / 2, -h / 2, w, h, 6 * arScale);
      webcamCtx.fill();

      webcamCtx.shadowColor = 'transparent';
      webcamCtx.fillStyle = 'rgba(255, 255, 255, 0.38)';
      webcamCtx.beginPath();
      webcamCtx.arc(-w * 0.22, -h * 0.22, w * 0.15, 0, Math.PI * 2);
      webcamCtx.fill();

    } else if (type === 'capsule') {
      const w = size.w * arScale;
      const h = size.h * arScale;
      beadGrad = webcamCtx.createRadialGradient(-w * 0.1, 0, 2, 0, 0, w * 0.65);
      beadGrad.addColorStop(0, color.light);
      beadGrad.addColorStop(0.35, color.base);
      beadGrad.addColorStop(1, color.dark);

      webcamCtx.fillStyle = beadGrad;
      webcamCtx.beginPath();
      webcamCtx.roundRect(-w / 2, -h / 2, w, h, h / 2);
      webcamCtx.fill();

      webcamCtx.shadowColor = 'transparent';
      webcamCtx.fillStyle = 'rgba(255, 255, 255, 0.38)';
      webcamCtx.beginPath();
      webcamCtx.ellipse(-w * 0.22, -h * 0.15, w * 0.12, h * 0.15, Math.PI / 4, 0, Math.PI * 2);
      webcamCtx.fill();
    }

    webcamCtx.restore();
  }

  function resizeWebcamCanvas() {
    const rect = webcamCanvas.getBoundingClientRect();
    webcamCanvas.width = rect.width;
    webcamCanvas.height = rect.height;
  }

  // Set up ResizeObserver to automatically resize canvas on size changes
  const canvasResizeObserver = new ResizeObserver((entries) => {
    for (let entry of entries) {
      if (entry.target === webcamCanvas) {
        const rect = entry.contentRect;
        webcamCanvas.width = rect.width;
        webcamCanvas.height = rect.height;
      }
    }
  });
  canvasResizeObserver.observe(webcamCanvas);

  function toggleWebcamExpand() {
    const container = document.getElementById('webcam-container');
    const btnExpand = document.getElementById('btn-webcam-expand');
    const btnCapture = document.getElementById('btn-webcam-capture');
    
    if (isWebcamExpanded) {
      isWebcamExpanded = false;
      container.classList.remove('expanded');
      btnCapture.classList.add('hidden');
      btnExpand.innerHTML = '<i data-lucide="maximize-2"></i>';
      
      // Reset width/height for small mode
      if (container) {
        container.style.width = '360px';
        container.style.height = 'auto';
      }

      if (scene === 'completed' && isCameraActive) {
        toggleCameraMode();
      }
    } else {
      isWebcamExpanded = true;
      container.classList.add('expanded');
      btnCapture.classList.remove('hidden');
      btnExpand.innerHTML = '<i data-lucide="minimize-2"></i>';

      // Set width/height for expanded mode
      if (container) {
        container.style.width = '60vw';
        container.style.height = 'auto';
      }
    }
    
    if (typeof lucide !== 'undefined') {
      lucide.createIcons();
    }
  }

  function captureARPhoto() {
    const videoElement = document.getElementById('webcam-video');
    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = webcamCanvas.width;
    tempCanvas.height = webcamCanvas.height;
    const tempCtx = tempCanvas.getContext('2d');
    
    tempCtx.save();
    tempCtx.translate(tempCanvas.width, 0);
    tempCtx.scale(-1, 1);
    // Draw both video and canvas mirrored together
    tempCtx.drawImage(videoElement, 0, 0, tempCanvas.width, tempCanvas.height);
    tempCtx.drawImage(webcamCanvas, 0, 0);
    tempCtx.restore();
    
    const link = document.createElement('a');
    link.download = 'mirosa-tryon.png';
    link.href = tempCanvas.toDataURL('image/png');
    link.click();
  }

  // --- Global mouse wheel dial scroll ---
  window.addEventListener('wheel', (e) => {
    if (scene !== 'customizing' && scene !== 'completed') return;
    
    // Ignore if wheeling over webcam canvas Try-on adjust panel
    if (isTryOnMode && e.target === webcamCanvas) return;

    // Only allow scrolling when cursor is on the right side of the screen
    if (e.clientX <= W * 0.7) return;

    e.preventDefault();

    if (e.deltaY > 0) {
      targetDialIndex = Math.min(dialBeads.length - 1, targetDialIndex + 1);
    } else if (e.deltaY < 0) {
      targetDialIndex = Math.max(0, targetDialIndex - 1);
    }

    const dTheta = 0.13;
    const targetAngle = -targetDialIndex * dTheta;

    gsap.to(dialState, {
      angle: targetAngle,
      duration: 0.45,
      ease: 'power2.out',
      overwrite: 'auto'
    });
  }, { passive: false });

  // --- Handle Resize & Responsive Layout ---
  function handleResize() {
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = W;
    canvas.height = H;



    const centerY = H / 2;
    let necklaceRadius = Math.min(W, H) * 0.23;
    if (necklaceRadius < 150) necklaceRadius = 150;
    if (necklaceRadius > 220) necklaceRadius = 220;

    slots.forEach((slot, i) => {
      const targetAngle = (i / SLOT_COUNT) * Math.PI * 2 - Math.PI / 2 + necklaceRotationOffset;
      slot.targetX = W * 0.5 + Math.cos(targetAngle) * necklaceRadius; // Centered
      slot.targetY = centerY + Math.sin(targetAngle) * necklaceRadius;
      slot.targetAngle = targetAngle + Math.PI;

      // Realtime adjustment if already initialized or on landing
      if (scene === 'customizing' || scene === 'completed') {
        slot.x = slot.targetX;
        slot.y = slot.targetY;
        if (slot.bead) {
          slot.bead.x = slot.x;
          slot.bead.y = slot.y;
          slot.bead.angle = slot.targetAngle;
        }
      } else if (scene === 'landing') {
        slot.x = slot.rx * W;
        slot.y = slot.ry * H;
      }
    });
  }

  window.addEventListener('resize', handleResize);

  // --- Initial Launch Setup ---
  initSlots();
  animationLoop();

  // --- Landing Menu Reveal & Toggle Transition ---
  let brandMenuShown = false;
  
  function toggleBrandMenu() {
    const brandContent = document.querySelector('.brand-content');
    const menu = document.getElementById('landing-menu');
    if (!brandContent || !menu) return;
    
    if (!brandMenuShown) {
      // Open Menu: Slide brand content upwards smoothly with balanced power3.out deceleration
      brandMenuShown = true;
      gsap.to(brandContent, { 
        y: -45, 
        duration: 1.0, 
        ease: 'power3.out',
        onComplete: () => {
          // Fade in links sequentially
          menu.classList.remove('hidden');
          gsap.killTweensOf('.landing-btn');
          
          gsap.fromTo('.landing-btn', 
            { 
              opacity: 0, 
              y: 8
            },
            {
              opacity: 1,
              y: 0,
              duration: 0.8,
              stagger: 0.15,
              ease: 'power2.out'
            }
          );
        }
      });
    } else {
      // Close Menu: Slide brand content back to original center
      brandMenuShown = false;
      gsap.to(brandContent, { y: 0, duration: 0.8, ease: 'power3.out' });
      
      // Fade out links
      gsap.killTweensOf('.landing-btn');
      gsap.to('.landing-btn', {
        opacity: 0,
        y: 8,
        duration: 0.5,
        stagger: 0.08,
        ease: 'power2.in',
        onComplete: () => {
          if (!brandMenuShown) {
            menu.classList.add('hidden');
          }
        }
      });
    }
  }

  // --- Workstation Back to Landing Flow ---
  function backToLanding() {
    if (isCameraActive) {
      toggleCameraMode();
    }
    
    // Close gallery window if open
    closeGallery();
    
    resetNecklace();
    scene = 'landing';
    
    // Reset logo position
    const brandContent = document.querySelector('.brand-content');
    if (brandContent) {
      gsap.set(brandContent, { y: 0 });
    }
    
    // Reset completed screen form state if backing out
    const gallerySaveForm = document.getElementById('gallery-save-form');
    const completionMessage = document.querySelector('.completion-message');
    const completionOverlay = document.getElementById('completion-overlay');
    if (completionOverlay) {
      completionOverlay.classList.remove('active');
    }
    if (gallerySaveForm) {
      gallerySaveForm.classList.remove('active');
      gallerySaveForm.classList.add('hidden');
      const titleInput = document.getElementById('input-necklace-title');
      const creatorInput = document.getElementById('input-designer-name');
      if (titleInput) titleInput.value = '';
      if (creatorInput) creatorInput.value = '';
    }
    if (completionMessage) {
      completionMessage.classList.remove('hidden');
    }
    
    // Hide slots strictly in landing view
    slots.forEach(slot => {
      slot.scale = 0;
    });
    necklaceCenterYPercent.value = 0.5;
    
    // Hide Workstation layout controls
    document.getElementById('header-brand-container').classList.remove('visible');
    document.getElementById('left-menu-panel').classList.remove('visible');
    
    setTimeout(() => {
      document.getElementById('header-brand-container').classList.add('hidden');
      document.getElementById('left-menu-panel').classList.add('hidden');
    }, 500);
    
    // Reveal Landing Page Brand container
    const brandContainer = document.getElementById('brand-container');
    if (brandContainer) {
      brandContainer.classList.remove('fade-out');
    }
  }
  // --- Gallery Implementation ---
  function openGallery() {
    const overlay = document.getElementById('gallery-overlay');
    if (overlay) {
      overlay.classList.remove('hidden');
      requestAnimationFrame(() => {
        overlay.classList.add('active');
      });
      loadAndRenderGallery();
    }
  }

  function closeGallery() {
    const overlay = document.getElementById('gallery-overlay');
    if (overlay) {
      overlay.classList.remove('active');
      setTimeout(() => {
        overlay.classList.add('hidden');
      }, 500);
    }
  }

  // --- Generate Zoomed-in Polaroid Crop Thumbnail ---
  function generateNecklaceThumbnail(currentSlots) {
    const width = 300;
    const height = 400;
    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = width;
    tempCanvas.height = height;
    const tempCtx = tempCanvas.getContext('2d');

    // 1. Draw Solid Background (removed radial gradient)
    tempCtx.fillStyle = '#ffffff';
    tempCtx.fillRect(0, 0, width, height);

    // 2. Draw gold completion aura behind necklace
    const radius = width * 0.35; // Optimized zoomed radius for 300x400 size
    const centerX = width / 2;
    const centerY = height / 2;
    
    tempCtx.save();
    tempCtx.shadowColor = 'rgba(197, 168, 128, 0.45)';
    tempCtx.shadowBlur = 12;
    tempCtx.strokeStyle = 'rgba(197, 168, 128, 0.28)';
    tempCtx.lineWidth = 4;
    tempCtx.beginPath();
    tempCtx.arc(centerX, centerY, radius, 0, Math.PI * 2);
    tempCtx.stroke();
    tempCtx.restore();

    // 3. Draw Beads
    const count = currentSlots.length;
    for (let i = 0; i < count; i++) {
      const slot = currentSlots[i];
      if (!slot || !slot.bead) continue;

      const angle = (i / count) * Math.PI * 2 - Math.PI / 2 + necklaceRotationOffset;
      const bx = centerX + Math.cos(angle) * radius;
      const by = centerY + Math.sin(angle) * radius;
      const targetAngle = angle + Math.PI;

      tempCtx.save();
      tempCtx.translate(bx, by);
      tempCtx.rotate(targetAngle);

      const beadData = slot.bead;
      const type = beadData.type;
      const color = beadData.color;

      const r = 9.5; // Zoomed bead size for thumbnail clarity

      let beadGrad;
      if (type === 'image') {
        const img = beadData.image;
        if (img && img.complete && img.naturalWidth !== 0) {
          const d = 22;
          tempCtx.drawImage(img, -d / 2, -d / 2, d, d);
        } else {
          tempCtx.fillStyle = '#cccccc';
          tempCtx.beginPath();
          tempCtx.arc(0, 0, r, 0, Math.PI * 2);
          tempCtx.fill();
        }
      } else if (type === 'circle') {
        beadGrad = tempCtx.createRadialGradient(-r * 0.2, -r * 0.2, 1, 0, 0, r);
        beadGrad.addColorStop(0, color.light);
        beadGrad.addColorStop(0.35, color.base);
        beadGrad.addColorStop(1, color.dark);

        tempCtx.fillStyle = beadGrad;
        tempCtx.beginPath();
        tempCtx.arc(0, 0, r, 0, Math.PI * 2);
        tempCtx.fill();

        // Shiny glint
        tempCtx.fillStyle = 'rgba(255, 255, 255, 0.38)';
        tempCtx.beginPath();
        tempCtx.arc(-r * 0.3, -r * 0.3, r * 0.22, 0, Math.PI * 2);
        tempCtx.fill();

      } else if (type === 'square') {
        const w = 18;
        const h = 18;
        beadGrad = tempCtx.createRadialGradient(-w * 0.1, -h * 0.1, 2, 0, 0, w * 0.75);
        beadGrad.addColorStop(0, color.light);
        beadGrad.addColorStop(0.35, color.base);
        beadGrad.addColorStop(1, color.dark);

        tempCtx.fillStyle = beadGrad;
        tempCtx.beginPath();
        tempCtx.roundRect(-w / 2, -h / 2, w, h, 4);
        tempCtx.fill();

        // Shiny glint
        tempCtx.fillStyle = 'rgba(255, 255, 255, 0.38)';
        tempCtx.beginPath();
        tempCtx.arc(-w * 0.22, -h * 0.22, w * 0.15, 0, Math.PI * 2);
        tempCtx.fill();

      } else if (type === 'capsule') {
        const w = 26;
        const h = 12;
        beadGrad = tempCtx.createRadialGradient(-w * 0.1, 0, 2, 0, 0, w * 0.65);
        beadGrad.addColorStop(0, color.light);
        beadGrad.addColorStop(0.35, color.base);
        beadGrad.addColorStop(1, color.dark);

        tempCtx.fillStyle = beadGrad;
        tempCtx.beginPath();
        tempCtx.roundRect(-w / 2, -h / 2, w, h, h / 2);
        tempCtx.fill();

        // Oval glint
        tempCtx.fillStyle = 'rgba(255, 255, 255, 0.38)';
        tempCtx.beginPath();
        tempCtx.ellipse(-w * 0.22, -h * 0.15, w * 0.12, h * 0.15, Math.PI / 4, 0, Math.PI * 2);
        tempCtx.fill();
      }

      tempCtx.restore();
    }

    return tempCanvas.toDataURL('image/png');
  }

  function saveNecklaceToGallery(title, creator) {
    if (scene !== 'customizing' && scene !== 'completed') return;
    
    // Generate cropped zoomed-in base64 thumbnail of custom necklace
    const imgData = generateNecklaceThumbnail(slots);
    
    const now = new Date();
    const formattedDate = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, '0')}.${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    
    const newItem = {
      id: Date.now(),
      image: imgData,
      date: formattedDate,
      title: title || 'Untitled Necklace',
      creator: creator || 'Anonymous'
    };
    
    let gallery = [];
    try {
      gallery = JSON.parse(localStorage.getItem('mirosa_gallery')) || [];
    } catch(e) {
      gallery = [];
    }
    
    gallery.unshift(newItem);
    localStorage.setItem('mirosa_gallery', JSON.stringify(gallery));
  }

  function loadAndRenderGallery() {
    const grid = document.getElementById('gallery-grid');
    if (!grid) return;
    grid.innerHTML = '';
    
    let userGallery = [];
    try {
      userGallery = JSON.parse(localStorage.getItem('mirosa_gallery')) || [];
    } catch(e) {
      userGallery = [];
    }

    if (userGallery.length === 0) {
      grid.innerHTML = `
        <div class="gallery-empty">
          <i data-lucide="image-off" class="empty-icon"></i>
          <p class="empty-msg">Your gallery is empty</p>
          <p class="empty-sub">Create your first beautiful bead necklace and exhibit it here!</p>
          <button class="gallery-start-btn" id="gallery-start-btn">START CREATING</button>
        </div>
      `;
      
      const startBtn = document.getElementById('gallery-start-btn');
      if (startBtn) {
        startBtn.addEventListener('click', () => {
          closeGallery();
          startTransition();
        });
      }
    } else {
      userGallery.forEach((item, index) => {
        const card = document.createElement('div');
        card.className = 'gallery-card';
        card.innerHTML = `
          <div class="gallery-card-img-wrapper">
            <img src="${item.image}" alt="Mirosa Necklace Design">
            <button class="gallery-card-delete" data-id="${item.id}" title="Delete Art">
              <i data-lucide="trash-2"></i>
            </button>
          </div>
          <div class="gallery-card-info">
            <span class="gallery-card-label">${item.title || 'Untitled'}_${item.creator || 'Anonymous'}</span>
          </div>
        `;
        
        const delBtn = card.querySelector('.gallery-card-delete');
        if (delBtn) {
          delBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            deleteGalleryItem(item.id);
          });
        }

        // Open zoom viewer on card click
        card.addEventListener('click', () => {
          openLightbox(item.image, item.title, item.creator);
        });
        
        grid.appendChild(card);
      });
    }

    if (typeof lucide !== 'undefined') {
      lucide.createIcons();
    }
  }

  function deleteGalleryItem(id) {
    let gallery = [];
    try {
      gallery = JSON.parse(localStorage.getItem('mirosa_gallery')) || [];
    } catch(e) {
      gallery = [];
    }
    
    gallery = gallery.filter(item => item.id !== id);
    localStorage.setItem('mirosa_gallery', JSON.stringify(gallery));
    
    loadAndRenderGallery();
  }

  function openLightbox(imageSrc, title, creator) {
    const lightbox = document.getElementById('gallery-lightbox');
    const lightboxImg = document.getElementById('lightbox-img');
    const lightboxLabel = document.getElementById('lightbox-label');
    if (lightbox && lightboxImg && lightboxLabel) {
      lightboxImg.src = imageSrc;
      lightboxLabel.textContent = `${title || 'Untitled'}_${creator || 'Anonymous'}`;
      lightbox.classList.remove('hidden');
      requestAnimationFrame(() => {
        lightbox.classList.add('active');
      });
      if (typeof lucide !== 'undefined') {
        lucide.createIcons();
      }
    }
  }

  function closeLightbox() {
    const lightbox = document.getElementById('gallery-lightbox');
    if (lightbox) {
      lightbox.classList.remove('active');
      setTimeout(() => {
        lightbox.classList.add('hidden');
      }, 400);
    }
  }

  // Click listener for the brand logo image: Transition directly to customizing
  const brandLogoImg = document.getElementById('brand-logo-img');
  if (brandLogoImg) {
    brandLogoImg.addEventListener('click', (e) => {
      e.stopPropagation();
      if (scene === 'landing') {
        startTransition();
      }
    });
  }

  // Remove old landing menu button triggers and map header brand buttons
  const headerMenuGallery = document.getElementById('header-menu-gallery');
  if (headerMenuGallery) {
    headerMenuGallery.addEventListener('click', (e) => {
      e.stopPropagation();
      openGallery();
    });
  }

  const btnCloseGallery = document.getElementById('btn-close-gallery');
  if (btnCloseGallery) {
    btnCloseGallery.addEventListener('click', closeGallery);
  }

  const btnFinishedSaveToggle = document.getElementById('btn-finished-save-toggle');
  const saveOptionsMenu = document.getElementById('save-options-menu');
  if (btnFinishedSaveToggle && saveOptionsMenu) {
    btnFinishedSaveToggle.addEventListener('click', (e) => {
      e.stopPropagation();
      saveOptionsMenu.classList.toggle('active');
      saveOptionsMenu.classList.toggle('hidden');
    });
  }

  // Click outside to close save option menu
  window.addEventListener('click', () => {
    if (saveOptionsMenu && saveOptionsMenu.classList.contains('active')) {
      saveOptionsMenu.classList.remove('active');
      saveOptionsMenu.classList.add('hidden');
    }
  });

  const gallerySaveForm = document.getElementById('gallery-save-form');
  const completionMessage = document.querySelector('.completion-message');

  const btnLeftSaveGallery = document.getElementById('btn-left-save-gallery');
  if (btnLeftSaveGallery && gallerySaveForm) {
    btnLeftSaveGallery.addEventListener('click', (e) => {
      e.stopPropagation();
      gallerySaveForm.classList.remove('hidden');
      requestAnimationFrame(() => {
        gallerySaveForm.classList.add('active');
      });
    });
  }

  const btnSaveGallery = document.getElementById('btn-save-gallery');

  if (btnSaveGallery && gallerySaveForm && completionMessage) {
    btnSaveGallery.addEventListener('click', (e) => {
      e.stopPropagation();
      if (saveOptionsMenu) {
        saveOptionsMenu.classList.remove('active');
        saveOptionsMenu.classList.add('hidden');
      }
      
      // Animate form in place
      completionMessage.classList.add('hidden');
      gallerySaveForm.classList.remove('hidden');
      requestAnimationFrame(() => {
        gallerySaveForm.classList.add('active');
      });
    });
  }

  const btnSaveDownload = document.getElementById('btn-save-download');
  if (btnSaveDownload) {
    btnSaveDownload.addEventListener('click', (e) => {
      e.stopPropagation();
      if (saveOptionsMenu) {
        saveOptionsMenu.classList.remove('active');
        saveOptionsMenu.classList.add('hidden');
      }
      downloadNecklace();
    });
  }

  const btnFormCancel = document.getElementById('btn-form-cancel');
  if (btnFormCancel && gallerySaveForm) {
    btnFormCancel.addEventListener('click', () => {
      gallerySaveForm.classList.remove('active');
      setTimeout(() => {
        gallerySaveForm.classList.add('hidden');
        if (completionMessage && scene === 'completed') {
          completionMessage.classList.remove('hidden');
        }
      }, 400);
      
      // Clear inputs
      document.getElementById('input-necklace-title').value = '';
      document.getElementById('input-designer-name').value = '';
    });
  }

  const btnFormConfirm = document.getElementById('btn-form-confirm');
  if (btnFormConfirm && gallerySaveForm) {
    btnFormConfirm.addEventListener('click', () => {
      const titleInput = document.getElementById('input-necklace-title');
      const creatorInput = document.getElementById('input-designer-name');
      const title = titleInput.value.trim();
      const creator = creatorInput.value.trim();

      if (!title || !creator) {
        alert('목걸이 제목과 만든이 이름을 모두 입력해 주세요.');
        return;
      }

      // Save to gallery
      saveNecklaceToGallery(title, creator);

      // Animate back
      gallerySaveForm.classList.remove('active');
      setTimeout(() => {
        gallerySaveForm.classList.add('hidden');
        if (completionMessage && scene === 'completed') {
          completionMessage.classList.remove('hidden');
        }
        
        // Visual bounce feedback on save button
        const saveToggleBtn = document.getElementById('btn-left-save-gallery') || document.getElementById('btn-finished-save-toggle');
        if (saveToggleBtn) {
          saveToggleBtn.style.background = '#c5a880';
          saveToggleBtn.style.borderColor = '#c5a880';
          saveToggleBtn.style.color = '#ffffff';
          setTimeout(() => {
            saveToggleBtn.style.background = '';
            saveToggleBtn.style.borderColor = '';
            saveToggleBtn.style.color = '';
          }, 1500);
          gsap.fromTo(saveToggleBtn, 
            { scale: 1.3 }, 
            { scale: 1, duration: 0.4, ease: 'back.out(1.5)' }
          );
        }
      }, 400);

      // Clear inputs
      titleInput.value = '';
      creatorInput.value = '';
    });
  }

  const headerLogo = document.getElementById('header-logo');
  if (headerLogo) {
    headerLogo.addEventListener('click', backToLanding);
  }

  // Gallery lightbox modal close click handlers
  const btnCloseLightbox = document.getElementById('btn-close-lightbox');
  if (btnCloseLightbox) {
    btnCloseLightbox.addEventListener('click', closeLightbox);
  }
  const lightboxOverlay = document.getElementById('gallery-lightbox');
  if (lightboxOverlay) {
    lightboxOverlay.addEventListener('click', (e) => {
      if (e.target === lightboxOverlay) {
        closeLightbox();
      }
    });
  }
});
