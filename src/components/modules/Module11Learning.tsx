import React, { useEffect, useMemo, useState } from "react";
import { ArrowRight, Download, FileText } from "lucide-react";
import { INDUSTRY_CASES } from "../../data/industryCases";
import { IndustryCase, IndustryId, LabParameters, ModuleId } from "../../types/lab";
import { computeLabState } from "../../utils/manufacturingModel";
import {
  buildGeneratedReport,
  exportCaseRawCsv,
  exportCaseRawJson,
  exportReportHtml,
  exportReportMarkdown,
} from "../../utils/reportExport";

interface Props {
  industry: IndustryCase;
  params: LabParameters;
  stationOverrides?: Record<string, { machines?: number; operators?: number }>;
  onJumpModule: (id: ModuleId) => void;
}

interface KnowledgeStage {
  step: string;
  title: string;
  formula: string;
  targetModule: ModuleId;
  coreIdea: string;
  keyTakeaway: string;
}

const STAGES: KnowledgeStage[] = [
  {
    step: "01",
    title: "敏捷制造",
    formula: "TT = (H × S × 3600) / D",
    targetModule: "m01",
    coreIdea: "以客户需求节拍（Takt Time）为基准对齐制造能力，构建可重组、快响应的生产系统。",
    keyTakeaway: "核心在于识别瓶颈周期是否小于客户节拍，并维持高产线平衡率（LOB）。",
  },
  {
    step: "02",
    title: "准时制（JIT）",
    formula: "t_setup = (T_setup / Q) × (1 − 0.52F)",
    targetModule: "m05",
    coreIdea: "在需要的时候、按需要的量、生产并交付需要的产品，彻底消除过度生产与等待浪费。",
    keyTakeaway: "通过 SMED 快速换模降低批量 Q 对效率的惩罚，支撑小批量高频流动。",
  },
  {
    step: "03",
    title: "拉动生产",
    formula: "LT = WIP / TH",
    targetModule: "m03",
    coreIdea: "由下游真实消耗与客户订单解耦点（CODP）触发上游生产指令，取代盲目预测推式投料。",
    keyTakeaway: "依据利特尔法则，严格控制 WIP 规模即可成比例缩短订单制造周期（Lead Time）。",
  },
  {
    step: "04",
    title: "看板管理",
    formula: "K = ⌈ D_h × LT_r × (1 + α) / C ⌉",
    targetModule: "m06",
    coreIdea: "使用可视化生产看板与取料看板限制在制品库存上限，使缺料与异常现场透明化。",
    keyTakeaway: "容器容量 C 越小、补货提前期越短，所需在制看板卡数 K 越精简。",
  },
  {
    step: "05",
    title: "柔性生产",
    formula: "LOB = ΣCT_i / (N × CT_max)",
    targetModule: "m04",
    coreIdea: "通过多能工跨工位支援、模块化设备与快速工装切换，应对多品种、小批量及波动冲击。",
    keyTakeaway: "柔性能力提升可在订单激增或设备故障情景下显著缓冲 OTD 下滑风险。",
  },
  {
    step: "06",
    title: "供应链协同",
    formula: "JIT同步度 ↑ ⇒ LT_补货 ↓",
    targetModule: "m06",
    coreIdea: "将车间看板延伸至上游供应商，推行 VMI 寄存、JIS 排序直供与 Milk-Run 循环取货。",
    keyTakeaway: "单厂精益必须协同上游供料节拍，才能在不增加安全库存的前提下实现零停线。",
  },
  {
    step: "07",
    title: "智能决策",
    formula: "max Σ Margin_i · x_i  s.t. Σ t_i·x_i ≤ T_bot",
    targetModule: "m10",
    coreIdea: "结合运筹优化求解（LP/MILP）、离散仿真推演与 AI 智能诊断，形成持续改善闭环。",
    keyTakeaway: "将物理约束定量转化为瓶颈影子价格与最优排产组合，支撑精准管理决策。",
  },
];

export function Module11Learning({
  industry,
  params,
  stationOverrides,
  onJumpModule,
}: Props) {
  const [activeStageIdx, setActiveStageIdx] = useState<number>(0);
  const [reportCaseId, setReportCaseId] = useState<IndustryId>(industry.id);

  useEffect(() => {
    setReportCaseId(industry.id);
  }, [industry.id]);

  const reportData = useMemo(() => {
    const targetCase =
      INDUSTRY_CASES.find((c) => c.id === reportCaseId) ?? industry;
    const isCurrent = targetCase.id === industry.id;
    const targetParams = isCurrent ? params : targetCase.defaultParams;
    const targetOverrides = isCurrent ? stationOverrides : undefined;
    const computed = computeLabState(targetCase, targetParams, targetOverrides);
    return {
      targetCase,
      targetParams,
      targetOverrides,
      report: buildGeneratedReport(
        targetCase,
        targetParams,
        computed.stations,
        computed.metrics,
        targetOverrides
      ),
    };
  }, [reportCaseId, industry, params, stationOverrides]);

  const stage = STAGES[activeStageIdx];

  return (
    <div className="space-y-6">
      {/* 7-Stage Knowledge Chain Stepper */}
      <div className="bg-white border border-[#E4E7EC] rounded-xl p-6">
        <div className="mb-4">
          <h3 className="text-[15px] font-semibold text-[#182230]">
            七阶敏捷制造与供应链协同知识图谱
          </h3>
          <p className="text-xs text-[#667085] mt-0.5">
            循序点击下方知识节点，掌握从节拍建模到智能决策的完整方法论闭环
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
          {STAGES.map((st, idx) => {
            const active = idx === activeStageIdx;
            return (
              <button
                key={st.step}
                type="button"
                onClick={() => setActiveStageIdx(idx)}
                className={`p-3 rounded-lg border text-left transition-colors ${
                  active
                    ? "border-[#1D4ED8] bg-[#EFF4FF]"
                    : "border-[#EAECF0] bg-[#FAFBFD] hover:border-[#CBD5E1]"
                }`}
              >
                <div className="text-[11px] font-mono-num text-[#667085]">
                  阶段 {st.step}
                </div>
                <div
                  className={`text-[13px] font-semibold mt-0.5 ${
                    active ? "text-[#1D4ED8]" : "text-[#182230]"
                  }`}
                >
                  {st.title}
                </div>
              </button>
            );
          })}
        </div>

        {/* Active Stage Detail */}
        <div className="mt-5 p-5 rounded-lg bg-[#FAFBFD] border border-[#EAECF0] flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-2 max-w-3xl">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-sm font-semibold text-[#182230]">
                {stage.step}. {stage.title}
              </span>
              <span className="text-xs font-mono-num text-[#1D4ED8]">
                {stage.formula}
              </span>
            </div>
            <p className="text-xs text-[#344054] leading-relaxed">{stage.coreIdea}</p>
            <p className="text-xs text-[#0F766E]">{stage.keyTakeaway}</p>
          </div>
          <button
            type="button"
            onClick={() => onJumpModule(stage.targetModule)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-[#D0D5DD] text-xs font-medium text-[#182230] hover:bg-[#F2F4F7] whitespace-nowrap shrink-0"
          >
            <span>前往对应实验模块</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Report Preview & Export (Moved from Module 08) */}
      <div className="space-y-5">
        <div className="bg-white border border-[#E4E7EC] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <div>
              <h3 className="text-[15px] font-semibold text-[#182230]">
                报告预览与导出
              </h3>
              <p className="text-xs text-[#667085] mt-0.5">
                按六大行业案例切片生成七章节综合实验报告，支持在线预览及原始数据下载
              </p>
            </div>
            <div className="flex items-center gap-2 sm:pl-3 sm:border-l sm:border-[#EAECF0]">
              <label
                htmlFor="report-case-slice"
                className="text-xs font-medium text-[#344054]"
              >
                六大案例切片：
              </label>
              <select
                id="report-case-slice"
                value={reportCaseId}
                onChange={(e) => setReportCaseId(e.target.value as IndustryId)}
                className="rounded-lg border border-[#D0D5DD] bg-white px-3 py-1.5 text-xs font-medium text-[#182230] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
              >
                {INDUSTRY_CASES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.shortName} · {c.name}
                    {c.id === industry.id ? "（当前实时参数）" : "（基准工况）"}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => exportReportMarkdown(reportData.report)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1D4ED8] text-white text-xs font-medium hover:bg-[#1E40AF] transition-colors whitespace-nowrap"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>导出报告 (.md)</span>
            </button>
            <button
              type="button"
              onClick={() => exportReportHtml(reportData.report)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D0D5DD] bg-white text-xs font-medium text-[#182230] hover:bg-[#F9FAFB] whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>导出打印版 (.html)</span>
            </button>
            <button
              type="button"
              onClick={() =>
                exportCaseRawCsv(
                  reportData.targetCase,
                  reportData.targetParams,
                  reportData.targetOverrides
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D0D5DD] bg-white text-xs font-medium text-[#344054] hover:bg-[#F9FAFB] whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>原始数据 (.csv)</span>
            </button>
            <button
              type="button"
              onClick={() =>
                exportCaseRawJson(
                  reportData.targetCase,
                  reportData.targetParams,
                  reportData.targetOverrides
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D0D5DD] bg-white text-xs font-medium text-[#344054] hover:bg-[#F9FAFB] whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>原始数据 (.json)</span>
            </button>
          </div>
        </div>

        {/* 7-Section Report Live Preview */}
        <div className="bg-white border border-[#E4E7EC] rounded-xl p-6 space-y-6">
          <div className="pb-4 border-b border-[#EAECF0] flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h4 className="text-base font-semibold text-[#182230]">
                供应链敏捷制造实验分析报告：{reportData.report.caseName}
              </h4>
              <div className="text-xs text-[#667085] mt-1">
                {reportData.report.sector} · 共 {reportData.report.sections.length} 个核心章节 · 在线实时预览
              </div>
            </div>
            <span className="text-xs font-mono-num text-[#667085]">
              {reportData.report.generatedAt}
            </span>
          </div>

          <div className="space-y-6">
            {reportData.report.sections.map((sec) => (
              <section
                key={sec.id}
                className="pb-6 border-b border-[#F2F4F7] last:border-b-0 last:pb-0 space-y-3"
              >
                <h5 className="text-sm font-semibold text-[#1D4ED8]">
                  {sec.title}
                </h5>
                <p className="text-xs leading-relaxed text-[#344054]">
                  {sec.summary}
                </p>
                {sec.bullets && sec.bullets.length > 0 ? (
                  <ul className="space-y-1 text-xs text-[#475467] list-disc pl-5">
                    {sec.bullets.map((b, bIdx) => (
                      <li key={bIdx}>{b}</li>
                    ))}
                  </ul>
                ) : null}
                {sec.table ? (
                  <div className="border border-[#EAECF0] rounded-lg overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead className="bg-[#F9FAFB] text-[#475467] border-b border-[#EAECF0]">
                          <tr>
                            {sec.table.headers.map((h, hIdx) => (
                              <th
                                key={hIdx}
                                className={`font-medium px-3.5 py-2.5 ${
                                  hIdx === 0 ? "text-left" : "text-right"
                                }`}
                              >
                                {h}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#F2F4F7]">
                          {sec.table.rows.map((row, rIdx) => (
                            <tr key={rIdx} className="hover:bg-[#FAFBFD]">
                              {row.map((cell, cIdx) => (
                                <td
                                  key={cIdx}
                                  className={`px-3.5 py-2 font-mono-num ${
                                    cIdx === 0
                                      ? "text-left font-medium text-[#182230] font-sans"
                                      : "text-right text-[#475467]"
                                  }`}
                                >
                                  {cell}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ) : null}
              </section>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

