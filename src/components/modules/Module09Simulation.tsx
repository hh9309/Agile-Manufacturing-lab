import React, { useEffect, useMemo, useState } from "react";
import { Pause, Play, RotateCcw, SkipForward } from "lucide-react";
import { DisturbanceScenario, IndustryCase, LabParameters } from "../../types/lab";
import { computeLabState, runDisturbanceSimulation } from "../../utils/manufacturingModel";
import { JitAutoFactoryAnimation } from "../JitAutoFactoryAnimation";
import { InteractiveLineChart, MetricStrip, SegmentedSlicer } from "../LabUI";

interface Props {
  industry: IndustryCase;
  params: LabParameters;
  scenario: DisturbanceScenario;
  onChangeScenario: (sc: DisturbanceScenario) => void;
  stationOverrides?: Record<string, { machines?: number; operators?: number }>;
}

const SCENARIO_DESC: Record<DisturbanceScenario, string> = {
  normal: "全周期按常规市场需求波动运行，验证系统日常平稳表现。",
  surge: "第 6–14 天订单需求突发激增 +42%，检验柔性扩能与交期韧性。",
  breakdown: "第 7–12 天瓶颈工位突发设备故障，有效产能骤降至 62%。",
  shortage: "第 8–13 天上游核心物料供料延迟，齐套率阶段性下滑至 58%。",
};

export function Module09Simulation({
  industry,
  params,
  scenario,
  onChangeScenario,
  stationOverrides,
}: Props) {
  const [cursorDay, setCursorDay] = useState<number>(24);
  const [playing, setPlaying] = useState<boolean>(false);

  const { fullSeries, labMetrics } = useMemo(() => {
    const series = runDisturbanceSimulation(industry, params, scenario, stationOverrides);
    const { metrics } = computeLabState(industry, params, stationOverrides);
    return { fullSeries: series, labMetrics: metrics };
  }, [industry, params, scenario, stationOverrides]);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      setCursorDay((prev) => {
        if (prev >= 24) {
          setPlaying(false);
          return 24;
        }
        return prev + 1;
      });
    }, 350);
    return () => window.clearInterval(timer);
  }, [playing]);

  const visibleTicks = fullSeries.slice(0, Math.max(2, cursorDay));
  const labels = visibleTicks.map((t) => `D${t.day}`);
  const lastTick = visibleTicks[visibleTicks.length - 1];

  const avgPullOtd =
    visibleTicks.reduce((acc, t) => acc + t.pullOtd, 0) / visibleTicks.length;
  const avgPushOtd =
    visibleTicks.reduce((acc, t) => acc + t.pushOtd, 0) / visibleTicks.length;

  return (
    <div className="space-y-6">
      <MetricStrip
        items={[
          {
            label: "当前推演进度",
            value: `第 ${cursorDay} / 24 天`,
            note: SCENARIO_DESC[scenario].slice(0, 22) + "...",
          },
          {
            label: "拉动系统均值 OTD",
            value: avgPullOtd.toFixed(1),
            unit: "%",
            note: `推式系统均值 ${avgPushOtd.toFixed(1)}%`,
            tone: avgPullOtd >= 90 ? "good" : "warn",
          },
          {
            label: "当前订单积压 (Pull)",
            value: `${lastTick.backlogPull}`,
            unit: "件",
            note: `推式模式积压 ${lastTick.backlogPush} 件`,
            tone: lastTick.backlogPull <= lastTick.backlogPush ? "good" : "alert",
          },
          {
            label: "当前在制品受控量",
            value: `${lastTick.pullWip}`,
            unit: "件",
            note: `推式失控在制品 ${lastTick.pushWip} 件`,
          },
        ]}
      />

      {/* Scenario Slicer & Playback Deck */}
      <div className="bg-white border border-[#E4E7EC] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-xs font-medium text-[#475467]">突发扰动情景切片</div>
          <SegmentedSlicer<DisturbanceScenario>
            value={scenario}
            onChange={(sc) => {
              onChangeScenario(sc);
              setPlaying(false);
              setCursorDay(24);
            }}
            options={[
              { value: "normal", label: "稳态基准" },
              { value: "surge", label: "订单激增 (+42%)" },
              { value: "breakdown", label: "设备故障 (-38%)" },
              { value: "shortage", label: "物料短缺" },
            ]}
          />
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (cursorDay >= 24) setCursorDay(2);
              setPlaying((p) => !p);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1D4ED8] text-white text-xs font-medium hover:bg-[#1E40AF] transition-colors whitespace-nowrap"
          >
            {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{playing ? "暂停推演" : "动态播放仿真"}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setPlaying(false);
              setCursorDay((d) => Math.min(24, d + 1));
            }}
            className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-[#D0D5DD] bg-white text-xs font-medium text-[#344054] hover:bg-[#F9FAFB]"
          >
            <SkipForward className="w-3.5 h-3.5" />
            <span>单步推进</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setPlaying(false);
              setCursorDay(2);
            }}
            className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-[#D0D5DD] bg-white text-xs font-medium text-[#344054] hover:bg-[#F9FAFB]"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>重置第2天</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <div className="bg-white border border-[#E4E7EC] rounded-xl p-6">
          <h3 className="text-[15px] font-semibold text-[#182230] mb-1">
            情景扰动下日交付能力对比（件/天）
          </h3>
          <p className="text-xs text-[#667085] mb-4">
            {SCENARIO_DESC[scenario]}
          </p>
          <InteractiveLineChart
            labels={labels}
            yUnit="件"
            series={[
              {
                name: "实际订单需求",
                color: "#667085",
                values: visibleTicks.map((t) => t.demand),
                dashed: true,
              },
              {
                name: "敏捷拉动产出",
                color: "#1D4ED8",
                values: visibleTicks.map((t) => t.pullOutput),
              },
              {
                name: "传统推式产出",
                color: "#D97706",
                values: visibleTicks.map((t) => t.pushOutput),
              },
            ]}
          />
        </div>

        <div className="bg-white border border-[#E4E7EC] rounded-xl p-6">
          <h3 className="text-[15px] font-semibold text-[#182230] mb-1">
            在制品库存堆积与恢复轨迹（件）
          </h3>
          <p className="text-xs text-[#667085] mb-4">
            看板拉动系统通过卡数上限锁定 WIP，传统推式系统在设备或供料受阻时极易造成车间拥堵
          </p>
          <InteractiveLineChart
            labels={labels}
            yUnit="件"
            series={[
              {
                name: "拉动模式受控 WIP",
                color: "#0F766E",
                values: visibleTicks.map((t) => t.pullWip),
              },
              {
                name: "传统推式拥堵 WIP",
                color: "#DC2626",
                values: visibleTicks.map((t) => t.pushWip),
              },
            ]}
          />
        </div>
      </div>

      {/* Live JIT Automotive Manufacturing Animation Showcase */}
      <JitAutoFactoryAnimation
        scenario={scenario}
        taktTimeSec={labMetrics.taktTimeSec}
        kanbanCards={labMetrics.kanbanCards}
      />
    </div>
  );
}
