import React, { useMemo, useState } from "react";
import { IndustryCase, LabMetrics, LabParameters } from "../../types/lab";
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

type PlanMode = "heijunka" | "batch";

const SKU_COLORS = ["#1D4ED8", "#0F766E", "#D97706"];

function buildMixSequence(
  prods: IndustryCase["products"],
  slotsCount: number,
  mode: PlanMode
): number[] {
  const totalShare = prods.reduce((acc, p) => acc + p.sharePct, 0);
  const counts = prods.map((p) =>
    Math.max(1, Math.round((p.sharePct / totalShare) * slotsCount))
  );
  const diff = slotsCount - counts.reduce((a, b) => a + b, 0);
  counts[0] += diff;

  const seq: number[] = [];
  if (mode === "batch") {
    counts.forEach((cnt, pIdx) => {
      for (let i = 0; i < cnt; i++) seq.push(pIdx);
    });
    return seq;
  }

  const remain = [...counts];
  const accum = prods.map(() => 0);
  for (let s = 0; s < slotsCount; s++) {
    let bestIdx = 0;
    let maxRatio = -1;
    prods.forEach((p, idx) => {
      accum[idx] += p.sharePct / totalShare;
      if (remain[idx] > 0 && accum[idx] > maxRatio) {
        maxRatio = accum[idx];
        bestIdx = idx;
      }
    });
    accum[bestIdx] -= 1;
    remain[bestIdx] -= 1;
    seq.push(bestIdx);
  }
  return seq;
}

export function Module05Scheduling({
  industry,
  params,
  metrics,
  onUpdateParams,
}: Props) {
  const [planMode, setPlanMode] = useState<PlanMode>("heijunka");
  const [horizonSlice, setHorizonSlice] = useState<"shift" | "day">("shift");

  const slotsCount = 24;

  // Generate 24-slot mixed-model sequence for Heijunka vs Large-Batch
  const scheduleSlots = useMemo(() => {
    const prods = industry.products;
    const seq = buildMixSequence(prods, slotsCount, planMode);
    const slots = seq.map((pIdx, i) => ({
      slot: i + 1,
      productIdx: pIdx,
      code: prods[pIdx].code,
      name: prods[pIdx].name,
      cycleSec: Math.round(metrics.bottleneckCycleSec * prods[pIdx].cycleMultiplier),
    }));

    let changeovers = 0;
    for (let i = 1; i < slots.length; i++) {
      if (slots[i].productIdx !== slots[i - 1].productIdx) {
        changeovers++;
      }
    }

    return { slots, changeovers };
  }, [industry.products, metrics.bottleneckCycleSec, planMode]);

  const slotHours =
    (horizonSlice === "shift" ? params.shiftHours : metrics.totalDailyHours) /
    slotsCount;
  const changeoverLossMin =
    planMode === "heijunka"
      ? Math.round(scheduleSlots.changeovers * params.setupMinutes * (1 - params.flexibility * 0.72))
      : scheduleSlots.changeovers * params.setupMinutes;

  // Dynamic material consumption pulse comparison (Heijunka vs Large-Batch)
  const pulseComparison = useMemo(() => {
    const prods = industry.products;

    const calcLoads = (seq: number[]) => {
      let consec = 0;
      return seq.map((pIdx, i) => {
        if (i > 0 && seq[i - 1] === pIdx) consec += 1;
        else consec = 1;
        const p = prods[pIdx];
        const baseDemandPerSlot = (params.dailyDemand / slotsCount) * p.cycleMultiplier;
        // Consecutive identical heavy runs amplify peak component pull burst
        const burstFactor = 1 + Math.min(0.85, (consec - 1) * 0.14 * (params.batchSize / 20));
        return Number((baseDemandPerSlot * burstFactor).toFixed(1));
      });
    };

    const heijunkaLoads = calcLoads(buildMixSequence(prods, slotsCount, "heijunka"));
    const batchLoads = calcLoads(buildMixSequence(prods, slotsCount, "batch"));
    const avgLoad =
      heijunkaLoads.reduce((a, b) => a + b, 0) / heijunkaLoads.length;

    const calcSmoothness = (arr: number[]) => {
      const variance =
        arr.reduce((acc, v) => acc + Math.pow(v - avgLoad, 2), 0) / arr.length;
      const cv = Math.sqrt(variance) / Math.max(1, avgLoad);
      return Math.max(38, Math.min(98.5, 98 - cv * 72));
    };

    return {
      labels: Array.from({ length: slotsCount }, (_, i) => `T${i + 1}`),
      heijunkaLoads,
      batchLoads,
      avgLoad: Number((avgLoad * 1.15).toFixed(1)),
      smoothness:
        planMode === "heijunka"
          ? calcSmoothness(heijunkaLoads)
          : calcSmoothness(batchLoads),
    };
  }, [industry.products, params.dailyDemand, params.batchSize, planMode]);

  const materialSmoothness = pulseComparison.smoothness;

  return (
    <div className="space-y-6">
      <MetricStrip
        items={[
          {
            label: "排程模式",
            value: planMode === "heijunka" ? "Heijunka 混流" : "大批量集中排产",
            note: "平准化降低物料峰值波动",
            tone: planMode === "heijunka" ? "good" : "warn",
          },
          {
            label: "计划节拍 (Takt)",
            value: metrics.taktTimeSec.toFixed(1),
            unit: "秒/件",
            note: `单格时间窗 ${(slotHours * 60).toFixed(0)} 分钟`,
          },
          {
            label: "序列换型次数 / 损失",
            value: `${scheduleSlots.changeovers} 次`,
            note: `累计换模耗时 ${changeoverLossMin} 分钟`,
          },
          {
            label: "物料消耗平准度",
            value: materialSmoothness.toFixed(1),
            unit: "%",
            note: planMode === "heijunka" ? "线边齐套需求平稳" : "物料瞬时波峰剧烈",
            tone: planMode === "heijunka" ? "good" : "alert",
          },
        ]}
      />

      <div className="bg-white border border-[#E4E7EC] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs font-medium text-[#475467]">排程算法切片：</span>
          <SegmentedSlicer
            value={planMode}
            onChange={setPlanMode}
            options={[
              { value: "heijunka", label: "JIT 平准化混流 (Heijunka)" },
              { value: "batch", label: "传统大批量聚合 (Batch)" },
            ]}
          />
        </div>
        <SegmentedSlicer
          value={horizonSlice}
          onChange={setHorizonSlice}
          options={[
            { value: "shift", label: `单班视图 (${params.shiftHours}h)` },
            { value: "day", label: `全天视图 (${metrics.totalDailyHours}h)` },
          ]}
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-8 space-y-6">
          {/* Heijunka Sequence Board */}
          <div className="bg-white border border-[#E4E7EC] rounded-xl p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <h3 className="text-[15px] font-semibold text-[#182230]">
                  平准化排程序列看板（24 个时间节拍槽）
                </h3>
                <p className="text-xs text-[#667085] mt-0.5">
                  依据产品需求占比自动生成投产顺序，对比混流投产与传统大批量排程的平滑度差异
                </p>
              </div>
              <div className="flex items-center gap-4 text-xs text-[#475467]">
                {industry.products.map((p, idx) => (
                  <div key={p.id} className="flex items-center gap-1.5">
                    <span
                      className="w-2.5 h-2.5 rounded-xs"
                      style={{ backgroundColor: SKU_COLORS[idx % SKU_COLORS.length] }}
                    />
                    <span>
                      {p.code} ({p.sharePct}%)
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 gap-2.5">
              {scheduleSlots.slots.map((item) => (
                <div
                  key={item.slot}
                  className="rounded-lg border border-[#EAECF0] p-2.5 bg-[#FAFBFD] flex flex-col justify-between"
                >
                  <div className="flex items-center justify-between text-[10px] font-mono-num text-[#667085]">
                    <span>T{String(item.slot).padStart(2, "0")}</span>
                    <span>{item.cycleSec}s</span>
                  </div>
                  <div className="mt-2 flex items-center gap-1.5">
                    <span
                      className="w-2 h-2 rounded-xs shrink-0"
                      style={{
                        backgroundColor: SKU_COLORS[item.productIdx % SKU_COLORS.length],
                      }}
                    />
                    <span className="text-xs font-semibold font-mono-num text-[#182230] truncate">
                      {item.code}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Material Consumption Pulse Visualization */}
          <div className="bg-white border border-[#E4E7EC] rounded-xl p-6">
            <h3 className="text-[15px] font-semibold text-[#182230] mb-1">
              24 节拍槽物料消耗脉冲与线边库存冲击对比
            </h3>
            <p className="text-xs text-[#667085] mb-4">
              对比平准化混流（Heijunka）与大批量集中排产下，上游专用零部件的瞬时消耗峰值与线边补料警戒线
            </p>
            <InteractiveLineChart
              labels={pulseComparison.labels}
              yUnit="件/槽"
              referenceLine={{
                value: pulseComparison.avgLoad,
                label: `线边安全补货水位 (${pulseComparison.avgLoad})`,
                color: "#B45309",
              }}
              series={[
                {
                  name: "Heijunka 混流消耗",
                  color: "#0F766E",
                  values: pulseComparison.heijunkaLoads,
                },
                {
                  name: "大批量聚合消耗",
                  color: "#DC2626",
                  values: pulseComparison.batchLoads,
                  dashed: true,
                },
              ]}
            />
          </div>

          {/* Product Mix Table */}
          <div className="bg-white border border-[#E4E7EC] rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-[#EAECF0]">
              <h3 className="text-[15px] font-semibold text-[#182230]">
                订单结构与动态投产配比明细
              </h3>
            </div>
            <table className="w-full text-xs">
              <thead className="bg-[#F9FAFB] text-[#475467] border-b border-[#EAECF0]">
                <tr>
                  <th className="text-left font-medium px-4 py-3">型号编码</th>
                  <th className="text-left font-medium px-4 py-3">产品系列名称</th>
                  <th className="text-right font-medium px-4 py-3">需求占比</th>
                  <th className="text-right font-medium px-4 py-3">日计划量</th>
                  <th className="text-right font-medium px-4 py-3">单件工时系数</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F2F4F7]">
                {industry.products.map((p, idx) => (
                  <tr key={p.id} className="hover:bg-[#FAFBFD]">
                    <td className="px-4 py-3 font-mono-num font-semibold text-[#182230]">
                      <span
                        className="inline-block w-2 h-2 rounded-xs mr-2"
                        style={{ backgroundColor: SKU_COLORS[idx % SKU_COLORS.length] }}
                      />
                      {p.code}
                    </td>
                    <td className="px-4 py-3 text-[#344054]">{p.name}</td>
                    <td className="px-4 py-3 text-right font-mono-num text-[#475467]">
                      {p.sharePct}%
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num font-medium text-[#182230]">
                      {Math.round((params.dailyDemand * p.sharePct) / 100)} 件
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num text-[#475467]">
                      ×{p.cycleMultiplier.toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right Controls */}
        <div className="xl:col-span-4 bg-white border border-[#E4E7EC] rounded-xl p-6 space-y-5">
          <div>
            <h3 className="text-[15px] font-semibold text-[#182230]">
              JIT 排程参数调节
            </h3>
            <p className="text-xs text-[#667085] mt-0.5">
              压缩批量与换型时间是实现混流平准化排程的前提
            </p>
          </div>

          <ParameterSlider
            label="转移批量规模 (Q)"
            value={params.batchSize}
            min={1}
            max={120}
            step={1}
            unit="件/批"
            onChange={(v) => onUpdateParams({ batchSize: v })}
          />

          <ParameterSlider
            label="换线/换模时间"
            value={params.setupMinutes}
            min={2}
            max={90}
            step={1}
            unit="分钟"
            onChange={(v) => onUpdateParams({ setupMinutes: v })}
          />

          <ParameterSlider
            label="产线快换柔性度"
            value={Math.round(params.flexibility * 100)}
            min={25}
            max={98}
            step={1}
            unit="%"
            onChange={(v) => onUpdateParams({ flexibility: v / 100 })}
          />

          <div className="p-4 rounded-lg bg-[#F9FAFB] border border-[#EAECF0] text-xs space-y-1.5 text-[#475467]">
            <div className="font-semibold text-[#182230]">平准化排程要点</div>
            <p className="leading-relaxed">
              当换模时间经 SMED 压缩并搭配多能工柔性度提升至 80% 以上时，高频切换带来的损失显著下降，可支撑接近单件流的平准化混流排程。
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
