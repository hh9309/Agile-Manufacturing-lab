import {
  DisturbanceScenario,
  IndustryCase,
  LabMetrics,
  LabParameters,
  SimTick,
  StationComputed,
} from "../types/lab";

/**
 * Core algebraic & operational calculation engine for Agile Manufacturing & JIT Supply Chain Lab
 */
export function computeLabState(
  industry: IndustryCase,
  params: LabParameters,
  stationOverrides?: Record<string, { machines?: number; operators?: number; cycleScale?: number }>
): { stations: StationComputed[]; metrics: LabMetrics } {
  const totalDailyHours = params.shiftHours * params.shifts;
  const totalDailySeconds = totalDailyHours * 3600;
  const taktTimeSec = totalDailySeconds / Math.max(1, params.dailyDemand);

  // Flexibility reduces effective changeover penalty via SMED & multi-skilled operators
  const flexSetupRelief = 1 - 0.52 * params.flexibility;
  const setupSecPerUnit =
    ((params.setupMinutes * 60) / Math.max(1, params.batchSize)) *
    flexSetupRelief;

  // Compute each station's effective cycle time & capacity
  const rawStations = industry.stations.map((st) => {
    const ov = stationOverrides?.[st.id];
    const machines = ov?.machines ?? st.machines;
    const operators = ov?.operators ?? st.operators;
    const cycleScale = ov?.cycleScale ?? 1;

    // Cross-training flexibility slightly improves manual station agility; machine count divides cycle
    const operatorSupportFactor =
      1 + 0.14 * (params.flexibility - 0.7) * (1 - st.automationLevel);
    const effectiveOperatorFactor = Math.max(
      0.75,
      Math.min(1.25, (operators / Math.max(1, st.operators)) * operatorSupportFactor)
    );

    const processCyclePerMachine =
      (st.baseCycleSec * cycleScale) /
      Math.max(0.75, effectiveOperatorFactor);

    const parallelCycleSec =
      processCyclePerMachine / Math.max(1, machines);

    // Setup affects changeover-sensitive stations; parallel machines share changeover mitigation
    const stationSetupShare = setupSecPerUnit / Math.max(1, machines * 0.85);
    const defectReworkMultiplier = 1 + (st.defectPct / 100) * 1.15;

    const effectiveCycleSec =
      (parallelCycleSec + stationSetupShare) * defectReworkMultiplier;

    const hourlyCapacity = 3600 / Math.max(1, effectiveCycleSec);
    const dailyCapacity = hourlyCapacity * totalDailyHours;
    const utilizationPct = (effectiveCycleSec / taktTimeSec) * 100;

    return {
      ...st,
      machines,
      operators,
      effectiveCycleSec,
      hourlyCapacity,
      dailyCapacity,
      utilizationPct,
      isBottleneck: false,
      setupShareSec: stationSetupShare,
    };
  });

  // Identify bottleneck station (max effectiveCycleSec)
  let bottleneckIdx = 0;
  rawStations.forEach((s, idx) => {
    if (s.effectiveCycleSec > rawStations[bottleneckIdx].effectiveCycleSec) {
      bottleneckIdx = idx;
    }
  });
  const stations: StationComputed[] = rawStations.map((s, idx) => ({
    ...s,
    isBottleneck: idx === bottleneckIdx,
  }));

  const bottleneck = stations[bottleneckIdx];
  const bottleneckCycleSec = bottleneck.effectiveCycleSec;
  const bottleneckUtilPct = bottleneck.utilizationPct;
  const dailyCapacity = totalDailySeconds / bottleneckCycleSec;
  const capacityGapUnits = dailyCapacity - params.dailyDemand;

  // Line Balance Efficiency (LOB)
  const sumEffective = stations.reduce((acc, s) => acc + s.effectiveCycleSec, 0);
  const lineBalancePct =
    (sumEffective / (stations.length * bottleneckCycleSec)) * 100;

  const throughputPerHour = Math.min(params.dailyDemand, dailyCapacity) / totalDailyHours;

  // Replenishment & material sync latency (hours)
  const avgSupLead =
    industry.suppliers.reduce((acc, sup) => acc + sup.leadTimeHours, 0) /
    industry.suppliers.length;
  const syncFactor = 1 - 0.55 * params.supplierSyncLevel;
  const replenishHours = Math.max(0.6, avgSupLead * syncFactor * 0.45);

  // Kanban calculation: K = ceil((D_hourly * LT_replenish * (1 + alpha)) / C)
  const demandHourly = params.dailyDemand / totalDailyHours;
  const kanbanCards = Math.max(
    2,
    Math.ceil(
      (demandHourly * replenishHours * (1 + params.safetyFactor)) /
        Math.max(1, params.kanbanContainer)
    )
  );

  // Pull vs Push WIP & Lead Time (Little's Law: LT = WIP / TH)
  const pullWip =
    kanbanCards * params.kanbanContainer * 0.72 +
    params.batchSize * stations.length * 0.45;
  const pushMultiplier =
    2.15 +
    (params.batchSize / Math.max(1, params.kanbanContainer)) * 0.55 +
    (params.demandVolatilityPct / 100) * 1.4;
  const pushWip = pullWip * pushMultiplier;

  const pullLeadTime = pullWip / Math.max(0.5, throughputPerHour);
  const pushLeadTime = pushWip / Math.max(0.5, throughputPerHour);

  const isPull = params.productionMode === "pull";
  const wipUnits = isPull ? pullWip : pushWip;
  const leadTimeHours = isPull ? pullLeadTime : pushLeadTime;

  // On-Time Delivery (OTD %) depends on capacity ratio, volatility, supplier sync & mode
  const capRatio = dailyCapacity / Math.max(1, params.dailyDemand);
  const capPenalty = capRatio < 1 ? (1 - capRatio) * 58 : 0;
  const volPenalty =
    (params.demandVolatilityPct / 100) *
    (isPull ? 14 * (1 - params.flexibility * 0.5) : 28);
  const syncBonus = params.supplierSyncLevel * 4.5;

  const pullOtd = Math.max(
    55,
    Math.min(99.6, 95.8 + syncBonus - capPenalty - volPenalty)
  );
  const pushOtd = Math.max(
    48,
    Math.min(96.5, 89.2 + syncBonus * 0.6 - capPenalty * 1.15 - volPenalty * 1.35)
  );
  const otdPct = isPull ? pullOtd : pushOtd;

  // Inventory Turnover (Annual turns = Annual Throughput / Avg WIP & Line Inventory)
  const annualDemand = params.dailyDemand * 260;
  const inventoryTurnover = Math.min(
    90,
    Math.max(4, annualDemand / Math.max(5, wipUnits * (isPull ? 1.1 : 1.75)))
  );

  // Cost Model (CNY/unit)
  const avgMatCost =
    industry.suppliers.reduce((acc, s) => acc + s.unitCost, 0) * 0.32;
  const processingCost =
    (sumEffective / 3600) * 145 * (1 + (1 - params.flexibility) * 0.15);
  const setupCost =
    ((params.setupMinutes / 60) * 320) / Math.max(1, params.batchSize);
  const holdingCost =
    (wipUnits / Math.max(1, params.dailyDemand)) * avgMatCost * 0.018;
  const qualityPenalty =
    stations.reduce((acc, s) => acc + s.defectPct, 0) *
    avgMatCost *
    0.0022 *
    (isPull ? 0.75 : 1.35);

  const unitCost =
    avgMatCost + processingCost + setupCost + holdingCost + qualityPenalty;

  const pushHolding =
    (pushWip / Math.max(1, params.dailyDemand)) * avgMatCost * 0.018;
  const pushQuality = qualityPenalty * (isPull ? 1.35 / 0.75 : 1);
  const pushUnitCost =
    avgMatCost + processingCost * 1.04 + setupCost * 1.12 + pushHolding + pushQuality;

  return {
    stations,
    metrics: {
      totalDailyHours,
      taktTimeSec,
      bottleneckCycleSec,
      bottleneckStationName: bottleneck.name,
      bottleneckUtilPct,
      dailyCapacity,
      capacityGapUnits,
      lineBalancePct,
      throughputPerHour,
      wipUnits,
      leadTimeHours,
      kanbanCards,
      otdPct,
      inventoryTurnover,
      unitCost,
      costBreakdown: {
        material: avgMatCost,
        processing: processingCost,
        setup: setupCost,
        holding: holdingCost,
        qualityPenalty,
      },
      pushComparison: {
        wipUnits: pushWip,
        leadTimeHours: pushLeadTime,
        otdPct: pushOtd,
        unitCost: pushUnitCost,
      },
    },
  };
}

/**
 * Discrete 24-day disturbance simulation comparing Agile Pull vs Traditional Push
 */
export function runDisturbanceSimulation(
  industry: IndustryCase,
  params: LabParameters,
  scenario: DisturbanceScenario,
  stationOverrides?: Record<string, { machines?: number; operators?: number; cycleScale?: number }>
): SimTick[] {
  const { metrics } = computeLabState(industry, params, stationOverrides);
  const baseCap = metrics.dailyCapacity;
  const baseDemand = params.dailyDemand;

  const ticks: SimTick[] = [];
  let backlogPull = 0;
  let backlogPush = 0;
  let pullWip = metrics.wipUnits;
  let pushWip = metrics.pushComparison.wipUnits;

  // Deterministic pseudo-random wave for reproducible interactive teaching
  for (let day = 1; day <= 24; day++) {
    const wave =
      Math.sin(day * 0.75) * 0.55 + Math.cos(day * 1.45) * 0.45;
    let demandFactor = 1 + (params.demandVolatilityPct / 100) * 0.5 * wave;
    let capFactor = 1;
    let supFactor = 0.94 + params.supplierSyncLevel * 0.06;

    if (scenario === "surge" && day >= 6 && day <= 14) {
      demandFactor *= 1.42;
    } else if (scenario === "breakdown" && day >= 7 && day <= 12) {
      capFactor = 0.62;
    } else if (scenario === "shortage" && day >= 8 && day <= 13) {
      supFactor = 0.58;
    }

    const demand = Math.round(baseDemand * demandFactor);

    // Agile pull has higher dynamic reallocation & emergency SMED recovery
    const pullFlexBoost = 1 + params.flexibility * 0.16;
    const pullCapToday =
      baseCap *
      (capFactor < 1 ? Math.min(1, capFactor + params.flexibility * 0.14) : capFactor) *
      (supFactor < 1 ? Math.min(1, supFactor + params.supplierSyncLevel * 0.15) : supFactor) *
      (demand > baseCap ? pullFlexBoost : 1);

    const pushCapToday = baseCap * capFactor * supFactor;

    const totalNeedPull = demand + backlogPull;
    const totalNeedPush = demand + backlogPush;

    const pullOutput = Math.min(totalNeedPull, Math.round(pullCapToday));
    const pushOutput = Math.min(totalNeedPush, Math.round(pushCapToday));

    backlogPull = Math.max(0, totalNeedPull - pullOutput);
    backlogPush = Math.max(0, totalNeedPush - pushOutput);

    // Pull caps WIP strictly via Kanban ceiling; Push keeps releasing raw orders
    const kanbanCap = metrics.kanbanCards * params.kanbanContainer * 1.1;
    pullWip = Math.round(
      Math.min(kanbanCap, Math.max(kanbanCap * 0.45, pullWip + (demand - pullOutput) * 0.25))
    );
    pushWip = Math.round(
      Math.max(metrics.pushComparison.wipUnits * 0.7, pushWip + (baseDemand * 1.05 - pushOutput) * 0.65)
    );

    const pullOtd = Math.max(
      45,
      Math.min(99.5, (pullOutput / Math.max(1, totalNeedPull)) * 100)
    );
    const pushOtd = Math.max(
      38,
      Math.min(97.0, (pushOutput / Math.max(1, totalNeedPush)) * 100)
    );

    ticks.push({
      day,
      demand,
      pullOutput,
      pushOutput,
      pullWip,
      pushWip,
      pullOtd: Number(pullOtd.toFixed(1)),
      pushOtd: Number(pushOtd.toFixed(1)),
      backlogPull,
      backlogPush,
    });
  }

  return ticks;
}

/**
 * Exact 3-product Linear Programming / Marginal Contribution Solver (simulating Python PuLP LP)
 */
export function solveProductMixLP(
  industry: IndustryCase,
  params: LabParameters,
  stations: StationComputed[]
) {
  const totalAvailSec = params.shiftHours * params.shifts * 3600;
  const bottleneck = stations.find((s) => s.isBottleneck) ?? stations[0];
  const baseBotSec = bottleneck.effectiveCycleSec;

  const products = industry.products.map((p) => {
    const secPerUnit = baseBotSec * p.cycleMultiplier;
    const maxDemand = Math.round(params.dailyDemand * (p.sharePct / 100) * 1.45);
    const minDemand = Math.round(params.dailyDemand * (p.sharePct / 100) * 0.35);
    const marginPerSec = p.unitMargin / Math.max(1, secPerUnit);
    return {
      ...p,
      secPerUnit,
      maxDemand,
      minDemand,
      marginPerSec,
    };
  });

  // Sort by highest margin per bottleneck second (exact greedy optimum for single-bottleneck LP with bounds)
  const ranked = [...products].sort((a, b) => b.marginPerSec - a.marginPerSec);

  let remainingSec = totalAvailSec;
  const allocation: Record<string, number> = {};

  // First satisfy minimum contractual commitments
  for (const p of ranked) {
    const qty = Math.min(p.minDemand, Math.floor(remainingSec / p.secPerUnit));
    allocation[p.id] = qty;
    remainingSec -= qty * p.secPerUnit;
  }

  // Then allocate remaining bottleneck capacity by highest margin/sec up to market ceiling
  for (const p of ranked) {
    const room = Math.max(0, p.maxDemand - allocation[p.id]);
    const extra = Math.min(room, Math.floor(remainingSec / p.secPerUnit));
    allocation[p.id] += extra;
    remainingSec -= extra * p.secPerUnit;
  }

  const results = products.map((p) => {
    const optQty = allocation[p.id] ?? 0;
    const usedSec = optQty * p.secPerUnit;
    return {
      ...p,
      optQty,
      usedSec,
      profit: optQty * p.unitMargin,
    };
  });

  const totalProfit = results.reduce((acc, r) => acc + r.profit, 0);
  const totalQty = results.reduce((acc, r) => acc + r.optQty, 0);
  const usedRatePct = ((totalAvailSec - remainingSec) / totalAvailSec) * 100;

  return {
    results,
    totalProfit,
    totalQty,
    usedRatePct,
    bottleneckName: bottleneck.name,
    shadowPricePerHour: Math.round((ranked[0]?.marginPerSec ?? 0) * 3600),
  };
}
