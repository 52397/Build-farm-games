(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.FarmLogic = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  const PARTS = [
    { id: 'chassis', name: 'Châssis', cost: 150, emoji: '🧱', size: 'large', deliveryDuration: 8000 },
    { id: 'engine', name: 'Moteur', cost: 250, emoji: '⚙️', size: 'large', deliveryDuration: 8000 },
    { id: 'wheelsFront', name: 'Roues avant', cost: 80, emoji: '🛞', size: 'large', deliveryDuration: 6000 },
    { id: 'wheelsRear', name: 'Roues arrière', cost: 100, emoji: '🛞', size: 'large', deliveryDuration: 6000 },
    { id: 'seat', name: 'Siège', cost: 70, emoji: '💺', size: 'small', deliveryDuration: 4000 },
    { id: 'steering', name: 'Volant', cost: 50, emoji: '🎡', size: 'small', deliveryDuration: 3000 },
    { id: 'transmission', name: 'Transmission', cost: 180, emoji: '🔩', size: 'small', deliveryDuration: 4000 },
    { id: 'body', name: 'Carrosserie', cost: 120, emoji: '🚜', size: 'large', deliveryDuration: 8000 }
  ];

  const PRODUCT_LINES = [
    {
      id: 'tools',
      name: 'Outils agricoles',
      emoji: '🧰',
      description: 'Fabrique et vends des outils pour la ferme.',
      unlockCost: 2000,
      productionCost: 300,
      productionReward: 650,
      productionDuration: 8000,
      requiresSales: 1
    },
    {
      id: 'road',
      name: 'Tracteur routier',
      emoji: '🚛',
      description: 'Ouvre une nouvelle filière de tracteurs routiers.',
      unlockCost: 5000,
      productionCost: 1200,
      productionReward: 2200,
      productionDuration: 12000,
      requiresSales: 2,
      requiresLine: 'tools'
    },
    {
      id: 'plane',
      name: 'Avion',
      emoji: '✈️',
      description: 'Le rêve final : fabrique des avions quand ton empire est prêt.',
      unlockCost: 15000,
      productionCost: 5000,
      productionReward: 9000,
      productionDuration: 20000,
      requiresSales: 4,
      requiresLine: 'road',
      requiresWarehouse: 3
    }
  ];

  const MISSIONS = [
    {
      id: 'field',
      name: 'Labourer le champ',
      emoji: '🌾',
      description: 'Utilise ton tracteur pour labourer le grand champ à l’ouest.',
      toolId: 'plow',
      requiredParts: 6,
      reward: 2000
    },
    {
      id: 'harvest',
      name: 'Transporter la récolte',
      emoji: '🚜',
      description: 'Porte la récolte jusqu’au point de ramassage à l’est.',
      toolId: 'trailer',
      requiredParts: 7,
      reward: 2800
    },
    {
      id: 'village',
      name: 'Livrer au village',
      emoji: '🏘️',
      description: 'Mène ton tracteur jusqu’à la route du village au sud.',
      toolId: 'wagon',
      requiredParts: 8,
      reward: 3600
    }
  ];

  const TOOLS = [
    { id: 'plow', name: 'Charrue', emoji: '⚒️' },
    { id: 'trailer', name: 'Remorque', emoji: '🚛' },
    { id: 'wagon', name: 'Wagon de livraison', emoji: '📦' }
  ];

  const MIN_PARTS_TO_SELL = 6;
  const AUTOMATION_COST = 2500;
  const STICKERS = ['none', 'star', 'stripes'];
  const TONE_MAPPINGS = ['none', 'linear', 'reinhard', 'cineon', 'aces'];
  const QUALITY_MODES = ['auto', 'economique', 'haute'];
  const SKY_MODES = ['day', 'sunset', 'night', 'vivid', 'hdri'];

  function createInitialState() {
    return {
      money: 1500,
      warehouseLevel: 1,
      inventory: {},
      deliveries: {},
      placed: [],
      sales: 0,
      automationOwned: false,
      automationEnabled: false,
      unlockedLines: [],
      productions: {},
      missionCounts: {},
      selectedMission: null,
      attachedTool: null,
      totalEarned: 0,
      profile: { name: '' },
      branding: {
        logoDataUrl: '',
        logoText: 'FERME 3D',
        logoColor: '#ffd166',
        bodyColor: '#2a9d8f',
        sticker: 'none'
      },
      display: {
        toneMapping: 'aces',
        toneMappingExposure: 1.15,
        quality: 'auto',
        sky: 'day'
      }
    };
  }

  function getPart(id) {
    return PARTS.find(function (part) { return part.id === id; });
  }

  function getLine(id) {
    return PRODUCT_LINES.find(function (line) { return line.id === id; });
  }

  function getMission(id) {
    return MISSIONS.find(function (mission) { return mission.id === id; });
  }

  function getTool(id) {
    return TOOLS.find(function (tool) { return tool.id === id; });
  }

  function selectMission(state, id) {
    const mission = getMission(id);
    if (!mission) return { ok: false, message: 'Mission inconnue.' };
    state.selectedMission = id;
    state.attachedTool = null;
    return { ok: true, message: 'Mission ' + mission.name + ' choisie. Assemble le tracteur puis sors pour atteler l’outil.' };
  }

  function clearMission(state) {
    state.selectedMission = null;
    state.attachedTool = null;
    return { ok: true, message: 'Mission annulée.' };
  }

  function attachTool(state, toolId) {
    const mission = getMission(state.selectedMission);
    if (!mission) return { ok: false, message: 'Choisis d’abord une mission dans le garage.' };
    const tool = getTool(toolId);
    if (!tool || tool.id !== mission.toolId) {
      return { ok: false, message: 'Cet outil ne correspond pas à la mission choisie.' };
    }
    if (state.placed.length < mission.requiredParts) {
      return { ok: false, message: 'Il faut au moins ' + mission.requiredParts + ' pièces posées pour atteler l’outil.' };
    }
    if (state.attachedTool === toolId) return { ok: false, message: 'Cet outil est déjà attelé.' };
    state.attachedTool = toolId;
    return { ok: true, message: tool.name + ' attelé au tracteur. Tu peux terminer la mission sur le marqueur.' };
  }

  function completedMissions(state) {
    return Object.keys(state.missionCounts || {}).reduce(function (total, id) {
      const count = Number(state.missionCounts[id]);
      return total + (getMission(id) && Number.isFinite(count) ? Math.max(0, count) : 0);
    }, 0);
  }

  function inventoryCount(state) {
    return Object.keys(state.inventory).reduce(function (total, id) {
      return total + state.inventory[id];
    }, 0);
  }

  function warehouseCapacity(state) {
    return 8 * Math.pow(2, state.warehouseLevel - 1);
  }

  function warehouseUpgradeCost(state) {
    if (state.warehouseLevel === 1) return 1500;
    if (state.warehouseLevel === 2) return 4000;
    return null;
  }

  function warehouseUpgradeRequirement(state) {
    if (state.warehouseLevel === 1) return { sales: 1, label: '1 tracteur vendu ou mission terminée' };
    if (state.warehouseLevel === 2) return { sales: 3, label: '3 tracteurs vendus ou missions terminées' };
    return null;
  }

  function sellReward(state) {
    return 400 + state.placed.length * 250;
  }

  function canSell(state) {
    return state.placed.length >= MIN_PARTS_TO_SELL;
  }

  function orderPart(state, id, now) {
    const part = getPart(id);
    if (!part) return { ok: false, message: 'Pièce inconnue.' };
    if (state.placed.includes(id)) return { ok: false, message: part.name + ' est déjà posée.' };
    if ((state.inventory[id] || 0) > 0) return { ok: false, message: part.name + ' est déjà en stock.' };
    if (state.deliveries[id]) return { ok: false, message: 'La livraison de ' + part.name + ' est en cours.' };
    if (inventoryCount(state) >= warehouseCapacity(state)) {
      return { ok: false, message: 'Entrepôt plein. Agrandis-le ou pose des pièces.' };
    }
    if (state.money < part.cost) return { ok: false, message: 'Argent insuffisant pour ' + part.name + '.' };
    const timestamp = typeof now === 'number' ? now : Date.now();
    state.money -= part.cost;
    state.deliveries[id] = {
      endsAt: timestamp + part.deliveryDuration,
      size: part.size
    };
    const vehicle = part.size === 'large' ? 'camion' : 'colis';
    return { ok: true, message: part.name + ' commandée une par une. Livraison par ' + vehicle + '.' };
  }

  function receiveDelivery(state, id) {
    const part = getPart(id);
    const delivery = state.deliveries[id];
    if (!part || !delivery) return null;
    state.inventory[id] = 1;
    delete state.deliveries[id];
    return part;
  }

  function tickDeliveries(state, now) {
    const delivered = [];
    Object.keys(state.deliveries).forEach(function (id) {
      const delivery = state.deliveries[id];
      if (delivery && delivery.endsAt <= now) {
        const part = receiveDelivery(state, id);
        if (part) delivered.push(part);
      }
    });
    return delivered;
  }

  function placePart(state, id) {
    const part = getPart(id);
    if (!part) return { ok: false, message: 'Pièce inconnue.' };
    if (!state.inventory[id]) return { ok: false, message: 'Attends la livraison de ' + part.name + '.' };
    if (state.placed.includes(id)) return { ok: false, message: part.name + ' est déjà posée.' };
    state.inventory[id] -= 1;
    if (state.inventory[id] === 0) delete state.inventory[id];
    state.placed.push(id);
    return { ok: true, message: 'Pièce ' + part.name + ' posée une par une.' };
  }

  function sellTractor(state) {
    if (!canSell(state)) {
      return {
        ok: false,
        message: 'Pose au moins ' + MIN_PARTS_TO_SELL + ' pièces sur ' + PARTS.length + ' avant de vendre.'
      };
    }
    const reward = sellReward(state);
    state.money += reward;
    state.totalEarned += reward;
    state.sales += 1;
    state.placed = [];
    state.attachedTool = null;
    return { ok: true, message: 'Tracteur vendu ! +' + reward + ' €', reward: reward };
  }

  function completeMission(state, id) {
    const mission = getMission(id);
    if (!mission) return { ok: false, message: 'Mission inconnue.' };
    if (state.selectedMission !== id) return { ok: false, message: 'Choisis d’abord cette mission dans le garage.' };
    if (state.attachedTool !== mission.toolId) return { ok: false, message: 'Attelle d’abord l’outil requis sur le marqueur.' };
    if (state.placed.length < mission.requiredParts) {
      return { ok: false, message: 'Il faut au moins ' + mission.requiredParts + ' pièces posées pour cette mission.' };
    }
    state.missionCounts = state.missionCounts || {};
    state.missionCounts[id] = (Number(state.missionCounts[id]) || 0) + 1;
    state.money += mission.reward;
    state.totalEarned += mission.reward;
    state.placed = [];
    state.selectedMission = null;
    state.attachedTool = null;
    return {
      ok: true,
      message: 'Mission ' + mission.name + ' terminée ! +' + mission.reward + ' €',
      reward: mission.reward
    };
  }

  function upgradeWarehouse(state) {
    const cost = warehouseUpgradeCost(state);
    if (cost === null) return { ok: false, message: 'Entrepôt déjà au niveau maximal.' };
    const requirement = warehouseUpgradeRequirement(state);
    if (state.sales + completedMissions(state) < requirement.sales) {
      return { ok: false, message: 'Il faut ' + requirement.label + ' pour agrandir.' };
    }
    if (state.money < cost) return { ok: false, message: 'Argent insuffisant pour agrandir.' };
    state.money -= cost;
    state.warehouseLevel += 1;
    return { ok: true, message: 'Entrepôt agrandi au niveau ' + state.warehouseLevel + '.' };
  }

  function buyAutomation(state) {
    if (state.automationOwned) return { ok: false, message: 'Automatisation déjà possédée.' };
    if (state.warehouseLevel < 2) return { ok: false, message: 'Il faut un entrepôt de niveau 2.' };
    if (state.money < AUTOMATION_COST) return { ok: false, message: 'Argent insuffisant pour l’automatisation.' };
    state.money -= AUTOMATION_COST;
    state.automationOwned = true;
    state.automationEnabled = true;
    return { ok: true, message: 'Automatisation partielle achetée et activée.' };
  }

  function toggleAutomation(state) {
    if (!state.automationOwned) return { ok: false, message: 'Achète d’abord l’automatisation.' };
    state.automationEnabled = !state.automationEnabled;
    return {
      ok: true,
      message: 'Automatisation ' + (state.automationEnabled ? 'activée.' : 'désactivée.')
    };
  }

  function lineRequirementMet(state, line) {
    if (state.sales + completedMissions(state) < (line.requiresSales || 0)) return false;
    if (line.requiresLine && !state.unlockedLines.includes(line.requiresLine)) return false;
    if (line.requiresWarehouse && state.warehouseLevel < line.requiresWarehouse) return false;
    return true;
  }

  function lineRequirementLabel(line) {
    const labels = [];
    if (line.requiresSales) labels.push(line.requiresSales + ' vente(s) ou mission(s) terminée(s)');
    if (line.requiresLine) labels.push(getLine(line.requiresLine).name + ' débloquée');
    if (line.requiresWarehouse) labels.push('entrepôt niveau ' + line.requiresWarehouse);
    return labels.join(' + ');
  }

  function unlockProductLine(state, id) {
    const line = getLine(id);
    if (!line) return { ok: false, message: 'Filière inconnue.' };
    if (state.unlockedLines.includes(id)) return { ok: false, message: 'Filière déjà débloquée.' };
    if (!lineRequirementMet(state, line)) {
      return { ok: false, message: 'Conditions : ' + lineRequirementLabel(line) + '.' };
    }
    if (state.money < line.unlockCost) return { ok: false, message: 'Argent insuffisant pour débloquer ' + line.name + '.' };
    state.money -= line.unlockCost;
    state.unlockedLines.push(id);
    return { ok: true, message: 'Filière ' + line.name + ' débloquée.' };
  }

  function startProduction(state, id, now) {
    const line = getLine(id);
    if (!line) return { ok: false, message: 'Filière inconnue.' };
    if (!state.unlockedLines.includes(id)) return { ok: false, message: 'Débloque d’abord cette filière.' };
    if (state.productions[id]) return { ok: false, message: 'Production déjà en cours.' };
    if (state.money < line.productionCost) return { ok: false, message: 'Argent insuffisant pour lancer la production.' };
    state.money -= line.productionCost;
    state.productions[id] = { endsAt: now + line.productionDuration };
    return { ok: true, message: 'Production de ' + line.name + ' lancée.' };
  }

  function tickProductions(state, now) {
    const completed = [];
    Object.keys(state.productions).forEach(function (id) {
      const production = state.productions[id];
      const line = getLine(id);
      if (production && line && production.endsAt <= now) {
        state.money += line.productionReward;
        state.totalEarned += line.productionReward;
        completed.push({ line: line, reward: line.productionReward });
        delete state.productions[id];
      }
    });
    return completed;
  }

  function automationStep(state, now) {
    if (!state.automationOwned || !state.automationEnabled) {
      return { ok: false, message: 'Automatisation inactive.' };
    }
    const next = PARTS.find(function (part) { return !state.placed.includes(part.id); });
    if (!next) return { ok: false, message: 'Tracteur complet.' };
    if (state.deliveries[next.id]) return { ok: false, message: 'Livraison en cours.' };
    if (state.inventory[next.id]) return placePart(state, next.id);
    return orderPart(state, next.id, now);
  }

  function isHexColor(value) {
    return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value);
  }

  function updateBranding(state, branding) {
    const current = state.branding || createInitialState().branding;
    const next = Object.assign({}, current, branding || {});
    if (next.logoDataUrl && (typeof next.logoDataUrl !== 'string' || !next.logoDataUrl.startsWith('data:image/') || next.logoDataUrl.length > 2500000)) {
      return { ok: false, message: 'Image de logo invalide ou trop lourde.' };
    }
    next.logoText = String(next.logoText || '').trim().slice(0, 30) || 'FERME 3D';
    if (!isHexColor(next.logoColor)) return { ok: false, message: 'Couleur du logo invalide.' };
    if (!isHexColor(next.bodyColor)) return { ok: false, message: 'Couleur de carrosserie invalide.' };
    if (!STICKERS.includes(next.sticker)) return { ok: false, message: 'Autocollant inconnu.' };
    state.branding = next;
    return { ok: true, message: 'Marque personnalisée et sauvegardée.' };
  }

  function updateDisplaySettings(state, settings) {
    const current = state.display || createInitialState().display;
    const next = Object.assign({}, current, settings || {});
    if (!TONE_MAPPINGS.includes(next.toneMapping)) {
      return { ok: false, message: 'Mode de tone mapping inconnu.' };
    }
    if (!QUALITY_MODES.includes(next.quality)) {
      return { ok: false, message: 'Mode de qualité inconnu.' };
    }
    if (!SKY_MODES.includes(next.sky)) {
      return { ok: false, message: 'Ambiance de ciel inconnue.' };
    }
    const exposure = Number(next.toneMappingExposure);
    if (!Number.isFinite(exposure) || exposure < 0.5 || exposure > 2) {
      return { ok: false, message: 'L’exposition doit être comprise entre 0,5 et 2.' };
    }
    next.toneMappingExposure = Math.round(exposure * 100) / 100;
    state.display = next;
    return { ok: true, message: 'Réglages d’affichage et de performance sauvegardés.' };
  }

  function setProfileName(state, name) {
    const clean = String(name || '').trim().slice(0, 30);
    state.profile = { name: clean };
    return { ok: true, message: clean ? 'Profil local sauvegardé : ' + clean : 'Profil local effacé.' };
  }

  return {
    PARTS: PARTS,
    PRODUCT_LINES: PRODUCT_LINES,
    MISSIONS: MISSIONS,
    TOOLS: TOOLS,
    STICKERS: STICKERS,
    TONE_MAPPINGS: TONE_MAPPINGS,
    QUALITY_MODES: QUALITY_MODES,
    SKY_MODES: SKY_MODES,
    MIN_PARTS_TO_SELL: MIN_PARTS_TO_SELL,
    AUTOMATION_COST: AUTOMATION_COST,
    createInitialState: createInitialState,
    getPart: getPart,
    getLine: getLine,
    getMission: getMission,
    getTool: getTool,
    selectMission: selectMission,
    clearMission: clearMission,
    attachTool: attachTool,
    completedMissions: completedMissions,
    inventoryCount: inventoryCount,
    warehouseCapacity: warehouseCapacity,
    warehouseUpgradeCost: warehouseUpgradeCost,
    warehouseUpgradeRequirement: warehouseUpgradeRequirement,
    sellReward: sellReward,
    canSell: canSell,
    orderPart: orderPart,
    receiveDelivery: receiveDelivery,
    tickDeliveries: tickDeliveries,
    placePart: placePart,
    sellTractor: sellTractor,
    completeMission: completeMission,
    upgradeWarehouse: upgradeWarehouse,
    buyAutomation: buyAutomation,
    toggleAutomation: toggleAutomation,
    lineRequirementMet: lineRequirementMet,
    lineRequirementLabel: lineRequirementLabel,
    unlockProductLine: unlockProductLine,
    startProduction: startProduction,
    tickProductions: tickProductions,
    automationStep: automationStep,
    updateBranding: updateBranding,
    updateDisplaySettings: updateDisplaySettings,
    setProfileName: setProfileName
  };
});
