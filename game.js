(function () {
  'use strict';

  const Logic = window.FarmLogic;
  const STORAGE_KEY = 'ferme3d-save-v1';
  const $ = function (id) { return document.getElementById(id); };

  let state = loadState();
  let scene;
  let camera;
  let renderer;
  let clock;
  let player;
  let tractorGroup;
  let warehouseGroup;
  let warehouseSize = 22;
  let yaw = 0;
  let pitch = 0.12;
  let cameraMode = 'third';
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

  function loadState() {
    const initial = Logic.createInitialState();
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return initial;
      const saved = JSON.parse(raw);
      const loaded = Object.assign(initial, saved);
      loaded.inventory = Object.assign({}, saved.inventory || {});
      loaded.placed = Array.isArray(saved.placed) ? saved.placed.filter(function (id) { return Logic.getPart(id); }) : [];
      loaded.unlockedLines = Array.isArray(saved.unlockedLines) ? saved.unlockedLines.filter(function (id) { return Logic.getLine(id); }) : [];
      loaded.productions = saved.productions || {};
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

  function material(color, options) {
    return new THREE.MeshStandardMaterial(Object.assign({ color: color, roughness: 0.82, metalness: 0.05 }, options || {}));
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
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, 18), material(color));
    mesh.position.set(x, y, z);
    if (rotationZ) mesh.rotation.z = rotationZ;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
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

  function setupThree() {
    const container = $('scene');
    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputEncoding = THREE.sRGBEncoding;
    container.appendChild(renderer.domElement);

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x9bd7f5);
    scene.fog = new THREE.Fog(0x9bd7f5, 28, 65);

    camera = new THREE.PerspectiveCamera(60, container.clientWidth / container.clientHeight, 0.1, 120);
    clock = new THREE.Clock();

    const hemisphere = new THREE.HemisphereLight(0xffffff, 0x49633f, 1.05);
    scene.add(hemisphere);

    const sun = new THREE.DirectionalLight(0xffffff, 1.15);
    sun.position.set(10, 16, 8);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -18;
    sun.shadow.camera.right = 18;
    sun.shadow.camera.top = 18;
    sun.shadow.camera.bottom = -18;
    scene.add(sun);

    addBox(scene, 120, 0.2, 120, 0x6a994e, 0, -0.42, 0);

    window.addEventListener('resize', function () {
      const width = container.clientWidth;
      const height = container.clientHeight;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height);
    });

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

  function buildWarehouse() {
    if (warehouseGroup) scene.remove(warehouseGroup);
    warehouseGroup = new THREE.Group();
    scene.add(warehouseGroup);
    warehouseSize = 18 + state.warehouseLevel * 4;
    const half = warehouseSize / 2;

    addBox(warehouseGroup, warehouseSize, 0.3, warehouseSize, 0x9aa79b, 0, -0.15, 0);
    const grid = new THREE.GridHelper(warehouseSize, warehouseSize / 2, 0x637367, 0x7f8d82);
    grid.position.y = 0.015;
    warehouseGroup.add(grid);

    addBox(warehouseGroup, warehouseSize, 3.2, 0.3, 0xe8e2d0, 0, 1.6, -half);
    addBox(warehouseGroup, warehouseSize, 3.2, 0.3, 0xe8e2d0, 0, 1.6, half);
    addBox(warehouseGroup, 0.3, 3.2, warehouseSize, 0xe8e2d0, -half, 1.6, 0);
    addBox(warehouseGroup, 0.3, 3.2, warehouseSize, 0xe8e2d0, half, 1.6, 0);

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
  }

  function createStation(id, label, x, z, radius, color, hint) {
    const group = new THREE.Group();
    group.position.set(x, 0, z);
    scene.add(group);
    addBox(group, 2.1, 1.0, 1.1, color, 0, 0.5, 0);
    addBox(group, 1.25, 0.8, 0.12, 0x243b53, 0, 1.45, 0);
    addBox(group, 0.15, 0.8, 0.15, 0x495057, 0, 1.0, 0);
    const sprite = makeLabel(label);
    sprite.position.set(0, 2.55, 0);
    group.add(sprite);
    stations.push({
      id: id,
      panel: id,
      position: new THREE.Vector3(x, 0, z),
      radius: radius,
      hint: hint
    });
  }

  function buildStations() {
    createStation('parts', 'PIÈCES', -6, 2, 3, 0x2a9d8f, '📦 Station pièces : commande une pièce à la fois');
    createStation('sales', 'VENTE', 6, 2, 3, 0xe9c46a, '💰 Comptoir de vente : vends ton tracteur');
    createStation('management', 'GÉRER', 6, -4, 3, 0x8e7dbe, '🏭 Bureau : entrepôt, automatisation et filières');

    const platform = new THREE.Mesh(new THREE.CylinderGeometry(3.1, 3.1, 0.25, 32), material(0x6c757d));
    platform.position.set(0, 0.12, -6);
    platform.receiveShadow = true;
    scene.add(platform);
    const assemblyLabel = makeLabel('ASSEMBLAGE');
    assemblyLabel.position.set(0, 3.4, -6);
    scene.add(assemblyLabel);
    stations.push({
      id: 'assembly',
      panel: 'assembly',
      position: new THREE.Vector3(0, 0, -6),
      radius: 4.4,
      hint: '🔧 Plateforme : pose chaque pièce une par une'
    });

    tractorGroup = new THREE.Group();
    tractorGroup.position.set(0, 0.25, -6);
    scene.add(tractorGroup);
  }

  function buildPlayer() {
    player = new THREE.Group();
    player.position.set(0, 0, 5);
    scene.add(player);
    addBox(player, 0.72, 0.95, 0.42, 0x277da1, 0, 1.05, 0);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 18, 14), material(0xf1c27d));
    head.position.set(0, 1.65, 0);
    player.add(head);
    addBox(player, 0.22, 0.65, 0.25, 0x22223b, -0.2, 0.35, 0);
    addBox(player, 0.22, 0.65, 0.25, 0x22223b, 0.2, 0.35, 0);
    addBox(player, 0.18, 0.18, 0.18, 0xf1c27d, 0, 1.65, -0.32);
    player.traverse(function (child) {
      if (child.isMesh) child.castShadow = true;
    });
  }

  function addTractorPart(id) {
    if (id === 'chassis') {
      addBox(tractorGroup, 2.5, 0.3, 4.1, 0x495057, 0, 0.65, 0);
    } else if (id === 'engine') {
      addBox(tractorGroup, 1.25, 1.0, 1.25, 0x343a40, 0, 1.25, -1.25);
      addCylinder(tractorGroup, 0.18, 0.8, 0x212529, 0.35, 1.95, -1.25, 0);
    } else if (id === 'wheelsFront') {
      addCylinder(tractorGroup, 0.48, 0.32, 0x212529, -1.15, 0.58, -1.25, Math.PI / 2);
      addCylinder(tractorGroup, 0.48, 0.32, 0x212529, 1.15, 0.58, -1.25, Math.PI / 2);
      addCylinder(tractorGroup, 0.2, 0.35, 0xadb5bd, -1.15, 0.58, -1.25, Math.PI / 2);
      addCylinder(tractorGroup, 0.2, 0.35, 0xadb5bd, 1.15, 0.58, -1.25, Math.PI / 2);
    } else if (id === 'wheelsRear') {
      addCylinder(tractorGroup, 0.72, 0.42, 0x212529, -1.25, 0.82, 1.25, Math.PI / 2);
      addCylinder(tractorGroup, 0.72, 0.42, 0x212529, 1.25, 0.82, 1.25, Math.PI / 2);
      addCylinder(tractorGroup, 0.3, 0.45, 0xadb5bd, -1.25, 0.82, 1.25, Math.PI / 2);
      addCylinder(tractorGroup, 0.3, 0.45, 0xadb5bd, 1.25, 0.82, 1.25, Math.PI / 2);
    } else if (id === 'seat') {
      addBox(tractorGroup, 0.85, 0.22, 0.85, 0x6d3b2c, 0, 1.35, 0.75);
      addBox(tractorGroup, 0.85, 0.85, 0.2, 0x6d3b2c, 0, 1.75, 1.1);
    } else if (id === 'steering') {
      addCylinder(tractorGroup, 0.06, 0.85, 0x495057, 0, 1.65, 0.05, 0);
      const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.06, 8, 20), material(0x212529));
      wheel.position.set(0, 2.05, 0.05);
      wheel.rotation.x = Math.PI / 2;
      wheel.castShadow = true;
      tractorGroup.add(wheel);
    } else if (id === 'transmission') {
      addBox(tractorGroup, 0.65, 0.45, 1.6, 0xadb5bd, 0, 0.95, 0.15);
      addCylinder(tractorGroup, 0.15, 1.8, 0x6c757d, 0, 0.85, 0.15, Math.PI / 2);
    } else if (id === 'body') {
      addBox(tractorGroup, 1.45, 0.55, 1.9, 0x2a9d8f, 0, 1.15, -0.75);
      addBox(tractorGroup, 2.7, 0.18, 1.2, 0x2a9d8f, 0, 1.15, 1.25);
    }
  }

  function rebuildTractor() {
    if (!tractorGroup) return;
    while (tractorGroup.children.length) tractorGroup.remove(tractorGroup.children[0]);
    state.placed.forEach(addTractorPart);
  }

  function updateHUD() {
    $('hud-money').textContent = formatMoney(state.money);
    $('hud-warehouse').textContent = 'Entrepôt ' + state.warehouseLevel;
    $('hud-progress').textContent = state.placed.length + '/' + Logic.PARTS.length + ' pièces';
    $('hud-sales').textContent = state.sales + (state.sales > 1 ? ' ventes' : ' vente');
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

  function renderPartsPanel() {
    let html = '<p class="panel-intro">Chaque pièce est commandée une par une. Stock : ' + Logic.inventoryCount(state) + '/' + Logic.warehouseCapacity(state) + '.</p><div class="card-list">';
    Logic.PARTS.forEach(function (part) {
      const placed = state.placed.includes(part.id);
      const inStock = Boolean(state.inventory[part.id]);
      const status = placed ? 'Posée sur le tracteur' : inStock ? 'En stock, à poser sur la plateforme' : 'Disponible à la commande';
      html += '<article class="game-card"><div class="card-row"><h3>' + part.emoji + ' ' + part.name + '</h3><span class="badge">' + part.cost + ' €</span></div>' +
        '<p>' + status + '</p><div class="card-actions"><button class="action-btn" type="button" data-action="order" data-id="' + part.id + '" ' + (placed || inStock ? 'disabled' : '') + '>Commander une pièce</button></div></article>';
    });
    return html + '</div>';
  }

  function renderAssemblyPanel() {
    let html = '<p class="panel-intro">Pose les pièces commandées une par une sur le tracteur 3D.</p>' + progressHtml();
    if (state.automationOwned) {
      html += '<article class="game-card"><div class="card-row"><h3>🤖 Automatisation partielle</h3><span class="badge ' + (state.automationEnabled ? '' : 'warn') + '">' + (state.automationEnabled ? 'Active' : 'Inactive') + '</span></div>' +
        '<p>Elle commande et pose les prochaines pièces une par une, toutes les 3 secondes.</p><div class="card-actions"><button class="action-btn secondary" type="button" data-action="toggle-automation">' + (state.automationEnabled ? 'Désactiver' : 'Activer') + '</button></div></article>';
    }
    html += '<div class="card-list" style="margin-top:10px">';
    Logic.PARTS.forEach(function (part) {
      const placed = state.placed.includes(part.id);
      const inStock = Boolean(state.inventory[part.id]);
      let status = 'Non commandée';
      if (placed) status = 'Posée ✅';
      else if (inStock) status = 'En stock';
      html += '<article class="game-card"><div class="card-row"><h3>' + part.emoji + ' ' + part.name + '</h3><span class="badge ' + (placed ? '' : 'warn') + '">' + status + '</span></div>' +
        '<div class="card-actions"><button class="action-btn" type="button" data-action="place" data-id="' + part.id + '" ' + (!inStock || placed ? 'disabled' : '') + '>Poser une pièce</button></div></article>';
    });
    return html + '</div>';
  }

  function renderSalesPanel() {
    const placedNames = state.placed.map(function (id) { return Logic.getPart(id).name; }).join(', ') || 'Aucune pièce posée';
    const disabled = Logic.canSell(state) ? '' : 'disabled';
    return '<p class="panel-intro">Vends ton tracteur pour gagner de l’argent et débloquer de nouveaux projets.</p>' +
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
      html += '<p>Nécessite un entrepôt niveau 2. Commande et pose les pièces automatiquement, une par une.</p>' +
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

  function renderHelpPanel() {
    return '<p class="panel-intro">Objectif : bâtir ton empire agricole, du tracteur tondeuse jusqu’aux avions.</p><div class="card-list">' +
      '<article class="game-card"><h3>🎮 Se déplacer</h3><p>Utilise le joystick tactile ou les touches ZQSD/WASD. Glisse sur l’écran 3D pour regarder autour de toi.</p></article>' +
      '<article class="game-card"><h3>🎥 Changer de vue</h3><p>Utilise le bouton 🎥 ou la touche C pour passer en 1re ou 3e personne. Le jeu s’adapte au portrait et au paysage.</p></article>' +
      '<article class="game-card"><h3>🔧 Fabriquer</h3><p>Ouvre Pièces pour commander une pièce, puis Assembler pour la poser une par une. Pose au moins 6 pièces sur 8 avant de vendre.</p></article>' +
      '<article class="game-card"><h3>🏭 Développer</h3><p>Vends des tracteurs, agrandis ton entrepôt, achète l’automatisation puis débloque les outils agricoles, les tracteurs routiers et les avions.</p></article>' +
      '</div>';
  }

  function renderPanel() {
    if (!activePanel) return;
    const titles = { parts: '📦 Commander des pièces', assembly: '🔧 Assembler le tracteur', sales: '💰 Vendre', management: '🏭 Gérer l’entreprise', help: '❓ Comment jouer' };
    $('panel-title').textContent = titles[activePanel] || 'Jeu';
    const renderers = {
      parts: renderPartsPanel,
      assembly: renderAssemblyPanel,
      sales: renderSalesPanel,
      management: renderManagementPanel,
      help: renderHelpPanel
    };
    $('panel-content').innerHTML = (renderers[activePanel] || renderHelpPanel)();
  }

  function openPanel(name) {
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

  function handlePanelAction(event) {
    const button = event.target.closest('button[data-action]');
    if (!button) return;
    const action = button.getAttribute('data-action');
    const id = button.getAttribute('data-id');
    let result;

    if (action === 'reset') {
      if (window.confirm('Effacer la sauvegarde et recommencer ?')) {
        localStorage.removeItem(STORAGE_KEY);
        window.location.reload();
      }
      return;
    }

    if (action === 'order') result = Logic.orderPart(state, id);
    else if (action === 'place') result = Logic.placePart(state, id);
    else if (action === 'sell') result = Logic.sellTractor(state);
    else if (action === 'upgrade-warehouse') result = Logic.upgradeWarehouse(state);
    else if (action === 'buy-automation') result = Logic.buyAutomation(state);
    else if (action === 'toggle-automation') result = Logic.toggleAutomation(state);
    else if (action === 'unlock-line') result = Logic.unlockProductLine(state, id);
    else if (action === 'produce-line') result = Logic.startProduction(state, id, Date.now());
    else return;

    if (action === 'upgrade-warehouse' && result.ok) buildWarehouse();
    if (action === 'place' || action === 'sell' || action === 'buy-automation' || action === 'toggle-automation') rebuildTractor();
    saveState();
    updateHUD();
    renderPanel();
    showToast(result.message);
  }

  function toggleCamera() {
    cameraMode = cameraMode === 'third' ? 'first' : 'third';
    $('camera-indicator').innerHTML = cameraMode === 'first' ? '1<sup>re</sup> personne' : '3<sup>e</sup> personne';
    showToast(cameraMode === 'first' ? 'Vue à la 1re personne' : 'Vue à la 3e personne');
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
      showToast('Commence par commander une pièce dans 📦 Pièces.');
    });
    $('help-btn').addEventListener('click', function () { openPanel('help'); });
    $('camera-btn').addEventListener('click', toggleCamera);
    $('panel-close').addEventListener('click', closePanel);
    $('panel-overlay').addEventListener('click', function (event) {
      if (event.target === $('panel-overlay')) closePanel();
    });
    $('panel-content').addEventListener('click', handlePanelAction);
    document.querySelectorAll('#action-bar button[data-panel]').forEach(function (button) {
      button.addEventListener('click', function () { openPanel(button.getAttribute('data-panel')); });
    });

    window.addEventListener('keydown', function (event) {
      keys[event.code] = true;
      if (event.code === 'KeyC') toggleCamera();
      if (event.code === 'Escape') closePanel();
      if (event.code === 'KeyE' && nearestStation && !activePanel) openPanel(nearestStation.panel);
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) event.preventDefault();
    });
    window.addEventListener('keyup', function (event) { keys[event.code] = false; });
    setupJoystick();
  }

  function updateMovement(dt) {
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
    if (length < 0.05) return;

    const forwardVector = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
    const rightVector = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    const movement = forwardVector.multiplyScalar(forward).add(rightVector.multiplyScalar(strafe));
    if (movement.lengthSq() < 0.001) return;
    movement.normalize();
    player.position.addScaledVector(movement, 4.2 * dt);
    const limit = warehouseSize / 2 - 0.8;
    player.position.x = Math.max(-limit, Math.min(limit, player.position.x));
    player.position.z = Math.max(-limit, Math.min(limit, player.position.z));
    player.rotation.y = Math.atan2(-movement.x, -movement.z);
  }

  function updateCamera() {
    if (!player) return;
    if (cameraMode === 'first') {
      player.visible = false;
      camera.position.set(player.position.x, player.position.y + 1.65, player.position.z);
      camera.rotation.order = 'YXZ';
      camera.rotation.y = yaw;
      camera.rotation.x = pitch;
      camera.rotation.z = 0;
    } else {
      player.visible = true;
      const distance = 6;
      const height = 3.4 + pitch * 2.5;
      camera.position.set(
        player.position.x + Math.sin(yaw) * distance,
        player.position.y + height,
        player.position.z + Math.cos(yaw) * distance
      );
      camera.lookAt(player.position.x, player.position.y + 1.1, player.position.z);
    }
  }

  function updateStationHint() {
    const hint = $('station-hint');
    if (!started || activePanel || !player) {
      hint.classList.add('hidden');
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
    const dt = Math.min(clock.getDelta(), 0.05);
    if (started && !activePanel) updateMovement(dt);
    updateCamera();
    updateStationHint();

    const now = Date.now();
    if (now - lastTickAt > 500) {
      lastTickAt = now;
      const completed = Logic.tickProductions(state, now);
      if (completed.length) {
        completed.forEach(function (item) { showToast(item.line.emoji + ' ' + item.line.name + ' vendu ! +' + formatMoney(item.reward)); });
        saveState();
        updateHUD();
        if (activePanel) renderPanel();
      }
      updateProductionTimes();
    }

    if (started && state.automationOwned && state.automationEnabled && now - lastAutomationAt > 3000) {
      lastAutomationAt = now;
      const result = Logic.automationStep(state);
      if (result.ok) {
        saveState();
        updateHUD();
        rebuildTractor();
        showToast('🤖 ' + result.message);
        if (activePanel) renderPanel();
      }
    }

    renderer.render(scene, camera);
  }

  function init() {
    setupThree();
    buildWarehouse();
    buildStations();
    buildPlayer();
    rebuildTractor();
    setupUI();
    updateHUD();
    animate();
    if ('serviceWorker' in navigator && window.location.protocol.indexOf('http') === 0) {
      navigator.serviceWorker.register('./sw.js').catch(function () {});
    }
  }

  init();
})();
