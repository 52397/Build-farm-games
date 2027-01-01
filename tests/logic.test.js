const assert = require('node:assert/strict');
const logic = require('../logic.js');

function stateWithMoney(money) {
  const state = logic.createInitialState();
  state.money = money;
  return state;
}

function placeParts(state, count) {
  logic.PARTS.slice(0, count).forEach(function (part) {
    assert.equal(logic.orderPart(state, part.id).ok, true);
    assert.equal(logic.placePart(state, part.id).ok, true);
  });
}

{
  const state = logic.createInitialState();
  assert.equal(state.money, 1500);
  assert.equal(logic.inventoryCount(state), 0);
  assert.equal(logic.canSell(state), false);
}

{
  const state = logic.createInitialState();
  const result = logic.orderPart(state, 'chassis');
  assert.equal(result.ok, true);
  assert.equal(state.money, 1350);
  assert.equal(state.inventory.chassis, 1);
  assert.equal(logic.orderPart(state, 'chassis').ok, false);
  assert.equal(logic.placePart(state, 'chassis').ok, true);
  assert.deepEqual(state.placed, ['chassis']);
  assert.equal(logic.inventoryCount(state), 0);
}

{
  const state = logic.createInitialState();
  placeParts(state, 5);
  assert.equal(logic.canSell(state), false);
  assert.equal(logic.sellTractor(state).ok, false);
  assert.equal(logic.orderPart(state, 'steering').ok, true);
  assert.equal(logic.placePart(state, 'steering').ok, true);
  assert.equal(logic.canSell(state), true);
  const moneyBeforeSale = state.money;
  const result = logic.sellTractor(state);
  assert.equal(result.ok, true);
  assert.equal(result.reward, 1900);
  assert.equal(state.money, moneyBeforeSale + 1900);
  assert.equal(state.sales, 1);
  assert.deepEqual(state.placed, []);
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
  assert.equal(logic.automationStep(state).ok, true);
  assert.equal(state.inventory.chassis, 1);
  assert.equal(logic.automationStep(state).ok, true);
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

console.log('Tous les tests de logique sont passés.');
