import {
  DisturbanceScenario,
  IndustryCase,
  LabMetrics,
  LabParameters,
  StationComputed,
} from "../types/lab";
import {
  computeLabState,
  runDisturbanceSimulation,
  solveProductMixLP,
} from "./manufacturingModel";

export interface ReportTable {
  headers: string[];
  rows: string[][];
}

export interface ReportSection {
  id: string;
  title: string;
  summary: string;
  bullets?: string[];
  table?: ReportTable;
}

export interface GeneratedReport {
  caseId: string;
  caseName: string;
  sector: string;
  generatedAt: string;
  sections: ReportSection[];
}

function triggerDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function csvCell(val: string | number): string {
  const str = String(val);
  if (str.includes(",") || str.includes('"') || str.includes("\n")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportCaseRawCsv(
  industry: IndustryCase,
  customParams?: LabParameters,
  stationOverrides?: Record<string, { machines?: number; operators?: number; cycleScale?: number }>
) {
  const usedParams = customParams ?? industry.defaultParams;
  const { stations, metrics } = computeLabState(industry, usedParams, stationOverrides);

  const lines: string[] = [];
  lines.push(`# 供应链敏捷制造实验室 - 行业案例原始数据,${csvCell(industry.name)},${csvCell(industry.sector)}`);
  lines.push("");

  lines.push("[一、运行参数配置]");
  lines.push("参数名,数值,单位");
  lines.push(`日均市场需求,${usedParams.dailyDemand},件/天`);
  lines.push(`需求波动系数,${usedParams.demandVolatilityPct},%`);
  lines.push(`单班有效工时,${usedParams.shiftHours},小时`);
  lines.push(`生产班次,${usedParams.shifts},班`);
  lines.push(`转移批量,${usedParams.batchSize},件/批`);
  lines.push(`单次换模时间,${usedParams.setupMinutes},分钟`);
  lines.push(`产线综合柔性度,${Math.round(usedParams.flexibility * 100)},%`);
  lines.push(`看板容器装量,${usedParams.kanbanContainer},件/箱`);
  lines.push(`安全波动因子,${Math.round(usedParams.safetyFactor * 100)},%`);
  lines.push(`供应商协同度,${Math.round(usedParams.supplierSyncLevel * 100)},%`);
  lines.push("");

  lines.push("[二、产线工序原始与计算数据]");
  lines.push("工位ID,工位名称,工艺类型,单件基准周期(秒),设备台数,操作人数,不良率(%),自动化水平,有效周期(秒),负荷率(%),是否瓶颈");
  stations.forEach((s) => {
    lines.push(
      [
        s.id,
        s.name,
        s.processType,
        s.baseCycleSec,
        s.machines,
        s.operators,
        s.defectPct,
        s.automationLevel,
        s.effectiveCycleSec.toFixed(2),
        s.utilizationPct.toFixed(1),
        s.isBottleneck ? "是" : "否",
      ]
        .map(csvCell)
        .join(",")
    );
  });
  lines.push("");

  lines.push("[三、产品族配比与毛利数据]");
  lines.push("产品ID,型号编码,产品名称,需求占比(%),工时倍率,单位边际利润(元),换型权重");
  industry.products.forEach((p) => {
    lines.push(
      [p.id, p.code, p.name, p.sharePct, p.cycleMultiplier, p.unitMargin, p.setupWeight]
        .map(csvCell)
        .join(",")
    );
  });
  lines.push("");

  lines.push("[四、上游协同供应商原始数据]");
  lines.push("供应商ID,供应商名称,供应物料,运距(km),补货提前期(h),日配送频次,JIT协同分,准时率(%),单件物料成本(元)");
  industry.suppliers.forEach((sup) => {
    lines.push(
      [
        sup.id,
        sup.name,
        sup.material,
        sup.distanceKm,
        sup.leadTimeHours,
        sup.deliveriesPerDay,
        sup.jitScore,
        sup.onTimePct,
        sup.unitCost,
      ]
        .map(csvCell)
        .join(",")
    );
  });
  lines.push("");

  lines.push("[五、核心指标基线输出]");
  lines.push("指标名称,数值,单位");
  lines.push(`客户节拍 Takt Time,${metrics.taktTimeSec.toFixed(2)},秒/件`);
  lines.push(`瓶颈有效周期,${metrics.bottleneckCycleSec.toFixed(2)},秒/件`);
  lines.push(`日有效产能,${metrics.dailyCapacity.toFixed(0)},件/天`);
  lines.push(`产线平衡率 LOB,${metrics.lineBalancePct.toFixed(1)},%`);
  lines.push(`在制品库存 WIP,${metrics.wipUnits.toFixed(0)},件`);
  lines.push(`平均制造周期 Lead Time,${metrics.leadTimeHours.toFixed(2)},小时`);
  lines.push(`标准看板卡数,${metrics.kanbanCards},张`);
  lines.push(`准时交付率 OTD,${metrics.otdPct.toFixed(1)},%`);
  lines.push(`库存周转率,${metrics.inventoryTurnover.toFixed(1)},次/年`);
  lines.push(`单件综合成本,${metrics.unitCost.toFixed(2)},元/件`);

  triggerDownload(
    `raw_case_${industry.id}.csv`,
    "\uFEFF" + lines.join("\n"),
    "text/csv;charset=utf-8;"
  );
}

export function exportCaseRawJson(
  industry: IndustryCase,
  customParams?: LabParameters,
  stationOverrides?: Record<string, { machines?: number; operators?: number; cycleScale?: number }>
) {
  const usedParams = customParams ?? industry.defaultParams;
  const { stations, metrics } = computeLabState(industry, usedParams, stationOverrides);
  const payload = {
    caseId: industry.id,
    name: industry.name,
    sector: industry.sector,
    summary: industry.summary,
    painPoints: industry.painPoints,
    agilePractices: industry.agilePractices,
    parameters: usedParams,
    stations,
    products: industry.products,
    suppliers: industry.suppliers,
    computedBaseline: metrics,
  };
  triggerDownload(
    `raw_case_${industry.id}.json`,
    JSON.stringify(payload, null, 2),
    "application/json;charset=utf-8;"
  );
}

export function buildGeneratedReport(
  industry: IndustryCase,
  params: LabParameters,
  stations: StationComputed[],
  metrics: LabMetrics,
  stationOverrides?: Record<string, { machines?: number; operators?: number; cycleScale?: number }>
): GeneratedReport {
  const lp = solveProductMixLP(industry, params, stations);
  const scenarios: { key: DisturbanceScenario; name: string }[] = [
    { key: "normal", name: "常规稳态基线" },
    { key: "surge", name: "订单突发激增 (+42%)" },
    { key: "breakdown", name: "瓶颈设备故障 (-38%)" },
    { key: "shortage", name: "核心物料短缺 (58%)" },
  ];

  const simRows = scenarios.map((sc) => {
    const ticks = runDisturbanceSimulation(industry, params, sc.key, stationOverrides);
    const avgPullOtd =
      ticks.reduce((a, t) => a + t.pullOtd, 0) / ticks.length;
    const avgPushOtd =
      ticks.reduce((a, t) => a + t.pushOtd, 0) / ticks.length;
    const maxPullWip = Math.max(...ticks.map((t) => t.pullWip));
    const maxPushWip = Math.max(...ticks.map((t) => t.pushWip));
    return [
      sc.name,
      `${avgPullOtd.toFixed(1)}%`,
      `${avgPushOtd.toFixed(1)}%`,
      `${maxPullWip} 件`,
      `${maxPushWip} 件`,
    ];
  });

  const pullMetrics =
    params.productionMode === "pull"
      ? metrics
      : computeLabState(
          industry,
          { ...params, productionMode: "pull" },
          stationOverrides
        ).metrics;

  const costSavedUnit = Math.max(
    0,
    metrics.pushComparison.unitCost - pullMetrics.unitCost
  );
  const annualSaved = costSavedUnit * params.dailyDemand * 260;

  const sections: ReportSection[] = [
    {
      id: "sec1",
      title: "第一部分：行业工况背景与核心参数配置",
      summary: `${industry.name}（${industry.sector}）实验场景聚焦${industry.summary}`,
      bullets: [
        `日均需求基线 D = ${params.dailyDemand} 件/天，需求波动系数 CV = ±${params.demandVolatilityPct}%`,
        `班次配置为 ${params.shifts} 班制、单班有效工时 ${params.shiftHours} 小时，全天可用工时 ${metrics.totalDailyHours} 小时`,
        `转移批量 Q = ${params.batchSize} 件/批，单次换模时间 T_setup = ${params.setupMinutes} 分钟，综合柔性度 ${Math.round(params.flexibility * 100)}%`,
        `当前组织模式：${params.productionMode === "pull" ? "拉动式生产 (JIT Pull)" : "传统推动式 (Push MRP)"}`,
      ],
    },
    {
      id: "sec2",
      title: "第二部分：敏捷制造代数建模与节拍瓶颈诊断",
      summary: `当前客户节拍 Takt Time 为 ${metrics.taktTimeSec.toFixed(1)} 秒/件，系统关键瓶颈位于「${metrics.bottleneckStationName}」（有效周期 ${metrics.bottleneckCycleSec.toFixed(1)} 秒/件，负荷率 ${metrics.bottleneckUtilPct.toFixed(1)}%），产线平衡率 LOB 为 ${metrics.lineBalancePct.toFixed(1)}%。`,
      table: {
        headers: ["工位名称", "设备/人", "基准周期", "有效周期", "日产能", "负荷率", "约束判定"],
        rows: stations.map((s) => [
          s.name,
          `${s.machines}机/${s.operators}人`,
          `${s.baseCycleSec}s`,
          `${s.effectiveCycleSec.toFixed(1)}s`,
          `${Math.round(s.dailyCapacity)}件`,
          `${s.utilizationPct.toFixed(1)}%`,
          s.isBottleneck ? "核心瓶颈" : "非瓶颈",
        ]),
      },
    },
    {
      id: "sec3",
      title: "第三部分：推拉生产响应性能与利特尔法则验证",
      summary: `依据利特尔法则（LT = WIP / TH），在当前吞吐率 ${metrics.throughputPerHour.toFixed(1)} 件/小时下，敏捷拉动与传统推动模式在制品积压与交期表现呈现显著分化。`,
      table: {
        headers: ["对比指标", "拉动式模式 (Pull)", "推动式基准 (Push)", "改善幅度"],
        rows: [
          [
            "准时交付率 OTD",
            `${pullMetrics.otdPct.toFixed(1)}%`,
            `${metrics.pushComparison.otdPct.toFixed(1)}%`,
            `+${(pullMetrics.otdPct - metrics.pushComparison.otdPct).toFixed(1)} pct`,
          ],
          [
            "平均制造周期 LT",
            `${pullMetrics.leadTimeHours.toFixed(1)} 小时`,
            `${metrics.pushComparison.leadTimeHours.toFixed(1)} 小时`,
            `-${Math.max(0, ((metrics.pushComparison.leadTimeHours - pullMetrics.leadTimeHours) / Math.max(0.1, metrics.pushComparison.leadTimeHours)) * 100).toFixed(1)}%`,
          ],
          [
            "线边在制品 WIP",
            `${Math.round(pullMetrics.wipUnits)} 件`,
            `${Math.round(metrics.pushComparison.wipUnits)} 件`,
            `-${Math.max(0, ((metrics.pushComparison.wipUnits - pullMetrics.wipUnits) / Math.max(1, metrics.pushComparison.wipUnits)) * 100).toFixed(1)}%`,
          ],
          [
            "单件制造成本",
            `¥${pullMetrics.unitCost.toFixed(2)}`,
            `¥${metrics.pushComparison.unitCost.toFixed(2)}`,
            `-¥${costSavedUnit.toFixed(2)}/件`,
          ],
        ],
      },
    },
    {
      id: "sec4",
      title: "第四部分：JIT 看板定额与供应链协同供料评估",
      summary: `在看板容器装量 C = ${params.kanbanContainer} 件/卡、安全波动因子 α = ${Math.round(params.safetyFactor * 100)}% 及供应商协同度 ${Math.round(params.supplierSyncLevel * 100)}% 条件下，测算标准看板卡数 K = ${metrics.kanbanCards} 张，受控在制品上限为 ${metrics.kanbanCards * params.kanbanContainer} 件。`,
      table: {
        headers: ["供应商名称", "核心物料", "运距", "提前期", "日配送频次", "准时率", "JIT分"],
        rows: industry.suppliers.map((sup) => [
          sup.name,
          sup.material,
          `${sup.distanceKm} km`,
          `${sup.leadTimeHours.toFixed(1)} h`,
          `${sup.deliveriesPerDay} 次/日`,
          `${sup.onTimePct.toFixed(1)}%`,
          `${sup.jitScore}`,
        ]),
      },
    },
    {
      id: "sec5",
      title: "第五部分：产品组合运筹规划与瓶颈收益求解",
      summary: `围绕瓶颈工位可用总工时进行线性规划（LP）边际贡献优化，日最优排产总量 ${lp.totalQty} 件，最优日边际利润 ¥${(lp.totalProfit / 10000).toFixed(2)} 万元，瓶颈扩能影子价格为 ¥${lp.shadowPricePerHour}/小时。`,
      table: {
        headers: ["型号编码", "产品系列", "单位毛利", "瓶颈单件耗时", "订货上下限", "最优投产量", "日毛利贡献"],
        rows: lp.results.map((r) => [
          r.code,
          r.name,
          `¥${r.unitMargin}`,
          `${r.secPerUnit.toFixed(1)}s`,
          `${r.minDemand}–${r.maxDemand}`,
          `${r.optQty} 件`,
          `¥${r.profit.toLocaleString()}`,
        ]),
      },
    },
    {
      id: "sec6",
      title: "第六部分：制造成本结构拆解与精益降本潜力",
      summary: `当前单件综合制造成本 ¥${metrics.unitCost.toFixed(2)}，较传统推式模式单件节省 ¥${costSavedUnit.toFixed(2)}，按年工作 260 天估算年化精益降本潜力为 ¥${(annualSaved / 10000).toFixed(1)} 万元。`,
      table: {
        headers: ["成本构成项", "单件金额 (元)", "占比 (%)"],
        rows: [
          ["直接物料采购成本", `¥${metrics.costBreakdown.material.toFixed(2)}`, `${((metrics.costBreakdown.material / metrics.unitCost) * 100).toFixed(1)}%`],
          ["工位加工制造成本", `¥${metrics.costBreakdown.processing.toFixed(2)}`, `${((metrics.costBreakdown.processing / metrics.unitCost) * 100).toFixed(1)}%`],
          ["换模与产线切换成本", `¥${metrics.costBreakdown.setup.toFixed(2)}`, `${((metrics.costBreakdown.setup / metrics.unitCost) * 100).toFixed(1)}%`],
          ["在制品库存资金占用", `¥${metrics.costBreakdown.holding.toFixed(2)}`, `${((metrics.costBreakdown.holding / metrics.unitCost) * 100).toFixed(1)}%`],
          ["不良返修与质量损耗", `¥${metrics.costBreakdown.qualityPenalty.toFixed(2)}`, `${((metrics.costBreakdown.qualityPenalty / metrics.unitCost) * 100).toFixed(1)}%`],
        ],
      },
    },
    {
      id: "sec7",
      title: "第七部分：24天扰动情景韧性推演与工程改善建议",
      summary: "对比四种典型制造扰动情景下敏捷拉动与传统推动的交付稳定性及在制品失控风险，并形成面向现场落地的改善清单。",
      table: {
        headers: ["扰动情景", "拉动均值 OTD", "推动均值 OTD", "拉动峰值 WIP", "推动峰值 WIP"],
        rows: simRows,
      },
      bullets: [
        ...industry.painPoints.map((p) => `核心痛点识别：${p}`),
        ...industry.agilePractices.map((a) => `建议改善路径：${a}`),
      ],
    },
  ];

  return {
    caseId: industry.id,
    caseName: industry.name,
    sector: industry.sector,
    generatedAt: new Date().toLocaleString("zh-CN"),
    sections,
  };
}

export function exportReportMarkdown(report: GeneratedReport) {
  const md: string[] = [];
  md.push(`# 供应链敏捷制造实验分析报告：${report.caseName}`);
  md.push(`- 所属行业：${report.sector}`);
  md.push(`- 报告生成时间：${report.generatedAt}`);
  md.push("");

  report.sections.forEach((sec) => {
    md.push(`## ${sec.title}`);
    md.push(sec.summary);
    md.push("");
    if (sec.bullets && sec.bullets.length > 0) {
      sec.bullets.forEach((b) => md.push(`- ${b}`));
      md.push("");
    }
    if (sec.table) {
      md.push(`| ${sec.table.headers.join(" | ")} |`);
      md.push(`| ${sec.table.headers.map(() => "---").join(" | ")} |`);
      sec.table.rows.forEach((row) => {
        md.push(`| ${row.join(" | ")} |`);
      });
      md.push("");
    }
  });

  triggerDownload(
    `agile_report_${report.caseId}.md`,
    md.join("\n"),
    "text/markdown;charset=utf-8;"
  );
}

export function exportReportHtml(report: GeneratedReport) {
  const esc = (s: string) =>
    s
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");

  const bodySections = report.sections
    .map((sec) => {
      const bulletsHtml =
        sec.bullets && sec.bullets.length > 0
          ? `<ul>${sec.bullets.map((b) => `<li>${esc(b)}</li>`).join("")}</ul>`
          : "";
      const tableHtml = sec.table
        ? `<table><thead><tr>${sec.table.headers
            .map((h) => `<th>${esc(h)}</th>`)
            .join("")}</tr></thead><tbody>${sec.table.rows
            .map(
              (r) =>
                `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`
            )
            .join("")}</tbody></table>`
        : "";
      return `<section><h2>${esc(sec.title)}</h2><p>${esc(
        sec.summary
      )}</p>${bulletsHtml}${tableHtml}</section>`;
    })
    .join("");

  const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<title>供应链敏捷制造实验报告 - ${esc(report.caseName)}</title>
<style>
  body { font-family: "Noto Sans SC", -apple-system, BlinkMacSystemFont, sans-serif; color: #182230; background: #fff; margin: 40px auto; max-width: 920px; padding: 0 24px; line-height: 1.65; }
  h1 { font-size: 22px; margin-bottom: 6px; }
  .meta { color: #667085; font-size: 13px; margin-bottom: 28px; padding-bottom: 14px; border-bottom: 1px solid #E4E7EC; }
  section { margin-bottom: 28px; }
  h2 { font-size: 16px; color: #1D4ED8; margin-bottom: 8px; }
  p { font-size: 13.5px; color: #344054; margin: 6px 0 10px; }
  ul { font-size: 13px; color: #344054; padding-left: 20px; margin: 8px 0 12px; }
  table { width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 12.5px; }
  th, td { border: 1px solid #E4E7EC; padding: 7px 10px; text-align: left; }
  th { background: #F9FAFB; font-weight: 600; color: #475467; }
  @media print { body { margin: 16px auto; } }
</style>
</head>
<body>
  <h1>供应链敏捷制造实验分析报告：${esc(report.caseName)}</h1>
  <div class="meta">行业分类：${esc(report.sector)} · 生成时间：${esc(report.generatedAt)}</div>
  ${bodySections}
</body>
</html>`;

  triggerDownload(
    `agile_report_${report.caseId}.html`,
    html,
    "text/html;charset=utf-8;"
  );
}
