  // FILE sim/end.js : closes the Sim module and lists the functions the AI and UI may call.
  const strength = (sim, side) => sim.armies.reduce((total, army) => total + (army.alive && army.side === side ? army.dots.length : 0), 0);

  return { C, forestAt, forestCover, townLayout, ruinsAt, ruinCover, shellBuildings, create, step, orderMove, orderOccupy, halt, entrench, reshape, bendToEnemy, connect, charge, fallBack, detOf, bendAt, roadY, speedOf, naturalWidth, lineGeometry, strength, dist, chargeWait, previewDig, shapeTo, trenchEndSnap, heightAt, rangeOf, highGround, route, paceAt, onRoad,
    buyGun, gunMove, gunDeploy, gunPack, gunToggle, gunTarget, gunReach, gunSpread, gunReload,
    buy, cantBuy, COSTS, trenchHold, trenchLength, retreat, setFallback, fortify, cantFortify, trenchStage, nextStageIn, gunsInTrench, workAt, closestOnLine, disordered, spotted, planeTo, planeHome, airfield, vision, seen, sees, bodyDist, railX, hasRail, railBonus, holdRadius, townPoints, holderOf, peakSpots, trainCars, trainById, trainDist, stamina,
    engineerJob, cancelJob, orderJoin, cantJoin, releaseEngineers, engineerCompanies, hasSappers, cantJob, queueJob, cantQueue, pendingRoadEnds, cutRoads, snapRoadEnd, planJob, jobName, jobSite, capOf, supplyAt, supplyPath, roadPointNear, breakNear, depotWhy, layLane,
    planOffensive, planPropose, planForecast, planHold, planGo, planCancel, planDrop, planBlock, trackWear, planWhy, unitPlan, makeStretch, stretchNow, BARRAGES, plansOf, planById, planMax, battleStats, pointsEarned, gunStorm, cantStorm, storming, gunRange,
    waterAt, waterBlocked, waterBetween, inStream, bridgeNear, bridgeName, bridgeOpen, bridgeAssault, canChargeAt, crossings, pontoonSpan, bridgeById,
    command, unitById, seatOf, seatSide, firstSeat, commands, sideSeats, pointsFor, ORDER_TYPES: Object.keys(ORDERS),
    viewFor, applyView, VIEW_FORMAT,
    NATIONS, NATION_ORDER, DEFAULT_NATIONS, FRONTS, FRONT_ORDER, DEFAULT_FRONT, MONTHS, DEFAULT_MONTH, seasonOf, frontFrom, monthFrom, sideOnFront, nationsOnFront, frontNations, battleFrom,
    canFight, foesOf, frontOf, nationsFrom, marshAt, snowAt, makeSnow, landOf, onRock, gunGround, supplyReachAt, passMouth,
    metricsTracker, trackMetrics, matchMode, matchSummary, endReason, sideName, HEAT_LAYERS, HEAT_WEIGHTS, encodeHeat, decodeHeat, newHeat };
})();
