import React, { Component, ReactNode, useMemo, useState } from "react";
import { Menu } from "lucide-react";
import { INDUSTRY_CASES, LAB_MODULES } from "./data/industryCases";
import {
  DisturbanceScenario,
  IndustryId,
  LabParameters,
  ModuleId,
} from "./types/lab";
import { computeLabState } from "./utils/manufacturingModel";
import { LlmConfig } from "./utils/llmClient";
import { LlmConfigModal } from "./components/LlmConfigModal";
import { SidebarNav } from "./components/SidebarNav";
import { Module01Algebra } from "./components/modules/Module01Algebra";
import { Module02Cases } from "./components/modules/Module02Cases";
import { Module03Demand } from "./components/modules/Module03Demand";
import { Module04Capacity } from "./components/modules/Module04Capacity";
import { Module05Scheduling } from "./components/modules/Module05Scheduling";
import { Module06SupplyKanban } from "./components/modules/Module06SupplyKanban";
import { Module07Routing } from "./components/modules/Module07Routing";
import { Module08Performance } from "./components/modules/Module08Performance";
import { Module09Simulation } from "./components/modules/Module09Simulation";
import { Module10SolverAI } from "./components/modules/Module10SolverAI";
import { Module11Learning } from "./components/modules/Module11Learning";

interface BoundaryProps {
  resetKey: string;
  onReset: () => void;
  children: ReactNode;
}

interface BoundaryState {
  hasError: boolean;
}

class LabErrorBoundary extends Component<BoundaryProps, BoundaryState> {
  constructor(props: BoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): BoundaryState {
    return { hasError: true };
  }

  componentDidUpdate(prevProps: BoundaryProps) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.hasError) {
      this.setState({ hasError: false });
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="bg-white border border-[#FECACA] rounded-xl p-6 space-y-3">
          <h3 className="text-[15px] font-semibold text-[#B91C1C]">
            当前实验视图渲染遇到异常
          </h3>
          <p className="text-xs text-[#475467]">
            可能是自定义参数或脚本输入超出边界，点击下方按钮即可恢复默认基准工况。
          </p>
          <button
            type="button"
            onClick={() => {
              this.setState({ hasError: false });
              this.props.onReset();
            }}
            className="px-3.5 py-2 rounded-lg bg-[#1D4ED8] text-white text-xs font-medium hover:bg-[#1E40AF]"
          >
            恢复默认工况
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const [activeModule, setActiveModule] = useState<ModuleId>("m01");
  const [activeIndustryId, setActiveIndustryId] = useState<IndustryId>("auto");
  const [params, setParams] = useState<LabParameters>(
    () => ({ ...INDUSTRY_CASES[0].defaultParams })
  );
  const [stationOverrides, setStationOverrides] = useState<
    Record<string, { machines?: number; operators?: number }>
  >({});
  const [scenario, setScenario] = useState<DisturbanceScenario>("normal");
  const [mobileNavOpen, setMobileNavOpen] = useState<boolean>(false);
  const [llmConfig, setLlmConfig] = useState<LlmConfig>({
    model: "gemini-3-flash",
    apiKey: "",
    confirmed: false,
  });
  const [llmModalOpen, setLlmModalOpen] = useState<boolean>(false);

  const activeIndustry = useMemo(
    () =>
      INDUSTRY_CASES.find((c) => c.id === activeIndustryId) ?? INDUSTRY_CASES[0],
    [activeIndustryId]
  );

  const { stations, metrics } = useMemo(
    () => computeLabState(activeIndustry, params, stationOverrides),
    [activeIndustry, params, stationOverrides]
  );

  const handleSelectIndustry = (id: IndustryId) => {
    const found = INDUSTRY_CASES.find((c) => c.id === id);
    if (!found) return;
    setActiveIndustryId(id);
    setParams({ ...found.defaultParams });
    setStationOverrides({});
  };

  const handleResetCase = () => {
    setParams({ ...activeIndustry.defaultParams });
    setStationOverrides({});
    setScenario("normal");
  };

  const handleUpdateParams = (patch: Partial<LabParameters>) => {
    setParams((prev) => ({ ...prev, ...patch }));
  };

  const handleUpdateStation = (
    stationId: string,
    field: "machines" | "operators",
    delta: number
  ) => {
    const baseStation = activeIndustry.stations.find((s) => s.id === stationId);
    if (!baseStation) return;
    setStationOverrides((prev) => {
      const current = prev[stationId] ?? {};
      const currentVal = current[field] ?? baseStation[field];
      const nextVal = Math.max(1, Math.min(12, currentVal + delta));
      return {
        ...prev,
        [stationId]: {
          ...current,
          [field]: nextVal,
        },
      };
    });
  };

  const currentModuleMeta =
    LAB_MODULES.find((m) => m.id === activeModule) ?? LAB_MODULES[0];

  return (
    <div className="min-h-screen flex bg-[#F6F7F9] text-[#182230]">
      <SidebarNav
        activeModule={activeModule}
        onSelectModule={setActiveModule}
        activeIndustry={activeIndustryId}
        onSelectIndustry={handleSelectIndustry}
        onResetCase={handleResetCase}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Refined Minimal Top Bar */}
        <header className="sticky top-0 z-20 bg-white/95 backdrop-blur-xs border-b border-[#E4E7EC] px-6 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-[#475467] hover:bg-[#F2F4F7]"
              aria-label="打开模块菜单"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <div className="text-xs text-[#667085] flex items-center gap-1.5 truncate">
                <span>{currentModuleMeta.group}</span>
                <span aria-hidden="true">/</span>
                <span className="font-mono-num">模块 {currentModuleMeta.code}</span>
              </div>
              <h2 className="text-lg font-semibold text-[#182230] truncate">
                {currentModuleMeta.title}
              </h2>
            </div>
          </div>

          <div className="hidden sm:flex items-center gap-6 shrink-0 text-xs text-[#475467]">
            <div>
              行业切片：<strong className="text-[#182230]">{activeIndustry.shortName}</strong>
            </div>
            <div className="font-mono-num">
              节拍 <strong className="text-[#182230]">{metrics.taktTimeSec.toFixed(1)}s</strong>
              <span className="mx-1.5 text-[#D0D5DD]">|</span>
              OTD <strong className="text-[#0F766E]">{metrics.otdPct.toFixed(1)}%</strong>
            </div>
          </div>
        </header>

        {/* Main Content Viewport */}
        <main className="flex-1 p-6 max-w-[1320px] w-full mx-auto">
          <p className="text-[13px] text-[#475467] mb-5">
            {currentModuleMeta.subtitle}
          </p>

          <LabErrorBoundary
            resetKey={`${activeModule}-${activeIndustryId}`}
            onReset={handleResetCase}
          >
          {activeModule === "m01" ? (
            <Module01Algebra
              industry={activeIndustry}
              params={params}
              stations={stations}
              metrics={metrics}
              stationOverrides={stationOverrides}
              onUpdateParams={handleUpdateParams}
            />
          ) : null}

          {activeModule === "m02" ? (
            <Module02Cases
              activeIndustry={activeIndustryId}
              onSelectIndustry={handleSelectIndustry}
              onNavigateToLab={() => setActiveModule("m01")}
            />
          ) : null}

          {activeModule === "m03" ? (
            <Module03Demand
              industry={activeIndustry}
              params={params}
              metrics={metrics}
              onUpdateParams={handleUpdateParams}
            />
          ) : null}

          {activeModule === "m04" ? (
            <Module04Capacity
              industry={activeIndustry}
              params={params}
              stations={stations}
              metrics={metrics}
              stationOverrides={stationOverrides}
              onUpdateParams={handleUpdateParams}
              onUpdateStation={handleUpdateStation}
              onResetStations={() => setStationOverrides({})}
            />
          ) : null}

          {activeModule === "m05" ? (
            <Module05Scheduling
              industry={activeIndustry}
              params={params}
              metrics={metrics}
              onUpdateParams={handleUpdateParams}
            />
          ) : null}

          {activeModule === "m06" ? (
            <Module06SupplyKanban
              industry={activeIndustry}
              params={params}
              metrics={metrics}
              onUpdateParams={handleUpdateParams}
            />
          ) : null}

          {activeModule === "m07" ? (
            <Module07Routing
              industry={activeIndustry}
              params={params}
              stations={stations}
              metrics={metrics}
            />
          ) : null}

          {activeModule === "m08" ? (
            <Module08Performance
              industry={activeIndustry}
              params={params}
              metrics={metrics}
              stationOverrides={stationOverrides}
            />
          ) : null}

          {activeModule === "m09" ? (
            <Module09Simulation
              industry={activeIndustry}
              params={params}
              scenario={scenario}
              onChangeScenario={setScenario}
              stationOverrides={stationOverrides}
            />
          ) : null}

          {activeModule === "m10" ? (
            <Module10SolverAI
              industry={activeIndustry}
              params={params}
              stations={stations}
              metrics={metrics}
              scenario={scenario}
              llmConfig={llmConfig}
              onOpenLlmModal={() => setLlmModalOpen(true)}
            />
          ) : null}

          {activeModule === "m11" ? (
            <Module11Learning
              industry={activeIndustry}
              params={params}
              stationOverrides={stationOverrides}
              onJumpModule={setActiveModule}
            />
          ) : null}
          </LabErrorBoundary>
        </main>
      </div>

      <LlmConfigModal
        open={llmModalOpen}
        config={llmConfig}
        onClose={() => setLlmModalOpen(false)}
        onConfirm={setLlmConfig}
      />
    </div>
  );
}
