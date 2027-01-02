const assert = require('node:assert/strict');
const logic = require('../docs/logic.js');

function stateWithMoney(money) {
  const state = logic.createInitialState();
  state.money = money;
  return state;
}

function orderAndDeliver(state, id, now) {
  const part = logic.getPart(id);
  assert.equal(logic.orderPart(state, id, now).ok, true);
  assert.equal(state.inventory[id], undefined);
  assert.equal(logic.tickDeliveries(state, now + part.deliveryDuration - 1).length, 0);
  assert.equal(logic.tickDeliveries(state, now + part.deliveryDuration).length, 1);
  assert.equal(state.inventory[id], 1);
}

function placeParts(state, count) {
  let now = 0;
  logic.PARTS.slice(0, count).forEach(function (part) {
    orderAndDeliver(state, part.id, now);
    assert.equal(logic.placePart(state, part.id).ok, true);
    now += part.deliveryDuration + 1;
  });
}

{
  const state = logic.createInitialState();
  assert.equal(state.money, 1500);
  assert.equal(logic.inventoryCount(state), 0);
  assert.equal(logic.canSell(state), false);
  assert.deepEqual(state.deliveries, {});
  assert.deepEqual(state.missionCounts, {});
  assert.equal(state.selectedMission, null);
  assert.equal(state.attachedTool, null);
  assert.equal(logic.completedMissions(state), 0);
  assert.equal(state.branding.bodyColor, '#2a9d8f');
  assert.equal(state.display.toneMapping, 'aces');
  assert.equal(state.display.toneMappingExposure, 1.15);
  assert.equal(state.display.quality, 'auto');
  assert.equal(state.display.sky, 'day');
  assert.equal(state.profile.name, '');
}

{
  const state = logic.createInitialState();
  assert.equal(logic.orderPart(state, 'chassis', 0).ok, true);
  assert.equal(state.money, 1350);
  assert.equal(state.deliveries.chassis.size, 'large');
  assert.equal(state.inventory.chassis, undefined);
  assert.equal(logic.orderPart(state, 'chassis', 1).ok, false);
  assert.equal(logic.tickDeliveries(state, 7999).length, 0);
  const delivered = logic.tickDeliveries(state, 8000);
  assert.equal(delivered.length, 1);
  assert.equal(delivered[0].id, 'chassis');
  assert.equal(state.inventory.chassis, 1);
  assert.equal(logic.placePart(state, 'chassis').ok, true);
  assert.deepEqual(state.placed, ['chassis']);
  assert.equal(logic.inventoryCount(state), 0);
}

{
  const state = logic.createInitialState();
  logic.orderPart(state, 'steering', 0);
  assert.equal(state.deliveries.steering.size, 'small');
  assert.equal(logic.tickDeliveries(state, 3000)[0].id, 'steering');
}

{
  const state = logic.createInitialState();
  placeParts(state, 5);
  assert.equal(logic.canSell(state), false);
  assert.equal(logic.sellTractor(state).ok, false);
  orderAndDeliver(state, 'steering', 10000);
  assert.equal(logic.placePart(state, 'steering').ok, true);
  assert.equal(logic.canSell(state), true);
  state.selectedMission = 'field';
  state.attachedTool = 'plow';
  const moneyBeforeSale = state.money;
  const result = logic.sellTractor(state);
  assert.equal(result.ok, true);
  assert.equal(result.reward, 1900);
  assert.equal(state.money, moneyBeforeSale + 1900);
  assert.equal(state.sales, 1);
  assert.deepEqual(state.placed, []);
  assert.equal(state.attachedTool, null);
}

{
  const state = logic.createInitialState();
  placeParts(state, 6);
  logic.sellTractor(state);
  const result = logic.upgradeWarehouse(state);
  assert.equal(result.ok, true);
  assert.equal(state.warehouseLevel, 2);
  assert.equal(logic.warehouseCapacity(state), 16);
}

{
  const state = stateWithMoney(5000);
  state.warehouseLevel = 2;
  assert.equal(logic.buyAutomation(state).ok, true);
  assert.equal(state.automationOwned, true);
  assert.equal(state.automationEnabled, true);
  assert.equal(logic.automationStep(state, 0).ok, true);
  assert.equal(state.deliveries.chassis.size, 'large');
  assert.equal(logic.automationStep(state, 1).ok, false);
  logic.tickDeliveries(state, 8000);
  assert.equal(logic.automationStep(state, 8001).ok, true);
  assert.deepEqual(state.placed, ['chassis']);
}

{
  const state = stateWithMoney(20000);
  state.sales = 4;
  state.warehouseLevel = 3;
  state.unlockedLines = ['tools', 'road'];
  assert.equal(logic.unlockProductLine(state, 'plane').ok, true);
  assert.equal(state.unlockedLines.includes('plane'), true);
  const started = logic.startProduction(state, 'plane', 1000);
  assert.equal(started.ok, true);
  assert.equal(logic.startProduction(state, 'plane', 1000).ok, false);
  const completed = logic.tickProductions(state, 22000);
  assert.equal(completed.length, 1);
  assert.equal(completed[0].reward, 9000);
  assert.equal(state.productions.plane, undefined);
}

{
  const state = logic.createInitialState();
  assert.equal(logic.unlockProductLine(state, 'tools').ok, false);
  state.sales = 1;
  state.money = 3000;
  assert.equal(logic.unlockProductLine(state, 'tools').ok, true);
  assert.equal(logic.startProduction(state, 'tools', 0).ok, true);
  assert.equal(logic.tickProductions(state, 7999).length, 0);
  assert.equal(logic.tickProductions(state, 8000).length, 1);
}

{
  const state = logic.createInitialState();
  state.placed = ['chassis'];
  assert.equal(logic.completeMission(state, 'field').ok, false);
  assert.equal(logic.completeMission(state, 'unknown').ok, false);
  assert.equal(logic.selectMission(state, 'unknown').ok, false);
  assert.equal(logic.selectMission(state, 'field').ok, true);
  assert.equal(state.selectedMission, 'field');
  assert.equal(logic.completeMission(state, 'field').ok, false);
  assert.equal(logic.attachTool(state, 'trailer').ok, false);
  assert.equal(logic.attachTool(state, 'plow').ok, false);
  state.placed = logic.PARTS.slice(0, 6).map(function (part) { return part.id; });
  assert.equal(logic.attachTool(state, 'plow').ok, true);
  assert.equal(state.attachedTool, 'plow');
  const moneyBeforeMission = state.money;
  const result = logic.completeMission(state, 'field');
  assert.equal(result.ok, true);
  assert.equal(result.reward, 2000);
  assert.equal(state.money, moneyBeforeMission + 2000);
  assert.equal(state.totalEarned, 2000);
  assert.deepEqual(state.placed, []);
  assert.equal(state.selectedMission, null);
  assert.equal(state.attachedTool, null);
  assert.equal(state.missionCounts.field, 1);
  assert.equal(logic.completedMissions(state), 1);
  state.placed = logic.PARTS.slice(0, 7).map(function (part) { return part.id; });
  assert.equal(logic.selectMission(state, 'harvest').ok, true);
  assert.equal(logic.attachTool(state, 'trailer').ok, true);
  assert.equal(logic.completeMission(state, 'harvest').ok, true);
  assert.equal(logic.completedMissions(state), 2);
  state.placed = logic.PARTS.map(function (part) { return part.id; });
  assert.equal(logic.selectMission(state, 'village').ok, true);
  assert.equal(logic.attachTool(state, 'wagon').ok, true);
  assert.equal(logic.completeMission(state, 'village').reward, 3600);
  assert.equal(logic.completedMissions(state), 3);
  assert.equal(logic.selectMission(state, 'field').ok, true);
  assert.equal(logic.clearMission(state).ok, true);
  assert.equal(state.selectedMission, null);
  const enterprise = logic.createInitialState();
  enterprise.missionCounts.field = 1;
  enterprise.money = 5000;
  assert.equal(logic.upgradeWarehouse(enterprise).ok, true);
}

{
  const state = logic.createInitialState();
  const result = logic.updateDisplaySettings(state, { toneMapping: 'reinhard', toneMappingExposure: 1.4, quality: 'economique', sky: 'sunset' });
  assert.equal(result.ok, true);
  assert.equal(state.display.toneMapping, 'reinhard');
  assert.equal(state.display.toneMappingExposure, 1.4);
  assert.equal(state.display.quality, 'economique');
  assert.equal(state.display.sky, 'sunset');
  assert.equal(logic.updateDisplaySettings(state, { sky: 'hdri' }).ok, true);
  assert.equal(state.display.sky, 'hdri');
  assert.equal(logic.updateDisplaySettings(state, { sky: 'day' }).ok, true);
  assert.equal(state.display.sky, 'day');
  assert.equal(logic.updateDisplaySettings(state, { sky: 'unknown' }).ok, false);
  assert.equal(logic.updateDisplaySettings(state, { toneMapping: 'unknown' }).ok, false);
  assert.equal(logic.updateDisplaySettings(state, { quality: 'unknown' }).ok, false);
  assert.equal(logic.updateDisplaySettings(state, { toneMappingExposure: 3 }).ok, false);
}

{
  const state = logic.createInitialState();
  const result = logic.updateBranding(state, {
    logoDataUrl: 'data:image/png;base64,abc',
    logoText: 'Ma Ferme',
    logoColor: '#112233',
    bodyColor: '#445566',
    sticker: 'star'
  });
  assert.equal(result.ok, true);
  assert.equal(state.branding.logoText, 'Ma Ferme');
  assert.equal(state.branding.sticker, 'star');
  assert.equal(logic.updateBranding(state, { bodyColor: 'red' }).ok, false);
  assert.equal(logic.setProfileName(state, '  Pilote  ').ok, true);
  assert.equal(state.profile.name, 'Pilote');
}

console.log('Tous les tests de logique sont passés.');
