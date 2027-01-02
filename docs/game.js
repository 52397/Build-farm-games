(function () {
  'use strict';

  const Logic = window.FarmLogic;
  const STORAGE_KEY = 'ferme3d-save-v1';
  const $ = function (id) { return document.getElementById(id); };

  let state = loadState();
  let ecoQuality = false;
  let hdriTexture = null;
  let hdriLoading = false;
  let lastRenderAt = 0;
  let scene;
  let camera;
  let renderer;
  let clock;
  let player;
  let tractorGroup;
  let warehouseGroup;
  let warehouseSize = 22;
  let garageDoor;
  let garageDoorOpen = false;
  let brandSign;
  let robotArms = [];
  let wheelGroups = [];
  let robotAnimationUntil = 0;
  let playerLimbs = {};
  let clouds = [];
  let sparkParticles = [];
  let walkTime = 0;
  let deliveryVisuals = {};
  let missionVehicles = [];
  let pendingLogoDataUrl = null;
  let yaw = 0;
  let pitch = 0.12;
  let cameraMode = 'third';
  let driving = false;
  let tractorSpeed = 0;
  let tractorYaw = 0;
  let landscapeMode = false;
  let started = false;
  let activePanel = null;
  let nearestStation = null;
  let toastTimer = null;
  let lastAutomationAt = Date.now();
  let lastTickAt = 0;
  let dragPointer = null;
  let lastDragX = 0;
  let lastDragY = 0;
  let joystickPointer = null;
  const keys = Object.create(null);
  const joystickVector = { x: 0, y: 0 };
  const stations = [];
  const MAP_LIMIT = 65;
  const MISSION_POSITIONS = {
    field: { x: -38, z: 28, axis: 'x' },
    harvest: { x: 38, z: 28, axis: 'x' },
    village: { x: 0, z: 58, axis: 'z' }
  };
  const SKY_PRESETS = {
    day: { background: 0x8ecae6, fog: 0x8ecae6 },
    sunset: { background: 0xf4a261, fog: 0xe76f51 },
    night: { background: 0x111827, fog: 0x1f2937 },
    vivid: { background: 0x7c3aed, fog: 0x22d3ee }
  };

  function loadState() {
    const initial = Logic.createInitialState();
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return initial;
      const saved = JSON.parse(raw);
      const loaded = Object.assign(initial, saved);
      loaded.inventory = Object.assign({}, saved.inventory || {});
      loaded.deliveries = Object.assign({}, saved.deliveries || {});
      loaded.placed = Array.isArray(saved.placed) ? saved.placed.filter(function (id) { return Logic.getPart(id); }) : [];
      loaded.unlockedLines = Array.isArray(saved.unlockedLines) ? saved.unlockedLines.filter(function (id) { return Logic.getLine(id); }) : [];
      loaded.productions = saved.productions || {};
      loaded.missionCounts = Object.assign({}, saved.missionCounts || {});
      loaded.selectedMission = Logic.getMission(saved.selectedMission) ? saved.selectedMission : null;
      loaded.attachedTool = Logic.getTool(saved.attachedTool) ? saved.attachedTool : null;
      if (!loaded.selectedMission || Logic.getMission(loaded.selectedMission).toolId !== loaded.attachedTool) loaded.attachedTool = null;
      loaded.profile = Object.assign({ name: '' }, saved.profile || {});
      loaded.branding = Object.assign(Logic.createInitialState().branding, saved.branding || {});
      loaded.display = Object.assign(Logic.createInitialState().display, saved.display || {});
      return loaded;
    } catch (error) {
      return initial;
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (error) {
      return;
    }
  }

  function formatMoney(value) {
    return Math.round(value).toLocaleString('fr-FR') + ' €';
  }

  function cylinderGeometry(radiusTop, radiusBottom, height, segments) {
    return new THREE.CylinderGeometry(radiusTop, radiusBottom, height, ecoQuality ? Math.max(6, Math.floor(segments / 3)) : segments);
  }

  function sphereGeometry(radius, widthSegments, heightSegments) {
    return new THREE.SphereGeometry(
      radius,
      ecoQuality ? Math.max(6, Math.floor(widthSegments / 2)) : widthSegments,
      ecoQuality ? Math.max(4, Math.floor(heightSegments / 2)) : heightSegments
    );
  }

  function torusGeometry(radius, tube, radialSegments, tubularSegments, arc) {
    return new THREE.TorusGeometry(
      radius,
      tube,
      ecoQuality ? Math.max(4, Math.floor(radialSegments / 2)) : radialSegments,
      ecoQuality ? Math.max(8, Math.floor(tubularSegments / 2)) : tubularSegments,
      arc
    );
  }

  function tubeGeometry(curve, tubularSegments, radius, radialSegments, closed) {
    return new THREE.TubeGeometry(
      curve,
      ecoQuality ? Math.max(8, Math.floor(tubularSegments / 2)) : tubularSegments,
      radius,
      ecoQuality ? 4 : radialSegments,
      closed
    );
  }

  function vibrantColor(value) {
    const color = value && value.isColor ? value.clone() : new THREE.Color(value);
    const hsl = { h: 0, s: 0, l: 0 };
    color.getHSL(hsl);
    if (hsl.s < 0.02) return color.getHex();
    const saturation = Math.min(1, hsl.s * 1.5 + 0.15);
    const lightness = hsl.l < 0.45 ? Math.min(0.62, hsl.l + 0.06) : hsl.l;
    color.setHSL(hsl.h, saturation, lightness);
    return color.getHex();
  }

  function surfaceMaterial(options) {
    const materialOptions = Object.assign({}, options || {});
    ['color', 'emissive'].forEach(function (key) {
      if (materialOptions[key] !== undefined) materialOptions[key] = vibrantColor(materialOptions[key]);
    });
    if (!ecoQuality) return new THREE.MeshStandardMaterial(materialOptions);
    const settings = {};
    ['color', 'map', 'emissive', 'emissiveIntensity', 'transparent', 'opacity', 'side'].forEach(function (key) {
      if (Object.prototype.hasOwnProperty.call(materialOptions, key)) settings[key] = materialOptions[key];
    });
    return new THREE.MeshLambertMaterial(settings);
  }

  function material(color, options) {
    return surfaceMaterial(Object.assign({ color: color, roughness: 0.82, metalness: 0.05 }, options || {}));
  }

  function addBox(parent, width, height, depth, color, x, y, z) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material(color));
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  function addCylinder(parent, radius, height, color, x, y, z, rotationZ) {
    const mesh = new THREE.Mesh(cylinderGeometry(radius, radius, height, 32), material(color));
    mesh.position.set(x, y, z);
    if (rotationZ) mesh.rotation.z = rotationZ;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  function addSphere(parent, radius, color, x, y, z) {
    const mesh = new THREE.Mesh(sphereGeometry(radius, 32, 24), material(color));
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  }

  function makeLabel(text) {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const context = canvas.getContext('2d');
    context.fillStyle = 'rgba(17, 85, 41, 0.92)';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.strokeStyle = '#ffd166';
    context.lineWidth = 8;
    context.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);
    context.fillStyle = '#ffffff';
    context.font = 'bold 48px system-ui, sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(text, canvas.width / 2, canvas.height / 2);
    const texture = new THREE.CanvasTexture(canvas);
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true }));
    sprite.scale.set(3.4, 0.85, 1);
    return sprite;
  }

  function hexToRgba(hex, alpha) {
    const value = hex.replace('#', '');
    const red = parseInt(value.substring(0, 2), 16);
    const green = parseInt(value.substring(2, 4), 16);
    const blue = parseInt(value.substring(4, 6), 16);
    return 'rgba(' + red + ',' + green + ',' + blue + ',' + alpha + ')';
  }

  function makeLogoTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 256;
    const context = canvas.getContext('2d');
    const branding = state.branding;
    const texture = new THREE.CanvasTexture(canvas);

    function drawText() {
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.fillStyle = branding.logoColor;
      context.strokeStyle = '#ffffff';
      context.lineWidth = 10;
      context.font = 'bold 76px system-ui, sans-serif';
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.strokeText(branding.logoText, canvas.width / 2, canvas.height / 2);
      context.fillText(branding.logoText, canvas.width / 2, canvas.height / 2);
      texture.needsUpdate = true;
    }

    if (!branding.logoDataUrl) {
      drawText();
      return texture;
    }

    const image = new Image();
    image.onload = function () {
      context.clearRect(0, 0, canvas.width, canvas.height);
      const scale = Math.min(canvas.width / image.width, canvas.height / image.height);
      const width = image.width * scale;
      const height = image.height * scale;
      context.drawImage(image, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);
      context.globalCompositeOperation = 'source-atop';
      context.fillStyle = hexToRgba(branding.logoColor, 0.28);
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.globalCompositeOperation = 'source-over';
      context.strokeStyle = branding.logoColor;
      context.lineWidth = 14;
      context.strokeRect(7, 7, canvas.width - 14, canvas.height - 14);
      texture.needsUpdate = true;
    };
    image.src = branding.logoDataUrl;
    return texture;
  }

  function makeStickerTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 128;
    const context = canvas.getContext('2d');
    const sticker = state.branding.sticker;
    context.clearRect(0, 0, canvas.width, canvas.height);
    if (sticker === 'star') {
      context.fillStyle = state.branding.logoColor;
      context.strokeStyle = '#17221b';
      context.lineWidth = 6;
      context.beginPath();
      for (let index = 0; index < 10; index += 1) {
        const radius = index % 2 === 0 ? 52 : 24;
        const angle = -Math.PI / 2 + index * Math.PI / 5;
        const x = 128 + Math.cos(angle) * radius;
        const y = 64 + Math.sin(angle) * radius;
        if (index === 0) context.moveTo(x, y);
        else context.lineTo(x, y);
      }
      context.closePath();
      context.fill();
      context.stroke();
    } else if (sticker === 'stripes') {
      context.strokeStyle = state.branding.logoColor;
      context.lineWidth = 18;
      for (let index = -2; index < 6; index += 1) {
        context.beginPath();
        context.moveTo(index * 55, 128);
        context.lineTo(index * 55 + 90, 0);
        context.stroke();
      }
    }
    return new THREE.CanvasTexture(canvas);
  }

  function colorToCss(color) {
    return '#' + vibrantColor(color).toString(16).padStart(6, '0');
  }

  function makeScreenTexture(title, color) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 160;
    const context = canvas.getContext('2d');
    context.fillStyle = '#0b1220';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.strokeStyle = 'rgba(255,255,255,0.08)';
    context.lineWidth = 1;
    for (let x = 0; x < canvas.width; x += 24) {
      context.beginPath();
      context.moveTo(x, 0);
      context.lineTo(x, canvas.height);
      context.stroke();
    }
    for (let y = 0; y < canvas.height; y += 24) {
      context.beginPath();
      context.moveTo(0, y);
      context.lineTo(canvas.width, y);
      context.stroke();
    }
    context.fillStyle = colorToCss(color);
    context.font = 'bold 24px monospace';
    context.fillText(title, 14, 30);
    for (let index = 0; index < 5; index += 1) {
      context.fillStyle = index % 2 === 0 ? colorToCss(color) : '#64748b';
      context.fillRect(14, 48 + index * 19, 80 + (index * 37) % 130, 8);
    }
    context.fillStyle = '#22c55e';
    context.beginPath();
    context.arc(232, 22, 6, 0, Math.PI * 2);
    context.fill();
    return new THREE.CanvasTexture(canvas);
  }

  function addMonitor(parent, x, y, z, rotationY, title, color) {
    const group = new THREE.Group();
    group.position.set(x, y, z);
    group.rotation.y = rotationY || 0;
    parent.add(group);
    addBox(group, 1.45, 0.95, 0.14, 0x111827, 0, 0, 0);
    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(1.25, 0.75),
      new THREE.MeshBasicMaterial({ map: makeScreenTexture(title, color) })
    );
    screen.position.set(0, 0, 0.08);
    group.add(screen);
    addBox(group, 0.18, 0.35, 0.18, 0x374151, 0, -0.6, 0);
    addBox(group, 1.1, 0.08, 0.38, 0x374151, 0, -0.82, 0.35);
    return group;
  }

  function makePegboardTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 256;
    const context = canvas.getContext('2d');
    context.fillStyle = '#b08968';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = 'rgba(69,45,25,0.45)';
    for (let x = 16; x < canvas.width; x += 28) {
      for (let y = 16; y < canvas.height; y += 28) {
        context.beginPath();
        context.arc(x, y, 3, 0, Math.PI * 2);
        context.fill();
      }
    }
    return new THREE.CanvasTexture(canvas);
  }

  function addPegboard(parent, x, y, z, rotationY) {
    const group = new THREE.Group();
    group.position.set(x, y, z);
    group.rotation.y = rotationY || 0;
    parent.add(group);
    addBox(group, 4.2, 2.1, 0.12, 0x8d6e63, 0, 0, 0);
    const board = new THREE.Mesh(
      new THREE.PlaneGeometry(4.0, 1.9),
      surfaceMaterial({ map: makePegboardTexture(), roughness: 0.9 })
    );
    board.position.z = 0.07;
    group.add(board);
    addBox(group, 0.12, 0.8, 0.1, 0x8d6e63, -1.2, 0.2, 0.16);
    addBox(group, 0.55, 0.22, 0.18, 0x495057, -1.2, 0.65, 0.16);
    addBox(group, 0.12, 0.75, 0.1, 0x8d6e63, -0.4, 0.15, 0.16);
    addCylinder(group, 0.09, 0.55, 0xef4444, -0.4, 0.65, 0.16, 0);
    addBox(group, 0.12, 0.7, 0.1, 0x8d6e63, 0.5, 0.1, 0.16);
    addCylinder(group, 0.08, 0.5, 0x3b82f6, 0.5, 0.6, 0.16, 0);
    const wrench = new THREE.Mesh(torusGeometry(0.18, 0.05, 6, 12, Math.PI * 1.4), material(0xadb5bd));
    wrench.position.set(1.35, 0.35, 0.16);
    group.add(wrench);
    addBox(group, 0.1, 0.65, 0.1, 0xadb5bd, 1.35, -0.1, 0.16);
    return group;
  }

  function addServerRack(parent, x, z, rotationY) {
    const group = new THREE.Group();
    group.position.set(x, 0, z);
    group.rotation.y = rotationY || 0;
    parent.add(group);
    addBox(group, 1.5, 2.5, 1.0, 0x111827, 0, 1.25, 0);
    const lightColors = [0x22d3ee, 0x22c55e, 0xa78bfa, 0xf59e0b];
    const rowCount = ecoQuality ? 3 : 5;
    const columnCount = ecoQuality ? 2 : 4;
    for (let row = 0; row < rowCount; row += 1) {
      addBox(group, 1.25, 0.32, 0.08, 0x1f2937, 0, 0.45 + row * 0.42, 0.54);
      for (let column = 0; column < columnCount; column += 1) {
        const color = lightColors[(row + column) % lightColors.length];
        const lightMaterial = surfaceMaterial({
          color: color,
          emissive: color,
          emissiveIntensity: 1.8,
          roughness: 0.3
        });
        const light = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 0.05), lightMaterial);
        light.position.set((column - (columnCount - 1) / 2) * 0.28, 0.45 + row * 0.42, 0.6);
        group.add(light);
      }
    }
    for (let index = 0; index < 3; index += 1) {
      const cable = new THREE.Mesh(
        torusGeometry(0.45 + index * 0.12, 0.035, 6, 16, Math.PI),
        material([0x22d3ee, 0xf59e0b, 0xa78bfa][index])
      );
      cable.position.set(-0.35 + index * 0.35, 2.45, 0.2);
      cable.rotation.z = Math.PI;
      group.add(cable);
    }
    const glow = new THREE.PointLight(0x22d3ee, 0.7, 5);
    glow.position.set(0, 1.8, 1.0);
    group.add(glow);
    return group;
  }

  function addFan(parent, x, y, z, radius, color) {
    const group = new THREE.Group();
    group.position.set(x, y, z);
    parent.add(group);
    const ring = new THREE.Mesh(torusGeometry(radius, 0.045, 12, 32), material(0x111827));
    group.add(ring);
    const glowMaterial = surfaceMaterial({
      color: color,
      emissive: color,
      emissiveIntensity: 2.0,
      roughness: 0.25
    });
    const glow = new THREE.Mesh(torusGeometry(radius * 0.78, 0.025, 8, 32), glowMaterial);
    glow.position.z = 0.02;
    group.add(glow);
    const bladeCount = ecoQuality ? 3 : 5;
    for (let index = 0; index < bladeCount; index += 1) {
      const blade = addBox(group, radius * 0.65, 0.1, 0.04, 0x374151, 0, 0, 0.03);
      blade.rotation.z = index * Math.PI * 2 / bladeCount;
    }
    addSphere(group, radius * 0.18, color, 0, 0, 0.05);
    return group;
  }

  function addPCCase(parent, x, y, z, rotationY) {
    const group = new THREE.Group();
    group.position.set(x, y, z);
    group.rotation.y = rotationY || 0;
    parent.add(group);
    addBox(group, 1.4, 2.0, 0.8, 0x111827, 0, 0, 0);
    const glass = addBox(group, 1.2, 1.8, 0.05, 0x38bdf8, 0.72, 0, 0);
    glass.material.transparent = true;
    glass.material.opacity = 0.25;
    const fanPositions = ecoQuality ? [0] : [-0.6, 0, 0.6];
    fanPositions.forEach(function (fanY, index) {
      addFan(group, 0, fanY, 0.44, 0.27, index === 1 ? 0x22d3ee : 0x22c55e);
    });
    addBox(group, 1.1, 0.18, 0.1, 0x22c55e, 0, 0.85, 0.44);
    const glow = new THREE.PointLight(0x22c55e, 0.55, 4);
    glow.position.set(0, 0, 1.0);
    group.add(glow);
    return group;
  }

  function addStringLights(parent, start, end, count) {
    const middle = start.clone().add(end).multiplyScalar(0.5);
    middle.y -= 0.6;
    const curve = new THREE.QuadraticBezierCurve3(start, middle, end);
    const wire = new THREE.Mesh(tubeGeometry(curve, 32, 0.025, 8, false), material(0x27272a));
    parent.add(wire);
    const colors = [0xffd166, 0xf97316, 0x22d3ee, 0xa78bfa];
    const bulbCount = ecoQuality ? Math.max(2, Math.floor(count / 2)) : count;
    for (let index = 0; index <= bulbCount; index += 1) {
      const point = curve.getPoint(index / bulbCount);
      const color = colors[index % colors.length];
      const bulbMaterial = surfaceMaterial({
        color: color,
        emissive: color,
        emissiveIntensity: 1.6,
        roughness: 0.25
      });
      const bulb = new THREE.Mesh(sphereGeometry(0.09, 16, 12), bulbMaterial);
      bulb.position.copy(point);
      bulb.position.y -= 0.12;
      parent.add(bulb);
      if (!ecoQuality && index % 4 === 0) {
        const light = new THREE.PointLight(color, 0.22, 3.5);
        light.position.copy(bulb.position);
        parent.add(light);
      }
    }
  }

  function addTree(x, z, scale) {
    const group = new THREE.Group();
    group.position.set(x, 0, z);
    group.scale.setScalar(scale || 1);
    scene.add(group);
    addCylinder(group, 0.25, 2.0, 0x8d6e63, 0, 1.0, 0, 0);
    addSphere(group, 1.1, 0x2d6a4f, 0, 2.4, 0);
    addSphere(group, 0.85, 0x40916c, -0.65, 2.1, 0.2);
    addSphere(group, 0.85, 0x52b788, 0.65, 2.2, -0.2);
    return group;
  }

  function addCloud(x, y, z, scale) {
    const group = new THREE.Group();
    group.position.set(x, y, z);
    group.scale.setScalar(scale || 1);
    scene.add(group);
    const cloudMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff });
    [[0, 0, 0, 1.2], [1.1, 0.2, 0, 0.9], [-1.1, 0.1, 0.2, 0.8], [0.3, 0.55, 0, 0.8]].forEach(function (part) {
      const sphere = new THREE.Mesh(sphereGeometry(part[3], 12, 8), cloudMaterial);
      sphere.position.set(part[0], part[1], part[2]);
      group.add(sphere);
    });
    clouds.push({ group: group, speed: 0.25 + Math.random() * 0.25 });
  }

  function spawnSparks(position, color) {
    for (let index = 0; index < 12; index += 1) {
      const mesh = new THREE.Mesh(
        sphereGeometry(0.055, 6, 4),
        new THREE.MeshBasicMaterial({ color: color || 0xffd166 })
      );
      mesh.position.copy(position);
      scene.add(mesh);
      sparkParticles.push({
        mesh: mesh,
        velocity: new THREE.Vector3((Math.random() - 0.5) * 3, Math.random() * 3 + 1, (Math.random() - 0.5) * 3),
        life: 1
      });
    }
  }

  function updateSparks(dt) {
    for (let index = sparkParticles.length - 1; index >= 0; index -= 1) {
      const particle = sparkParticles[index];
      particle.life -= dt * 1.4;
      particle.velocity.y -= 4 * dt;
      particle.mesh.position.addScaledVector(particle.velocity, dt);
      particle.mesh.scale.setScalar(Math.max(0.01, particle.life));
      if (particle.life <= 0) {
        scene.remove(particle.mesh);
        sparkParticles.splice(index, 1);
      }
    }
  }

  function updateClouds(dt) {
    clouds.forEach(function (cloud) {
      cloud.group.position.x += cloud.speed * dt;
      if (cloud.group.position.x > 45) cloud.group.position.x = -45;
    });
  }

  function updatePlayerAnimation(dt, moving) {
    if (!playerLimbs.leftArm) return;
    if (moving) walkTime += dt * 9;
    const target = moving ? Math.sin(walkTime) * 0.55 : 0;
    playerLimbs.leftArm.rotation.x += (target - playerLimbs.leftArm.rotation.x) * Math.min(1, dt * 10);
    playerLimbs.rightArm.rotation.x += (-target - playerLimbs.rightArm.rotation.x) * Math.min(1, dt * 10);
    playerLimbs.leftLeg.rotation.x += (-target - playerLimbs.leftLeg.rotation.x) * Math.min(1, dt * 10);
    playerLimbs.rightLeg.rotation.x += (target - playerLimbs.rightLeg.rotation.x) * Math.min(1, dt * 10);
  }

  function resizeRenderer() {
    const container = $('scene');
    const width = container.clientWidth;
    const height = container.clientHeight;
    if (!width || !height) return;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
  }

  function updateLandscapeButton() {
    const button = $('landscape-btn');
    button.querySelector('span').textContent = landscapeMode ? '📱' : '🔄';
    button.querySelector('small').textContent = landscapeMode ? 'Vertical' : 'Horizontal';
    button.setAttribute('aria-label', landscapeMode ? 'Revenir en mode vertical' : 'Passer en mode horizontal');
    button.setAttribute('aria-pressed', landscapeMode ? 'true' : 'false');
  }

  async function toggleLandscapeMode() {
    if (!landscapeMode) {
      try {
        if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
          await document.documentElement.requestFullscreen();
        }
      } catch (error) {
        showToast('Tourne ton téléphone en horizontal pour jouer en paysage');
        return;
      }
      let orientationLocked = false;
      try {
        if (!screen.orientation || !screen.orientation.lock) throw new Error('Orientation non supportée');
        await screen.orientation.lock('landscape');
        orientationLocked = true;
      } catch (error) {
        orientationLocked = false;
      }
      landscapeMode = true;
      updateLandscapeButton();
      showToast(orientationLocked ? 'Mode horizontal activé' : 'Mode horizontal activé. Tourne ton téléphone si nécessaire');
      setTimeout(resizeRenderer, 300);
    } else {
      try {
        if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock();
        if (document.fullscreenElement && document.exitFullscreen) await document.exitFullscreen();
      } catch (error) {
        return;
      }
      landscapeMode = false;
      updateLandscapeButton();
      showToast('Mode vertical activé');
      setTimeout(resizeRenderer, 300);
    }
  }

  function shouldUseEcoQuality() {
    const preference = state.display && state.display.quality ? state.display.quality : 'auto';
    if (preference === 'economique') return true;
    if (preference === 'haute') return false;
    const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
    const memory = Number(navigator.deviceMemory) || 0;
    const cores = Number(navigator.hardwareConcurrency) || 0;
    return mobile || (memory > 0 && memory <= 4) || (cores > 0 && cores <= 4);
  }

  function updateRamButton() {
    const button = $('ram-btn');
    if (!button) return;
    const eco = shouldUseEcoQuality();
    $('ram-label').textContent = eco ? 'Mode normal' : 'Mode 3 Go';
    button.setAttribute('aria-label', eco ? 'Passer en mode normal' : 'Passer en mode 3 Go');
    button.setAttribute('aria-pressed', eco ? 'true' : 'false');
  }

  function toggleRamMode() {
    const nextQuality = shouldUseEcoQuality() ? 'haute' : 'economique';
    const result = Logic.updateDisplaySettings(state, { quality: nextQuality });
    if (!result.ok) {
      showToast(result.message);
      return;
    }
    saveState();
    applyDisplaySettings();
    updateRamButton();
    if (activePanel) renderPanel();
    showToast(nextQuality === 'economique' ? 'Mode 3 Go activé : rendu allégé pour ta RAM.' : 'Mode normal activé : qualité restaurée.');
  }

  function applyQualitySettings() {
    ecoQuality = shouldUseEcoQuality();
    if (!renderer) return;
    renderer.shadowMap.enabled = !ecoQuality;
    renderer.shadowMap.type = ecoQuality ? THREE.BasicShadowMap : THREE.PCFSoftShadowMap;
    renderer.setPixelRatio(ecoQuality ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    const container = $('scene');
    if (container) renderer.setSize(container.clientWidth, container.clientHeight);
    if (camera) {
      camera.far = ecoQuality ? 90 : 140;
      camera.updateProjectionMatrix();
    }
    if (scene) {
      let pointLightIndex = 0;
      scene.traverse(function (object) {
        if (object.isPointLight) {
          pointLightIndex += 1;
          object.visible = !ecoQuality || pointLightIndex <= 2;
        }
        if (object.isDirectionalLight) {
          object.castShadow = !ecoQuality;
          if (object.shadow && object.shadow.mapSize) {
            const size = ecoQuality ? 512 : 1024;
            object.shadow.mapSize.set(size, size);
          }
        }
      });
    }
  }

  function loadHDRI() {
    if (hdriTexture || hdriLoading) return;
    if (!THREE.RGBELoader) {
      showToast('Le chargeur HDRI est indisponible. Choisis une ambiance légère.');
      return;
    }
    hdriLoading = true;
    const loader = new THREE.RGBELoader();
    function onLoad(texture) {
      hdriTexture = texture;
      hdriTexture.mapping = THREE.EquirectangularReflectionMapping;
      hdriLoading = false;
      if (state.display && state.display.sky === 'hdri' && scene) {
        scene.background = hdriTexture;
        if (scene.fog) scene.fog.color.setHex(0xb8c4bb);
      }
    }
    function onError() {
      if (loader.type === THREE.HalfFloatType) {
        loader.setDataType(THREE.UnsignedByteType);
        loader.load('assets/kloofendal_partly_cloudy_1k.hdr', onLoad, undefined, onError);
        return;
      }
      hdriLoading = false;
      showToast('Le ciel HDRI n’a pas pu être chargé. Choisis une ambiance légère.');
    }
    loader.setDataType(THREE.HalfFloatType);
    loader.load('assets/kloofendal_partly_cloudy_1k.hdr', onLoad, undefined, onError);
  }

  function applySkySettings() {
    if (!scene) return;
    const mode = state.display && state.display.sky ? state.display.sky : 'day';
    if (mode === 'hdri') {
      if (hdriTexture) {
        scene.background = hdriTexture;
        if (scene.fog) scene.fog.color.setHex(0xb8c4bb);
      } else {
        scene.background = new THREE.Color(0x8ecae6);
        loadHDRI();
      }
      return;
    }
    const preset = SKY_PRESETS[mode] || SKY_PRESETS.day;
    scene.background = new THREE.Color(preset.background);
    if (scene.fog) scene.fog.color.setHex(preset.fog);
  }

  function applyDisplaySettings() {
    if (!renderer) return;
    const settings = state.display || Logic.createInitialState().display;
    const mappings = {
      none: THREE.NoToneMapping,
      linear: THREE.LinearToneMapping,
      reinhard: THREE.ReinhardToneMapping,
      cineon: THREE.CineonToneMapping,
      aces: THREE.ACESFilmicToneMapping
    };
    renderer.toneMapping = Object.prototype.hasOwnProperty.call(mappings, settings.toneMapping) ? mappings[settings.toneMapping] : THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = settings.toneMappingExposure;
    applyQualitySettings();
    applySkySettings();
  }

  function setupThree() {
    const container = $('scene');
    ecoQuality = shouldUseEcoQuality();
    renderer = new THREE.WebGLRenderer({ antialias: !ecoQuality, powerPreference: ecoQuality ? 'low-power' : 'high-performance' });
    renderer.setPixelRatio(ecoQuality ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.shadowMap.enabled = !ecoQuality;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputEncoding = THREE.sRGBEncoding;
    applyDisplaySettings();
    container.appendChild(renderer.domElement);

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x8ecae6);
    scene.fog = new THREE.Fog(0x8ecae6, 36, 85);
    applySkySettings();
    camera = new THREE.PerspectiveCamera(60, container.clientWidth / container.clientHeight, 0.1, ecoQuality ? 90 : 140);
    clock = new THREE.Clock();

    const hemisphere = new THREE.HemisphereLight(0xfff4e0, 0x49633f, 0.9);
    scene.add(hemisphere);
    const ambient = new THREE.AmbientLight(0xffffff, 0.22);
    scene.add(ambient);
    const sun = new THREE.DirectionalLight(0xfff1d0, 1.3);
    sun.position.set(10, 16, 8);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -20;
    sun.shadow.camera.right = 20;
    sun.shadow.camera.top = 20;
    sun.shadow.camera.bottom = -20;
    scene.add(sun);
    const workshopLight = new THREE.PointLight(0xffd166, 0.55, 22);
    workshopLight.position.set(0, 4, 0);
    scene.add(workshopLight);
    const neonBlue = new THREE.PointLight(0x38bdf8, 0.65, 12);
    neonBlue.position.set(-6, 3, 2);
    scene.add(neonBlue);
    const neonGreen = new THREE.PointLight(0x34d399, 0.45, 10);
    neonGreen.position.set(6, 3, -4);
    scene.add(neonGreen);
    addBox(scene, 180, 0.2, 180, 0x52d273, 0, -0.42, 0);
    addSphere(scene, 2.2, 0xfff3b0, 32, 26, -45);
    addCloud(-18, 13, -22, 1.4);
    addCloud(8, 15, -28, 1.8);
    addCloud(26, 12, -12, 1.2);
    addCloud(-30, 16, 10, 1.5);
    addTree(-16, -8, 1.2);
    addTree(16, -10, 1.1);
    addTree(-18, 9, 1.0);
    addTree(18, 11, 1.3);
    addTree(0, -19, 1.1);

    window.addEventListener('resize', resizeRenderer);

    renderer.domElement.addEventListener('pointerdown', function (event) {
      dragPointer = event.pointerId;
      lastDragX = event.clientX;
      lastDragY = event.clientY;
      renderer.domElement.setPointerCapture(event.pointerId);
    });
    renderer.domElement.addEventListener('pointermove', function (event) {
      if (event.pointerId !== dragPointer) return;
      const dx = event.clientX - lastDragX;
      const dy = event.clientY - lastDragY;
      lastDragX = event.clientX;
      lastDragY = event.clientY;
      yaw -= dx * 0.006;
      pitch = Math.max(-0.45, Math.min(0.85, pitch - dy * 0.004));
    });
    function endDrag(event) {
      if (event.pointerId === dragPointer) dragPointer = null;
    }
    renderer.domElement.addEventListener('pointerup', endDrag);
    renderer.domElement.addEventListener('pointercancel', endDrag);
    renderer.domElement.addEventListener('contextmenu', function (event) { event.preventDefault(); });
  }

  function makeBrandSign() {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(4.2, 1.7),
      new THREE.MeshBasicMaterial({ map: makeLogoTexture(), transparent: true, side: THREE.DoubleSide })
    );
    return mesh;
  }

  function buildWarehouse() {
    if (warehouseGroup) scene.remove(warehouseGroup);
    warehouseGroup = new THREE.Group();
    scene.add(warehouseGroup);
    warehouseSize = 18 + state.warehouseLevel * 4;
    const half = warehouseSize / 2;
    const doorWidth = 6;
    const segmentWidth = (warehouseSize - doorWidth) / 2;

    addBox(warehouseGroup, warehouseSize, 0.3, warehouseSize, 0x70c9a5, 0, -0.15, 0);
    const grid = new THREE.GridHelper(warehouseSize, warehouseSize / 2, 0x22c55e, 0x38bdf8);
    grid.position.y = 0.015;
    warehouseGroup.add(grid);
    addBox(warehouseGroup, warehouseSize, 3.2, 0.3, 0xfff3c4, 0, 1.6, -half);
    addBox(warehouseGroup, 0.3, 3.2, warehouseSize, 0xfff3c4, -half, 1.6, 0);
    addBox(warehouseGroup, 0.3, 3.2, warehouseSize, 0xfff3c4, half, 1.6, 0);
    addBox(warehouseGroup, segmentWidth, 3.2, 0.3, 0xfff3c4, -doorWidth / 2 - segmentWidth / 2, 1.6, half);
    addBox(warehouseGroup, segmentWidth, 3.2, 0.3, 0xfff3c4, doorWidth / 2 + segmentWidth / 2, 1.6, half);
    addBox(warehouseGroup, doorWidth, 0.8, 0.3, 0xfff3c4, 0, 2.8, half);

    garageDoor = new THREE.Group();
    garageDoor.position.set(0, garageDoorOpen ? 2.5 : 0, half);
    for (let index = 0; index < 6; index += 1) {
      addBox(garageDoor, doorWidth, 0.38, 0.14, index % 2 === 0 ? 0x4cc9f0 : 0x3a86ff, 0, 0.25 + index * 0.4, 0);
    }
    warehouseGroup.add(garageDoor);

    addBox(warehouseGroup, 10, 0.05, 14, 0x355c7d, 0, -0.28, half + 7);
    for (let index = 0; index < 5; index += 1) {
      addBox(warehouseGroup, 0.18, 0.03, 1.2, 0xffd166, 0, -0.24, half + 2 + index * 2.4);
    }
    const deliveryLabel = makeLabel('LIVRAISONS');
    deliveryLabel.position.set(0, 2.6, half + 5);
    warehouseGroup.add(deliveryLabel);

    brandSign = makeBrandSign();
    brandSign.position.set(0, 3.9, half + 0.2);
    warehouseGroup.add(brandSign);

    [[-half, -half], [-half, half], [half, -half], [half, half]].forEach(function (point) {
      addBox(warehouseGroup, 0.55, 3.5, 0.55, 0x6c757d, point[0], 1.75, point[1]);
    });
    const shelfCount = state.warehouseLevel * 2;
    for (let index = 0; index < shelfCount; index += 1) {
      const side = index % 2 === 0 ? -1 : 1;
      const z = -half + 3 + Math.floor(index / 2) * 3;
      addBox(warehouseGroup, 1.2, 2.2, 2.4, 0x8d6e63, side * (half - 1.2), 1.1, z);
      addBox(warehouseGroup, 1.3, 0.15, 2.5, 0xffd166, side * (half - 1.2), 1.5, z);
    }

    addBox(warehouseGroup, warehouseSize, 0.18, 0.18, 0x8d6e63, 0, 3.0, -half + 0.25);
    [-half + 0.3, 0, half - 0.3].forEach(function (x) {
      addBox(warehouseGroup, 0.18, 3.0, 0.18, 0x8d6e63, x, 1.5, -half + 0.25);
    });
    addPegboard(warehouseGroup, 0, 1.8, -half + 0.25, 0);
    addBox(warehouseGroup, 4.2, 0.25, 1.2, 0x8d6e63, -4, 1.0, -half + 1.0);
    addMonitor(warehouseGroup, -4, 1.75, -half + 1.0, 0, 'PIÈCES', 0x22d3ee);
    addBox(warehouseGroup, 4.2, 0.25, 1.2, 0x8d6e63, 4, 1.0, -half + 1.0);
    addMonitor(warehouseGroup, 2.8, 1.75, -half + 1.0, 0, 'IA', 0x22c55e);
    addPCCase(warehouseGroup, 5.0, 2.0, -half + 1.0, 0);
    addServerRack(warehouseGroup, half - 1.4, -4, -Math.PI / 2);
    addStringLights(
      warehouseGroup,
      new THREE.Vector3(-half + 1, 3.0, -half + 1),
      new THREE.Vector3(half - 1, 3.0, -half + 1),
      10
    );
    addStringLights(
      warehouseGroup,
      new THREE.Vector3(-half + 1, 3.0, half - 1),
      new THREE.Vector3(half - 1, 3.0, half - 1),
      10
    );

    addBox(warehouseGroup, 7, 0.03, 0.15, 0xffd166, 0, 0.03, -9.5);
    addBox(warehouseGroup, 7, 0.03, 0.15, 0xffd166, 0, 0.03, -2.5);
    addBox(warehouseGroup, 0.15, 0.03, 7, 0xffd166, -3.5, 0.03, -6);
    addBox(warehouseGroup, 0.15, 0.03, 7, 0xffd166, 3.5, 0.03, -6);
    addBox(warehouseGroup, 1.2, 1.2, 1.2, 0xb08968, -half + 2, 0.6, half - 2);
    addBox(warehouseGroup, 1.0, 1.0, 1.0, 0x8d6e63, -half + 3.3, 0.5, half - 2.2);
    addCylinder(warehouseGroup, 0.55, 1.1, 0x2a9d8f, half - 2, 0.55, half - 2, 0);
    addCylinder(warehouseGroup, 0.55, 1.1, 0xe76f51, half - 3.2, 0.55, half - 2.4, 0);

    for (let index = 0; index < 5; index += 1) {
      const z = half + 2 + index * 2.5;
      addBox(warehouseGroup, 0.18, 1.2, 0.18, 0x8d6e63, -5.5, 0.6, z);
      addBox(warehouseGroup, 0.18, 1.2, 0.18, 0x8d6e63, 5.5, 0.6, z);
      if (index < 4) {
        addBox(warehouseGroup, 0.12, 0.12, 2.5, 0xb08968, -5.5, 0.8, z + 1.25);
        addBox(warehouseGroup, 0.12, 0.12, 2.5, 0xb08968, 5.5, 0.8, z + 1.25);
      }
    }
  }

  function createMissionMarker(mission, position, index) {
    const group = new THREE.Group();
    group.position.set(position.x, 0, position.z);
    scene.add(group);
    const color = [0xf4a261, 0x52b788, 0x38bdf8][index];
    addCylinder(group, 1.35, 0.18, color, 0, 0.09, 0, 0);
    const ring = new THREE.Mesh(
      torusGeometry(1.5, 0.08, 12, 32),
      surfaceMaterial({ color: color, emissive: color, emissiveIntensity: 1.2, roughness: 0.3 })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.22;
    group.add(ring);
    addCylinder(group, 0.1, 2.8, 0xf8f9fa, 0, 1.5, 0, 0);
    addBox(group, 1.25, 0.65, 0.08, color, 0.65, 2.55, 0);
    const label = makeLabel('MISSION ' + (index + 1));
    label.position.set(0, 3.35, 0);
    group.add(label);
    stations.push({
      id: 'mission-' + mission.id,
      panel: 'missions',
      position: new THREE.Vector3(position.x, 0, position.z),
      radius: 3.4,
      hint: '🗺️ ' + mission.name + ' : approche et touche E'
    });
  }

  function buildOpenMap() {
    addBox(scene, 6, 0.05, 62, 0x355c7d, 0, -0.27, 34);
    addBox(scene, 100, 0.05, 5, 0x355c7d, 0, -0.27, 45);
    [-38, 38].forEach(function (x) {
      addBox(scene, 5, 0.05, 30, 0x355c7d, x, -0.27, 35);
    });
    [-38, 38].forEach(function (x) {
      addBox(scene, 14, 0.04, 20, 0xb56b45, x, -0.27, 12);
      const rowCount = ecoQuality ? 3 : 9;
      for (let row = 0; row < rowCount; row += 1) {
        const z = 12 + (row - (rowCount - 1) / 2) * (ecoQuality ? 5 : 2);
        addBox(scene, 13, 0.05, 0.18, 0x80ed99, x, -0.22, z);
      }
    });
    addBox(scene, MAP_LIMIT * 2, 0.45, 0.2, 0x8d6e63, 0, 0.22, MAP_LIMIT);
    addBox(scene, MAP_LIMIT * 2, 0.45, 0.2, 0x8d6e63, 0, 0.22, -MAP_LIMIT);
    addBox(scene, 0.2, 0.45, MAP_LIMIT * 2, 0x8d6e63, MAP_LIMIT, 0.22, 0);
    addBox(scene, 0.2, 0.45, MAP_LIMIT * 2, 0x8d6e63, -MAP_LIMIT, 0.22, 0);
    if (!ecoQuality) {
      addTree(-55, 50, 1.2);
      addTree(55, 50, 1.1);
      addTree(-55, -35, 1.0);
      addTree(55, -35, 1.0);
    }
    const mapLabel = makeLabel('MAP OUVERTE · 130 M · MISSIONS');
    mapLabel.position.set(0, 3.4, 61);
    scene.add(mapLabel);
    Logic.MISSIONS.forEach(function (mission, index) {
      createMissionMarker(mission, MISSION_POSITIONS[mission.id], index);
    });
  }

  function spawnMissionVehicle(mission) {
    if (!mission || !tractorGroup || !MISSION_POSITIONS[mission.id]) return;
    const position = MISSION_POSITIONS[mission.id];
    const vehicle = tractorGroup.clone(true);
    vehicle.position.set(position.x, 0.25, position.z);
    vehicle.rotation.y = mission.id === 'field' ? Math.PI / 2 : mission.id === 'harvest' ? -Math.PI / 2 : Math.PI;
    scene.add(vehicle);
    missionVehicles.push({
      group: vehicle,
      axis: position.axis,
      direction: mission.id === 'field' ? -1 : 1,
      life: 5
    });
  }

  function updateMissionVehicles(dt) {
    for (let index = missionVehicles.length - 1; index >= 0; index -= 1) {
      const vehicle = missionVehicles[index];
      vehicle.group.position[vehicle.axis] += vehicle.direction * dt * 3;
      vehicle.life -= dt;
      if (vehicle.life <= 0) {
        scene.remove(vehicle.group);
        missionVehicles.splice(index, 1);
      }
    }
  }

  function createStation(id, label, x, z, radius, color, hint) {
    const group = new THREE.Group();
    group.position.set(x, 0, z);
    scene.add(group);
    addDesk(group, color);
    addBox(group, 1.25, 0.8, 0.12, 0x111827, 0, 1.45, 0);
    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(1.1, 0.65),
      new THREE.MeshBasicMaterial({ map: makeScreenTexture(label, color) })
    );
    screen.position.set(0, 1.45, 0.07);
    group.add(screen);
    addBox(group, 0.15, 0.8, 0.15, 0x495057, 0, 1.0, 0);
    addKeyboard(group, 0, 1.12, 0.45);
    addBox(group, 0.18, 0.08, 0.28, 0x6c757d, 0.75, 1.1, 0.45);
    addBox(group, 0.45, 0.02, 0.3, 0xf8f9fa, -0.65, 1.09, 0.25);
    addCylinder(group, 0.12, 0.25, 0xe76f51, -0.75, 1.2, -0.25, 0);
    const mugHandle = new THREE.Mesh(torusGeometry(0.1, 0.025, 6, 12), material(0xe76f51));
    mugHandle.position.set(-0.62, 1.2, -0.25);
    group.add(mugHandle);
    if (id === 'parts') {
      [0xb08968, 0x2a9d8f, 0xe9c46a].forEach(function (binColor, index) {
        addBox(group, 0.42, 0.32, 0.42, binColor, -0.65 + index * 0.5, 1.25, -0.3);
        addBox(group, 0.25, 0.12, 0.02, 0xf8f9fa, -0.65 + index * 0.5, 1.27, -0.08);
      });
    } else if (id === 'sales') {
      addBox(group, 0.6, 0.45, 0.4, 0x343a40, 0.65, 1.3, -0.25);
      const registerScreen = new THREE.Mesh(
        new THREE.PlaneGeometry(0.45, 0.25),
        new THREE.MeshBasicMaterial({ map: makeScreenTexture('VENTE', color) })
      );
      registerScreen.position.set(0.65, 1.38, -0.04);
      group.add(registerScreen);
      for (let index = 0; index < 6; index += 1) {
        addBox(group, 0.08, 0.04, 0.08, 0xffd166, 0.45 + (index % 3) * 0.12, 1.12, -0.18 + Math.floor(index / 3) * 0.12);
      }
    } else if (id === 'management') {
      addBox(group, 0.35, 0.6, 0.25, 0x243b53, -0.65, 1.35, -0.25);
      addBox(group, 0.25, 0.35, 0.18, 0x111827, -0.65, 1.75, -0.25);
      addBox(group, 0.4, 0.02, 0.3, 0xf8f9fa, 0.55, 1.09, 0.2);
    }
    const stationLight = new THREE.PointLight(color, 0.35, 4);
    stationLight.position.set(0, 2.0, 0.5);
    group.add(stationLight);
    const sprite = makeLabel(label);
    sprite.position.set(0, 2.55, 0);
    group.add(sprite);
    stations.push({ id: id, panel: id, position: new THREE.Vector3(x, 0, z), radius: radius, hint: hint });
  }

  function createRobotArm(x, side) {
    const group = new THREE.Group();
    group.position.set(x, 0, -6);
    scene.add(group);
    addCylinder(group, 0.45, 0.3, 0x495057, 0, 0.15, 0, 0);
    const arm1 = addBox(group, 0.25, 1.8, 0.25, 0xffd166, 0, 1.1, 0);
    arm1.rotation.z = side * 0.45;
    const arm2 = addBox(group, 0.2, 1.4, 0.2, 0xf4a261, side * 0.6, 1.9, 0);
    arm2.rotation.z = -side * 0.8;
    const claw = addBox(group, 0.5, 0.15, 0.25, 0x6c757d, side * 1.0, 2.4, 0);
    addSphere(group, 0.22, 0x495057, 0, 1.1, 0);
    addSphere(group, 0.18, 0x6c757d, side * 0.6, 1.9, 0);
    addBox(group, 0.12, 0.35, 0.12, 0x495057, side * 0.85, 2.25, -0.12);
    addBox(group, 0.12, 0.35, 0.12, 0x495057, side * 1.15, 2.25, 0.12);
    addHose(group, [[0, 0.3, 0], [side * 0.2, 1.0, 0], [side * 0.6, 1.9, 0], [side * 1.0, 2.4, 0]], 0x212529, 0.04);
    robotArms.push({ group: group, arm1: arm1, arm2: arm2, claw: claw, side: side });
  }

  function buildStations() {
    createStation('parts', 'PIÈCES', -6, 2, 3, 0x2a9d8f, '📦 Station pièces : commande une pièce à la fois');
    createStation('sales', 'VENTE', 6, 2, 3, 0xe9c46a, '💰 Comptoir de vente : vends ton tracteur');
    createStation('management', 'GÉRER', 6, -4, 3, 0x8e7dbe, '🏭 Bureau : entrepôt, automatisation et filières');
    createStation('missions', 'MISSIONS', -6, -4, 3, 0xf4a261, '🗺️ Tableau des missions : choisis un contrat dans le garage');

    const platform = new THREE.Mesh(cylinderGeometry(3.1, 3.1, 0.25, 64), material(0x6c757d));
    platform.position.set(0, 0.12, -6);
    platform.receiveShadow = true;
    scene.add(platform);
    const platformRing = new THREE.Mesh(
      torusGeometry(3.0, 0.06, 12, 48),
      surfaceMaterial({ color: 0x38bdf8, emissive: 0x38bdf8, emissiveIntensity: 1.4, roughness: 0.3 })
    );
    platformRing.rotation.x = Math.PI / 2;
    platformRing.position.set(0, 0.28, -6);
    scene.add(platformRing);
    const assemblyLabel = makeLabel('ASSEMBLAGE');
    assemblyLabel.position.set(0, 3.4, -6);
    scene.add(assemblyLabel);
    stations.push({ id: 'assembly', panel: 'assembly', position: new THREE.Vector3(0, 0, -6), radius: 4.4, hint: '🔧 Plateforme : pose chaque pièce une par une' });

    createRobotArm(-3.4, -1);
    createRobotArm(3.4, 1);
    tractorGroup = new THREE.Group();
    tractorGroup.position.set(0, 0.25, -6);
    scene.add(tractorGroup);
  }

  function buildPlayer() {
    player = new THREE.Group();
    player.position.set(0, 0, 5);
    scene.add(player);
    const torso = addBox(player, 0.8, 0.9, 0.45, 0x2563eb, 0, 1.15, 0);
    addBox(player, 0.25, 0.75, 0.47, 0x111827, -0.28, 1.2, 0);
    addBox(player, 0.25, 0.75, 0.47, 0x111827, 0.28, 1.2, 0);
    addBox(player, 0.55, 0.55, 0.55, 0xf1c27d, 0, 1.85, 0);
    addBox(player, 0.58, 0.18, 0.58, 0x6b4226, 0, 2.15, 0);
    addBox(player, 0.12, 0.45, 0.58, 0x6b4226, -0.29, 1.95, 0);
    addBox(player, 0.12, 0.45, 0.58, 0x6b4226, 0.29, 1.95, 0);
    addBox(player, 0.08, 0.08, 0.04, 0x17221b, -0.13, 1.9, -0.29);
    addBox(player, 0.08, 0.08, 0.04, 0x17221b, 0.13, 1.9, -0.29);
    addBox(player, 0.12, 0.12, 0.12, 0xf1c27d, 0, 1.78, -0.32);

    function makeLimb(x, y, color, length, width) {
      const group = new THREE.Group();
      group.position.set(x, y, 0);
      player.add(group);
      addBox(group, width, length, width, color, 0, -length / 2, 0);
      return group;
    }

    const leftArm = makeLimb(-0.55, 1.5, 0x111827, 0.75, 0.22);
    const rightArm = makeLimb(0.55, 1.5, 0x111827, 0.75, 0.22);
    addBox(leftArm, 0.22, 0.18, 0.24, 0xf1c27d, 0, -0.78, 0);
    addBox(rightArm, 0.22, 0.18, 0.24, 0xf1c27d, 0, -0.78, 0);
    const leftLeg = makeLimb(-0.22, 0.7, 0x22223b, 0.7, 0.28);
    const rightLeg = makeLimb(0.22, 0.7, 0x22223b, 0.7, 0.28);
    addBox(leftLeg, 0.3, 0.16, 0.38, 0x111111, 0, -0.72, -0.05);
    addBox(rightLeg, 0.3, 0.16, 0.38, 0x111111, 0, -0.72, -0.05);
    playerLimbs = { leftArm: leftArm, rightArm: rightArm, leftLeg: leftLeg, rightLeg: rightLeg, torso: torso };
    player.traverse(function (child) {
      if (child.isMesh) child.castShadow = true;
    });
  }

  function addBolt(parent, x, y, z, color) {
    return addCylinder(parent, 0.06, 0.09, color || 0x6c757d, x, y, z, Math.PI / 2);
  }

  function addHose(parent, points, color, radius) {
    const curve = new THREE.CatmullRomCurve3(points.map(function (point) {
      return new THREE.Vector3(point[0], point[1], point[2]);
    }));
    const hose = new THREE.Mesh(tubeGeometry(curve, 32, radius || 0.05, 10, false), material(color || 0x212529));
    hose.castShadow = true;
    parent.add(hose);
    return hose;
  }

  function addGear(parent, radius, width, color, x, y, z, rotationZ) {
    const group = new THREE.Group();
    group.position.set(x, y, z);
    if (rotationZ) group.rotation.z = rotationZ;
    parent.add(group);
    addCylinder(group, radius, width, color, 0, 0, 0, 0);
    const toothCount = ecoQuality ? 6 : 12;
    for (let index = 0; index < toothCount; index += 1) {
      const angle = index * Math.PI * 2 / toothCount;
      const tooth = addBox(
        group,
        0.08,
        width + 0.02,
        0.12,
        color,
        Math.cos(angle) * radius,
        Math.sin(angle) * radius,
        0
      );
      tooth.rotation.z = angle;
    }
    addCylinder(group, radius * 0.3, width + 0.04, 0x495057, 0, 0, 0, 0);
    return group;
  }

  function addKeyboard(parent, x, y, z) {
    const group = new THREE.Group();
    group.position.set(x, y, z);
    parent.add(group);
    addBox(group, 1.0, 0.06, 0.36, 0x374151, 0, 0, 0);
    const rowCount = ecoQuality ? 2 : 3;
    const columnCount = ecoQuality ? 4 : 8;
    for (let row = 0; row < rowCount; row += 1) {
      for (let column = 0; column < columnCount; column += 1) {
        const x = -0.39 + column * (0.78 / (columnCount - 1));
        const z = -0.1 + row * (0.2 / (rowCount - 1));
        addBox(group, 0.09, 0.035, 0.08, 0x9ca3af, x, 0.05, z);
      }
    }
    return group;
  }

  function addDesk(parent, color) {
    addBox(parent, 2.1, 0.15, 1.1, color, 0, 1.0, 0);
    [-0.9, 0.9].forEach(function (x) {
      [-0.4, 0.4].forEach(function (z) {
        addBox(parent, 0.12, 0.9, 0.12, 0x495057, x, 0.45, z);
      });
    });
    addBox(parent, 0.62, 0.72, 0.9, 0x6c757d, 0.65, 0.42, 0);
    [0.2, 0.45, 0.7].forEach(function (y) {
      addBox(parent, 0.5, 0.18, 0.05, 0xadb5bd, 0.65, y, 0.48);
      addBox(parent, 0.22, 0.04, 0.06, 0x495057, 0.65, y, 0.52);
    });
  }

  function addWheel(parent, radius, width, x, y, z) {
    const group = new THREE.Group();
    group.position.set(x, y, z);
    parent.add(group);
    addCylinder(group, radius, width, 0x212529, 0, 0, 0, Math.PI / 2);
    addCylinder(group, radius * 0.55, width + 0.02, 0xadb5bd, 0, 0, 0, Math.PI / 2);
    addCylinder(group, radius * 0.4, width + 0.01, 0x6c757d, 0, 0, 0, Math.PI / 2);
    addCylinder(group, radius * 0.22, width + 0.04, 0x495057, 0, 0, 0, Math.PI / 2);
    const spokeCount = ecoQuality ? 3 : 5;
    for (let index = 0; index < spokeCount; index += 1) {
      const spoke = addBox(group, width + 0.04, 0.06, radius * 0.75, 0xadb5bd, 0, 0, 0);
      spoke.rotation.x = index * Math.PI * 2 / spokeCount;
    }
    const boltCount = ecoQuality ? 3 : 6;
    [-1, 1].forEach(function (side) {
      const faceX = side * (width / 2 + 0.03);
      for (let index = 0; index < boltCount; index += 1) {
        const angle = index * Math.PI * 2 / boltCount;
        addCylinder(
          group,
          0.04,
          0.1,
          0x495057,
          faceX,
          Math.cos(angle) * radius * 0.35,
          Math.sin(angle) * radius * 0.35,
          Math.PI / 2
        );
      }
    });
    const treadCount = ecoQuality ? 6 : 12;
    for (let index = 0; index < treadCount; index += 1) {
      const angle = index * Math.PI * 2 / treadCount;
      const tread = addBox(
        group,
        width + 0.06,
        0.08,
        0.14,
        0x111111,
        0,
        Math.cos(angle) * (radius + 0.01),
        Math.sin(angle) * (radius + 0.01)
      );
      tread.rotation.x = angle;
    }
    if (parent === tractorGroup) wheelGroups.push({ group: group, radius: radius });
    return group;
  }

  function addTractorPart(id) {
    const branding = state.branding;
    if (id === 'chassis') {
      addBox(tractorGroup, 0.25, 0.25, 4.2, 0x495057, -0.8, 0.55, 0);
      addBox(tractorGroup, 0.25, 0.25, 4.2, 0x495057, 0.8, 0.55, 0);
      [-1.5, 0, 1.5].forEach(function (z) {
        addBox(tractorGroup, 1.8, 0.2, 0.25, 0x6c757d, 0, 0.55, z);
      });
      addBox(tractorGroup, 1.2, 0.18, 1.4, 0x343a40, 0, 0.72, 0.2);
      [-1.8, 1.8].forEach(function (z) {
        [-0.8, 0.8].forEach(function (x) {
          addBox(tractorGroup, 0.35, 0.15, 0.35, 0x6c757d, x, 0.75, z);
          addBolt(tractorGroup, x, 0.85, z, 0xadb5bd);
        });
      });
      for (let z = -1.5; z <= 1.5; z += 0.6) {
        addCylinder(tractorGroup, 0.05, 0.27, 0x212529, -0.8, 0.55, z, Math.PI / 2);
        addCylinder(tractorGroup, 0.05, 0.27, 0x212529, 0.8, 0.55, z, Math.PI / 2);
      }
      addHose(tractorGroup, [[-0.95, 0.7, -1.5], [-1.05, 0.65, -0.5], [-0.95, 0.7, 0.8], [-0.8, 0.75, 1.5]], 0x212529, 0.04);
    } else if (id === 'engine') {
      addBox(tractorGroup, 1.3, 1.0, 1.3, 0x343a40, 0, 1.25, -1.25);
      addBox(tractorGroup, 1.1, 0.25, 1.1, 0x495057, 0, 1.85, -1.25);
      [-0.45, -0.15, 0.15, 0.45].forEach(function (x) {
        addCylinder(tractorGroup, 0.11, 0.35, 0xadb5bd, x, 2.05, -1.25, 0);
      });
      addCylinder(tractorGroup, 0.12, 0.9, 0x212529, 0.45, 2.1, -1.6, 0);
      const fan = addCylinder(tractorGroup, 0.35, 0.15, 0x6c757d, 0, 1.3, -1.95, 0);
      fan.rotation.x = Math.PI / 2;
      for (let z = -1.75; z <= -0.75; z += 0.2) {
        addBox(tractorGroup, 0.05, 0.75, 0.08, 0x6c757d, -0.68, 1.25, z);
        addBox(tractorGroup, 0.05, 0.75, 0.08, 0x6c757d, 0.68, 1.25, z);
      }
      addGear(tractorGroup, 0.25, 0.12, 0xadb5bd, 0.72, 1.1, -1.25, Math.PI / 2);
      addHose(tractorGroup, [[-0.4, 1.9, -1.25], [-0.75, 1.6, -1.0], [-0.75, 1.1, -0.6], [-0.4, 0.95, -0.4]], 0x212529, 0.045);
      addHose(tractorGroup, [[0.4, 1.9, -1.25], [0.75, 1.55, -1.0], [0.75, 1.1, -0.6], [0.4, 0.95, -0.4]], 0xe76f51, 0.04);
      addCylinder(tractorGroup, 0.12, 0.12, 0xffd166, -0.35, 2.0, -1.0, 0);
      addBox(tractorGroup, 0.5, 0.25, 0.02, 0xffd166, 0, 1.3, -1.92);
    } else if (id === 'wheelsFront') {
      addWheel(tractorGroup, 0.48, 0.32, -1.15, 0.58, -1.25);
      addWheel(tractorGroup, 0.48, 0.32, 1.15, 0.58, -1.25);
    } else if (id === 'wheelsRear') {
      addWheel(tractorGroup, 0.72, 0.42, -1.25, 0.82, 1.25);
      addWheel(tractorGroup, 0.72, 0.42, 1.25, 0.82, 1.25);
    } else if (id === 'seat') {
      addBox(tractorGroup, 0.85, 0.18, 0.85, 0x6d3b2c, 0, 1.35, 0.75);
      addBox(tractorGroup, 0.85, 0.85, 0.18, 0x6d3b2c, 0, 1.75, 1.1);
      addBox(tractorGroup, 0.55, 0.25, 0.18, 0x8d5a43, 0, 2.2, 1.1);
      addBox(tractorGroup, 0.6, 0.15, 0.6, 0x343a40, 0, 1.15, 0.75);
      addBox(tractorGroup, 0.7, 0.03, 0.03, 0xd9a066, 0, 1.46, 0.45);
      addBox(tractorGroup, 0.7, 0.03, 0.03, 0xd9a066, 0, 1.46, 1.05);
      addBox(tractorGroup, 0.03, 0.6, 0.03, 0xd9a066, -0.35, 1.75, 1.0);
      addBox(tractorGroup, 0.03, 0.6, 0.03, 0xd9a066, 0.35, 1.75, 1.0);
      addCylinder(tractorGroup, 0.04, 0.5, 0x495057, 0.55, 1.2, 0.75, Math.PI / 2);
      addSphere(tractorGroup, 0.08, 0x212529, 0.8, 1.2, 0.75);
      addBox(tractorGroup, 0.08, 0.08, 1.0, 0x6c757d, -0.3, 1.05, 0.75);
      addBox(tractorGroup, 0.08, 0.08, 1.0, 0x6c757d, 0.3, 1.05, 0.75);
    } else if (id === 'steering') {
      addCylinder(tractorGroup, 0.06, 0.85, 0x495057, 0, 1.65, 0.05, 0);
      const wheel = new THREE.Mesh(torusGeometry(0.36, 0.06, 12, 32), material(0x212529));
      wheel.position.set(0, 2.05, 0.05);
      wheel.rotation.x = Math.PI / 2;
      wheel.castShadow = true;
      tractorGroup.add(wheel);
      addBox(tractorGroup, 0.65, 0.05, 0.05, 0x6c757d, 0, 2.05, 0.05);
      addBox(tractorGroup, 0.05, 0.05, 0.65, 0x6c757d, 0, 2.05, 0.05);
      addCylinder(tractorGroup, 0.1, 0.12, 0xffd166, 0, 2.05, 0.05, 0);
      addCylinder(tractorGroup, 0.18, 0.25, 0x212529, 0, 1.25, 0.05, 0);
      addSphere(tractorGroup, 0.08, 0xffd166, 0, 2.05, 0.05);
      addCylinder(tractorGroup, 0.035, 0.35, 0x495057, 0.25, 1.75, 0.05, Math.PI / 2);
      addSphere(tractorGroup, 0.06, 0xe76f51, 0.43, 1.75, 0.05);
    } else if (id === 'transmission') {
      addBox(tractorGroup, 0.65, 0.45, 1.6, 0xadb5bd, 0, 0.95, 0.15);
      const shaft = addCylinder(tractorGroup, 0.15, 1.8, 0x6c757d, 0, 0.85, 0.15, 0);
      shaft.rotation.x = Math.PI / 2;
      [-0.45, 0, 0.45].forEach(function (z) {
        addGear(tractorGroup, 0.24, 0.16, 0xffd166, 0.42, 1.0, z + 0.15, Math.PI / 2);
      });
      addBox(tractorGroup, 0.08, 0.35, 1.4, 0x6c757d, -0.36, 0.95, 0.15);
      addBox(tractorGroup, 0.08, 0.35, 1.4, 0x6c757d, 0.36, 0.95, 0.15);
      [-0.5, 0.5].forEach(function (z) {
        addBolt(tractorGroup, -0.36, 1.15, z, 0xadb5bd);
        addBolt(tractorGroup, 0.36, 1.15, z, 0xadb5bd);
      });
      addHose(tractorGroup, [[0.2, 0.8, -0.5], [0.45, 0.65, -0.2], [0.45, 0.65, 0.5], [0.2, 0.8, 0.8]], 0x212529, 0.04);
    } else if (id === 'body') {
      addBox(tractorGroup, 1.45, 0.55, 1.9, branding.bodyColor, 0, 1.15, -0.75);
      addBox(tractorGroup, 2.7, 0.18, 1.2, branding.bodyColor, 0, 1.15, 1.25);
      addBox(tractorGroup, 1.1, 0.35, 0.12, 0x243b53, 0, 1.1, -1.72);
      for (let index = 0; index < 5; index += 1) {
        addBox(tractorGroup, 0.08, 0.28, 0.14, 0xadb5bd, -0.4 + index * 0.2, 1.1, -1.79);
      }
      addSphere(tractorGroup, 0.12, 0xfff3b0, -0.45, 1.25, -1.72);
      addSphere(tractorGroup, 0.12, 0xfff3b0, 0.45, 1.25, -1.72);
      for (let index = 0; index < 4; index += 1) {
        addBox(tractorGroup, 0.18, 0.03, 0.35, 0x243b53, -0.45 + index * 0.3, 1.44, -1.35);
      }
      [-1, 1].forEach(function (side) {
        addCylinder(tractorGroup, 0.035, 0.45, 0x495057, side * 0.85, 1.65, -0.25, Math.PI / 2);
        addBox(tractorGroup, 0.18, 0.25, 0.08, 0x243b53, side * 1.05, 1.65, -0.25);
      });
      addCylinder(tractorGroup, 0.09, 1.0, 0x495057, 0.8, 1.75, 1.4, 0);
      addCylinder(tractorGroup, 0.12, 0.12, 0x212529, 0.8, 2.28, 1.4, 0);
      addBox(tractorGroup, 0.6, 0.25, 0.05, 0xf8f9fa, 0, 0.75, -1.85);
      addBox(tractorGroup, 0.45, 0.08, 0.06, 0x243b53, 0, 0.75, -1.88);
      const logo = new THREE.Mesh(
        new THREE.PlaneGeometry(1.0, 0.5),
        new THREE.MeshBasicMaterial({ map: makeLogoTexture(), transparent: true, side: THREE.DoubleSide })
      );
      logo.position.set(0, 1.44, -0.75);
      logo.rotation.x = -Math.PI / 2;
      tractorGroup.add(logo);
      if (branding.sticker !== 'none') {
        [-1, 1].forEach(function (side) {
          const sticker = new THREE.Mesh(
            new THREE.PlaneGeometry(0.8, 0.4),
            new THREE.MeshBasicMaterial({ map: makeStickerTexture(), transparent: true, side: THREE.DoubleSide })
          );
          sticker.position.set(side * 0.74, 1.2, -0.75);
          sticker.rotation.y = side * Math.PI / 2;
          tractorGroup.add(sticker);
        });
      }
    }
  }

  function addAttachedTool() {
    const mission = Logic.getMission(state.selectedMission);
    if (!mission || state.attachedTool !== mission.toolId) return;
    const tool = Logic.getTool(state.attachedTool);
    if (!tool) return;
    addBox(tractorGroup, 0.14, 0.14, 1.2, 0x495057, 0, 0.55, 2.0);
    if (tool.id === 'plow') {
      addBox(tractorGroup, 2.2, 0.18, 0.25, 0x6c757d, 0, 0.45, 2.55);
      [-0.7, 0, 0.7].forEach(function (x) {
        const blade = addBox(tractorGroup, 0.18, 0.5, 0.7, 0xadb5bd, x, 0.25, 2.75);
        blade.rotation.x = -0.35;
      });
    } else {
      const wagon = tool.id === 'wagon';
      const width = wagon ? 2.4 : 2.0;
      const length = wagon ? 2.8 : 2.2;
      const z = wagon ? 3.3 : 3.0;
      addBox(tractorGroup, width, 0.18, length, 0x8d6e63, 0, 0.65, z);
      addBox(tractorGroup, width, 0.65, 0.12, 0xb08968, 0, 1.0, z - length / 2);
      addBox(tractorGroup, width, 0.65, 0.12, 0xb08968, 0, 1.0, z + length / 2);
      [-1, 1].forEach(function (side) {
        addBox(tractorGroup, 0.12, 0.65, length, 0xb08968, side * width / 2, 1.0, z);
        addWheel(tractorGroup, wagon ? 0.38 : 0.32, 0.18, side * (width / 2 + 0.08), 0.35, z);
      });
    }
  }

  function rebuildTractor() {
    if (!tractorGroup) return;
    wheelGroups = [];
    while (tractorGroup.children.length) tractorGroup.remove(tractorGroup.children[0]);
    state.placed.forEach(addTractorPart);
    addAttachedTool();
  }

  function applyBranding() {
    rebuildTractor();
    if (warehouseGroup && brandSign) {
      warehouseGroup.remove(brandSign);
      brandSign = makeBrandSign();
      brandSign.position.set(0, 3.9, warehouseSize / 2 + 0.2);
      warehouseGroup.add(brandSign);
    }
  }

  function createDeliveryVisual(id) {
    const part = Logic.getPart(id);
    if (!part) return;
    const group = new THREE.Group();
    scene.add(group);
    if (part.size === 'small') {
      addBox(group, 1.2, 0.8, 1.2, 0xb08968, 0, 0.4, 0);
      addBox(group, 1.22, 0.12, 0.25, 0xffd166, 0, 0.82, 0);
      addBox(group, 0.25, 0.12, 1.22, 0xffd166, 0, 0.82, 0);
    } else {
      addBox(group, 1.8, 1.2, 1.8, 0x2a9d8f, 0, 1.0, -1.4);
      addBox(group, 1.9, 1.4, 2.4, 0x8d6e63, 0, 1.1, 1.0);
      addBox(group, 1.5, 0.7, 0.12, 0x243b53, 0, 1.35, -2.32);
      addWheel(group, 0.42, 0.25, -1.0, 0.45, -1.4);
      addWheel(group, 0.42, 0.25, 1.0, 0.45, -1.4);
      addWheel(group, 0.42, 0.25, -1.0, 0.45, 1.4);
      addWheel(group, 0.42, 0.25, 1.0, 0.45, 1.4);
    }
    const label = makeLabel(part.name);
    label.position.set(0, part.size === 'large' ? 2.8 : 1.8, 0);
    group.add(label);
    deliveryVisuals[id] = group;
  }

  function removeDeliveryVisual(id) {
    if (!deliveryVisuals[id]) return;
    scene.remove(deliveryVisuals[id]);
    delete deliveryVisuals[id];
  }

  function updateDeliveryVisuals(now) {
    const half = warehouseSize / 2;
    Object.keys(state.deliveries).forEach(function (id) {
      const part = Logic.getPart(id);
      const delivery = state.deliveries[id];
      if (!part || !delivery) return;
      if (!deliveryVisuals[id]) createDeliveryVisual(id);
      const group = deliveryVisuals[id];
      if (!group) return;
      const progress = Math.max(0, Math.min(1, 1 - (delivery.endsAt - now) / part.deliveryDuration));
      if (part.size === 'small') {
        group.position.set(-4 + progress * 2.5, 0.05, half + 6 - progress * 7);
      } else {
        group.position.set(4 - progress * 4, 0, half + 8 - progress * 10);
      }
    });
    Object.keys(deliveryVisuals).forEach(function (id) {
      if (!state.deliveries[id]) removeDeliveryVisual(id);
    });
  }

  function triggerRobotArms() {
    robotAnimationUntil = Date.now() + 1800;
  }

  function updateRobotArms(now, dt) {
    const active = now < robotAnimationUntil;
    robotArms.forEach(function (arm) {
      const target1 = arm.side * (active ? 0.45 + Math.sin(now * 0.008) * 0.35 : 0.45);
      const target2 = -arm.side * (active ? 0.8 + Math.cos(now * 0.008) * 0.3 : 0.8);
      arm.arm1.rotation.z += (target1 - arm.arm1.rotation.z) * Math.min(1, dt * 6);
      arm.arm2.rotation.z += (target2 - arm.arm2.rotation.z) * Math.min(1, dt * 6);
      arm.claw.position.y = active ? 2.4 + Math.sin(now * 0.01) * 0.25 : 2.4;
    });
  }

  function updateHUD() {
    $('hud-money').textContent = formatMoney(state.money);
    $('hud-warehouse').textContent = 'Entrepôt ' + state.warehouseLevel;
    $('hud-progress').textContent = state.placed.length + '/' + Logic.PARTS.length + ' pièces';
    $('hud-sales').textContent = state.sales + (state.sales > 1 ? ' ventes' : ' vente');
    $('hud-profile').textContent = state.profile.name || 'Invité';
  }

  function showToast(message) {
    const toast = $('toast');
    toast.textContent = message;
    toast.classList.remove('hidden');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toast.classList.add('hidden'); }, 2800);
  }

  function progressHtml() {
    const percent = Math.round(state.placed.length / Logic.PARTS.length * 100);
    return '<div class="progress-track"><div class="progress-fill" style="width:' + percent + '%"></div></div>' +
      '<p><strong>' + state.placed.length + '/' + Logic.PARTS.length + ' pièces posées</strong> · Minimum ' + Logic.MIN_PARTS_TO_SELL + ' pour vendre</p>';
  }

  function deliveryStatus(part) {
    const delivery = state.deliveries[part.id];
    if (!delivery) return '';
    const seconds = Math.max(0, Math.ceil((delivery.endsAt - Date.now()) / 1000));
    const vehicle = part.size === 'large' ? 'camion' : 'colis';
    return 'Livraison par ' + vehicle + ' · <span data-delivery-time="' + part.id + '">' + seconds + ' s</span>';
  }

  function renderPartsPanel() {
    let html = '<p class="panel-intro">Chaque pièce est commandée une par une. Les petits articles arrivent en colis, les gros en camion.</p><div class="card-list">';
    Logic.PARTS.forEach(function (part) {
      const placed = state.placed.includes(part.id);
      const inStock = Boolean(state.inventory[part.id]);
      const delivery = Boolean(state.deliveries[part.id]);
      let status = 'Disponible à la commande';
      if (placed) status = 'Posée sur le tracteur';
      else if (inStock) status = 'En stock, à poser sur la plateforme';
      else if (delivery) status = deliveryStatus(part);
      html += '<article class="game-card"><div class="card-row"><h3>' + part.emoji + ' ' + part.name + '</h3><span class="badge">' + part.cost + ' €</span></div>' +
        '<p>' + status + ' · ' + (part.size === 'large' ? 'livraison camion' : 'livraison colis') + '</p>' +
        '<div class="card-actions"><button class="action-btn" type="button" data-action="order" data-id="' + part.id + '" ' + (placed || inStock || delivery ? 'disabled' : '') + '>Commander une pièce</button></div></article>';
    });
    return html + '</div>';
  }

  function renderAssemblyPanel() {
    const canDrive = driving || (state.placed.length > 0 && isNearTractor());
    let html = '<p class="panel-intro">Pose les pièces livrées une par une sur le tracteur 3D. Les bras robotiques agissent lors de l’automatisation.</p>' + progressHtml();
    html += '<article class="game-card"><h3>🚜 Conduite</h3><p>Approche le tracteur, monte à bord avec Conduire ou F, puis utilise ZQSD ou le joystick pour rouler.</p>' +
      '<div class="card-actions"><button class="action-btn" type="button" data-action="toggle-driving" ' + (canDrive ? '' : 'disabled') + '>' + (driving ? 'Descendre du tracteur' : 'Conduire le tracteur') + '</button></div></article>';
    if (state.automationOwned) {
      html += '<article class="game-card"><div class="card-row"><h3>🤖 Automatisation partielle</h3><span class="badge ' + (state.automationEnabled ? '' : 'warn') + '">' + (state.automationEnabled ? 'Active' : 'Inactive') + '</span></div>' +
        '<p>Elle attend les livraisons puis fait poser les pièces par les bras robotiques, une par une.</p><div class="card-actions"><button class="action-btn secondary" type="button" data-action="toggle-automation">' + (state.automationEnabled ? 'Désactiver' : 'Activer') + '</button></div></article>';
    }
    html += '<div class="card-list" style="margin-top:10px">';
    Logic.PARTS.forEach(function (part) {
      const placed = state.placed.includes(part.id);
      const inStock = Boolean(state.inventory[part.id]);
      const delivery = Boolean(state.deliveries[part.id]);
      let status = 'Non commandée';
      if (placed) status = 'Posée ✅';
      else if (inStock) status = 'En stock';
      else if (delivery) status = deliveryStatus(part);
      html += '<article class="game-card"><div class="card-row"><h3>' + part.emoji + ' ' + part.name + '</h3><span class="badge ' + (placed ? '' : 'warn') + '">' + status + '</span></div>' +
        '<div class="card-actions"><button class="action-btn" type="button" data-action="place" data-id="' + part.id + '" ' + (!inStock || placed ? 'disabled' : '') + '>Poser une pièce</button></div></article>';
    });
    return html + '</div>';
  }

  function isNearMission(id) {
    if (!player) return false;
    const station = stations.find(function (item) { return item.id === 'mission-' + id; });
    return Boolean(station && player.position.distanceTo(station.position) <= station.radius);
  }

  function isInGarage() {
    if (!player) return false;
    const half = warehouseSize / 2;
    return Math.abs(player.position.x) <= half && Math.abs(player.position.z) <= half;
  }

  function renderMissionsPanel() {
    const selected = Logic.getMission(state.selectedMission);
    const inGarage = isInGarage();
    let html = '<p class="panel-intro">1. Choisis une mission dans le garage. 2. Assemble ton tracteur. 3. Sors jusqu’au marqueur, attèle l’outil puis termine la mission.</p>';
    html += '<p><strong>' + Logic.completedMissions(state) + ' mission(s) terminée(s)</strong> · Les missions comptent pour débloquer les nouvelles étapes.</p>';
    if (selected) {
      const tool = Logic.getTool(selected.toolId);
      html += '<article class="game-card"><h3>🎯 Mission active : ' + selected.name + '</h3><p>Outil requis : ' + tool.emoji + ' ' + tool.name + '</p><p>' + (inGarage ? 'Tu es dans le garage. Tu peux choisir une autre mission ou annuler.' : 'Retourne au garage pour changer de mission.') + '</p>' +
        '<div class="card-actions"><button class="action-btn secondary" type="button" data-action="clear-mission" ' + (inGarage ? '' : 'disabled') + '>Annuler la mission</button></div></article>';
    }
    html += '<div class="card-list">';
    Logic.MISSIONS.forEach(function (mission) {
      const tool = Logic.getTool(mission.toolId);
      const isSelected = state.selectedMission === mission.id;
      const attached = state.attachedTool === mission.toolId;
      const enoughParts = state.placed.length >= mission.requiredParts;
      const near = isNearMission(mission.id);
      const count = Number(state.missionCounts && state.missionCounts[mission.id]) || 0;
      let status = inGarage ? 'Tu peux choisir cette mission ici.' : 'Le choix d’une mission se fait uniquement dans le garage.';
      let actions = '<button class="action-btn" type="button" data-action="select-mission" data-id="' + mission.id + '" ' + (inGarage ? '' : 'disabled') + '>Choisir cette mission</button>';
      if (isSelected) {
        if (!enoughParts) status = 'Il faut au moins ' + mission.requiredParts + ' pièces posées.';
        else if (!near) status = 'Rejoins le marqueur de cette mission avec le tracteur.';
        else if (!attached) status = 'Attèle ' + tool.name + ' au marqueur avant de terminer.';
        else status = tool.name + ' attelé : la mission est prête à être terminée.';
        actions = '';
        if (!attached) {
          actions += '<button class="action-btn secondary" type="button" data-action="attach-tool" data-id="' + mission.id + '" ' + (enoughParts && near ? '' : 'disabled') + '>Atteler ' + tool.name + '</button>';
        }
        actions += '<button class="action-btn" type="button" data-action="complete-mission" data-id="' + mission.id + '" ' + (attached && enoughParts && near ? '' : 'disabled') + '>Terminer la mission</button>';
      }
      html += '<article class="game-card"><div class="card-row"><h3>' + mission.emoji + ' ' + mission.name + (isSelected ? ' ✅' : '') + '</h3><span class="badge">+' + mission.reward + ' €</span></div>' +
        '<p>' + mission.description + '</p><p><strong>Outil : ' + tool.emoji + ' ' + tool.name + '</strong> · ' + mission.requiredParts + ' pièces minimum · ' + count + ' réalisation(s)</p><p>' + status + '</p>' +
        '<div class="card-actions">' + actions + '</div></article>';
    });
    return html + '</div>';
  }

  function renderSalesPanel() {
    const placedNames = state.placed.map(function (id) { return Logic.getPart(id).name; }).join(', ') || 'Aucune pièce posée';
    const disabled = Logic.canSell(state) ? '' : 'disabled';
    return '<p class="panel-intro">Vends ton tracteur personnalisé pour gagner de l’argent et débloquer de nouveaux projets.</p>' +
      progressHtml() +
      '<article class="game-card"><h3>🚜 Tracteur en construction</h3><p>' + placedNames + '</p>' +
      '<p><strong>Prix de vente : ' + formatMoney(Logic.sellReward(state)) + '</strong></p>' +
      '<div class="card-actions"><button class="action-btn" type="button" data-action="sell" ' + disabled + '>Vendre le tracteur</button></div></article>';
  }

  function renderManagementPanel() {
    const upgradeCost = Logic.warehouseUpgradeCost(state);
    const requirement = Logic.warehouseUpgradeRequirement(state);
    let html = '<p class="panel-intro">Développe ton atelier et tes filières de production.</p><div class="card-list">';
    html += '<article class="game-card"><div class="card-row"><h3>🏭 Entrepôt niveau ' + state.warehouseLevel + '</h3><span class="badge">Capacité ' + Logic.warehouseCapacity(state) + '</span></div>';
    if (upgradeCost === null) {
      html += '<p>Niveau maximal atteint.</p>';
    } else {
      html += '<p>Prochain agrandissement : ' + formatMoney(upgradeCost) + ' · ' + requirement.label + '</p>' +
        '<div class="card-actions"><button class="action-btn" type="button" data-action="upgrade-warehouse">Agrandir l’entrepôt</button></div>';
    }
    html += '</article>';
    html += '<article class="game-card"><div class="card-row"><h3>🤖 Automatisation partielle</h3><span class="badge">' + (state.automationOwned ? 'Possédée' : Logic.AUTOMATION_COST + ' €') + '</span></div>';
    if (!state.automationOwned) {
      html += '<p>Nécessite un entrepôt niveau 2. Les bras robotiques commandent et posent les pièces une par une.</p>' +
        '<div class="card-actions"><button class="action-btn" type="button" data-action="buy-automation">Acheter l’automatisation</button></div>';
    } else {
      html += '<p>' + (state.automationEnabled ? 'Activée : la production avance toute seule.' : 'Inactive.') + '</p>' +
        '<div class="card-actions"><button class="action-btn secondary" type="button" data-action="toggle-automation">' + (state.automationEnabled ? 'Désactiver' : 'Activer') + '</button></div>';
    }
    html += '</article>';
    Logic.PRODUCT_LINES.forEach(function (line) {
      const unlocked = state.unlockedLines.includes(line.id);
      const production = state.productions[line.id];
      html += '<article class="game-card"><div class="card-row"><h3>' + line.emoji + ' ' + line.name + '</h3><span class="badge ' + (unlocked ? '' : 'warn') + '">' + (unlocked ? 'Débloquée' : 'Verrouillée') + '</span></div>' +
        '<p>' + line.description + '</p>';
      if (!unlocked) {
        html += '<p>Conditions : ' + Logic.lineRequirementLabel(line) + '<br>Coût de déblocage : ' + formatMoney(line.unlockCost) + '</p>' +
          '<div class="card-actions"><button class="action-btn" type="button" data-action="unlock-line" data-id="' + line.id + '" ' + (Logic.lineRequirementMet(state, line) ? '' : 'disabled') + '>Débloquer la filière</button></div>';
      } else {
        html += '<p>Production : ' + formatMoney(line.productionCost) + ' → vente ' + formatMoney(line.productionReward) + ' · ' + Math.round(line.productionDuration / 1000) + ' s</p>';
        if (production) {
          html += '<p><span class="badge warn">En cours · <span data-production-time="' + line.id + '">' + Math.max(0, Math.ceil((production.endsAt - Date.now()) / 1000)) + ' s</span></span></p>';
        } else {
          html += '<div class="card-actions"><button class="action-btn" type="button" data-action="produce-line" data-id="' + line.id + '">Lancer une production</button></div>';
        }
      }
      html += '</article>';
    });
    html += '<article class="game-card"><h3>⚠️ Réinitialiser</h3><p>Efface la sauvegarde locale et recommence depuis le garage.</p><div class="card-actions"><button class="action-btn warning" type="button" data-action="reset">Réinitialiser la partie</button></div></article>';
    return html + '</div>';
  }

  function renderBrandPanel() {
    const branding = state.branding;
    const display = state.display || Logic.createInitialState().display;
    const logo = pendingLogoDataUrl === null ? branding.logoDataUrl : pendingLogoDataUrl;
    const bodyColorGroups = [
      { label: 'Chaudes', colors: [['#ff5a36', 'Rouge chaud'], ['#e76f51', 'Orange chaud'], ['#ffd166', 'Ambre'], ['#ff4f9a', 'Rose chaud']] },
      { label: 'Sombres', colors: [['#171821', 'Noir'], ['#202a44', 'Bleu nuit'], ['#4a1525', 'Bordeaux'], ['#263b2f', 'Vert forêt']] },
      { label: 'Vives', colors: [['#00e5ff', 'Cyan vif'], ['#39ff88', 'Vert néon'], ['#ff2fd0', 'Magenta vif'], ['#ffe600', 'Jaune vif']] },
      { label: 'Classiques', colors: [['#2a9d8f', 'Turquoise'], ['#2563eb', 'Bleu'], ['#7c3aed', 'Violet'], ['#f8f9fa', 'Blanc']] }
    ];
    const toneOptions = [
      ['aces', 'ACES Filmic — recommandé'],
      ['reinhard', 'Reinhard'],
      ['cineon', 'Cineon'],
      ['linear', 'Linéaire'],
      ['none', 'Aucun']
    ];
    const qualityOptions = [
      ['auto', 'Automatique — léger sur mobile'],
      ['economique', 'Économique — plus fluide'],
      ['haute', 'Haute qualité']
    ];
    const skyOptions = [
      ['day', 'Journée bleue'],
      ['sunset', 'Coucher de soleil chaud'],
      ['night', 'Nuit sombre'],
      ['vivid', 'Néon vif'],
      ['hdri', 'Ciel HDRI — fichier local']
    ];
    let html = '<p class="panel-intro">Peins ta carrosserie, crée ta marque et règle l’affichage 3D. Tout est sauvegardé sur cet appareil.</p><div class="card-list">';
    html += '<article class="game-card" id="paint-section"><h3>🚜 Peinture de la carrosserie</h3>' +
      '<p>Choisis une couleur ou une nuance, puis applique-la au tracteur.</p>' +
      '<label class="field">Couleur de carrosserie<input id="body-color" type="color" value="' + branding.bodyColor + '"></label>' +
      bodyColorGroups.map(function (group) {
        return '<p><strong>' + group.label + '</strong></p><div class="paint-swatches" aria-label="Couleurs ' + group.label + '">' +
          group.colors.map(function (color) {
            return '<button class="paint-swatch" type="button" data-action="paint-color" data-color="' + color[0] + '" style="background:' + color[0] + '" title="' + color[1] + '" aria-label="' + color[1] + '"></button>';
          }).join('') + '</div>';
      }).join('') +
      '<p>La peinture apparaît sur la pièce Carrosserie une fois celle-ci posée.</p>' +
      '<div class="card-actions"><button class="action-btn" type="button" data-action="save-branding">Appliquer la peinture</button></div></article>';
    html += '<article class="game-card"><h3>👤 Profil local</h3>' +
      '<label class="field">Pseudo<input id="profile-name" maxlength="30" value="' + state.profile.name + '" placeholder="Ton pseudo"></label>' +
      '<div class="card-actions"><button class="action-btn secondary" type="button" data-action="save-profile">Sauvegarder le profil</button></div></article>';
    html += '<article class="game-card"><h3>🎨 Logo et autocollants</h3>' +
      (logo ? '<img class="logo-preview" src="' + logo + '" alt="Aperçu du logo">' : '') +
      '<label class="field">Nom du logo<input id="logo-text" maxlength="30" value="' + branding.logoText + '"></label>' +
      '<label class="field">Couleur du logo<input id="logo-color" type="color" value="' + branding.logoColor + '"></label>' +
      '<label class="field">Autocollant<select id="sticker">' +
      '<option value="none" ' + (branding.sticker === 'none' ? 'selected' : '') + '>Aucun</option>' +
      '<option value="star" ' + (branding.sticker === 'star' ? 'selected' : '') + '>Étoile</option>' +
      '<option value="stripes" ' + (branding.sticker === 'stripes' ? 'selected' : '') + '>Rayures</option>' +
      '</select></label>' +
      '<input id="logo-file" type="file" accept="image/*" class="hidden">' +
      '<div class="card-actions">' +
      '<button class="action-btn secondary" type="button" data-action="choose-logo">Choisir une photo</button>' +
      '<button class="action-btn secondary" type="button" data-action="remove-logo">Retirer la photo</button>' +
      '<button class="action-btn" type="button" data-action="save-branding">Enregistrer le logo</button>' +
      '</div><p>Le bouton Choisir une photo demande l’accès à ta galerie. L’image reste sur cet appareil.</p></article>';
    html += '<article class="game-card"><h3>💡 Affichage 3D, tone mapping et performance</h3>' +
      '<p>Choisis le tone mapping, la qualité graphique et la luminosité du rendu.</p>' +
      '<label class="field">Mode de tone mapping<select id="tone-mapping">' +
      toneOptions.map(function (option) {
        return '<option value="' + option[0] + '" ' + (display.toneMapping === option[0] ? 'selected' : '') + '>' + option[1] + '</option>';
      }).join('') +
      '</select></label>' +
      '<label class="field">Qualité graphique<select id="quality-mode">' +
      qualityOptions.map(function (option) {
        return '<option value="' + option[0] + '" ' + ((display.quality || 'auto') === option[0] ? 'selected' : '') + '>' + option[1] + '</option>';
      }).join('') +
      '</select></label>' +
      '<label class="field">Ambiance du ciel<select id="sky-mode">' +
      skyOptions.map(function (option) {
        return '<option value="' + option[0] + '" ' + ((display.sky || 'day') === option[0] ? 'selected' : '') + '>' + option[1] + '</option>';
      }).join('') +
      '</select></label>' +
      '<label class="field">Exposition <output id="tone-exposure-value">' + Number(display.toneMappingExposure).toFixed(2).replace('.', ',') + '</output>' +
      '<input id="tone-exposure" type="range" min="0.5" max="2" step="0.05" value="' + display.toneMappingExposure + '"></label>' +
      '<div class="card-actions"><button class="action-btn" type="button" data-action="save-display">Appliquer l’affichage</button></div></article>';
    return html + '</div>';
  }

  function renderHelpPanel() {
    return '<p class="panel-intro">Objectif : bâtir ton empire agricole, du tracteur tondeuse jusqu’aux avions.</p><div class="card-list">' +
      '<article class="game-card"><h3>🎮 Se déplacer et conduire</h3><p>Utilise le joystick tactile ou ZQSD/WASD pour marcher. Approche le tracteur puis utilise Conduire ou F ; ZQSD/le joystick fait rouler le tracteur et F en descend.</p></article>' +
      '<article class="game-card"><h3>🔄 Mode horizontal</h3><p>Utilise le bouton Horizontal sur le côté droit ou la touche L. Si le navigateur ne verrouille pas l’orientation, tourne simplement ton téléphone.</p></article>' +
      '<article class="game-card"><h3>💡 Affichage et performance</h3><p>Ouvre Peinture ou 🎨, puis la section Affichage 3D pour régler le tone mapping, l’exposition, la qualité et l’ambiance du ciel. Sur mobile, le mode Automatique active automatiquement l’option Économique. Le bouton Mode 3 Go / Mode normal dans le HUD permet de basculer directement.</p></article>' +
      '<article class="game-card"><h3>🗺️ Missions et attelage</h3><p>Choisis d’abord un contrat au tableau MISSIONS dans le garage. Assemble le tracteur, sors jusqu’au marqueur, attèle l’outil demandé puis termine la mission. Le choix et l’annulation sont réservés au garage.</p></article>' +
      '<article class="game-card"><h3>🚪 Garage et livraisons</h3><p>Ouvre la porte avec le bouton 🚪 ou la touche G. Les colis et camions arrivent à l’extérieur avant d’entrer.</p></article>' +
      '<article class="game-card"><h3>🎨 Peinture et marque</h3><p>Utilise le bouton Peinture en bas pour choisir la couleur de la carrosserie. Le bouton 🎨 ouvre aussi le profil, le logo, les autocollants et le tone mapping.</p></article>' +
      '<article class="game-card"><h3>🔧 Fabriquer</h3><p>Commande chaque pièce, attends sa livraison, puis pose-la à la main. Les bras robotiques agissent avec l’automatisation.</p></article>' +
      '</div>';
  }

  function renderPanel() {
    if (!activePanel) return;
    const titles = {
      parts: '📦 Commander des pièces',
      assembly: '🔧 Assembler le tracteur',
      sales: '💰 Vendre',
      missions: '🗺️ Missions de la map',
      management: '🏭 Gérer l’entreprise',
      brand: '🎨 Marque & personnalisation',
      help: '❓ Comment jouer'
    };
    $('panel-title').textContent = titles[activePanel] || 'Jeu';
    const renderers = {
      parts: renderPartsPanel,
      assembly: renderAssemblyPanel,
      sales: renderSalesPanel,
      missions: renderMissionsPanel,
      management: renderManagementPanel,
      brand: renderBrandPanel,
      help: renderHelpPanel
    };
    $('panel-content').innerHTML = (renderers[activePanel] || renderHelpPanel)();
  }

  function openPanel(name) {
    if (driving) tractorSpeed = 0;
    activePanel = name;
    $('panel-overlay').classList.remove('hidden');
    renderPanel();
  }

  function closePanel() {
    activePanel = null;
    $('panel-overlay').classList.add('hidden');
  }

  function updateProductionTimes() {
    document.querySelectorAll('[data-production-time]').forEach(function (element) {
      const production = state.productions[element.getAttribute('data-production-time')];
      if (production) element.textContent = Math.max(0, Math.ceil((production.endsAt - Date.now()) / 1000)) + ' s';
    });
  }

  function updateDeliveryTimes() {
    document.querySelectorAll('[data-delivery-time]').forEach(function (element) {
      const id = element.getAttribute('data-delivery-time');
      const delivery = state.deliveries[id];
      if (delivery) element.textContent = Math.max(0, Math.ceil((delivery.endsAt - Date.now()) / 1000)) + ' s';
    });
  }

  function handlePanelAction(event) {
    const button = event.target.closest('button[data-action]');
    if (!button) return;
    const action = button.getAttribute('data-action');
    const id = button.getAttribute('data-id');
    let result;

    if (action === 'toggle-driving') {
      toggleDriving();
      return;
    }
    if (action === 'reset') {
      if (window.confirm('Effacer la sauvegarde et recommencer ?')) {
        localStorage.removeItem(STORAGE_KEY);
        window.location.reload();
      }
      return;
    }
    if (action === 'paint-color') {
      const colorInput = $('body-color');
      if (colorInput) colorInput.value = button.getAttribute('data-color');
      return;
    }
    if (action === 'choose-logo') {
      $('logo-file').click();
      return;
    }
    if (action === 'remove-logo') {
      pendingLogoDataUrl = '';
      renderPanel();
      return;
    }
    if (action === 'save-profile') {
      result = Logic.setProfileName(state, $('profile-name').value);
    } else if (action === 'save-branding') {
      result = Logic.updateBranding(state, {
        logoDataUrl: pendingLogoDataUrl === null ? state.branding.logoDataUrl : pendingLogoDataUrl,
        logoText: $('logo-text').value,
        logoColor: $('logo-color').value,
        bodyColor: $('body-color').value,
        sticker: $('sticker').value
      });
      if (result.ok) {
        pendingLogoDataUrl = null;
        applyBranding();
      }
    } else if (action === 'save-display') {
      result = Logic.updateDisplaySettings(state, {
        toneMapping: $('tone-mapping').value,
        toneMappingExposure: Number($('tone-exposure').value),
        quality: $('quality-mode').value,
        sky: $('sky-mode').value
      });
    } else if (action === 'order') result = Logic.orderPart(state, id, Date.now());
    else if (action === 'place') result = Logic.placePart(state, id);
    else if (action === 'sell') result = Logic.sellTractor(state);
    else if (action === 'select-mission') {
      result = isInGarage() ? Logic.selectMission(state, id) : { ok: false, message: 'Choisis ta mission dans le garage.' };
    } else if (action === 'clear-mission') {
      result = isInGarage() ? Logic.clearMission(state) : { ok: false, message: 'Retourne au garage pour annuler la mission.' };
    } else if (action === 'attach-tool') {
      const mission = Logic.getMission(id);
      result = mission && isNearMission(id) ? Logic.attachTool(state, mission.toolId) : { ok: false, message: 'Rejoins le marqueur de la mission pour atteler l’outil.' };
    } else if (action === 'complete-mission') {
      result = isNearMission(id) ? Logic.completeMission(state, id) : { ok: false, message: 'Rejoins le marqueur de cette mission sur la map.' };
    } else if (action === 'upgrade-warehouse') result = Logic.upgradeWarehouse(state);
    else if (action === 'buy-automation') result = Logic.buyAutomation(state);
    else if (action === 'toggle-automation') result = Logic.toggleAutomation(state);
    else if (action === 'unlock-line') result = Logic.unlockProductLine(state, id);
    else if (action === 'produce-line') result = Logic.startProduction(state, id, Date.now());
    else return;

    if (action === 'order' && result.ok) garageDoorOpen = true;
    if ((action === 'sell' || action === 'complete-mission') && result.ok && driving) toggleDriving();
    if ((action === 'place' || action === 'sell') && result.ok) {
      spawnSparks(new THREE.Vector3(0, 1.5, -6), 0xffd166);
    }
    if (action === 'complete-mission' && result.ok) {
      spawnMissionVehicle(Logic.getMission(id));
      if (player) spawnSparks(player.position.clone().add(new THREE.Vector3(0, 1.5, 0)), 0x22d3ee);
    }
    if (action === 'upgrade-warehouse' && result.ok) buildWarehouse();
    if (action === 'save-display' && result.ok) {
      applyDisplaySettings();
      updateRamButton();
    }
    if (action === 'place' || action === 'sell' || action === 'complete-mission' || action === 'select-mission' || action === 'clear-mission' || action === 'attach-tool' || action === 'buy-automation' || action === 'toggle-automation') rebuildTractor();
    saveState();
    updateHUD();
    renderPanel();
    showToast(result.message);
  }

  function handlePanelInput(event) {
    if (event.target.id !== 'tone-exposure') return;
    const output = $('tone-exposure-value');
    if (output) output.textContent = Number(event.target.value).toFixed(2).replace('.', ',');
  }

  function handlePanelChange(event) {
    if (event.target.id !== 'logo-file') return;
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      showToast('Photo trop lourde. Choisis une image de 10 Mo maximum.');
      return;
    }
    const reader = new FileReader();
    reader.onload = function () {
      const image = new Image();
      image.onload = function () {
        const size = 256;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const context = canvas.getContext('2d');
        context.fillStyle = '#ffffff';
        context.fillRect(0, 0, size, size);
        const scale = Math.max(size / image.width, size / image.height);
        const width = image.width * scale;
        const height = image.height * scale;
        context.drawImage(image, (size - width) / 2, (size - height) / 2, width, height);
        pendingLogoDataUrl = canvas.toDataURL('image/jpeg', 0.85);
        renderPanel();
        showToast('Photo chargée. Enregistre la marque pour l’appliquer.');
      };
      image.src = reader.result;
    };
    reader.readAsDataURL(file);
  }

  function toggleCamera() {
    cameraMode = cameraMode === 'third' ? 'first' : 'third';
    $('camera-indicator').innerHTML = cameraMode === 'first' ? '1<sup>re</sup> personne' : '3<sup>e</sup> personne';
    showToast(cameraMode === 'first' ? 'Vue à la 1re personne' : 'Vue à la 3e personne');
  }

  function toggleDoor() {
    garageDoorOpen = !garageDoorOpen;
    showToast(garageDoorOpen ? 'Porte de garage ouverte' : 'Porte de garage fermée');
  }

  function setupJoystick() {
    const joystick = $('joystick');
    const knob = $('joystick-knob');
    function updateJoystick(event) {
      const rect = joystick.getBoundingClientRect();
      const centerX = rect.left + rect.width / 2;
      const centerY = rect.top + rect.height / 2;
      let dx = event.clientX - centerX;
      let dy = event.clientY - centerY;
      const max = rect.width * 0.32;
      const length = Math.hypot(dx, dy);
      if (length > max) {
        dx = dx / length * max;
        dy = dy / length * max;
      }
      knob.style.transform = 'translate(calc(-50% + ' + dx + 'px), calc(-50% + ' + dy + 'px))';
      joystickVector.x = dx / max;
      joystickVector.y = -dy / max;
    }
    joystick.addEventListener('pointerdown', function (event) {
      joystickPointer = event.pointerId;
      joystick.setPointerCapture(event.pointerId);
      updateJoystick(event);
      event.preventDefault();
    });
    joystick.addEventListener('pointermove', function (event) {
      if (event.pointerId === joystickPointer) updateJoystick(event);
    });
    function endJoystick(event) {
      if (event.pointerId !== joystickPointer) return;
      joystickPointer = null;
      joystickVector.x = 0;
      joystickVector.y = 0;
      knob.style.transform = 'translate(-50%, -50%)';
    }
    joystick.addEventListener('pointerup', endJoystick);
    joystick.addEventListener('pointercancel', endJoystick);
  }

  function setupUI() {
    $('start-btn').addEventListener('click', function () {
      $('start-overlay').classList.add('hidden');
      started = true;
      showToast('Choisis une mission au tableau MISSIONS, assemble ton tracteur, puis sors pour atteler l’outil.');
    });
    $('help-btn').addEventListener('click', function () { openPanel('help'); });
    $('landscape-btn').addEventListener('click', toggleLandscapeMode);
    $('camera-btn').addEventListener('click', toggleCamera);
    $('tractor-btn').addEventListener('click', toggleDriving);
    $('ram-btn').addEventListener('click', toggleRamMode);
    $('door-btn').addEventListener('click', toggleDoor);
    $('brand-btn').addEventListener('click', function () { openPanel('brand'); });
    $('panel-close').addEventListener('click', closePanel);
    $('panel-overlay').addEventListener('click', function (event) {
      if (event.target === $('panel-overlay')) closePanel();
    });
    $('panel-content').addEventListener('click', handlePanelAction);
    $('panel-content').addEventListener('input', handlePanelInput);
    $('panel-content').addEventListener('change', handlePanelChange);
    document.querySelectorAll('#action-bar button[data-panel]').forEach(function (button) {
      button.addEventListener('click', function () { openPanel(button.getAttribute('data-panel')); });
    });
    window.addEventListener('keydown', function (event) {
      if (event.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target.tagName)) return;
      keys[event.code] = true;
      if (event.code === 'KeyC') toggleCamera();
      if (event.code === 'KeyF' && !event.repeat) toggleDriving();
      if (event.code === 'KeyL') toggleLandscapeMode();
      if (event.code === 'KeyG') toggleDoor();
      if (event.code === 'KeyB') openPanel('brand');
      if (event.code === 'Escape') closePanel();
      if (event.code === 'KeyE' && nearestStation && !activePanel) openPanel(nearestStation.panel);
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) event.preventDefault();
    });
    window.addEventListener('keyup', function (event) { keys[event.code] = false; });
    updateLandscapeButton();
    updateDrivingButton();
    updateRamButton();
    setupJoystick();
  }

  function isNearTractor() {
    if (!player || !tractorGroup || driving) return false;
    return player.position.distanceTo(tractorGroup.position) <= 4.5;
  }

  function updateDrivingButton() {
    const button = $('tractor-btn');
    if (!button) return;
    button.querySelector('small').textContent = driving ? 'Descendre' : 'Conduire';
    button.setAttribute('aria-label', driving ? 'Descendre du tracteur' : 'Conduire le tracteur');
  }

  function toggleDriving() {
    if (activePanel) closePanel();
    if (!driving) {
      if (!state.placed.length) {
        showToast('Assemble au moins une pièce avant de conduire.');
        return;
      }
      if (!isNearTractor()) {
        showToast('Rejoins le tracteur sur la plateforme pour monter à bord.');
        return;
      }
      driving = true;
      tractorSpeed = 0;
      tractorYaw = tractorGroup.rotation.y;
      yaw = tractorYaw;
      player.position.set(tractorGroup.position.x, 0, tractorGroup.position.z);
      player.visible = false;
      showToast('Conduite activée : ZQSD ou joystick pour rouler, F pour descendre.');
    } else {
      driving = false;
      tractorSpeed = 0;
      const exitPosition = tractorGroup.position.clone();
      exitPosition.y = 0;
      exitPosition.x += 2;
      if (!canEnterPosition(exitPosition, tractorGroup.position, true)) exitPosition.x = tractorGroup.position.x - 2;
      player.position.copy(exitPosition);
      player.visible = cameraMode !== 'first';
      showToast('Tu es descendu du tracteur.');
    }
    updateDrivingButton();
  }

  function updateDriving(dt) {
    let throttle = 0;
    let steer = 0;
    if (keys.KeyZ || keys.KeyW || keys.ArrowUp) throttle += 1;
    if (keys.KeyS || keys.ArrowDown) throttle -= 1;
    if (keys.KeyQ || keys.KeyA || keys.ArrowLeft) steer -= 1;
    if (keys.KeyD || keys.ArrowRight) steer += 1;
    throttle += joystickVector.y;
    steer += joystickVector.x;
    throttle = Math.max(-1, Math.min(1, throttle));
    steer = Math.max(-1, Math.min(1, steer));
    const targetSpeed = throttle * (throttle < 0 ? 3 : 7);
    tractorSpeed += (targetSpeed - tractorSpeed) * Math.min(1, dt * 4);
    if (Math.abs(throttle) < 0.05) tractorSpeed *= Math.max(0, 1 - dt * 3);
    if (Math.abs(tractorSpeed) < 0.02) tractorSpeed = 0;
    if (Math.abs(tractorSpeed) > 0.1) {
      tractorYaw -= steer * dt * 1.8 * (tractorSpeed < 0 ? -1 : 1);
    }
    tractorGroup.rotation.y = tractorYaw;
    yaw = tractorYaw;
    const nextPosition = tractorGroup.position.clone();
    nextPosition.x += -Math.sin(tractorYaw) * tractorSpeed * dt;
    nextPosition.z += -Math.cos(tractorYaw) * tractorSpeed * dt;
    const limit = MAP_LIMIT - 0.8;
    nextPosition.x = Math.max(-limit, Math.min(limit, nextPosition.x));
    nextPosition.z = Math.max(-limit, Math.min(limit, nextPosition.z));
    const moved = canEnterPosition(nextPosition, tractorGroup.position, true);
    if (moved) {
      tractorGroup.position.copy(nextPosition);
      player.position.set(nextPosition.x, 0, nextPosition.z);
    } else {
      tractorSpeed *= 0.35;
    }
    return moved || Math.abs(tractorSpeed) > 0.05;
  }

  function updateWheelRotation(dt) {
    if (!driving) return;
    wheelGroups.forEach(function (wheel) {
      wheel.group.rotation.x += tractorSpeed * dt / Math.max(0.1, wheel.radius);
    });
  }

  function canEnterPosition(nextPosition, fromPosition, vehicle) {
    const origin = fromPosition || player.position;
    const half = warehouseSize / 2;
    const currentInside = Math.abs(origin.x) <= half && Math.abs(origin.z) <= half;
    const nextInside = Math.abs(nextPosition.x) <= half && Math.abs(nextPosition.z) <= half;
    if (currentInside === nextInside) return true;
    if (!garageDoorOpen) return false;
    const doorLimit = vehicle ? 1.5 : 2.5;
    const throughFrontDoor = Math.abs(origin.x) < doorLimit && Math.abs(nextPosition.x) < doorLimit &&
      ((origin.z <= half && nextPosition.z > half) || (origin.z >= half && nextPosition.z < half));
    return throughFrontDoor;
  }

  function updateMovement(dt) {
    if (driving) return updateDriving(dt);
    let forward = 0;
    let strafe = 0;
    if (keys.KeyZ || keys.KeyW || keys.ArrowUp) forward += 1;
    if (keys.KeyS || keys.ArrowDown) forward -= 1;
    if (keys.KeyD || keys.ArrowRight) strafe += 1;
    if (keys.KeyQ || keys.KeyA || keys.ArrowLeft) strafe -= 1;
    forward += joystickVector.y;
    strafe += joystickVector.x;
    const length = Math.hypot(forward, strafe);
    if (length > 1) {
      forward /= length;
      strafe /= length;
    }
    if (length < 0.05) return false;
    const forwardVector = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
    const rightVector = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    const movement = forwardVector.multiplyScalar(forward).add(rightVector.multiplyScalar(strafe));
    if (movement.lengthSq() < 0.001) return false;
    movement.normalize();
    const nextPosition = player.position.clone().addScaledVector(movement, 4.2 * dt);
    const limit = MAP_LIMIT - 0.8;
    nextPosition.x = Math.max(-limit, Math.min(limit, nextPosition.x));
    nextPosition.z = Math.max(-limit, Math.min(limit, nextPosition.z));
    const moved = canEnterPosition(nextPosition);
    if (moved) player.position.copy(nextPosition);
    player.rotation.y = Math.atan2(-movement.x, -movement.z);
    return moved;
  }

  function updateCamera() {
    if (!player) return;
    const focus = driving && tractorGroup ? tractorGroup.position : player.position;
    if (cameraMode === 'first') {
      player.visible = false;
      camera.position.set(focus.x, focus.y + (driving ? 1.8 : 1.65), focus.z);
      camera.rotation.order = 'YXZ';
      camera.rotation.y = driving ? tractorYaw : yaw;
      camera.rotation.x = pitch;
      camera.rotation.z = 0;
    } else {
      player.visible = !driving;
      const distance = driving ? 8 : 6;
      const height = (driving ? 4.2 : 3.4) + pitch * 2.5;
      camera.position.set(
        focus.x + Math.sin(yaw) * distance,
        focus.y + height,
        focus.z + Math.cos(yaw) * distance
      );
      camera.lookAt(focus.x, focus.y + 1.1, focus.z);
    }
  }

  function updateStationHint() {
    const hint = $('station-hint');
    if (!started || activePanel || !player) {
      hint.classList.add('hidden');
      nearestStation = null;
      return;
    }
    if (driving) {
      hint.textContent = '🚜 Conduite : ZQSD ou joystick pour rouler · F pour descendre';
      hint.classList.remove('hidden');
      nearestStation = null;
      return;
    }
    let closest = null;
    let closestDistance = Infinity;
    stations.forEach(function (station) {
      const distance = player.position.distanceTo(station.position);
      if (distance <= station.radius && distance < closestDistance) {
        closest = station;
        closestDistance = distance;
      }
    });
    nearestStation = closest;
    if (closest) {
      hint.textContent = closest.hint + ' · touche E';
      hint.classList.remove('hidden');
    } else {
      hint.classList.add('hidden');
    }
  }

  function animate() {
    requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), ecoQuality ? 0.1 : 0.05);
    const moving = started && !activePanel ? updateMovement(dt) : false;
    updateWheelRotation(dt);
    updatePlayerAnimation(dt, driving ? false : moving);
    updateClouds(dt);
    updateSparks(dt);
    updateMissionVehicles(dt);
    updateCamera();
    updateStationHint();

    const now = Date.now();
    if (now - lastTickAt > 500) {
      lastTickAt = now;
      const delivered = Logic.tickDeliveries(state, now);
      if (delivered.length) {
        delivered.forEach(function (part) {
          removeDeliveryVisual(part.id);
          showToast((part.size === 'large' ? '🚚' : '📦') + ' Livraison arrivée : ' + part.name);
        });
        saveState();
        updateHUD();
        if (activePanel && activePanel !== 'brand') renderPanel();
      }
      const completed = Logic.tickProductions(state, now);
      if (completed.length) {
        completed.forEach(function (item) { showToast(item.line.emoji + ' ' + item.line.name + ' vendu ! +' + formatMoney(item.reward)); });
        saveState();
        updateHUD();
        if (activePanel && activePanel !== 'brand') renderPanel();
      }
      updateProductionTimes();
      updateDeliveryTimes();
    }

    updateDeliveryVisuals(now);
    if (garageDoor) {
      if (Object.keys(state.deliveries).length) garageDoorOpen = true;
      const target = garageDoorOpen ? 2.5 : 0;
      garageDoor.position.y += (target - garageDoor.position.y) * Math.min(1, dt * 4);
    }
    updateRobotArms(now, dt);

    if (started && state.automationOwned && state.automationEnabled && now - lastAutomationAt > 3000) {
      lastAutomationAt = now;
      const before = state.placed.length;
      const result = Logic.automationStep(state, now);
      if (result.ok) {
        if (state.placed.length > before) {
          triggerRobotArms();
          spawnSparks(new THREE.Vector3(0, 1.5, -6), 0x22d3ee);
        }
        garageDoorOpen = true;
        saveState();
        updateHUD();
        rebuildTractor();
        showToast('🤖 ' + result.message);
        if (activePanel && activePanel !== 'brand') renderPanel();
      }
    }

    const renderInterval = ecoQuality ? (activePanel || !started ? 200 : 40) : 0;
    if (!renderInterval || now - lastRenderAt >= renderInterval) {
      renderer.render(scene, camera);
      lastRenderAt = now;
    }
  }

  function init() {
    setupThree();
    buildWarehouse();
    buildOpenMap();
    buildStations();
    buildPlayer();
    rebuildTractor();
    applyQualitySettings();
    setupUI();
    updateHUD();
    animate();
    if ('serviceWorker' in navigator && window.location.protocol.indexOf('http') === 0) {
      navigator.serviceWorker.register('./sw.js').catch(function () {});
    }
  }

  init();
})();
