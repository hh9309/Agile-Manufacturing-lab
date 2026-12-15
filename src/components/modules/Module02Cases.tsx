import React, { useEffect, useMemo, useState } from "react";
import { ArrowRight, Check, Download } from "lucide-react";
import { INDUSTRY_CASES } from "../../data/industryCases";
import { IndustryCase, IndustryId } from "../../types/lab";
import { computeLabState } from "../../utils/manufacturingModel";
import { exportCaseRawCsv, exportCaseRawJson } from "../../utils/reportExport";
import { SegmentedSlicer } from "../LabUI";

interface Props {
  activeIndustry: IndustryId;
  onSelectIndustry: (id: IndustryId) => void;
  onNavigateToLab: () => void;
}

type SectorFilter = "all" | "discrete" | "fast";

export function Module02Cases({
  activeIndustry,
  onSelectIndustry,
  onNavigateToLab,
}: Props) {
  const [filter, setFilter] = useState<SectorFilter>("all");
  const [inspectId, setInspectId] = useState<IndustryId>(activeIndustry);

  useEffect(() => {
    setInspectId(activeIndustry);
  }, [activeIndustry]);

  const filteredCases = useMemo(() => {
    if (filter === "all") return INDUSTRY_CASES;
    if (filter === "discrete") {
      return INDUSTRY_CASES.filter((c) =>
        ["auto", "equipment", "appliance"].includes(c.id)
      );
    }
    return INDUSTRY_CASES.filter((c) =>
      ["electronics", "apparel", "custom"].includes(c.id)
    );
  }, [filter]);

  const inspectedCase: IndustryCase =
    INDUSTRY_CASES.find((c) => c.id === inspectId) ?? INDUSTRY_CASES[0];

  const [compareIds, setCompareIds] = useState<IndustryId[]>(() => {
    const defaults: IndustryId[] = [activeIndustry, "apparel", "equipment"];
    return Array.from(new Set(defaults)).slice(0, 3);
  });

  const caseBenchmarks = useMemo(() => {
    return INDUSTRY_CASES.map((c) => {
      const res = computeLabState(c, c.defaultParams);
      const otdScore = Math.min(99, Math.max(40, ((res.metrics.otdPct - 82) / 18) * 40 + 58));
      const lobScore = Math.min(99, res.metrics.lineBalancePct);
      const turnScore = Math.min(98, (res.metrics.inventoryTurnover / 38) * 95);
      const flexScore = c.defaultParams.flexibility * 100;
      const resilienceScore = Math.min(
        98,
        Math.max(45, 92 - c.defaultParams.demandVolatilityPct * 0.7 + flexScore * 0.22)
      );
      return {
        id: c.id,
        shortName: c.shortName,
        otd: res.metrics.otdPct,
        lob: res.metrics.lineBalancePct,
        turnover: res.metrics.inventoryTurnover,
        flex: flexScore,
        radar: [
          Math.round(otdScore),
          Math.round(lobScore),
          Math.round(turnScore),
          Math.round(flexScore),
          Math.round(resilienceScore),
        ],
      };
    });
  }, []);

  const toggleCompareId = (id: IndustryId) => {
    setCompareIds((prev) => {
      if (prev.includes(id)) {
        return prev.length > 1 ? prev.filter((x) => x !== id) : prev;
      }
      return [...prev.slice(-2), id];
    });
  };

  const radarColors = ["#1D4ED8", "#0F766E", "#D97706"];
  const radarAxes = [
    "准时交付力",
    "产线平衡率",
    "库存周转力",
    "换模柔性度",
    "抗波动韧性",
  ];

  return (
    <div className="space-y-6">
      {/* Top Sector Slicer & Summary Bar */}
      <div className="bg-white border border-[#E4E7EC] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-[15px] font-semibold text-[#182230]">
            六大行业敏捷制造标杆案例矩阵
          </h3>
          <p className="text-xs text-[#667085] mt-0.5">
            筛选制造类型并查看产线工艺参数，支持一键切换为当前全局实验基准工况
          </p>
        </div>
        <SegmentedSlicer
          value={filter}
          onChange={setFilter}
          options={[
            { value: "all", label: "全部 6 类行业" },
            { value: "discrete", label: "重型/模块化装配" },
            { value: "fast", label: "高频快反/定制" },
          ]}
        />
      </div>

      {/* Benchmark Comparison Visual Strip */}
      <div className="bg-white border border-[#E4E7EC] rounded-xl p-6">
        <div className="flex items-center justify-between mb-4">
          <h4 className="text-sm font-semibold text-[#182230]">
            六大行业核心敏捷指标横向对标
          </h4>
          <span className="text-xs text-[#667085]">
            准时交付率 (OTD) · 产线平衡率 (LOB) · 柔性度
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {caseBenchmarks.map((b) => {
            const isCurrent = b.id === activeIndustry;
            return (
              <div
                key={b.id}
                className={`p-4 rounded-lg border transition-colors ${
                  isCurrent
                    ? "border-[#2563EB] bg-[#F8FAFF]"
                    : "border-[#EAECF0] bg-[#FAFBFD]"
                }`}
              >
                <div className="flex items-center justify-between mb-3">
                  <span className="text-[13px] font-semibold text-[#182230]">
                    {b.shortName}
                  </span>
                  <span className="text-[11px] font-mono-num text-[#475467]">
                    周转 {b.turnover.toFixed(1)} 次/年
                  </span>
                </div>
                <div className="space-y-2">
                  <div>
                    <div className="flex justify-between text-[11px] text-[#667085] mb-1">
                      <span>准时交付率 OTD</span>
                      <span className="font-mono-num text-[#182230]">{b.otd.toFixed(1)}%</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-[#E4E7EC] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#1D4ED8]"
                        style={{ width: `${Math.min(100, b.otd)}%` }}
                      />
                    </div>
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px] text-[#667085] mb-1">
                      <span>产线平衡率 LOB</span>
                      <span className="font-mono-num text-[#182230]">{b.lob.toFixed(1)}%</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-[#E4E7EC] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#0F766E]"
                        style={{ width: `${Math.min(100, b.lob)}%` }}
                      />
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Interactive 5-Dimension Radar Comparison Chart */}
      <div className="bg-white border border-[#E4E7EC] rounded-xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
          <div>
            <h4 className="text-[15px] font-semibold text-[#182230]">
              行业敏捷能力五维雷达对比图
            </h4>
            <p className="text-xs text-[#667085] mt-0.5">
              点击勾选最多 3 个行业叠加对比结构短板（默认含当前工况）
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {caseBenchmarks.map((b) => {
              const selectedIdx = compareIds.indexOf(b.id);
              const isSelected = selectedIdx !== -1;
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => toggleCompareId(b.id)}
                  className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                    isSelected
                      ? "bg-[#EFF4FF] border-[#2563EB] text-[#182230]"
                      : "bg-[#FAFBFD] border-[#EAECF0] text-[#667085] hover:text-[#182230]"
                  }`}
                >
                  {isSelected ? (
                    <span
                      className="inline-block w-2 h-2 rounded-xs mr-1.5"
                      style={{ backgroundColor: radarColors[selectedIdx % radarColors.length] }}
                    />
                  ) : null}
                  <span>{b.shortName}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-6 flex justify-center">
            <svg viewBox="0 0 360 280" className="w-full max-w-[360px] h-auto select-none">
              {(() => {
                const cx = 180;
                const cy = 144;
                const R = 96;
                const getPt = (axisIdx: number, val: number) => {
                  const angle = (-90 + axisIdx * 72) * (Math.PI / 180);
                  const r = (val / 100) * R;
                  return {
                    x: cx + r * Math.cos(angle),
                    y: cy + r * Math.sin(angle),
                  };
                };

                return (
                  <g>
                    {[25, 50, 75, 100].map((ring) => {
                      const pts = radarAxes
                        .map((_, idx) => {
                          const p = getPt(idx, ring);
                          return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
                        })
                        .join(" ");
                      return (
                        <polygon
                          key={ring}
                          points={pts}
                          fill="none"
                          stroke="#E4E7EC"
                          strokeWidth="1"
                        />
                      );
                    })}

                    {radarAxes.map((axisName, idx) => {
                      const edge = getPt(idx, 100);
                      const lbl = getPt(idx, 120);
                      return (
                        <g key={axisName}>
                          <line
                            x1={cx}
                            y1={cy}
                            x2={edge.x}
                            y2={edge.y}
                            stroke="#EAECF0"
                            strokeWidth="1"
                          />
                          <text
                            x={lbl.x}
                            y={lbl.y + 3}
                            textAnchor="middle"
                            className="fill-[#475467] text-[10.5px] font-medium"
                          >
                            {axisName}
                          </text>
                        </g>
                      );
                    })}

                    {compareIds.map((cid, cIdx) => {
                      const item = caseBenchmarks.find((b) => b.id === cid);
                      if (!item) return null;
                      const color = radarColors[cIdx % radarColors.length];
                      const pts = item.radar
                        .map((v, idx) => {
                          const p = getPt(idx, v);
                          return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
                        })
                        .join(" ");
                      return (
                        <g key={cid}>
                          <polygon
                            points={pts}
                            fill={color}
                            fillOpacity="0.14"
                            stroke={color}
                            strokeWidth="2"
                          />
                          {item.radar.map((v, idx) => {
                            const p = getPt(idx, v);
                            return (
                              <circle
                                key={idx}
                                cx={p.x}
                                cy={p.y}
                                r="3"
                                fill="#FFFFFF"
                                stroke={color}
                                strokeWidth="1.8"
                              />
                            );
                          })}
                        </g>
                      );
                    })}
                  </g>
                );
              })()}
            </svg>
          </div>

          <div className="lg:col-span-6">
            <div className="border border-[#EAECF0] rounded-lg overflow-hidden">
              <table className="w-full text-xs">
                <thead className="bg-[#F9FAFB] text-[#475467] border-b border-[#EAECF0]">
                  <tr>
                    <th className="text-left font-medium px-3.5 py-2.5">评估维度</th>
                    {compareIds.map((cid, idx) => {
                      const item = caseBenchmarks.find((b) => b.id === cid);
                      return (
                        <th key={cid} className="text-right font-medium px-3.5 py-2.5">
                          <span
                            className="inline-block w-2 h-2 rounded-xs mr-1.5"
                            style={{ backgroundColor: radarColors[idx % radarColors.length] }}
                          />
                          {item?.shortName}
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F2F4F7]">
                  {radarAxes.map((axisName, aIdx) => (
                    <tr key={axisName} className="hover:bg-[#FAFBFD]">
                      <td className="px-3.5 py-2.5 text-[#344054] font-medium">
                        {axisName}
                      </td>
                      {compareIds.map((cid) => {
                        const item = caseBenchmarks.find((b) => b.id === cid);
                        return (
                          <td
                            key={cid}
                            className="px-3.5 py-2.5 text-right font-mono-num text-[#182230]"
                          >
                            {item ? item.radar[aIdx] : "-"}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      {/* 6 Cases Cards Grid + Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-7 grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredCases.map((c) => {
            const isInspected = c.id === inspectId;
            const isLoaded = c.id === activeIndustry;
            return (
              <div
                key={c.id}
                onClick={() => setInspectId(c.id)}
                className={`cursor-pointer rounded-xl border p-5 transition-colors bg-white flex flex-col justify-between gap-4 ${
                  isInspected
                    ? "border-[#2563EB] ring-1 ring-[#2563EB]/20"
                    : "border-[#E4E7EC] hover:border-[#CBD5E1]"
                }`}
              >
                <div>
                  <div className="text-xs text-[#667085] flex items-center gap-1.5">
                    <span>{c.sector}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-num">
                      {c.defaultParams.dailyDemand} 件/天
                    </span>
                  </div>
                  <h4 className="text-[15px] font-semibold text-[#182230] mt-1.5">
                    {c.name}
                  </h4>
                  <p className="text-xs text-[#475467] leading-relaxed mt-2 line-clamp-3">
                    {c.summary}
                  </p>
                </div>

                <div className="pt-3 border-t border-[#F2F4F7] flex items-center justify-between gap-2">
                  <span className="text-xs font-mono-num text-[#667085]">
                    批量 Q={c.defaultParams.batchSize} · 换模 {c.defaultParams.setupMinutes}m
                  </span>
                  {isLoaded ? (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-[#0F766E]">
                      <Check className="w-3.5 h-3.5" />
                      <span>当前实验</span>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectIndustry(c.id);
                        setInspectId(c.id);
                      }}
                      className="text-xs font-medium text-[#1D4ED8] hover:text-[#1E40AF] whitespace-nowrap"
                    >
                      设为当前工况
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Right Case Deep Dive Inspector */}
        <div className="xl:col-span-5 bg-white border border-[#E4E7EC] rounded-xl p-6 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-xs text-[#667085]">{inspectedCase.sector}</div>
              <h3 className="text-base font-semibold text-[#182230] mt-0.5">
                {inspectedCase.name}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => {
                onSelectIndustry(inspectedCase.id);
                onNavigateToLab();
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1D4ED8] text-white text-xs font-medium hover:bg-[#1E40AF] transition-colors whitespace-nowrap shrink-0"
            >
              <span>载入实验室推演</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <div className="font-semibold text-[#344054] mb-1.5">典型运营痛点</div>
              <ul className="space-y-1 text-[#475467] list-disc pl-4">
                {inspectedCase.painPoints.map((pt, idx) => (
                  <li key={idx}>{pt}</li>
                ))}
              </ul>
            </div>

            <div>
              <div className="font-semibold text-[#344054] mb-1.5">敏捷制造核心举措</div>
              <ul className="space-y-1 text-[#0F766E] list-disc pl-4">
                {inspectedCase.agilePractices.map((pr, idx) => (
                  <li key={idx}>{pr}</li>
                ))}
              </ul>
            </div>
          </div>

          <div>
            <div className="text-xs font-semibold text-[#344054] mb-2">
              标准产线 5 大工序结构
            </div>
            <div className="border border-[#EAECF0] rounded-lg overflow-hidden">
              <table className="w-full text-xs">
                <thead className="bg-[#F9FAFB] text-[#475467] border-b border-[#EAECF0]">
                  <tr>
                    <th className="text-left font-medium px-3 py-2">工序工位</th>
                    <th className="text-right font-medium px-3 py-2">单件基准</th>
                    <th className="text-right font-medium px-3 py-2">设备/人</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F2F4F7]">
                  {inspectedCase.stations.map((s) => (
                    <tr key={s.id} className="hover:bg-[#FAFBFD]">
                      <td className="px-3 py-2 text-[#182230]">{s.name}</td>
                      <td className="px-3 py-2 text-right font-mono-num text-[#475467]">
                        {s.baseCycleSec}s
                      </td>
                      <td className="px-3 py-2 text-right font-mono-num text-[#475467]">
                        {s.machines}机 / {s.operators}人
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="pt-3 border-t border-[#EAECF0] flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-[#667085]">下载该案例原始数据</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => exportCaseRawCsv(inspectedCase)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#D0D5DD] bg-white text-xs text-[#344054] hover:bg-[#F9FAFB]"
              >
                <Download className="w-3.5 h-3.5" />
                <span>原始数据 CSV</span>
              </button>
              <button
                type="button"
                onClick={() => exportCaseRawJson(inspectedCase)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#D0D5DD] bg-white text-xs text-[#344054] hover:bg-[#F9FAFB]"
              >
                <Download className="w-3.5 h-3.5" />
                <span>原始数据 JSON</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
