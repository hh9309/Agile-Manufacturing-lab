import React from "react";
import { Minus, Plus, RotateCcw } from "lucide-react";
import { IndustryCase, LabMetrics, LabParameters, StationComputed } from "../../types/lab";
import { MetricStrip, ParameterSlider, SegmentedSlicer } from "../LabUI";

interface Props {
  industry: IndustryCase;
  params: LabParameters;
  stations: StationComputed[];
  metrics: LabMetrics;
  stationOverrides: Record<string, { machines?: number; operators?: number }>;
  onUpdateParams: (patch: Partial<LabParameters>) => void;
  onUpdateStation: (stationId: string, field: "machines" | "operators", delta: number) => void;
  onResetStations: () => void;
}

export function Module04Capacity({
  industry,
  params,
  stations,
  metrics,
  onUpdateParams,
  onUpdateStation,
  onResetStations,
}: Props) {
  const totalMachines = stations.reduce((acc, s) => acc + s.machines, 0);
  const totalOperators = stations.reduce((acc, s) => acc + s.operators, 0);
  const maxBarSec = Math.max(
    metrics.taktTimeSec * 1.15,
    ...stations.map((s) => s.effectiveCycleSec)
  );

  return (
    <div className="space-y-6">
      <MetricStrip
        items={[
          {
            label: "有效日总产能",
            value: Math.round(metrics.dailyCapacity).toString(),
            unit: "件/天",
            note: `需求 ${params.dailyDemand} 件/天`,
            tone: metrics.dailyCapacity >= params.dailyDemand ? "good" : "alert",
          },
          {
            label: "瓶颈工位负荷率",
            value: metrics.bottleneckUtilPct.toFixed(1),
            unit: "%",
            note: metrics.bottleneckStationName,
            tone: metrics.bottleneckUtilPct <= 95 ? "good" : "alert",
          },
          {
            label: "产线资源总规模",
            value: `${totalMachines}机 / ${totalOperators}人`,
            note: `${params.shifts} 班制 · 单班 ${params.shiftHours}h`,
          },
          {
            label: "线体平衡效率 (LOB)",
            value: metrics.lineBalancePct.toFixed(1),
            unit: "%",
            note: "目标 ≥ 80% 为高均衡产线",
            tone: metrics.lineBalancePct >= 80 ? "good" : "warn",
          },
        ]}
      />

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Station Load Visualization & Interactive Allocation Table */}
        <div className="xl:col-span-8 space-y-6">
          <div className="bg-white border border-[#E4E7EC] rounded-xl p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
              <div>
                <h3 className="text-[15px] font-semibold text-[#182230]">
                  各工位有效节拍与 Takt 节拍对比图
                </h3>
                <p className="text-xs text-[#667085] mt-0.5">
                  红色虚线为客户需求节拍（{metrics.taktTimeSec.toFixed(1)}s），超出虚线的工位构成交付瓶颈
                </p>
              </div>
              <button
                type="button"
                onClick={onResetStations}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#475467] hover:text-[#182230] px-3 py-1.5 rounded-lg border border-[#D0D5DD] bg-white"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>恢复默认工位配置</span>
              </button>
            </div>

            <div className="relative space-y-3.5 pt-2">
              {stations.map((s) => {
                const barPct = Math.min(100, (s.effectiveCycleSec / maxBarSec) * 100);
                const taktPct = Math.min(100, (metrics.taktTimeSec / maxBarSec) * 100);
                const overTakt = s.effectiveCycleSec > metrics.taktTimeSec;
                return (
                  <div key={s.id} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-[#182230]">{s.name}</span>
                        {s.isBottleneck ? (
                          <span className="text-[11px] font-medium text-[#B91C1C]">
                            · 瓶颈约束
                          </span>
                        ) : null}
                      </div>
                      <span className="font-mono-num text-[#344054]">
                        {s.effectiveCycleSec.toFixed(1)}s ({s.utilizationPct.toFixed(0)}%)
                      </span>
                    </div>
                    <div className="relative h-6 rounded-md bg-[#F2F4F7] overflow-hidden">
                      <div
                        className={`h-full rounded-md transition-all duration-200 ${
                          overTakt
                            ? "bg-[#DC2626]/80"
                            : s.isBottleneck
                            ? "bg-[#D97706]/85"
                            : "bg-[#2563EB]/80"
                        }`}
                        style={{ width: `${barPct}%` }}
                      />
                      <div
                        className="absolute top-0 bottom-0 w-0.5 bg-[#B91C1C] z-10"
                        style={{ left: `${taktPct}%` }}
                        title={`Takt Time: ${metrics.taktTimeSec.toFixed(1)}s`}
                      />
                    </div>
                  </div>
                );
              })}
              <div className="text-[11px] text-[#667085] pt-1 flex items-center justify-between">
                <span>行业产线：{industry.name}</span>
                <span>竖线标记：客户节拍 TT = {metrics.taktTimeSec.toFixed(1)}s</span>
              </div>
            </div>
          </div>

          {/* Interactive Resource Allocation Grid */}
          <div className="bg-white border border-[#E4E7EC] rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-[#EAECF0]">
              <h3 className="text-[15px] font-semibold text-[#182230]">
                工位设备与多能工人数动态调配
              </h3>
              <p className="text-xs text-[#667085] mt-0.5">
                点击增减瓶颈工位的设备台数或操作工人数，实时求解产线平衡率提升幅度
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-[#F9FAFB] text-[#475467] border-b border-[#EAECF0]">
                  <tr>
                    <th className="text-left font-medium px-4 py-3">工位名称</th>
                    <th className="text-center font-medium px-3 py-3">设备台数</th>
                    <th className="text-center font-medium px-3 py-3">操作人员</th>
                    <th className="text-right font-medium px-4 py-3">有效周期</th>
                    <th className="text-right font-medium px-4 py-3">日产能</th>
                    <th className="text-right font-medium px-4 py-3">负荷率</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F2F4F7]">
                  {stations.map((s) => (
                    <tr key={s.id} className="hover:bg-[#FAFBFD]">
                      <td className="px-4 py-3">
                        <div className="font-medium text-[#182230]">{s.name}</div>
                        <div className="text-[11px] text-[#667085]">{s.processType}</div>
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex items-center justify-center gap-2">
                          <button
                            type="button"
                            onClick={() => onUpdateStation(s.id, "machines", -1)}
                            className="w-6 h-6 rounded border border-[#D0D5DD] flex items-center justify-center hover:bg-[#F2F4F7] text-[#344054]"
                            aria-label={`减少${s.name}设备`}
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="font-mono-num w-5 text-center font-semibold text-[#182230]">
                            {s.machines}
                          </span>
                          <button
                            type="button"
                            onClick={() => onUpdateStation(s.id, "machines", 1)}
                            className="w-6 h-6 rounded border border-[#D0D5DD] flex items-center justify-center hover:bg-[#F2F4F7] text-[#344054]"
                            aria-label={`增加${s.name}设备`}
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex items-center justify-center gap-2">
                          <button
                            type="button"
                            onClick={() => onUpdateStation(s.id, "operators", -1)}
                            className="w-6 h-6 rounded border border-[#D0D5DD] flex items-center justify-center hover:bg-[#F2F4F7] text-[#344054]"
                            aria-label={`减少${s.name}人员`}
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="font-mono-num w-5 text-center font-semibold text-[#182230]">
                            {s.operators}
                          </span>
                          <button
                            type="button"
                            onClick={() => onUpdateStation(s.id, "operators", 1)}
                            className="w-6 h-6 rounded border border-[#D0D5DD] flex items-center justify-center hover:bg-[#F2F4F7] text-[#344054]"
                            aria-label={`增加${s.name}人员`}
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono-num text-[#182230]">
                        {s.effectiveCycleSec.toFixed(1)}s
                      </td>
                      <td className="px-4 py-3 text-right font-mono-num text-[#475467]">
                        {Math.round(s.dailyCapacity)}件
                      </td>
                      <td
                        className={`px-4 py-3 text-right font-mono-num font-semibold ${
                          s.utilizationPct > 100
                            ? "text-[#B91C1C]"
                            : s.isBottleneck
                            ? "text-[#B45309]"
                            : "text-[#0F766E]"
                        }`}
                      >
                        {s.utilizationPct.toFixed(1)}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Right Shift & Flexibility Controls */}
        <div className="xl:col-span-4 bg-white border border-[#E4E7EC] rounded-xl p-6 space-y-5">
          <div>
            <h3 className="text-[15px] font-semibold text-[#182230]">
              班次工时与柔性能力配置
            </h3>
            <p className="text-xs text-[#667085] mt-0.5">
              联合调节班次制度、多能工柔性度与快速换模 SMED
            </p>
          </div>

          <div className="space-y-2">
            <div className="text-[13px] font-medium text-[#344054]">生产班制切片</div>
            <SegmentedSlicer
              value={String(params.shifts)}
              onChange={(v) => onUpdateParams({ shifts: Number(v) })}
              options={[
                { value: "1", label: "单班制 (1S)" },
                { value: "2", label: "两班制 (2S)" },
                { value: "3", label: "三班连转 (3S)" },
              ]}
            />
          </div>

          <ParameterSlider
            label="单班有效工时"
            value={params.shiftHours}
            min={6}
            max={12}
            step={0.5}
            unit="小时"
            onChange={(v) => onUpdateParams({ shiftHours: v })}
          />

          <ParameterSlider
            label="多能工与工装柔性度"
            value={Math.round(params.flexibility * 100)}
            min={25}
            max={98}
            step={1}
            unit="%"
            hint="提升人工工位协同与快换减损"
            onChange={(v) => onUpdateParams({ flexibility: v / 100 })}
          />

          <ParameterSlider
            label="SMED 换模时间"
            value={params.setupMinutes}
            min={2}
            max={90}
            step={1}
            unit="分钟"
            onChange={(v) => onUpdateParams({ setupMinutes: v })}
          />
        </div>
      </div>
    </div>
  );
}
