import React, { useMemo, useState } from "react";
import { IndustryCase, LabMetrics, LabParameters } from "../../types/lab";
import { computeLabState } from "../../utils/manufacturingModel";
import { InteractiveLineChart, MetricStrip, SegmentedSlicer } from "../LabUI";

interface Props {
  industry: IndustryCase;
  params: LabParameters;
  metrics: LabMetrics;
  stationOverrides?: Record<string, { machines?: number; operators?: number }>;
}

export function Module08Performance({
  industry,
  params,
  metrics,
  stationOverrides,
}: Props) {
  const [viewSlice, setViewSlice] = useState<"cost" | "compare" | "sensitivity">("cost");

  const costItems = useMemo(() => {
    const b = metrics.costBreakdown;
    const total = Math.max(0.01, metrics.unitCost);
    return [
      { name: "直接物料采购成本", value: b.material, pct: (b.material / total) * 100, color: "#1D4ED8" },
      { name: "工位加工制造成本", value: b.processing, pct: (b.processing / total) * 100, color: "#0F766E" },
      { name: "换模与产线切换成本", value: b.setup, pct: (b.setup / total) * 100, color: "#D97706" },
      { name: "在制品库存资金占用", value: b.holding, pct: (b.holding / total) * 100, color: "#4338CA" },
      { name: "不良返修与质量损耗", value: b.qualityPenalty, pct: (b.qualityPenalty / total) * 100, color: "#DC2626" },
    ];
  }, [metrics]);

  const sensitivitySweep = useMemo(() => {
    const flexLevels = [40, 50, 60, 70, 80, 90, 96];
    const labels = flexLevels.map((f) => `${f}%`);
    const unitCosts: number[] = [];
    const otds: number[] = [];
    flexLevels.forEach((f) => {
      const res = computeLabState(
        industry,
        { ...params, flexibility: f / 100 },
        stationOverrides
      );
      unitCosts.push(Number(res.metrics.unitCost.toFixed(2)));
      otds.push(Number(res.metrics.otdPct.toFixed(1)));
    });
    return { labels, unitCosts, otds };
  }, [industry, params, stationOverrides]);

  const costSavedPerUnit = Math.max(
    0,
    metrics.pushComparison.unitCost - metrics.unitCost
  );
  const annualCostSaved = costSavedPerUnit * params.dailyDemand * 260;

  return (
    <div className="space-y-6">
      <MetricStrip
        items={[
          {
            label: "准时交付率 (OTD)",
            value: metrics.otdPct.toFixed(1),
            unit: "%",
            note: `行业标杆 ${industry.benchmarkOtd}%`,
            tone: metrics.otdPct >= industry.benchmarkOtd - 1 ? "good" : "warn",
          },
          {
            label: "库存年周转率",
            value: metrics.inventoryTurnover.toFixed(1),
            unit: "次/年",
            note: `行业标杆 ${industry.benchmarkTurnover} 次/年`,
            tone: metrics.inventoryTurnover >= industry.benchmarkTurnover * 0.85 ? "good" : "warn",
          },
          {
            label: "单件综合制造成本",
            value: `¥${metrics.unitCost.toFixed(1)}`,
            note: `较推式节省 ¥${costSavedPerUnit.toFixed(2)}/件`,
          },
          {
            label: "年化精益降本潜力",
            value: `¥${(annualCostSaved / 10000).toFixed(1)}万`,
            note: "按年工作 260 天估算",
            tone: "good",
          },
        ]}
      />

      <div className="bg-white border border-[#E4E7EC] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-[15px] font-semibold text-[#182230]">
            绩效与成本多维切片视图
          </h3>
          <p className="text-xs text-[#667085] mt-0.5">
            切换成本构成拆解、推拉模式对标及柔性度敏感性分析曲线
          </p>
        </div>
        <SegmentedSlicer
          value={viewSlice}
          onChange={setViewSlice}
          options={[
            { value: "cost", label: "成本构成拆解" },
            { value: "compare", label: "推拉绩效对标" },
            { value: "sensitivity", label: "柔性敏感性曲线" },
          ]}
        />
      </div>

      {viewSlice === "cost" ? (
        <div className="bg-white border border-[#E4E7EC] rounded-xl p-6 space-y-6">
          <div>
            <h4 className="text-[15px] font-semibold text-[#182230]">
              单件综合制造成本构成横条图（总计 ¥{metrics.unitCost.toFixed(2)}）
            </h4>
            <p className="text-xs text-[#667085] mt-0.5">
              直观展示物料、加工、换模、库存持有及质量损失五大成本要素占比
            </p>
          </div>

          {/* Stacked Bar */}
          <div className="h-8 w-full rounded-lg overflow-hidden flex border border-[#E4E7EC]">
            {costItems.map((c) => (
              <div
                key={c.name}
                style={{ width: `${Math.max(1.5, c.pct)}%`, backgroundColor: c.color }}
                title={`${c.name}: ¥${c.value.toFixed(2)} (${c.pct.toFixed(1)}%)`}
                className="h-full transition-all duration-200"
              />
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-5 gap-4 pt-2">
            {costItems.map((c) => (
              <div
                key={c.name}
                className="p-4 rounded-lg bg-[#FAFBFD] border border-[#EAECF0]"
              >
                <div className="flex items-center gap-2 text-xs text-[#475467]">
                  <span
                    className="w-2.5 h-2.5 rounded-xs shrink-0"
                    style={{ backgroundColor: c.color }}
                  />
                  <span className="truncate">{c.name}</span>
                </div>
                <div className="mt-2 font-mono-num text-base font-semibold text-[#182230]">
                  ¥{c.value.toFixed(2)}
                </div>
                <div className="text-[11px] font-mono-num text-[#667085] mt-0.5">
                  占比 {c.pct.toFixed(1)}%
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {viewSlice === "compare" ? (
        <div className="bg-white border border-[#E4E7EC] rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-[#EAECF0]">
            <h4 className="text-[15px] font-semibold text-[#182230]">
              敏捷拉动模式 vs 传统推动模式核心 KPI 对比矩阵
            </h4>
          </div>
          <table className="w-full text-xs">
            <thead className="bg-[#F9FAFB] text-[#475467] border-b border-[#EAECF0]">
              <tr>
                <th className="text-left font-medium px-6 py-3">评价维度</th>
                <th className="text-right font-medium px-6 py-3">当前实验模式</th>
                <th className="text-right font-medium px-6 py-3">传统推动基准</th>
                <th className="text-right font-medium px-6 py-3">改善幅度</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F2F4F7]">
              <tr>
                <td className="px-6 py-3.5 font-medium text-[#182230]">准时交付率 (OTD)</td>
                <td className="px-6 py-3.5 text-right font-mono-num text-[#0F766E] font-semibold">
                  {metrics.otdPct.toFixed(1)}%
                </td>
                <td className="px-6 py-3.5 text-right font-mono-num text-[#475467]">
                  {metrics.pushComparison.otdPct.toFixed(1)}%
                </td>
                <td className="px-6 py-3.5 text-right font-mono-num text-[#1D4ED8]">
                  {metrics.otdPct >= metrics.pushComparison.otdPct ? "+" : ""}
                  {(metrics.otdPct - metrics.pushComparison.otdPct).toFixed(1)} pct
                </td>
              </tr>
              <tr>
                <td className="px-6 py-3.5 font-medium text-[#182230]">制造提前期 (Lead Time)</td>
                <td className="px-6 py-3.5 text-right font-mono-num text-[#0F766E] font-semibold">
                  {metrics.leadTimeHours.toFixed(1)} 小时
                </td>
                <td className="px-6 py-3.5 text-right font-mono-num text-[#475467]">
                  {metrics.pushComparison.leadTimeHours.toFixed(1)} 小时
                </td>
                <td className="px-6 py-3.5 text-right font-mono-num text-[#1D4ED8]">
                  -
                  {Math.max(
                    0,
                    ((metrics.pushComparison.leadTimeHours - metrics.leadTimeHours) /
                      Math.max(0.1, metrics.pushComparison.leadTimeHours)) *
                      100
                  ).toFixed(1)}
                  %
                </td>
              </tr>
              <tr>
                <td className="px-6 py-3.5 font-medium text-[#182230]">线边在制品 (WIP)</td>
                <td className="px-6 py-3.5 text-right font-mono-num text-[#0F766E] font-semibold">
                  {Math.round(metrics.wipUnits)} 件
                </td>
                <td className="px-6 py-3.5 text-right font-mono-num text-[#475467]">
                  {Math.round(metrics.pushComparison.wipUnits)} 件
                </td>
                <td className="px-6 py-3.5 text-right font-mono-num text-[#1D4ED8]">
                  -
                  {Math.max(
                    0,
                    ((metrics.pushComparison.wipUnits - metrics.wipUnits) /
                      Math.max(1, metrics.pushComparison.wipUnits)) *
                      100
                  ).toFixed(1)}
                  %
                </td>
              </tr>
              <tr>
                <td className="px-6 py-3.5 font-medium text-[#182230]">单件综合制造成本</td>
                <td className="px-6 py-3.5 text-right font-mono-num text-[#0F766E] font-semibold">
                  ¥{metrics.unitCost.toFixed(2)}
                </td>
                <td className="px-6 py-3.5 text-right font-mono-num text-[#475467]">
                  ¥{metrics.pushComparison.unitCost.toFixed(2)}
                </td>
                <td className="px-6 py-3.5 text-right font-mono-num text-[#1D4ED8]">
                  -¥{costSavedPerUnit.toFixed(2)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      ) : null}

      {viewSlice === "sensitivity" ? (
        <div className="bg-white border border-[#E4E7EC] rounded-xl p-6">
          <h4 className="text-[15px] font-semibold text-[#182230] mb-1">
            产线柔性度提升对准时交付率 (OTD) 的边际收益曲线
          </h4>
          <p className="text-xs text-[#667085] mb-4">
            横轴为综合柔性度系数（40%–96%），展示柔性制造能力增强后交付稳定性的跃升轨迹
          </p>
          <InteractiveLineChart
            labels={sensitivitySweep.labels}
            yUnit="%"
            series={[
              {
                name: "准时交付率 OTD (%)",
                color: "#1D4ED8",
                values: sensitivitySweep.otds,
              },
            ]}
          />
        </div>
      ) : null}
    </div>
  );
}
