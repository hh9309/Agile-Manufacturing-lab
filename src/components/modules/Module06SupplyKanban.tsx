import React, { useEffect, useMemo, useState } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import { IndustryCase, LabMetrics, LabParameters } from "../../types/lab";
import { MetricStrip, ParameterSlider, SegmentedSlicer } from "../LabUI";

interface Props {
  industry: IndustryCase;
  params: LabParameters;
  metrics: LabMetrics;
  onUpdateParams: (patch: Partial<LabParameters>) => void;
}

interface BatchEvent {
  id: string;
  supplierId: string;
  supplierName: string;
  material: string;
  batchIndex: number;
  departHour: number;
  arriveHour: number;
  dockEndHour: number;
  lotUnits: number;
  kanbanBoxes: number;
  flowRatePerHour: number;
}

type KanbanSlotState = "full" | "consuming" | "transit";

export function Module06SupplyKanban({
  industry,
  params,
  metrics,
  onUpdateParams,
}: Props) {
  const [sortBy, setSortBy] = useState<"jit" | "lead" | "freq">("jit");
  const [simHour, setSimHour] = useState<number>(2.4);
  const [isPlaying, setIsPlaying] = useState<boolean>(() => {
    if (typeof window !== "undefined" && window.matchMedia) {
      return !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    }
    return true;
  });
  const [playbackSpeed, setPlaybackSpeed] = useState<"1x" | "2x">("1x");
  const [selectedBatchId, setSelectedBatchId] = useState<string | null>(null);

  const effectiveSuppliers = useMemo(() => {
    const syncScale = 0.65 + params.supplierSyncLevel * 0.5;
    const transitCompression = 1 - 0.55 * params.supplierSyncLevel;
    const onTimeBoost = 0.94 + params.supplierSyncLevel * 0.06;

    return industry.suppliers.map((s) => ({
      ...s,
      effectiveDeliveries: Math.max(2, Math.min(18, Math.round(s.deliveriesPerDay * syncScale))),
      effectiveLeadTime: Math.max(0.6, s.leadTimeHours * transitCompression),
      effectiveOnTime: Math.min(99.5, s.onTimePct * onTimeBoost),
    }));
  }, [industry.suppliers, params.supplierSyncLevel]);

  const sortedSuppliers = useMemo(() => {
    const list = [...effectiveSuppliers];
    if (sortBy === "jit") return list.sort((a, b) => b.jitScore - a.jitScore);
    if (sortBy === "lead") return list.sort((a, b) => a.effectiveLeadTime - b.effectiveLeadTime);
    return list.sort((a, b) => b.effectiveDeliveries - a.effectiveDeliveries);
  }, [effectiveSuppliers, sortBy]);

  const avgEffectiveDeliveries =
    effectiveSuppliers.reduce((acc, s) => acc + s.effectiveDeliveries, 0) /
    Math.max(1, effectiveSuppliers.length);

  const avgEffectiveOnTime =
    effectiveSuppliers.reduce((acc, s) => acc + s.effectiveOnTime, 0) /
    Math.max(1, effectiveSuppliers.length);

  // Reset playhead cleanly if totalDailyHours shrinks below current simHour
  useEffect(() => {
    if (simHour > metrics.totalDailyHours) {
      setSimHour(0);
    }
  }, [metrics.totalDailyHours, simHour]);

  // Clear batch selection when switching industry case
  useEffect(() => {
    setSelectedBatchId(null);
  }, [industry.id]);

  // Smooth playback loop across daily operating horizon
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    let lastTs = performance.now();
    const hoursPerSec = playbackSpeed === "2x" ? 1.8 : 0.9;

    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;
      setSimHour((prev) => {
        const next = prev + dt * hoursPerSec;
        return next >= metrics.totalDailyHours ? next - metrics.totalDailyHours : next;
      });
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, playbackSpeed, metrics.totalDailyHours]);

  // Compute JIT replenishment batch schedule per supplier for Gantt chart
  const supplierSchedules = useMemo(() => {
    const H = Math.max(4, metrics.totalDailyHours);

    return sortedSuppliers.map((sup, rowIdx) => {
      const effectiveTrips = sup.effectiveDeliveries;
      const cycleH = H / effectiveTrips;
      const transitDur = Math.min(
        cycleH * 0.68,
        Math.max(0.28, sup.effectiveLeadTime * 0.34)
      );
      const dockDur = Math.min(cycleH * 0.22, 0.28);
      const lotUnits = Math.max(1, Math.round(params.dailyDemand / effectiveTrips));
      const kanbanBoxes = Math.max(1, Math.round(lotUnits / Math.max(1, params.kanbanContainer)));
      const flowRatePerHour = params.dailyDemand / H;

      // Slight deterministic stagger per supplier row so Milk-Run arrivals interleave realistically
      const phaseOffset = (rowIdx * cycleH * 0.22) % cycleH;
      const batches: BatchEvent[] = [];

      for (let i = 0; i < effectiveTrips; i++) {
        const rawArrive = (i * cycleH + phaseOffset + transitDur * 0.85) % H;
        const rawDepart = rawArrive - transitDur;
        const departHour = Number(Math.max(0, rawDepart).toFixed(2));
        const arriveHour = Number(Math.min(H - 0.14, Math.max(departHour + 0.18, rawArrive)).toFixed(2));
        const dockEndHour = Number(Math.min(H, Math.max(arriveHour + 0.14, arriveHour + dockDur)).toFixed(2));

        batches.push({
          id: `${sup.id}-B${i + 1}`,
          supplierId: sup.id,
          supplierName: sup.name,
          material: sup.material,
          batchIndex: i + 1,
          departHour,
          arriveHour,
          dockEndHour,
          lotUnits,
          kanbanBoxes,
          flowRatePerHour,
        });
      }

      batches.sort((a, b) => a.departHour - b.departHour);

      return {
        supplier: sup,
        effectiveTrips,
        cycleH,
        lotUnits,
        flowRatePerHour,
        batches,
      };
    });
  }, [sortedSuppliers, metrics.totalDailyHours, params.supplierSyncLevel, params.dailyDemand, params.kanbanContainer]);

  const selectedBatch = useMemo(() => {
    if (!selectedBatchId) return null;
    for (const row of supplierSchedules) {
      const found = row.batches.find((b) => b.id === selectedBatchId);
      if (found) return found;
    }
    return null;
  }, [selectedBatchId, supplierSchedules]);

  // Dynamic Kanban container status simulation at current simHour
  const kanbanDynamicState = useMemo(() => {
    const H = Math.max(4, metrics.totalDailyHours);
    const totalCards = metrics.kanbanCards;
    const containerSize = Math.max(1, params.kanbanContainer);
    const maxBufferUnits = totalCards * containerSize;
    const hourlyUse = Math.max(1, metrics.throughputPerHour);

    // Aggregate average replenishment wave frequency across suppliers
    const avgTrips =
      supplierSchedules.reduce((acc, s) => acc + s.effectiveTrips, 0) /
      Math.max(1, supplierSchedules.length);
    const wavePeriod = H / Math.max(1, avgTrips);
    const progressInWave = (simHour % wavePeriod) / wavePeriod; // 0..1 sawtooth phase

    // Active line-side bin consumption fraction (sawtooth drop + replenishment jump)
    const minReserveRatio = Math.min(0.45, 0.15 + params.safetyFactor * 0.75);
    const liveFillRatio = Math.max(
      minReserveRatio,
      Math.min(0.98, 0.96 - progressInWave * (0.96 - minReserveRatio))
    );
    const liveUnits = Math.round(maxBufferUnits * liveFillRatio);

    // Determine exact count of slots in each state
    const activeTransitBatches = supplierSchedules.reduce(
      (cnt, row) =>
        cnt +
        row.batches.filter((b) => simHour >= b.departHour && simHour < b.arriveHour).length,
      0
    );

    const transitCards = Math.min(
      Math.max(1, totalCards - 1),
      Math.max(
        Math.round(totalCards * (1 - liveFillRatio) * 0.75),
        Math.min(Math.floor(totalCards * 0.45), activeTransitBatches)
      )
    );
    const consumingCards = totalCards >= 2 ? 1 : 0;
    const fullCards = Math.max(0, totalCards - transitCards - consumingCards);

    // Build visual slot list (cap visual grid at 24 cells cleanly while keeping exact counts)
    const displayCount = Math.min(totalCards, 24);
    const activeConsumptionPct = Math.round((1 - ((simHour * hourlyUse) % containerSize) / containerSize) * 100);

    const slots: Array<{
      index: number;
      state: KanbanSlotState;
      fillPct: number;
    }> = [];

    const scaledConsuming = displayCount >= 2 ? 1 : 0;
    const scaledTransit = Math.min(
      Math.max(0, displayCount - scaledConsuming),
      Math.round((transitCards / Math.max(1, totalCards)) * displayCount)
    );
    const scaledFull = Math.max(0, displayCount - scaledTransit - scaledConsuming);

    for (let i = 0; i < displayCount; i++) {
      if (i < scaledFull) {
        slots.push({ index: i + 1, state: "full", fillPct: 100 });
      } else if (i < scaledFull + scaledConsuming) {
        slots.push({ index: i + 1, state: "consuming", fillPct: Math.max(12, activeConsumptionPct) });
      } else {
        slots.push({ index: i + 1, state: "transit", fillPct: 0 });
      }
    }

    const turnoverPerShift = (hourlyUse * params.shiftHours) / Math.max(1, maxBufferUnits);
    const avgDwellHours = (maxBufferUnits * 0.72) / Math.max(0.5, hourlyUse);

    // Sawtooth profile points across 0..H (36 sample steps)
    const sawtoothPoints: Array<{ h: number; units: number }> = [];
    const steps = 48;
    for (let i = 0; i <= steps; i++) {
      const h = (i / steps) * H;
      const phase = (h % wavePeriod) / wavePeriod;
      const ratio = Math.max(
        minReserveRatio,
        Math.min(0.98, 0.96 - phase * (0.96 - minReserveRatio))
      );
      sawtoothPoints.push({ h, units: maxBufferUnits * ratio });
    }

    return {
      totalCards,
      maxBufferUnits,
      liveUnits,
      liveFillRatio,
      fullCards,
      consumingCards,
      transitCards,
      slots,
      turnoverPerShift,
      avgDwellHours,
      hourlyUse,
      sawtoothPoints,
    };
  }, [
    metrics.totalDailyHours,
    metrics.kanbanCards,
    metrics.throughputPerHour,
    params.kanbanContainer,
    params.safetyFactor,
    params.shiftHours,
    supplierSchedules,
    simHour,
  ]);

  // Coordinates for 4 supplier nodes around central plant in SVG
  const nodePositions = [
    { x: 95, y: 55 },
    { x: 545, y: 55 },
    { x: 95, y: 215 },
    { x: 545, y: 215 },
  ];

  // Gantt SVG geometry
  const ganttW = 920;
  const ganttPadL = 198;
  const ganttPadR = 24;
  const ganttPadT = 30;
  const ganttRowH = 42;
  const ganttH = ganttPadT + supplierSchedules.length * ganttRowH + 26;
  const ganttPlotW = ganttW - ganttPadL - ganttPadR;
  const totalH = Math.max(4, metrics.totalDailyHours);
  const hourToX = (h: number) => ganttPadL + (h / totalH) * ganttPlotW;

  // Sawtooth mini-chart SVG geometry
  const sawW = 420;
  const sawH = 128;
  const sawPadL = 38;
  const sawPadR = 12;
  const sawPadT = 14;
  const sawPadB = 22;
  const sawPlotW = sawW - sawPadL - sawPadR;
  const sawPlotH = sawH - sawPadT - sawPadB;
  const sawX = (h: number) => sawPadL + (h / totalH) * sawPlotW;
  const sawY = (u: number) =>
    sawPadT +
    sawPlotH -
    (u / Math.max(1, kanbanDynamicState.maxBufferUnits)) * sawPlotH;
  const sawPolyline = kanbanDynamicState.sawtoothPoints
    .map((p) => `${sawX(p.h).toFixed(1)},${sawY(p.units).toFixed(1)}`)
    .join(" ");

  const hourTicks = useMemo(() => {
    const step = totalH <= 10 ? 1 : totalH <= 18 ? 2 : 3;
    const ticks: number[] = [];
    for (let h = 0; h <= totalH; h += step) {
      ticks.push(h);
    }
    if (ticks[ticks.length - 1] !== totalH) ticks.push(totalH);
    return ticks;
  }, [totalH]);

  return (
    <div className="space-y-6">
      <MetricStrip
        items={[
          {
            label: "所需标准看板卡数 (K)",
            value: `${metrics.kanbanCards}`,
            unit: "张",
            note: `每卡容器 ${params.kanbanContainer} 件 · 安全系数 ${Math.round(params.safetyFactor * 100)}%`,
            tone: "good",
          },
          {
            label: "看板受控在制品上限",
            value: `${metrics.kanbanCards * params.kanbanContainer}`,
            unit: "件",
            note: "严格封顶杜绝盲目投料",
          },
          {
            label: "核心物料日均配送频次",
            value: avgEffectiveDeliveries.toFixed(1),
            unit: "次/天",
            note: "高频小批量循环取货 (Milk-Run)",
          },
          {
            label: "供应商平均准时供料率",
            value: avgEffectiveOnTime.toFixed(1),
            unit: "%",
            note: `供应链协同度 ${Math.round(params.supplierSyncLevel * 100)}%`,
            tone: "good",
          },
        ]}
      />

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-8 space-y-6">
          {/* JIT Supply Milk-Run & Kanban Loop SVG */}
          <div className="bg-white border border-[#E4E7EC] rounded-xl p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <h3 className="text-[15px] font-semibold text-[#182230]">
                  JIT 准时供料网络与看板拉动拓扑图
                </h3>
                <p className="text-xs text-[#667085] mt-0.5">
                  实线表示准时物流配送路径，虚线表示电子看板信号回传方向（{industry.shortName}）
                </p>
              </div>
              <span className="font-mono-num text-xs text-[#0F766E] font-medium">
                K = ⌈ D_h × LT_r × (1 + α) / C ⌉ = {metrics.kanbanCards} 张
              </span>
            </div>

            <svg viewBox="0 0 640 270" className="w-full h-auto bg-[#FAFBFD] rounded-lg border border-[#EAECF0]">
              {effectiveSuppliers.map((sup, idx) => {
                const pos = nodePositions[idx % nodePositions.length];
                const centerX = 320;
                const centerY = 135;
                const midX = (pos.x + centerX) / 2;
                const midY = (pos.y + centerY) / 2;
                return (
                  <g key={sup.id}>
                    {/* Material delivery line */}
                    <line
                      x1={pos.x}
                      y1={pos.y}
                      x2={centerX}
                      y2={centerY}
                      stroke="#2563EB"
                      strokeWidth={1.5 + (sup.effectiveDeliveries / 6)}
                      strokeOpacity="0.65"
                    />
                    {/* Kanban pull signal offset dashed line */}
                    <line
                      x1={centerX}
                      y1={centerY + 6}
                      x2={pos.x}
                      y2={pos.y + 6}
                      stroke="#0F766E"
                      strokeWidth="1.2"
                      strokeDasharray="4 3"
                    />
                    <rect
                      x={midX - 30}
                      y={midY - 11}
                      width="60"
                      height="18"
                      rx="4"
                      fill="#FFFFFF"
                      stroke="#E4E7EC"
                    />
                    <text
                      x={midX}
                      y={midY + 1}
                      textAnchor="middle"
                      className="fill-[#344054] text-[9px] font-mono"
                    >
                      {sup.effectiveDeliveries}班/日
                    </text>

                    {/* Supplier Box */}
                    <g transform={`translate(${pos.x - 82}, ${pos.y - 32})`}>
                      <rect
                        width="164"
                        height="64"
                        rx="8"
                        fill="#FFFFFF"
                        stroke="#D0D5DD"
                      />
                      <text
                        x="10"
                        y="20"
                        className="fill-[#182230] text-[11px] font-semibold"
                      >
                        {sup.name.slice(0, 11)}
                      </text>
                      <text
                        x="10"
                        y="36"
                        className="fill-[#667085] text-[10px]"
                      >
                        {sup.material.slice(0, 12)}
                      </text>
                      <text
                        x="10"
                        y="52"
                        className="fill-[#1D4ED8] text-[10px] font-mono"
                      >
                        {sup.distanceKm}km · LT {sup.effectiveLeadTime.toFixed(1)}h
                      </text>
                    </g>
                  </g>
                );
              })}

              {/* Central Factory Hub */}
              <g transform="translate(245, 98)">
                <rect
                  width="150"
                  height="74"
                  rx="10"
                  fill="#EFF4FF"
                  stroke="#1D4ED8"
                  strokeWidth="1.5"
                />
                <text
                  x="75"
                  y="28"
                  textAnchor="middle"
                  className="fill-[#1D4ED8] text-[12px] font-semibold"
                >
                  中心敏捷制造工厂
                </text>
                <text
                  x="75"
                  y="46"
                  textAnchor="middle"
                  className="fill-[#344054] text-[10px] font-mono"
                >
                  线边看板 {metrics.kanbanCards} 张
                </text>
                <text
                  x="75"
                  y="61"
                  textAnchor="middle"
                  className="fill-[#0F766E] text-[10px] font-mono"
                >
                  单箱 {params.kanbanContainer} 件
                </text>
              </g>
            </svg>
          </div>

          {/* Supplier Table */}
          <div className="bg-white border border-[#E4E7EC] rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-[#EAECF0] flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-[15px] font-semibold text-[#182230]">
                协同供应商准时供料明细
              </h3>
              <SegmentedSlicer
                value={sortBy}
                onChange={setSortBy}
                options={[
                  { value: "jit", label: "按JIT指数排序" },
                  { value: "lead", label: "按补货提前期" },
                  { value: "freq", label: "按日配送频次" },
                ]}
              />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-[#F9FAFB] text-[#475467] border-b border-[#EAECF0]">
                  <tr>
                    <th className="text-left font-medium px-4 py-3">供应商 / 物料</th>
                    <th className="text-right font-medium px-4 py-3">距离</th>
                    <th className="text-right font-medium px-4 py-3">补货提前期</th>
                    <th className="text-right font-medium px-4 py-3">日配送频次</th>
                    <th className="text-right font-medium px-4 py-3">准时率</th>
                    <th className="text-right font-medium px-4 py-3">JIT协同分</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F2F4F7]">
                  {sortedSuppliers.map((sup) => (
                    <tr key={sup.id} className="hover:bg-[#FAFBFD]">
                      <td className="px-4 py-3">
                        <div className="font-medium text-[#182230]">{sup.name}</div>
                        <div className="text-[11px] text-[#667085]">{sup.material}</div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono-num text-[#475467]">
                        {sup.distanceKm} km
                      </td>
                      <td className="px-4 py-3 text-right font-mono-num text-[#475467]">
                        {sup.effectiveLeadTime.toFixed(1)} h
                      </td>
                      <td className="px-4 py-3 text-right font-mono-num text-[#182230]">
                        {sup.effectiveDeliveries} 次/日
                      </td>
                      <td className="px-4 py-3 text-right font-mono-num text-[#0F766E]">
                        {sup.effectiveOnTime.toFixed(1)}%
                      </td>
                      <td className="px-4 py-3 text-right font-mono-num font-semibold text-[#1D4ED8]">
                        {sup.jitScore}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Right Kanban Controls */}
        <div className="xl:col-span-4 bg-white border border-[#E4E7EC] rounded-xl p-6 space-y-5">
          <div>
            <h3 className="text-[15px] font-semibold text-[#182230]">
              看板与供料协同切片控制
            </h3>
            <p className="text-xs text-[#667085] mt-0.5">
              调整看板容器装量与安全波动因子，实时计算所需看板卡数量
            </p>
          </div>

          <ParameterSlider
            label="标准看板容器容量 (C)"
            value={params.kanbanContainer}
            min={1}
            max={80}
            step={1}
            unit="件/箱"
            onChange={(v) => onUpdateParams({ kanbanContainer: v })}
          />

          <ParameterSlider
            label="安全库存波动因子 (α)"
            value={Math.round(params.safetyFactor * 100)}
            min={5}
            max={35}
            step={1}
            unit="%"
            onChange={(v) => onUpdateParams({ safetyFactor: v / 100 })}
          />

          <ParameterSlider
            label="供应商VMI/JIS协同度"
            value={Math.round(params.supplierSyncLevel * 100)}
            min={40}
            max={98}
            step={1}
            unit="%"
            hint="压缩补货响应提前期"
            onChange={(v) => onUpdateParams({ supplierSyncLevel: v / 100 })}
          />

          <div className="p-4 rounded-lg bg-[#F9FAFB] border border-[#EAECF0] text-xs space-y-1.5 text-[#475467]">
            <div className="font-semibold text-[#182230]">双卡看板闭环机理</div>
            <p className="leading-relaxed">
              生产看板控制工位间在制品上线节奏，取料看板触发线边仓与供应商小批量高频补货。协同度越高，所需安全看板越少，库存周转越快。
            </p>
          </div>
        </div>
      </div>

      {/* Dynamic Kanban Inventory State & JIT Replenishment Batch Gantt Visualization */}
      <div className="bg-white border border-[#E4E7EC] rounded-xl p-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#EAECF0]">
          <div>
            <h3 className="text-[15px] font-semibold text-[#182230]">
              动态看板库存状态与 JIT 补货批次甘特图
            </h3>
            <p className="text-xs text-[#667085] mt-0.5">
              同步呈现线边看板容器周转状态、锯齿库存轨迹及各供应商准时补货批次时间轴，直观反映物料流转速率
            </p>
          </div>

          {/* Playback & Horizon Scrubber Controls */}
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setIsPlaying((p) => !p)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D0D5DD] bg-white text-xs font-medium text-[#182230] hover:bg-[#F9FAFB] transition-colors"
            >
              {isPlaying ? <Pause className="w-3.5 h-3.5 text-[#1D4ED8]" /> : <Play className="w-3.5 h-3.5 text-[#0F766E]" />}
              <span>{isPlaying ? "暂停推演" : "动态推演"}</span>
            </button>

            <button
              type="button"
              onClick={() => setSimHour(0)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E4E7EC] bg-[#F9FAFB] text-xs text-[#475467] hover:text-[#182230] transition-colors"
              title="重置班次时间轴"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>归零</span>
            </button>

            <SegmentedSlicer
              value={playbackSpeed}
              onChange={setPlaybackSpeed}
              options={[
                { value: "1x", label: "1× 速度" },
                { value: "2x", label: "2× 速度" },
              ]}
            />

            <div className="flex items-center gap-2 pl-2 border-l border-[#EAECF0]">
              <span className="text-[11px] text-[#667085]">班次时刻</span>
              <input
                type="range"
                min={0}
                max={totalH}
                step={0.1}
                value={Number(simHour.toFixed(1))}
                onChange={(e) => {
                  setIsPlaying(false);
                  setSimHour(Number(e.target.value));
                }}
                className="lab-slider w-24 sm:w-32 cursor-pointer"
                aria-label="调整班次推演时刻"
              />
              <span className="font-mono-num text-xs font-semibold text-[#182230] w-14 text-right">
                {simHour.toFixed(1)}h
              </span>
            </div>
          </div>
        </div>

        {/* Material Flow Velocity Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-lg bg-[#F9FAFB] border border-[#EAECF0] px-4 py-3">
            <div className="text-[11px] text-[#667085]">产线物料消耗速率</div>
            <div className="mt-1 font-mono-num text-lg font-semibold text-[#1D4ED8]">
              {kanbanDynamicState.hourlyUse.toFixed(1)}
              <span className="ml-1 text-xs font-normal text-[#667085]">件/小时</span>
            </div>
            <div className="text-[11px] text-[#667085] mt-0.5 font-mono-num">
              日均拉动 {params.dailyDemand} 件 · {params.shifts}班制
            </div>
          </div>

          <div className="rounded-lg bg-[#F9FAFB] border border-[#EAECF0] px-4 py-3">
            <div className="text-[11px] text-[#667085]">看板容器周转速率</div>
            <div className="mt-1 font-mono-num text-lg font-semibold text-[#0F766E]">
              {kanbanDynamicState.turnoverPerShift.toFixed(2)}
              <span className="ml-1 text-xs font-normal text-[#667085]">次/班</span>
            </div>
            <div className="text-[11px] text-[#667085] mt-0.5 font-mono-num">
              平均线边停留 {kanbanDynamicState.avgDwellHours.toFixed(1)} h
            </div>
          </div>

          <div className="rounded-lg bg-[#F9FAFB] border border-[#EAECF0] px-4 py-3">
            <div className="text-[11px] text-[#667085]">当前时刻线边可用库存</div>
            <div className="mt-1 font-mono-num text-lg font-semibold text-[#182230]">
              {kanbanDynamicState.liveUnits}
              <span className="ml-1 text-xs font-normal text-[#667085]">
                / {kanbanDynamicState.maxBufferUnits} 件
              </span>
            </div>
            <div className="text-[11px] text-[#667085] mt-0.5 font-mono-num">
              水位 {Math.round(kanbanDynamicState.liveFillRatio * 100)}% · 安全下限 {Math.round(Math.min(0.45, 0.15 + params.safetyFactor * 0.75) * 100)}%
            </div>
          </div>

          <div className="rounded-lg bg-[#F9FAFB] border border-[#EAECF0] px-4 py-3">
            <div className="text-[11px] text-[#667085]">实时看板三态分布</div>
            <div className="mt-1 font-mono-num text-sm font-semibold text-[#182230] flex items-center gap-2 flex-wrap">
              <span className="text-[#0F766E]">满卡 {kanbanDynamicState.fullCards}</span>
              <span className="text-[#D0D5DD]">·</span>
              <span className="text-[#1D4ED8]">消耗 {kanbanDynamicState.consumingCards}</span>
              <span className="text-[#D0D5DD]">·</span>
              <span className="text-[#B45309]">在途 {kanbanDynamicState.transitCards}</span>
            </div>
            <div className="text-[11px] text-[#667085] mt-1">
              单卡 {params.kanbanContainer} 件 · 共 {kanbanDynamicState.totalCards} 张闭环运行
            </div>
          </div>
        </div>

        {/* Upper Visual Row: Kanban Container Pool + Sawtooth Inventory Curve */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* Dynamic Kanban Bin Pool */}
          <div className="lg:col-span-7 rounded-lg border border-[#EAECF0] bg-[#FAFBFD] p-4 flex flex-col justify-between gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-[#182230]">
                动态看板容器状态池（单位容器：{params.kanbanContainer} 件/箱）
              </div>
              <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#475467]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#0F766E] inline-block" />
                  满卡待用
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#1D4ED8] inline-block" />
                  产线消耗中
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#D97706] inline-block" />
                  空卡补货在途
                </span>
              </div>
            </div>

            <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 gap-2">
              {kanbanDynamicState.slots.map((slot) => {
                const stateStyle =
                  slot.state === "full"
                    ? "border-[#99F6E4] bg-[#F0FDF9] text-[#0F766E]"
                    : slot.state === "consuming"
                    ? "border-[#93C5FD] bg-[#EFF6FF] text-[#1D4ED8]"
                    : "border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]";
                const stateText =
                  slot.state === "full"
                    ? "满卡"
                    : slot.state === "consuming"
                    ? `${slot.fillPct}%`
                    : "在途";

                return (
                  <div
                    key={slot.index}
                    className={`rounded-md border px-2 py-1.5 flex flex-col justify-between gap-1 transition-colors ${stateStyle}`}
                  >
                    <div className="flex items-center justify-between text-[10px] font-mono-num">
                      <span className="font-semibold">K{String(slot.index).padStart(2, "0")}</span>
                      <span>{stateText}</span>
                    </div>
                    <div className="w-full h-1.5 rounded-xs bg-white/80 overflow-hidden border border-black/5">
                      <div
                        className="h-full transition-all duration-150"
                        style={{
                          width: `${slot.fillPct}%`,
                          backgroundColor:
                            slot.state === "full"
                              ? "#0F766E"
                              : slot.state === "consuming"
                              ? "#1D4ED8"
                              : "#D97706",
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            {kanbanDynamicState.totalCards > 24 ? (
              <div className="text-[11px] text-[#667085]">
                注：当前总看板数为 {kanbanDynamicState.totalCards} 张，上方网格按比例抽样展示 24 个容器槽位状态。
              </div>
            ) : null}
          </div>

          {/* Sawtooth Line-Side Buffer Trajectory */}
          <div className="lg:col-span-5 rounded-lg border border-[#EAECF0] bg-[#FAFBFD] p-4 flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2 mb-1">
              <div className="text-xs font-semibold text-[#182230]">
                线边动态库存锯齿流转曲线
              </div>
              <span className="text-[11px] font-mono-num text-[#667085]">
                上限 {kanbanDynamicState.maxBufferUnits} 件
              </span>
            </div>

            <svg viewBox={`0 0 ${sawW} ${sawH}`} className="w-full h-auto overflow-visible">
              {/* Horizontal guidelines */}
              {[0.25, 0.5, 0.75, 1].map((frac) => {
                const val = Math.round(kanbanDynamicState.maxBufferUnits * frac);
                const y = sawY(val);
                return (
                  <g key={frac}>
                    <line
                      x1={sawPadL}
                      y1={y}
                      x2={sawW - sawPadR}
                      y2={y}
                      stroke="#E4E7EC"
                      strokeDasharray="3 3"
                      strokeWidth="1"
                    />
                    <text
                      x={sawPadL - 5}
                      y={y + 3}
                      textAnchor="end"
                      className="fill-[#98A2B3] text-[9px] font-mono"
                    >
                      {val}
                    </text>
                  </g>
                );
              })}

              {/* Safety stock threshold */}
              {(() => {
                const safetyUnits =
                  kanbanDynamicState.maxBufferUnits *
                  Math.min(0.45, 0.15 + params.safetyFactor * 0.75);
                const sy = sawY(safetyUnits);
                return (
                  <line
                    x1={sawPadL}
                    y1={sy}
                    x2={sawW - sawPadR}
                    y2={sy}
                    stroke="#D97706"
                    strokeWidth="1"
                    strokeDasharray="4 3"
                  />
                );
              })()}

              {/* Sawtooth line */}
              <polyline
                fill="none"
                stroke="#0F766E"
                strokeWidth="1.8"
                strokeLinejoin="round"
                points={sawPolyline}
              />

              {/* Live playhead marker */}
              <line
                x1={sawX(simHour)}
                y1={sawPadT}
                x2={sawX(simHour)}
                y2={sawPadT + sawPlotH}
                stroke="#182230"
                strokeWidth="1.2"
              />
              <circle
                cx={sawX(simHour)}
                cy={sawY(kanbanDynamicState.liveUnits)}
                r="4"
                fill="#1D4ED8"
                stroke="#FFFFFF"
                strokeWidth="1.5"
              />

              {/* X-axis endpoints */}
              <text x={sawPadL} y={sawH - 5} className="fill-[#98A2B3] text-[9px] font-mono">
                0h
              </text>
              <text
                x={sawW - sawPadR}
                y={sawH - 5}
                textAnchor="end"
                className="fill-[#98A2B3] text-[9px] font-mono"
              >
                {totalH}h
              </text>
            </svg>

            <div className="flex items-center justify-between text-[11px] text-[#667085] mt-1">
              <span>绿色实线：消耗回落与JIT准时补货回升</span>
              <span className="text-[#B45309]">橙虚线：安全触发水位</span>
            </div>
          </div>
        </div>

        {/* JIT Replenishment Batch Gantt Chart */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold text-[#182230]">
              JIT 准时补货批次甘特图（全班次 {totalH} 小时时间窗 · 悬停或点击批次查看流转详情）
            </div>
            <div className="flex flex-wrap items-center gap-4 text-[11px] text-[#475467]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-2 rounded-xs bg-[#2563EB] inline-block" />
                备货与在途配送
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-2 rounded-xs bg-[#D97706] inline-block" />
                当前正在执行批次
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-2 rounded-xs bg-[#0F766E] inline-block" />
                线边卸货入库上架
              </span>
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-[#EAECF0] bg-[#FAFBFD]">
            <svg
              viewBox={`0 0 ${ganttW} ${ganttH}`}
              className="w-full min-w-[720px] h-auto select-none"
            >
              {/* Header bar */}
              <rect x="0" y="0" width={ganttW} height={ganttPadT} fill="#F2F4F7" />
              <text
                x="14"
                y="19"
                className="fill-[#344054] text-[10px] font-semibold"
              >
                物料 / 供应商 · 流转速率
              </text>

              {/* Shift boundary lines when multi-shift */}
              {Array.from({ length: Math.max(0, params.shifts - 1) }).map((_, idx) => {
                const boundaryH = (idx + 1) * params.shiftHours;
                if (boundaryH >= totalH) return null;
                const bx = hourToX(boundaryH);
                return (
                  <line
                    key={`shift-${idx}`}
                    x1={bx}
                    y1={ganttPadT}
                    x2={bx}
                    y2={ganttH - 24}
                    stroke="#94A3B8"
                    strokeWidth="1.2"
                    strokeDasharray="4 3"
                  />
                );
              })}

              {/* Hourly gridlines */}
              {hourTicks.map((h) => {
                const x = hourToX(h);
                return (
                  <g key={`tick-${h}`}>
                    <line
                      x1={x}
                      y1={ganttPadT}
                      x2={x}
                      y2={ganttH - 22}
                      stroke="#E4E7EC"
                      strokeWidth="1"
                    />
                    <text
                      x={x}
                      y={ganttH - 7}
                      textAnchor="middle"
                      className="fill-[#667085] text-[10px] font-mono"
                    >
                      {h}h
                    </text>
                  </g>
                );
              })}

              {/* Supplier Rows */}
              {supplierSchedules.map((row, idx) => {
                const yTop = ganttPadT + idx * ganttRowH;
                const barY = yTop + 11;
                const barH = 20;

                return (
                  <g key={row.supplier.id}>
                    <line
                      x1="0"
                      y1={yTop + ganttRowH}
                      x2={ganttW}
                      y2={yTop + ganttRowH}
                      stroke="#EAECF0"
                      strokeWidth="1"
                    />
                    <text
                      x="14"
                      y={yTop + 17}
                      className="fill-[#182230] text-[11px] font-semibold"
                    >
                      {row.supplier.material.slice(0, 12)}
                    </text>
                    <text
                      x="14"
                      y={yTop + 32}
                      className="fill-[#667085] text-[10px] font-mono"
                    >
                      {row.effectiveTrips}班 · {row.lotUnits}件/批 · {row.flowRatePerHour.toFixed(1)}件/h
                    </text>

                    {/* Batch bars */}
                    {row.batches.map((b) => {
                      const xDepart = hourToX(b.departHour);
                      const xArrive = hourToX(b.arriveHour);
                      const xDockEnd = hourToX(b.dockEndHour);
                      const transitW = Math.max(8, xArrive - xDepart);
                      const dockW = Math.max(5, xDockEnd - xArrive);
                      const isActive = simHour >= b.departHour && simHour <= b.dockEndHour;
                      const isSelected = selectedBatch?.id === b.id;

                      return (
                        <g
                          key={b.id}
                          className="cursor-pointer"
                          onMouseEnter={() => setSelectedBatchId(b.id)}
                          onClick={() => setSelectedBatchId(b.id)}
                        >
                          {/* Transit / Prep segment */}
                          <rect
                            x={xDepart}
                            y={barY}
                            width={transitW}
                            height={barH}
                            rx="3"
                            fill={isActive ? "#D97706" : "#2563EB"}
                            fillOpacity={isActive ? "0.92" : "0.78"}
                            stroke={isSelected ? "#182230" : "none"}
                            strokeWidth={isSelected ? "1.5" : "0"}
                          />
                          {/* Line-side dock unload & shelf replenishment cap */}
                          <rect
                            x={xArrive}
                            y={barY}
                            width={dockW}
                            height={barH}
                            rx="2"
                            fill="#0F766E"
                            fillOpacity="0.92"
                          />
                          {transitW >= 24 ? (
                            <text
                              x={xDepart + transitW / 2}
                              y={barY + 13}
                              textAnchor="middle"
                              className="fill-white text-[9px] font-mono font-semibold pointer-events-none"
                            >
                              B{b.batchIndex}
                            </text>
                          ) : null}
                        </g>
                      );
                    })}
                  </g>
                );
              })}

              {/* Live Moving Playhead */}
              {(() => {
                const px = hourToX(simHour);
                return (
                  <g className="pointer-events-none">
                    <line
                      x1={px}
                      y1={ganttPadT}
                      x2={px}
                      y2={ganttH - 22}
                      stroke="#182230"
                      strokeWidth="1.5"
                    />
                    <rect
                      x={Math.min(ganttW - 56, Math.max(ganttPadL, px - 24))}
                      y={4}
                      width="48"
                      height="20"
                      rx="4"
                      fill="#182230"
                    />
                    <text
                      x={Math.min(ganttW - 32, Math.max(ganttPadL + 24, px))}
                      y={17.5}
                      textAnchor="middle"
                      className="fill-white text-[10px] font-mono font-semibold"
                    >
                      {simHour.toFixed(1)}h
                    </text>
                  </g>
                );
              })()}
            </svg>
          </div>

          {/* Selected / Active Batch Telemetry Readout */}
          <div className="rounded-lg bg-[#F9FAFB] border border-[#EAECF0] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#475467]">
            {selectedBatch ? (
              <>
                <div>
                  <span className="font-semibold text-[#182230]">
                    批次 {selectedBatch.id} · {selectedBatch.material}
                  </span>
                  <span className="ml-2 text-[#667085]">({selectedBatch.supplierName})</span>
                </div>
                <div className="font-mono-num text-[#344054] flex flex-wrap items-center gap-3">
                  <span>在途：{selectedBatch.departHour.toFixed(1)}h → {selectedBatch.arriveHour.toFixed(1)}h</span>
                  <span>上架结束：{selectedBatch.dockEndHour.toFixed(1)}h</span>
                  <span>批量：{selectedBatch.lotUnits} 件（{selectedBatch.kanbanBoxes} 看板箱）</span>
                  <span className="text-[#0F766E] font-semibold">
                    流转速率：{selectedBatch.flowRatePerHour.toFixed(1)} 件/h
                  </span>
                </div>
              </>
            ) : (
              <span>
                提示：将鼠标悬停或点击上方甘特图中的任意补货批次条，可检视发车/到达时间窗、看板箱数与物料流转速率；拖动右上方“供应商VMI/JIS协同度”滑块可实时观察补货频次加密与在途周期缩短。
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

