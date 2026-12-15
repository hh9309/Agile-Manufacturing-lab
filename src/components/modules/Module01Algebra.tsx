import React, { useMemo, useState } from "react";
import { IndustryCase, LabMetrics, LabParameters, StationComputed } from "../../types/lab";
import { computeLabState } from "../../utils/manufacturingModel";
import {
  InteractiveLineChart,
  MetricStrip,
  ParameterSlider,
  SegmentedSlicer,
} from "../LabUI";

interface Props {
  industry: IndustryCase;
  params: LabParameters;
  stations: StationComputed[];
  metrics: LabMetrics;
  stationOverrides?: Record<string, { machines?: number; operators?: number }>;
  onUpdateParams: (patch: Partial<LabParameters>) => void;
}

export function Module01Algebra({
  industry,
  params,
  metrics,
  stationOverrides,
  onUpdateParams,
}: Props) {
  const [curveSlice, setCurveSlice] = useState<"takt" | "littles">("takt");

  // Compute sweep across batch sizes Q = 2..maxQ to visualize mathematical trade-off
  const sweepData = useMemo(() => {
    const baseQ = Math.max(4, params.batchSize);
    const points = [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4].map((mult) =>
      Math.max(1, Math.round(baseQ * mult))
    );
    const uniqueQ = Array.from(new Set(points)).sort((a, b) => a - b);

    const labels = uniqueQ.map((q) => `Q=${q}`);
    const bottleneckCycles: number[] = [];
    const taktLine: number[] = [];
    const leadTimes: number[] = [];
    const wips: number[] = [];

    uniqueQ.forEach((q) => {
      const res = computeLabState(industry, { ...params, batchSize: q }, stationOverrides);
      bottleneckCycles.push(Number(res.metrics.bottleneckCycleSec.toFixed(1)));
      taktLine.push(Number(res.metrics.taktTimeSec.toFixed(1)));
      leadTimes.push(Number(res.metrics.leadTimeHours.toFixed(2)));
      wips.push(Number(res.metrics.wipUnits.toFixed(1)));
    });

    return { labels, bottleneckCycles, taktLine, leadTimes, wips };
  }, [industry, params, stationOverrides]);

  const gapStatus =
    metrics.capacityGapUnits >= 0
      ? { label: "产能满足节拍", tone: "good" as const }
      : { label: `日缺口 ${Math.abs(Math.round(metrics.capacityGapUnits))} 件`, tone: "alert" as const };

  return (
    <div className="space-y-6">
      <MetricStrip
        items={[
          {
            label: "客户节拍 (Takt Time)",
            value: metrics.taktTimeSec.toFixed(1),
            unit: "秒/件",
            note: `有效总工时 ${metrics.totalDailyHours}h / 日需求 ${params.dailyDemand}件`,
          },
          {
            label: "瓶颈有效周期 (CTmax)",
            value: metrics.bottleneckCycleSec.toFixed(1),
            unit: "秒/件",
            note: `${metrics.bottleneckStationName} · ${gapStatus.label}`,
            tone: gapStatus.tone,
          },
          {
            label: "产线平衡率 (LOB)",
            value: metrics.lineBalancePct.toFixed(1),
            unit: "%",
            note: "各工位节拍均衡度（目标 ≥ 80%）",
            tone: metrics.lineBalancePct >= 80 ? "good" : "warn",
          },
          {
            label: "平均制造周期 (Lead Time)",
            value: metrics.leadTimeHours.toFixed(1),
            unit: "小时",
            note: `利特尔法则 WIP=${Math.round(metrics.wipUnits)}件`,
          },
        ]}
      />

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left Interactive Stage */}
        <div className="xl:col-span-8 space-y-6">
          <div className="bg-white border border-[#E4E7EC] rounded-xl p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
              <div>
                <h3 className="text-[15px] font-semibold text-[#182230]">
                  批量规模与系统响应数学曲线
                </h3>
                <p className="text-xs text-[#667085] mt-0.5">
                  切换视角切片，观察批量 Q 变化如何同步影响瓶颈节拍与利特尔制造周期
                </p>
              </div>
              <SegmentedSlicer
                value={curveSlice}
                onChange={setCurveSlice}
                options={[
                  { value: "takt", label: "节拍与周期均衡" },
                  { value: "littles", label: "利特尔法则 WIP-LT" },
                ]}
              />
            </div>

            {curveSlice === "takt" ? (
              <InteractiveLineChart
                labels={sweepData.labels}
                yUnit="s"
                referenceLine={{
                  value: Number(metrics.taktTimeSec.toFixed(1)),
                  label: `Takt 节拍 (${metrics.taktTimeSec.toFixed(1)}s)`,
                  color: "#B45309",
                }}
                series={[
                  {
                    name: "瓶颈有效周期 CTmax",
                    color: "#1D4ED8",
                    values: sweepData.bottleneckCycles,
                  },
                ]}
              />
            ) : (
              <InteractiveLineChart
                labels={sweepData.labels}
                yUnit=""
                series={[
                  {
                    name: "制造提前期 LT (小时)",
                    color: "#0F766E",
                    values: sweepData.leadTimes,
                  },
                  {
                    name: "在制品库存 WIP (件)",
                    color: "#475467",
                    values: sweepData.wips,
                    dashed: true,
                  },
                ]}
              />
            )}
          </div>

          {/* Core Algebraic Equations Live Substitution */}
          <div className="bg-white border border-[#E4E7EC] rounded-xl p-6">
            <h3 className="text-[15px] font-semibold text-[#182230] mb-1">
              敏捷制造核心代数方程与实时数值代入
            </h3>
            <p className="text-xs text-[#667085] mb-4">
              实时映射右侧滑块参数，直观验证节拍约束、换模摊销、利特尔法则与产能平衡关系
            </p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-lg bg-[#F9FAFB] border border-[#EAECF0]">
                <div className="text-xs font-medium text-[#475467]">
                  1. 客户需求节拍公式 (Takt Time)
                </div>
                <div className="mt-2 font-mono-num text-[13px] text-[#182230]">
                  TT = (H × S × 3600) / D
                </div>
                <div className="mt-1.5 font-mono-num text-xs text-[#1D4ED8]">
                  = ({params.shiftHours} × {params.shifts} × 3600) / {params.dailyDemand} ={" "}
                  <strong>{metrics.taktTimeSec.toFixed(1)} 秒/件</strong>
                </div>
              </div>

              <div className="p-4 rounded-lg bg-[#F9FAFB] border border-[#EAECF0]">
                <div className="text-xs font-medium text-[#475467]">
                  2. 柔性换模摊销周期 (Effective Cycle)
                </div>
                <div className="mt-2 font-mono-num text-[13px] text-[#182230]">
                  t_setup = (T_setup × 60 / Q) × (1 − 0.52·F)
                </div>
                <div className="mt-1.5 font-mono-num text-xs text-[#1D4ED8]">
                  = ({params.setupMinutes}×60 / {params.batchSize}) × (1 − 0.52×
                  {params.flexibility.toFixed(2)}) ={" "}
                  <strong>
                    {(
                      ((params.setupMinutes * 60) / Math.max(1, params.batchSize)) *
                      (1 - 0.52 * params.flexibility)
                    ).toFixed(1)}{" "}
                    秒/件
                  </strong>
                </div>
              </div>

              <div className="p-4 rounded-lg bg-[#F9FAFB] border border-[#EAECF0]">
                <div className="text-xs font-medium text-[#475467]">
                  3. 利特尔法则 (Little&apos;s Law)
                </div>
                <div className="mt-2 font-mono-num text-[13px] text-[#182230]">
                  LT = WIP / TH
                </div>
                <div className="mt-1.5 font-mono-num text-xs text-[#0F766E]">
                  = {metrics.wipUnits.toFixed(0)} 件 / {metrics.throughputPerHour.toFixed(1)} 件/时 ={" "}
                  <strong>{metrics.leadTimeHours.toFixed(2)} 小时</strong>
                </div>
              </div>

              <div className="p-4 rounded-lg bg-[#F9FAFB] border border-[#EAECF0]">
                <div className="text-xs font-medium text-[#475467]">
                  4. 有效日产能与产线平衡率
                </div>
                <div className="mt-2 font-mono-num text-[13px] text-[#182230]">
                  Cap = (H × S × 3600) / CT_max
                </div>
                <div className="mt-1.5 font-mono-num text-xs text-[#182230]">
                  = {metrics.dailyCapacity.toFixed(0)} 件/天 · 平衡率{" "}
                  <strong>{metrics.lineBalancePct.toFixed(1)}%</strong>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right Parameter Control Deck */}
        <div className="xl:col-span-4 bg-white border border-[#E4E7EC] rounded-xl p-6 space-y-5">
          <div>
            <h3 className="text-[15px] font-semibold text-[#182230]">
              代数参数调节面板
            </h3>
            <p className="text-xs text-[#667085] mt-0.5">
              当前工况：{industry.name}
            </p>
          </div>

          <ParameterSlider
            label="日均市场需求量 (D)"
            value={params.dailyDemand}
            min={20}
            max={3500}
            step={10}
            unit="件/天"
            onChange={(v) => onUpdateParams({ dailyDemand: v })}
          />

          <ParameterSlider
            label="单班有效工时 (H)"
            value={params.shiftHours}
            min={6}
            max={12}
            step={0.5}
            unit="小时"
            onChange={(v) => onUpdateParams({ shiftHours: v })}
          />

          <ParameterSlider
            label="生产转移批量 (Q)"
            value={params.batchSize}
            min={1}
            max={120}
            step={1}
            unit="件/批"
            hint="越小越趋近单件流"
            onChange={(v) => onUpdateParams({ batchSize: v })}
          />

          <ParameterSlider
            label="单次换模时间 (T_setup)"
            value={params.setupMinutes}
            min={2}
            max={90}
            step={1}
            unit="分钟"
            hint="SMED改善核心指标"
            onChange={(v) => onUpdateParams({ setupMinutes: v })}
          />

          <ParameterSlider
            label="产线综合柔性系数 (F)"
            value={Math.round(params.flexibility * 100)}
            min={25}
            max={98}
            step={1}
            unit="%"
            hint="多能工与快换能力"
            onChange={(v) => onUpdateParams({ flexibility: v / 100 })}
          />
        </div>
      </div>
    </div>
  );
}
