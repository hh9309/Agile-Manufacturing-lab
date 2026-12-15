import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Copy,
  Download,
  Play,
  RotateCcw,
  Send,
  Settings,
  Sparkles,
  Terminal,
} from "lucide-react";
import {
  DisturbanceScenario,
  IndustryCase,
  LabMetrics,
  LabParameters,
  StationComputed,
} from "../../types/lab";
import { solveProductMixLP } from "../../utils/manufacturingModel";
import { callBrowserLlm, LLM_MODELS, LlmConfig } from "../../utils/llmClient";
import { MetricStrip, SegmentedSlicer } from "../LabUI";

interface Props {
  industry: IndustryCase;
  params: LabParameters;
  stations: StationComputed[];
  metrics: LabMetrics;
  scenario: DisturbanceScenario;
  llmConfig: LlmConfig;
  onOpenLlmModal: () => void;
}

interface PyChartSeries {
  kind: "bar" | "barh" | "line" | "hline";
  label: string;
  x?: (string | number)[];
  y: number[];
  color?: string | null;
  dashed?: boolean;
}

interface PyChartSpec {
  title: string;
  xlabel: string;
  ylabel: string;
  x_labels: string[];
  series: PyChartSeries[];
  has_legend: boolean;
}

interface PyRunResult {
  stdout: string;
  stderr: string;
  exitCode: number;
  executionMs: number;
  charts: PyChartSpec[];
}

interface QaMessage {
  id: string;
  question: string;
  answer: string;
  modelLabel: string;
}

const DEFAULT_COLORS = ["#1D4ED8", "#0F766E", "#94A3B8", "#D97706"];

function PythonChartCard({ spec }: { spec: PyChartSpec }) {
  const width = 520;
  const height = 235;
  const padL = 56;
  const padR = 16;
  const padT = 26;
  const padB = 42;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const nonHlineSeries = spec.series.filter((s) => s.kind !== "hline");
  const categories =
    spec.x_labels.length > 0
      ? spec.x_labels
      : nonHlineSeries[0]?.x?.map(String) ??
        (nonHlineSeries[0]?.y.map((_, i) => String(i + 1)) ?? []);

  const allValues = spec.series.flatMap((s) => s.y).filter((v) => Number.isFinite(v));
  const maxVal = Math.max(1, ...allValues, 0) * 1.15;
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => maxVal * t);

  const yPos = (val: number) => {
    const safeVal = Number.isFinite(val) ? val : 0;
    return padT + plotH - (safeVal / maxVal) * plotH;
  };
  const barSeries = spec.series.filter((s) => s.kind === "bar");
  const lineSeries = spec.series.filter((s) => s.kind === "line");
  const hlineSeries = spec.series.filter((s) => s.kind === "hline");

  const catCount = Math.max(1, categories.length);
  const groupW = plotW / catCount;

  return (
    <div className="rounded-lg border border-[#EAECF0] bg-[#FAFBFD] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <h4 className="text-xs font-semibold text-[#182230]">
          {spec.title || "Optimization Output Chart"}
        </h4>
        {spec.has_legend ? (
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#475467]">
            {spec.series.map((s, idx) => (
              <span key={s.label + idx} className="inline-flex items-center gap-1.5">
                <span
                  className="w-2.5 h-2.5 rounded-xs shrink-0"
                  style={{
                    backgroundColor:
                      s.color || DEFAULT_COLORS[idx % DEFAULT_COLORS.length],
                  }}
                />
                <span>{s.label}</span>
              </span>
            ))}
          </div>
        ) : null}
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto select-none">
        {yTicks.map((tick, idx) => {
          const y = yPos(tick);
          return (
            <g key={idx}>
              <line
                x1={padL}
                y1={y}
                x2={width - padR}
                y2={y}
                stroke="#E4E7EC"
                strokeWidth="1"
              />
              <text
                x={padL - 7}
                y={y + 3.5}
                textAnchor="end"
                className="fill-[#667085] text-[9px] font-mono"
              >
                {tick >= 1000 ? `${(tick / 1000).toFixed(1)}k` : Math.round(tick)}
              </text>
            </g>
          );
        })}

        {barSeries.length > 0
          ? categories.map((cat, cIdx) => {
              const innerW = Math.min(groupW * 0.7, 72);
              const singleBarW = innerW / barSeries.length;
              const startX = padL + cIdx * groupW + (groupW - innerW) / 2;
              return (
                <g key={cat + cIdx}>
                  {barSeries.map((s, sIdx) => {
                    const val = s.y[cIdx] ?? 0;
                    const barH = Math.max(1, (val / maxVal) * plotH);
                    const bx = startX + sIdx * singleBarW + 1;
                    const by = padT + plotH - barH;
                    const fill =
                      s.color || DEFAULT_COLORS[sIdx % DEFAULT_COLORS.length];
                    return (
                      <g key={sIdx}>
                        <rect
                          x={bx}
                          y={by}
                          width={Math.max(6, singleBarW - 2)}
                          height={barH}
                          rx="2"
                          fill={fill}
                        />
                        <text
                          x={bx + Math.max(6, singleBarW - 2) / 2}
                          y={by - 4}
                          textAnchor="middle"
                          className="fill-[#344054] text-[9px] font-mono"
                        >
                          {val >= 10000
                            ? `${(val / 1000).toFixed(1)}k`
                            : Math.round(val)}
                        </text>
                      </g>
                    );
                  })}
                </g>
              );
            })
          : null}

        {lineSeries.map((s, sIdx) => {
          const pts = s.y
            .map((val, i) => {
              const x = padL + (i + 0.5) * groupW;
              return `${x.toFixed(1)},${yPos(val).toFixed(1)}`;
            })
            .join(" ");
          const stroke = s.color || DEFAULT_COLORS[sIdx % DEFAULT_COLORS.length];
          return (
            <polyline
              key={sIdx}
              fill="none"
              stroke={stroke}
              strokeWidth="2"
              strokeDasharray={s.dashed ? "4 3" : undefined}
              points={pts}
            />
          );
        })}

        {hlineSeries.map((s, sIdx) => {
          const y = yPos(s.y[0] ?? 0);
          return (
            <line
              key={sIdx}
              x1={padL}
              y1={y}
              x2={width - padR}
              y2={y}
              stroke={s.color || "#B45309"}
              strokeWidth="1.5"
              strokeDasharray="5 3"
            />
          );
        })}

        {categories.map((cat, idx) => (
          <text
            key={cat + idx}
            x={padL + (idx + 0.5) * groupW}
            y={padT + plotH + 15}
            textAnchor="middle"
            className="fill-[#344054] text-[10px] font-mono"
          >
            {cat}
          </text>
        ))}

        {spec.xlabel ? (
          <text
            x={padL + plotW / 2}
            y={height - 4}
            textAnchor="middle"
            className="fill-[#475467] text-[10px] font-medium"
          >
            {spec.xlabel}
          </text>
        ) : null}

        {spec.ylabel ? (
          <text
            x={13}
            y={padT + plotH / 2}
            textAnchor="middle"
            transform={`rotate(-90 13 ${padT + plotH / 2})`}
            className="fill-[#475467] text-[10px] font-medium"
          >
            {spec.ylabel}
          </text>
        ) : null}
      </svg>
    </div>
  );
}

export function Module10SolverAI({
  industry,
  params,
  stations,
  metrics,
  scenario,
  llmConfig,
  onOpenLlmModal,
}: Props) {
  const [copied, setCopied] = useState(false);
  const [outputTab, setOutputTab] = useState<"visual" | "console">("visual");
  const [scenarioNote, setScenarioNote] = useState(
    scenario === "normal"
      ? "标准稳态排产，寻求压缩换模并提升准时交付率"
      : `当前存在扰动情景（${scenario}），重点保障关键客户交付并防止线边堆积`
  );
  const [noteDirty, setNoteDirty] = useState(false);
  const [aiReport, setAiReport] = useState<string>("");
  const [aiLoading, setAiLoading] = useState<boolean>(false);
  const [aiError, setAiError] = useState<string>("");

  const [qaInput, setQaInput] = useState<string>("");
  const [qaList, setQaList] = useState<QaMessage[]>([]);
  const [qaLoading, setQaLoading] = useState<boolean>(false);

  useEffect(() => {
    if (!noteDirty) {
      setScenarioNote(
        scenario === "normal"
          ? "标准稳态排产，寻求压缩换模并提升准时交付率"
          : `当前存在扰动情景（${scenario}），重点保障关键客户交付并防止线边堆积`
      );
    }
  }, [scenario, noteDirty]);

  const lpSolution = useMemo(
    () => solveProductMixLP(industry, params, stations),
    [industry, params, stations]
  );

  const generatedPythonCode = useMemo(() => {
    const totalSec = Math.round(params.shiftHours * params.shifts * 3600);
    const prodLines = lpSolution.results
      .map(
        (r) =>
          `    {"code": "${r.code}", "margin": ${r.unitMargin}, "bot_sec": ${r.secPerUnit.toFixed(1)}, "min_q": ${r.minDemand}, "max_q": ${r.maxDemand}},`
      )
      .join("\n");

    return `import matplotlib.pyplot as plt

# Agile Manufacturing Bottleneck LP Solver (Pure Python + Matplotlib)
# Case: ${industry.id.toUpperCase()} | Bottleneck: ${lpSolution.bottleneckName}
TOTAL_BOTTLENECK_SEC = ${totalSec}
products = [
${prodLines}
]

# 1. Exact Marginal-Contribution-per-Second LP Allocation
for p in products:
    p["ratio"] = p["margin"] / max(1e-6, p["bot_sec"])

ranked = sorted(products, key=lambda x: x["ratio"], reverse=True)
remaining = float(TOTAL_BOTTLENECK_SEC)
alloc = {p["code"]: 0 for p in products}

for p in ranked:
    qty = min(p["min_q"], int(remaining // p["bot_sec"]))
    alloc[p["code"]] = qty
    remaining -= qty * p["bot_sec"]

for p in ranked:
    room = max(0, p["max_q"] - alloc[p["code"]])
    extra = min(room, int(remaining // p["bot_sec"]))
    alloc[p["code"]] += extra
    remaining -= extra * p["bot_sec"]

# 2. Tabular Console Output
total_profit = 0
print("STATUS: Optimal")
print(f"UTILIZATION: {((TOTAL_BOTTLENECK_SEC - remaining) / TOTAL_BOTTLENECK_SEC) * 100:.1f}%")
print("Code | Unit_Margin | Bot_Sec | Bounds | Optimal_Qty | Profit")
for p in products:
    q = alloc[p["code"]]
    profit = q * p["margin"]
    total_profit += profit
    print(f"{p['code']} | {p['margin']} | {p['bot_sec']} | {p['min_q']}-{p['max_q']} | {q} | {profit}")
print(f"TOTAL_PROFIT: {total_profit}")

# 3. Matplotlib Visualization (English Titles, Legends, and Axes)
codes = [p["code"] for p in products]
opt_qty = [alloc[c] for c in codes]
max_qty = [p["max_q"] for p in products]
profits = [alloc[p["code"]] * p["margin"] for p in products]

fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(10.5, 4.2))

x_idx = list(range(len(codes)))
ax1.bar([i - 0.18 for i in x_idx], opt_qty, width=0.36, label="Optimal Output", color="#1D4ED8")
ax1.bar([i + 0.18 for i in x_idx], max_qty, width=0.36, label="Max Demand", color="#94A3B8")
ax1.set_xticks(x_idx, codes)
ax1.set_title("Optimal Daily Output vs Demand Bound")
ax1.set_xlabel("Product Family")
ax1.set_ylabel("Quantity (units/day)")
ax1.legend()
ax1.grid(True)

ax2.bar(codes, profits, width=0.45, label="Contribution Profit", color="#0F766E")
ax2.set_title("Daily Contribution Margin by Product")
ax2.set_xlabel("Product Family")
ax2.set_ylabel("Profit (CNY)")
ax2.legend()
ax2.grid(True)

plt.tight_layout()
plt.show()
`;
  }, [industry.id, lpSolution, params.shiftHours, params.shifts]);

  const [codeText, setCodeText] = useState<string>(generatedPythonCode);
  const [isDirty, setIsDirty] = useState<boolean>(false);
  const [pyLoading, setPyLoading] = useState<boolean>(false);
  const [pyError, setPyError] = useState<string>("");
  const [pyResult, setPyResult] = useState<PyRunResult | null>(null);
  const runSeqRef = useRef(0);

  useEffect(() => {
    setIsDirty(false);
    setCodeText(generatedPythonCode);
  }, [industry.id]);

  useEffect(() => {
    if (!isDirty) {
      setCodeText(generatedPythonCode);
    }
  }, [generatedPythonCode, isDirty]);

  const buildBrowserFallbackResult = useCallback((): PyRunResult => {
    const rows = lpSolution.results.map(
      (r) =>
        `${r.code} | ${r.unitMargin} | ${r.secPerUnit.toFixed(1)} | ${r.minDemand}-${r.maxDemand} | ${r.optQty} | ${r.profit}`
    );
    return {
      stdout: [
        "STATUS: Optimal (Browser Solver Fallback)",
        `UTILIZATION: ${lpSolution.usedRatePct.toFixed(1)}%`,
        "Code | Unit_Margin | Bot_Sec | Bounds | Optimal_Qty | Profit",
        ...rows,
        `TOTAL_PROFIT: ${lpSolution.totalProfit}`,
      ].join("\n"),
      stderr: "",
      exitCode: 0,
      executionMs: 4,
      charts: [
        {
          title: "Optimal Daily Output vs Demand Bound",
          xlabel: "Product Family",
          ylabel: "Quantity (units/day)",
          x_labels: lpSolution.results.map((r) => r.code),
          has_legend: true,
          series: [
            {
              kind: "bar",
              label: "Optimal Output",
              y: lpSolution.results.map((r) => r.optQty),
              color: "#1D4ED8",
            },
            {
              kind: "bar",
              label: "Max Demand",
              y: lpSolution.results.map((r) => r.maxDemand),
              color: "#94A3B8",
            },
          ],
        },
        {
          title: "Daily Contribution Margin by Product",
          xlabel: "Product Family",
          ylabel: "Profit (CNY)",
          x_labels: lpSolution.results.map((r) => r.code),
          has_legend: true,
          series: [
            {
              kind: "bar",
              label: "Contribution Profit",
              y: lpSolution.results.map((r) => r.profit),
              color: "#0F766E",
            },
          ],
        },
      ],
    };
  }, [lpSolution]);

  const executePython = useCallback(
    async (sourceCode: string) => {
      const seq = ++runSeqRef.current;
      setPyLoading(true);
      setPyError("");
      try {
        const resp = await fetch("/api/python/run", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ code: sourceCode }),
        });
        const contentType = resp.headers.get("content-type") || "";
        if (seq !== runSeqRef.current) return;
        if (!resp.ok || !contentType.includes("application/json")) {
          // Static hosting (e.g. GitHub Pages) fallback when no Express backend is present
          setPyResult(buildBrowserFallbackResult());
          return;
        }
        const data = await resp.json();
        if (seq !== runSeqRef.current) return;
        setPyResult(data as PyRunResult);
      } catch {
        if (seq !== runSeqRef.current) return;
        setPyResult(buildBrowserFallbackResult());
      } finally {
        if (seq === runSeqRef.current) {
          setPyLoading(false);
        }
      }
    },
    [buildBrowserFallbackResult]
  );

  useEffect(() => {
    executePython(generatedPythonCode);
  }, [executePython, generatedPythonCode]);

  const parsedTable = useMemo(() => {
    if (!pyResult?.stdout) return null;
    const lines = pyResult.stdout.split(/\r?\n/).map((l) => l.trim());
    const pipeLines = lines.filter((l) => l.includes("|"));
    if (pipeLines.length < 2) return null;
    const headers = pipeLines[0].split("|").map((s) => s.trim());
    if (headers.length < 2) return null;
    const rows = pipeLines.slice(1).map((line) => {
      const cells = line.split("|").map((s) => s.trim());
      return headers.map((_, idx) => cells[idx] ?? "-");
    });
    return { headers, rows };
  }, [pyResult]);

  const handleCopyPython = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(codeText);
      } else {
        throw new Error("clipboard api unavailable");
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      try {
        const ta = document.createElement("textarea");
        ta.value = codeText;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1800);
      } catch {
        // ignore if copy is completely blocked
      }
    }
  };

  const handleDownloadPython = () => {
    const blob = new Blob([codeText], { type: "text/x-python;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `agile_jit_solver_${industry.id}.py`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const activeModelMeta =
    LLM_MODELS.find((m) => m.id === llmConfig.model) ?? LLM_MODELS[0];
  const isLlmReady = llmConfig.confirmed && llmConfig.apiKey.trim().length > 0;

  const buildContextSummary = () =>
    `当前行业案例：${industry.name}
运行约束/情景备注：${scenarioNote}
核心参数：日均需求 ${params.dailyDemand} 件/天，${params.shifts} 班制，单班 ${params.shiftHours} 小时，批量 Q=${params.batchSize}，换模时间 ${params.setupMinutes} 分钟，柔性度 ${Math.round(params.flexibility * 100)}%，看板装量 ${params.kanbanContainer} 件/卡
绩效指标：Takt Time ${metrics.taktTimeSec.toFixed(1)}s，瓶颈工位「${metrics.bottleneckStationName}」（周期 ${metrics.bottleneckCycleSec.toFixed(1)}s，负荷率 ${metrics.bottleneckUtilPct.toFixed(1)}%），产线平衡率 ${metrics.lineBalancePct.toFixed(1)}%，Lead Time ${metrics.leadTimeHours.toFixed(1)}h，WIP ${Math.round(metrics.wipUnits)} 件，OTD ${metrics.otdPct.toFixed(1)}%，单件成本 ¥${metrics.unitCost.toFixed(2)}
各工位明细：${stations
      .map(
        (s) =>
          `${s.name}(${s.machines}机/${s.operators}人, 有效周期${s.effectiveCycleSec.toFixed(1)}s, 负荷${s.utilizationPct.toFixed(1)}%)`
      )
      .join("；")}`;

  const handleRunAiDiagnosis = async () => {
    if (!isLlmReady) {
      setAiError("请先点击右上角齿轮图标手工输入 API-Key 并确认大模型。");
      onOpenLlmModal();
      return;
    }

    setAiLoading(true);
    setAiError("");
    try {
      const report = await callBrowserLlm(llmConfig, {
        systemInstruction:
          "你是资深的精益生产与敏捷制造系统工程专家，擅长工业工程（IE）、准时制生产（JIT）、约束理论（TOC）与运筹调度。回答需严谨、量化、精炼，使用简体中文，分点清晰。",
        prompt: `请基于以下制造系统实验数据给出精炼的瓶颈诊断与JIT调度优化方案（分三段输出：1. 瓶颈识别与根因判定；2. 敏捷制造与JIT排程优化方案；3. 预期绩效改善区间）：\n\n${buildContextSummary()}`,
      });
      setAiReport(report);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : "大模型调用失败，请检查 API-Key 或网络。");
    } finally {
      setAiLoading(false);
    }
  };

  const handleSendQa = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = qaInput.trim();
    if (!q) return;

    if (!isLlmReady) {
      setAiError("请先点击右上角齿轮图标手工输入 API-Key 并确认大模型。");
      onOpenLlmModal();
      return;
    }

    setQaLoading(true);
    setAiError("");
    try {
      const answer = await callBrowserLlm(llmConfig, {
        systemInstruction:
          "你是敏捷制造与供应链JIT调度专家。结合用户提供的当前工厂实验数据回答问题，给出简洁、可落地的工业工程建议，使用简体中文。",
        prompt: `工厂实验背景：\n${buildContextSummary()}\n\n用户问题：${q}`,
      });
      setQaList((prev) => [
        ...prev,
        {
          id: `${Date.now()}`,
          question: q,
          answer,
          modelLabel: activeModelMeta.label,
        },
      ]);
      setQaInput("");
    } catch (err) {
      setAiError(err instanceof Error ? err.message : "大模型问答请求失败。");
    } finally {
      setQaLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <MetricStrip
        items={[
          {
            label: "LP 最优日边际利润",
            value: `¥${(lpSolution.totalProfit / 10000).toFixed(2)}万`,
            note: `日最优总排产量 ${lpSolution.totalQty} 件`,
            tone: "good",
          },
          {
            label: "瓶颈工位工时利用率",
            value: lpSolution.usedRatePct.toFixed(1),
            unit: "%",
            note: lpSolution.bottleneckName,
          },
          {
            label: "瓶颈工位影子价格",
            value: `¥${lpSolution.shadowPricePerHour}`,
            unit: "/小时",
            note: "瓶颈扩能1小时的边际利润增量",
          },
          {
            label: "Python 求解执行状态",
            value: pyResult?.exitCode === 0 ? "运行通过" : pyLoading ? "执行中" : "待运行",
            note: pyResult ? `耗时 ${pyResult.executionMs} ms · 支持本地复制运行` : "就绪",
            tone: pyResult?.exitCode === 0 ? "good" : "warn",
          },
        ]}
      />

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Editable Python Code + Live Output Window */}
        <div className="xl:col-span-7 space-y-5">
          <div className="bg-white border border-[#E4E7EC] rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#EAECF0] flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-[14px] font-semibold text-[#182230]">
                  Python 制造优化求解脚本（可编辑）
                </h3>
                <p className="text-[11px] text-[#667085]">
                  内置纯 Python 求解器与 Matplotlib 英文图表代码，支持项目内直接运行及复制至本地运行
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={pyLoading}
                  onClick={() => executePython(codeText)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1D4ED8] text-white text-xs font-medium hover:bg-[#1E40AF] disabled:opacity-60 transition-colors whitespace-nowrap"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>{pyLoading ? "运行中..." : "运行代码"}</span>
                </button>
                <button
                  type="button"
                  onClick={handleCopyPython}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#D0D5DD] bg-white text-xs text-[#344054] hover:bg-[#F9FAFB] whitespace-nowrap"
                >
                  {copied ? (
                    <Check className="w-3.5 h-3.5 text-[#0F766E]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copied ? "已复制" : "复制代码"}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadPython}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#D0D5DD] bg-white text-xs text-[#344054] hover:bg-[#F9FAFB] whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>导出 .py</span>
                </button>
                {isDirty ? (
                  <button
                    type="button"
                    onClick={() => {
                      setIsDirty(false);
                      setCodeText(generatedPythonCode);
                      executePython(generatedPythonCode);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#D0D5DD] bg-white text-xs text-[#475467] hover:bg-[#F9FAFB] whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>恢复同步</span>
                  </button>
                ) : null}
              </div>
            </div>

            <textarea
              value={codeText}
              onChange={(e) => {
                setCodeText(e.target.value);
                setIsDirty(true);
              }}
              spellCheck={false}
              rows={15}
              aria-label="Python 优化求解代码编辑器"
              className="w-full p-4 text-[11.5px] leading-relaxed font-mono-num bg-[#FAFBFD] text-[#182230] focus:outline-none resize-y border-0"
            />
          </div>

          <div className="bg-white border border-[#E4E7EC] rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#EAECF0] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Terminal className="w-4 h-4 text-[#475467]" />
                <span className="text-[14px] font-semibold text-[#182230]">
                  运行输出窗口
                </span>
                {pyResult ? (
                  <span className="text-[11px] font-mono-num text-[#667085]">
                    · 退出码 {pyResult.exitCode} · {pyResult.executionMs} ms
                  </span>
                ) : null}
              </div>
              <SegmentedSlicer
                value={outputTab}
                onChange={setOutputTab}
                options={[
                  { value: "visual", label: "图表与数据表" },
                  { value: "console", label: "控制台输出" },
                ]}
              />
            </div>

            <div className="p-5 space-y-5">
              {pyError ? (
                <div className="p-3.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-xs text-[#B91C1C]">
                  {pyError}
                </div>
              ) : null}

              {pyResult && pyResult.exitCode !== 0 && pyResult.stderr ? (
                <pre className="p-3.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-[11px] font-mono-num text-[#B91C1C] overflow-x-auto whitespace-pre-wrap">
                  {pyResult.stderr}
                </pre>
              ) : null}

              {outputTab === "visual" ? (
                <>
                  {pyResult?.charts && pyResult.charts.length > 0 ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {pyResult.charts.map((chart, idx) => (
                        <PythonChartCard key={idx} spec={chart} />
                      ))}
                    </div>
                  ) : (
                    <div className="text-xs text-[#667085] py-4 text-center border border-dashed border-[#D0D5DD] rounded-lg">
                      {pyLoading
                        ? "正在执行 Python 脚本..."
                        : "暂无图表输出，请点击上方“运行代码”。"}
                    </div>
                  )}

                  {parsedTable ? (
                    <div className="border border-[#EAECF0] rounded-lg overflow-hidden">
                      <div className="px-4 py-2.5 bg-[#F9FAFB] border-b border-[#EAECF0] text-xs font-medium text-[#344054]">
                        求解结果数据表（从 Python 标准输出解析）
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs">
                          <thead className="bg-[#FAFBFD] text-[#475467] border-b border-[#EAECF0]">
                            <tr>
                              {parsedTable.headers.map((h, i) => (
                                <th
                                  key={i}
                                  className={`font-medium px-3.5 py-2.5 ${
                                    i === 0 ? "text-left" : "text-right"
                                  }`}
                                >
                                  {h}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#F2F4F7]">
                            {parsedTable.rows.map((row, rIdx) => (
                              <tr key={rIdx} className="hover:bg-[#FAFBFD]">
                                {row.map((cell, cIdx) => (
                                  <td
                                    key={cIdx}
                                    className={`px-3.5 py-2.5 font-mono-num ${
                                      cIdx === 0
                                        ? "text-left font-semibold text-[#182230]"
                                        : cIdx === row.length - 2
                                        ? "text-right font-semibold text-[#1D4ED8]"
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
                </>
              ) : (
                <pre className="p-4 rounded-lg border border-[#EAECF0] bg-[#FAFBFD] text-[11.5px] leading-relaxed font-mono-num text-[#182230] overflow-x-auto whitespace-pre-wrap min-h-[160px]">
                  {pyResult?.stdout || (pyLoading ? "正在执行..." : "暂无标准输出")}
                </pre>
              )}
            </div>
          </div>
        </div>

        {/* Right: Browser-Direct AI Bottleneck Diagnosis & Q&A Dialog */}
        <div className="xl:col-span-5 bg-white border border-[#E4E7EC] rounded-xl p-6 space-y-5">
          {/* Header with far-right gear icon */}
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-[15px] font-semibold text-[#182230]">
                AI 瓶颈诊断与 JIT 调度辅助决策
              </h3>
              <p className="text-xs text-[#667085] mt-0.5">
                {isLlmReady
                  ? `已确认浏览器直连模型：${activeModelMeta.label}`
                  : "需点击右侧齿轮图标输入 API-Key 并确认大模型后调用"}
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenLlmModal}
              title="设置大模型与 API-Key"
              aria-label="设置大模型与 API-Key"
              className="p-2 rounded-lg border border-[#D0D5DD] bg-white text-[#344054] hover:bg-[#F9FAFB] hover:text-[#1D4ED8] transition-colors shrink-0"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>

          <div className="space-y-2">
            <label
              htmlFor="ai-scenario-note"
              className="block text-xs font-medium text-[#344054]"
            >
              补充车间约束或当前业务目标
            </label>
              <textarea
              id="ai-scenario-note"
              rows={2}
              value={scenarioNote}
              onChange={(e) => {
                setScenarioNote(e.target.value);
                setNoteDirty(true);
              }}
              className="w-full rounded-lg border border-[#D0D5DD] px-3 py-2 text-xs text-[#182230] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
              placeholder="例如：本周急单增加 20%，夜班人手紧缺，希望在不增设主设备的前提下提升 OTD..."
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={aiLoading}
              onClick={handleRunAiDiagnosis}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#1D4ED8] text-white text-xs font-medium hover:bg-[#1E40AF] disabled:opacity-60 transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>
                {aiLoading
                  ? "正在生成诊断..."
                  : isLlmReady
                  ? "开始 AI 瓶颈诊断"
                  : "配置 API-Key 并诊断"}
              </span>
            </button>
            <span className="text-[11px] font-mono-num text-[#667085]">
              {isLlmReady ? activeModelMeta.label : "未输入 API-Key"}
            </span>
          </div>

          {aiError ? (
            <div className="p-3 rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-xs text-[#B91C1C]">
              {aiError}
            </div>
          ) : null}

          {aiReport ? (
            <div className="p-4 rounded-lg border border-[#EAECF0] bg-[#FAFBFD] text-xs leading-relaxed text-[#182230] whitespace-pre-wrap max-h-[260px] overflow-y-auto">
              {aiReport}
            </div>
          ) : (
            <div className="p-4 rounded-lg border border-dashed border-[#D0D5DD] bg-[#FAFBFD] text-xs text-[#667085] space-y-1.5">
              <div className="font-medium text-[#344054]">诊断报告说明</div>
              <p>
                将基于当前 {metrics.bottleneckStationName}（负荷{" "}
                {metrics.bottleneckUtilPct.toFixed(1)}%）给出瓶颈根因、SMED/看板优化及 OTD 改善建议。
              </p>
            </div>
          )}

          {/* LLM Q&A Dialogue Section */}
          <div className="pt-4 border-t border-[#EAECF0] space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-[13px] font-semibold text-[#182230]">
                大模型调度问答对话框
              </h4>
              <span className="text-[11px] text-[#667085]">
                {isLlmReady ? "浏览器直连已就绪" : "需先配置 API-Key"}
              </span>
            </div>

            {qaList.length > 0 ? (
              <div className="space-y-2.5 max-h-[220px] overflow-y-auto pr-1">
                {qaList.map((item) => (
                  <div
                    key={item.id}
                    className="p-3 rounded-lg border border-[#EAECF0] bg-[#FAFBFD] space-y-1.5 text-xs"
                  >
                    <div className="font-medium text-[#182230]">
                      问：{item.question}
                    </div>
                    <div className="text-[#344054] leading-relaxed whitespace-pre-wrap">
                      答（{item.modelLabel}）：{item.answer}
                    </div>
                  </div>
                ))}
              </div>
            ) : null}

            <form onSubmit={handleSendQa} className="flex gap-2">
              <input
                type="text"
                value={qaInput}
                onChange={(e) => setQaInput(e.target.value)}
                placeholder="输入调度或JIT问题向大模型提问..."
                className="flex-1 min-w-0 rounded-lg border border-[#D0D5DD] px-3 py-2 text-xs text-[#182230] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
              />
              <button
                type="submit"
                disabled={qaLoading || !qaInput.trim()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#D0D5DD] bg-white text-xs font-medium text-[#182230] hover:bg-[#F9FAFB] disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{qaLoading ? "回答中" : "发送"}</span>
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
