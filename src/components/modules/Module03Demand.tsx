import React, { useMemo, useState } from "react";
import { IndustryCase, LabMetrics, LabParameters, ProductionMode } from "../../types/lab";
import {
  InteractiveLineChart,
  MetricStrip,
  ParameterSlider,
  SegmentedSlicer,
} from "../LabUI";

interface Props {
  industry: IndustryCase;
  params: LabParameters;
  metrics: LabMetrics;
  onUpdateParams: (patch: Partial<LabParameters>) => void;
}

type DemandWaveType = "steady" | "promo" | "ramp" | "volatile";

export function Module03Demand({
  industry,
  params,
  metrics,
  onUpdateParams,
}: Props) {
  const [waveType, setWaveType] = useState<DemandWaveType>("promo");
  const [codpStage, setCodpStage] = useState<number>(2); // 1..4 decoupling index

  const responseSeries = useMemo(() => {
    const days = Array.from({ length: 14 }, (_, i) => `D${i + 1}`);
    const demands: number[] = [];
    const pullOutputs: number[] = [];
    const pushOutputs: number[] = [];

    const base = params.dailyDemand;
    const vol = params.demandVolatilityPct / 100;
    const cap = metrics.dailyCapacity;

    days.forEach((_, idx) => {
      let mult = 1;
      if (waveType === "steady") {
        mult = 1 + Math.sin(idx * 0.9) * vol * 0.25;
      } else if (waveType === "promo") {
        mult = idx >= 4 && idx <= 7 ? 1 + vol * 1.45 : 1 - vol * 0.15;
      } else if (waveType === "ramp") {
        mult = 0.8 + (idx / 13) * (0.45 + vol * 0.6);
      } else {
        mult = 1 + Math.sin(idx * 1.7) * vol * 0.85;
      }

      const d = Math.round(base * mult);
      demands.push(d);

      // Pull tracks real-time demand closely using flexibility & Kanban buffer
      const pullCap = cap * (1 + params.flexibility * 0.15);
      pullOutputs.push(Math.round(Math.min(d * 1.02, pullCap)));

      // Push lags 2 days behind forecast and overshoots after spike
      const laggedIdx = Math.max(0, idx - 2);
      const laggedMult =
        waveType === "promo" && laggedIdx >= 4 && laggedIdx <= 7
          ? 1 + vol * 1.35
          : 1;
      pushOutputs.push(Math.round(Math.min(base * laggedMult * 1.05, cap)));
    });

    return { days, demands, pullOutputs, pushOutputs };
  }, [params, metrics.dailyCapacity, waveType]);

  const codpNames = [
    "原材料齐套仓 (ATO)",
    "通用模块预装点 (CODP)",
    "最终总装工段",
    "成品交付直发站",
  ];

  const wipSavingsPct = Math.round(
    ((metrics.pushComparison.wipUnits - metrics.wipUnits) /
      Math.max(1, metrics.pushComparison.wipUnits)) *
      100
  );

  return (
    <div className="space-y-6">
      <MetricStrip
        items={[
          {
            label: "当前生产组织模式",
            value: params.productionMode === "pull" ? "拉动式 JIT" : "推动式 MRP",
            note: "支持即时切换推/拉对照",
            tone: params.productionMode === "pull" ? "good" : "warn",
          },
          {
            label: "订单响应周期 (Lead Time)",
            value: metrics.leadTimeHours.toFixed(1),
            unit: "小时",
            note: `推动基准 ${metrics.pushComparison.leadTimeHours.toFixed(1)} 小时`,
            tone: "good",
          },
          {
            label: "在制品库存 (WIP)",
            value: Math.round(metrics.wipUnits).toString(),
            unit: "件",
            note:
              params.productionMode === "pull"
                ? `较推式削减 ${Math.max(0, wipSavingsPct)}%`
                : "推式积压偏高",
          },
          {
            label: "需求波动承受度 (OTD)",
            value: metrics.otdPct.toFixed(1),
            unit: "%",
            note: `日需求波动率 ±${params.demandVolatilityPct}%`,
            tone: metrics.otdPct >= 95 ? "good" : "warn",
          },
        ]}
      />

      {/* Slicer Controls Bar */}
      <div className="bg-white border border-[#E4E7EC] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs font-medium text-[#475467]">运行机制切片：</span>
          <SegmentedSlicer<ProductionMode>
            value={params.productionMode}
            onChange={(m) => onUpdateParams({ productionMode: m })}
            options={[
              { value: "pull", label: "拉动式生产 (Pull)" },
              { value: "push", label: "传统推动式 (Push)" },
            ]}
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs font-medium text-[#475467]">市场需求波形：</span>
          <SegmentedSlicer<DemandWaveType>
            value={waveType}
            onChange={setWaveType}
            options={[
              { value: "steady", label: "平稳基线" },
              { value: "promo", label: "脉冲促销" },
              { value: "ramp", label: "订单爬坡" },
              { value: "volatile", label: "高频震荡" },
            ]}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-8 space-y-6">
          <div className="bg-white border border-[#E4E7EC] rounded-xl p-6">
            <h3 className="text-[15px] font-semibold text-[#182230] mb-1">
              14天需求波动与推/拉产出响应轨迹
            </h3>
            <p className="text-xs text-[#667085] mb-4">
              对比实际市场需求（灰色虚线）下，敏捷拉动系统与传统计划推动系统的交付贴合度与滞后效应
            </p>
            <InteractiveLineChart
              labels={responseSeries.days}
              yUnit="件"
              series={[
                {
                  name: "真实订单需求",
                  color: "#667085",
                  values: responseSeries.demands,
                  dashed: true,
                },
                {
                  name: "拉动式实际产出 (Pull)",
                  color: "#1D4ED8",
                  values: responseSeries.pullOutputs,
                },
                {
                  name: "传统推动预测产出 (Push)",
                  color: "#D97706",
                  values: responseSeries.pushOutputs,
                },
              ]}
            />
          </div>

          {/* CODP Decoupling Point Interactive Diagram */}
          <div className="bg-white border border-[#E4E7EC] rounded-xl p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <h3 className="text-[15px] font-semibold text-[#182230]">
                  客户订单解耦点 (CODP) 与推拉边界设计
                </h3>
                <p className="text-xs text-[#667085] mt-0.5">
                  点击切换解耦点位置，观察上游推式备料与下游拉式定制的资源平衡（{industry.shortName}）
                </p>
              </div>
              <span className="text-xs font-mono-num text-[#1D4ED8] font-medium">
                当前定位：{codpNames[codpStage - 1]}
              </span>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {codpNames.map((stageName, i) => {
                const idx = i + 1;
                const isCodp = idx === codpStage;
                const isUpstream = idx < codpStage;
                return (
                  <button
                    key={stageName}
                    type="button"
                    onClick={() => setCodpStage(idx)}
                    className={`p-3.5 rounded-lg border text-left transition-colors ${
                      isCodp
                        ? "border-[#1D4ED8] bg-[#EFF4FF]"
                        : isUpstream
                        ? "border-[#E4E7EC] bg-[#FAFBFD]"
                        : "border-[#CCFBF1] bg-[#F0FDFA]"
                    }`}
                  >
                    <div className="text-[11px] font-mono-num text-[#667085]">
                      {isCodp
                        ? "● CODP 边界点"
                        : isUpstream
                        ? "← 预测推式区"
                        : "→ 订单拉动区"}
                    </div>
                    <div className="text-xs font-semibold text-[#182230] mt-1">
                      {stageName}
                    </div>
                  </button>
                );
              })}
            </div>
            <div className="mt-4 pt-3 border-t border-[#F2F4F7] flex flex-wrap items-center justify-between gap-2 text-xs text-[#475467]">
              <span>
                解耦点前移（偏左）：定制灵活性提高，但原材料安全库存需求增加。
              </span>
              <span className="font-mono-num text-[#182230]">
                预估定制响应时间：{(metrics.leadTimeHours * (1 - (codpStage - 1) * 0.18)).toFixed(1)} 小时
              </span>
            </div>
          </div>
        </div>

        {/* Right Sliders */}
        <div className="xl:col-span-4 bg-white border border-[#E4E7EC] rounded-xl p-6 space-y-5">
          <div>
            <h3 className="text-[15px] font-semibold text-[#182230]">
              需求特征与响应参数
            </h3>
            <p className="text-xs text-[#667085] mt-0.5">
              实时调控订单波动强度与供需协同能力
            </p>
          </div>

          <ParameterSlider
            label="日均订单基线 (D)"
            value={params.dailyDemand}
            min={20}
            max={3500}
            step={10}
            unit="件/天"
            onChange={(v) => onUpdateParams({ dailyDemand: v })}
          />

          <ParameterSlider
            label="市场需求波动系数 (CV)"
            value={params.demandVolatilityPct}
            min={5}
            max={50}
            step={1}
            unit="%"
            hint="越大越考验敏捷柔性"
            onChange={(v) => onUpdateParams({ demandVolatilityPct: v })}
          />

          <ParameterSlider
            label="看板容器批量 (C)"
            value={params.kanbanContainer}
            min={1}
            max={80}
            step={1}
            unit="件/箱"
            onChange={(v) => onUpdateParams({ kanbanContainer: v })}
          />

          <div className="pt-3 border-t border-[#EAECF0] space-y-2 text-xs">
            <div className="flex justify-between text-[#475467]">
              <span>当前模式平均交付周期</span>
              <span className="font-mono-num font-semibold text-[#0F766E]">
                {metrics.leadTimeHours.toFixed(1)} h
              </span>
            </div>
            <div className="flex justify-between text-[#475467]">
              <span>传统推动平均交付周期</span>
              <span className="font-mono-num font-semibold text-[#B45309]">
                {metrics.pushComparison.leadTimeHours.toFixed(1)} h
              </span>
            </div>
            <div className="flex justify-between text-[#475467]">
              <span>单件库存持有成本差</span>
              <span className="font-mono-num font-semibold text-[#182230]">
                ¥{Math.max(0, metrics.pushComparison.unitCost - metrics.unitCost).toFixed(2)}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
