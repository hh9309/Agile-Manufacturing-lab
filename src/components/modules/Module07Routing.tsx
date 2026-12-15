import React, { useMemo, useState } from "react";
import { IndustryCase, LabMetrics, LabParameters, StationComputed } from "../../types/lab";
import { MetricStrip, SegmentedSlicer } from "../LabUI";

interface Props {
  industry: IndustryCase;
  params: LabParameters;
  stations: StationComputed[];
  metrics: LabMetrics;
}

type DispatchRule = "SPT" | "EDD" | "CR" | "TOC";

interface OrderJob {
  id: string;
  productCode: string;
  productName: string;
  qty: number;
  dueMin: number;
  priorityWeight: number;
  cycleScale: number;
  color: string;
}

const JOB_COLORS = [
  "#1D4ED8",
  "#0F766E",
  "#D97706",
  "#4338CA",
  "#0369A1",
  "#475467",
];

export function Module07Routing({ industry, params, stations, metrics }: Props) {
  const [rule, setRule] = useState<DispatchRule>("TOC");
  const [selectedJobId, setSelectedJobId] = useState<string>("ORD-101");

  // Build 6 representative production orders from the current industry products
  const jobs: OrderJob[] = useMemo(() => {
    const prods = industry.products;
    return [0, 1, 2, 0, 1, 2].map((pIdx, idx) => {
      const p = prods[pIdx % prods.length];
      const qty = Math.max(1, Math.round(params.batchSize * (0.7 + (idx % 3) * 0.25)));
      return {
        id: `ORD-${101 + idx}`,
        productCode: p.code,
        productName: p.name,
        qty,
        dueMin: 180 + (5 - (idx % 4)) * 75,
        priorityWeight: idx % 2 === 0 ? 1.2 : 1.0,
        cycleScale: p.cycleMultiplier,
        color: JOB_COLORS[idx % JOB_COLORS.length],
      };
    });
  }, [industry.products, params.batchSize]);

  // Sequence jobs by selected dispatching rule & compute flow-shop Gantt bars
  const ganttData = useMemo(() => {
    const scored = jobs.map((job) => {
      const totalProcMin = stations.reduce(
        (acc, s) => acc + (s.effectiveCycleSec * job.cycleScale * job.qty) / 60,
        0
      );
      const cr = job.dueMin / Math.max(1, totalProcMin);
      const botStation = stations.find((s) => s.isBottleneck) ?? stations[0];
      const botMin = (botStation.effectiveCycleSec * job.cycleScale * job.qty) / 60;
      return { job, totalProcMin, cr, botMin };
    });

    const ordered = [...scored].sort((a, b) => {
      if (rule === "SPT") return a.totalProcMin - b.totalProcMin;
      if (rule === "EDD") return a.job.dueMin - b.job.dueMin;
      if (rule === "CR") return a.cr - b.cr;
      // TOC: prioritize shortest bottleneck load + earliest due tie-breaker
      return a.botMin * 0.6 + a.job.dueMin * 0.4 - (b.botMin * 0.6 + b.job.dueMin * 0.4);
    });

    // Flow-shop scheduling across the 5 stations
    const machineFreeAt: Record<string, number> = {};
    stations.forEach((s) => {
      machineFreeAt[s.id] = 0;
    });

    const blocks: {
      jobId: string;
      productCode: string;
      stationId: string;
      startMin: number;
      endMin: number;
      color: string;
    }[] = [];

    const jobSummaries: {
      job: OrderJob;
      startMin: number;
      finishMin: number;
      tardyMin: number;
    }[] = [];

    const setupBetweenJobs =
      rule === "TOC"
        ? params.setupMinutes * (1 - params.flexibility * 0.65)
        : params.setupMinutes * (1 - params.flexibility * 0.45);

    ordered.forEach(({ job }, jIdx) => {
      let prevStationEnd = 0;
      let firstStart = 0;
      stations.forEach((st, sIdx) => {
        const procMin = Math.max(
          2,
          (st.effectiveCycleSec * job.cycleScale * job.qty) / 60
        );
        const setupPad = jIdx > 0 ? setupBetweenJobs * 0.35 : 0;
        const start = Math.max(machineFreeAt[st.id] + setupPad, prevStationEnd);
        const end = start + procMin;
        if (sIdx === 0) firstStart = start;
        machineFreeAt[st.id] = end;
        prevStationEnd = end;
        blocks.push({
          jobId: job.id,
          productCode: job.productCode,
          stationId: st.id,
          startMin: start,
          endMin: end,
          color: job.color,
        });
      });

      jobSummaries.push({
        job,
        startMin: firstStart,
        finishMin: prevStationEnd,
        tardyMin: Math.max(0, prevStationEnd - job.dueMin),
      });
    });

    const makespanMin = Math.max(...blocks.map((b) => b.endMin), 1);
    const totalTardy = jobSummaries.reduce((acc, j) => acc + j.tardyMin, 0);
    const onTimeCount = jobSummaries.filter((j) => j.tardyMin <= 0.1).length;
    const avgWait =
      jobSummaries.reduce((acc, j) => acc + j.startMin, 0) / jobSummaries.length;

    return { blocks, jobSummaries, makespanMin, totalTardy, onTimeCount, avgWait };
  }, [jobs, stations, rule, params.setupMinutes, params.flexibility]);

  const activeSummary =
    ganttData.jobSummaries.find((s) => s.job.id === selectedJobId) ??
    ganttData.jobSummaries[0];

  return (
    <div className="space-y-6">
      <MetricStrip
        items={[
          {
            label: "总完工时间 (Makespan)",
            value: ganttData.makespanMin.toFixed(0),
            unit: "分钟",
            note: `调度规则：${rule} 算法`,
          },
          {
            label: "批次订单准时数",
            value: `${ganttData.onTimeCount} / ${ganttData.jobSummaries.length}`,
            note:
              ganttData.totalTardy > 0
                ? `累计拖期 ${ganttData.totalTardy.toFixed(0)} 分钟`
                : "全部订单准时完工",
            tone: ganttData.totalTardy <= 5 ? "good" : "warn",
          },
          {
            label: "平均上线等待时间",
            value: ganttData.avgWait.toFixed(1),
            unit: "分钟",
            note: "含工位换型衔接耗时",
          },
          {
            label: "瓶颈核心保护工位",
            value: metrics.bottleneckStationName,
            note: `负荷率 ${metrics.bottleneckUtilPct.toFixed(1)}%`,
          },
        ]}
      />

      {/* Rule Slicer */}
      <div className="bg-white border border-[#E4E7EC] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-[15px] font-semibold text-[#182230]">
            智能工艺派工规则切片
          </h3>
          <p className="text-xs text-[#667085] mt-0.5">
            切换不同调度启发式规则，动态重排 5 道工序甘特图并对比总完工时间
          </p>
        </div>
        <SegmentedSlicer<DispatchRule>
          value={rule}
          onChange={setRule}
          options={[
            { value: "TOC", label: "TOC 瓶颈保护" },
            { value: "SPT", label: "SPT 最短工时" },
            { value: "EDD", label: "EDD 最早交期" },
            { value: "CR", label: "CR 最小临界比" },
          ]}
        />
      </div>

      {/* Multi-Station Gantt Chart */}
      <div className="bg-white border border-[#E4E7EC] rounded-xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <div>
            <h3 className="text-[15px] font-semibold text-[#182230]">
              多工序流水车间调度甘特图
            </h3>
            <p className="text-xs text-[#667085] mt-0.5">
              点击任意工单色块查看工序流转起止时间与交期裕量（当前工单：{activeSummary.job.id}）
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs">
            {jobs.map((j) => (
              <button
                key={j.id}
                type="button"
                onClick={() => setSelectedJobId(j.id)}
                className={`inline-flex items-center gap-1.5 px-2 py-1 rounded border text-xs font-mono-num transition-colors ${
                  selectedJobId === j.id
                    ? "border-[#1D4ED8] bg-[#EFF4FF] text-[#1D4ED8] font-semibold"
                    : "border-[#EAECF0] text-[#475467] hover:bg-[#F9FAFB]"
                }`}
              >
                <span
                  className="w-2 h-2 rounded-xs"
                  style={{ backgroundColor: j.color }}
                />
                <span>{j.id}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-3">
          {stations.map((st) => {
            const stBlocks = ganttData.blocks.filter((b) => b.stationId === st.id);
            return (
              <div key={st.id} className="grid grid-cols-12 gap-3 items-center">
                <div className="col-span-12 md:col-span-3 text-xs">
                  <div className="font-medium text-[#182230] truncate">
                    {st.name}
                  </div>
                  <div className="text-[11px] text-[#667085] font-mono-num">
                    {st.isBottleneck ? "瓶颈工序 · " : ""}
                    {st.machines}机 / {st.effectiveCycleSec.toFixed(0)}s
                  </div>
                </div>
                <div className="col-span-12 md:col-span-9 relative h-9 rounded-md bg-[#F5F7FA] border border-[#EAECF0] overflow-hidden">
                  {stBlocks.map((blk) => {
                    const leftPct = (blk.startMin / ganttData.makespanMin) * 100;
                    const widthPct = Math.max(
                      1.5,
                      ((blk.endMin - blk.startMin) / ganttData.makespanMin) * 100
                    );
                    const isSelected = blk.jobId === selectedJobId;
                    return (
                      <button
                        key={`${st.id}-${blk.jobId}`}
                        type="button"
                        onClick={() => setSelectedJobId(blk.jobId)}
                        style={{
                          left: `${leftPct}%`,
                          width: `${widthPct}%`,
                          backgroundColor: blk.color,
                          opacity: isSelected ? 1 : 0.72,
                        }}
                        title={`${blk.jobId} (${blk.productCode}): ${blk.startMin.toFixed(0)}m - ${blk.endMin.toFixed(0)}m`}
                        className={`absolute top-1 bottom-1 rounded-xs text-[10px] font-mono-num text-white flex items-center justify-center overflow-hidden transition-opacity ${
                          isSelected ? "ring-2 ring-[#182230]/40 z-10" : ""
                        }`}
                      >
                        <span className="truncate px-1">{blk.jobId.replace("ORD-", "#")}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
          <div className="grid grid-cols-12 gap-3 pt-1">
            <div className="hidden md:block md:col-span-3" />
            <div className="col-span-12 md:col-span-9 flex justify-between text-[11px] font-mono-num text-[#667085]">
              <span>0 min</span>
              <span>{Math.round(ganttData.makespanMin * 0.25)} min</span>
              <span>{Math.round(ganttData.makespanMin * 0.5)} min</span>
              <span>{Math.round(ganttData.makespanMin * 0.75)} min</span>
              <span>{Math.round(ganttData.makespanMin)} min</span>
            </div>
          </div>
        </div>
      </div>

      {/* Dispatch Queue Table */}
      <div className="bg-white border border-[#E4E7EC] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#EAECF0] flex items-center justify-between">
          <h3 className="text-[15px] font-semibold text-[#182230]">
            工单排程队列明细 ({rule})
          </h3>
          <span className="text-xs text-[#667085]">
            选中工单：{activeSummary.job.id} · {activeSummary.job.productName}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-[#F9FAFB] text-[#475467] border-b border-[#EAECF0]">
              <tr>
                <th className="text-left font-medium px-4 py-3">工单号</th>
                <th className="text-left font-medium px-4 py-3">产品型号</th>
                <th className="text-right font-medium px-4 py-3">批量</th>
                <th className="text-right font-medium px-4 py-3">开始时刻</th>
                <th className="text-right font-medium px-4 py-3">完工时刻</th>
                <th className="text-right font-medium px-4 py-3">目标交期</th>
                <th className="text-right font-medium px-4 py-3">交期状态</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F2F4F7]">
              {ganttData.jobSummaries.map((row) => (
                <tr
                  key={row.job.id}
                  onClick={() => setSelectedJobId(row.job.id)}
                  className={`cursor-pointer ${
                    row.job.id === selectedJobId ? "bg-[#EFF4FF]/60" : "hover:bg-[#FAFBFD]"
                  }`}
                >
                  <td className="px-4 py-3 font-mono-num font-semibold text-[#182230]">
                    {row.job.id}
                  </td>
                  <td className="px-4 py-3 text-[#344054]">
                    {row.job.productCode} · {row.job.productName}
                  </td>
                  <td className="px-4 py-3 text-right font-mono-num text-[#475467]">
                    {row.job.qty} 件
                  </td>
                  <td className="px-4 py-3 text-right font-mono-num text-[#475467]">
                    {row.startMin.toFixed(0)} min
                  </td>
                  <td className="px-4 py-3 text-right font-mono-num text-[#182230] font-medium">
                    {row.finishMin.toFixed(0)} min
                  </td>
                  <td className="px-4 py-3 text-right font-mono-num text-[#475467]">
                    {row.job.dueMin} min
                  </td>
                  <td
                    className={`px-4 py-3 text-right font-mono-num font-medium ${
                      row.tardyMin > 0.1 ? "text-[#B91C1C]" : "text-[#0F766E]"
                    }`}
                  >
                    {row.tardyMin > 0.1
                      ? `延误 ${row.tardyMin.toFixed(0)}m`
                      : `提前 ${(row.job.dueMin - row.finishMin).toFixed(0)}m`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
