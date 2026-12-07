  // FILE sim/end.js : closes the Sim module and lists the functions the AI and UI may call.
  const strength = (sim, side) => sim.armies.reduce((s, a) => s + (a.alive && a.side === side ? a.dots.length : 0), 0);

  return { C, forestAt, forestCover, create, step, orderMove, halt, entrench, reshape, bendToEnemy, connect, charge, fallBack, detOf, bendAt, roadY, speedOf, naturalWidth, lineGeom, strength, dist, chargeWait, previewDig, shapeTo, heightAt, rangeOf, highGround, route, paceAt, onRoad,
    buyGun, gunMove, gunDeploy, gunPack, gunToggle, gunTarget, gunReach, gunSpread, gunReload,
    buy, cantBuy, COSTS, trenchHold, trenchLen, retreat, setFallback, fortify, cantFortify, workAt, segClosest, disordered, spotted, planeTo, planeHome, airfield, vision, seen, sees, bodyDist, railX, railBonus, stamina,
    planOffensive, planPropose, planForecast, planHold, planGo, planCancel, planDrop, planBlock, trackWear, planWhy, unitPlan, makeStretch, stretchNow, BARRAGES, plansOf, planById, planMax };
})();
