import React from "react";
import { RotateCcw, X } from "lucide-react";
import { INDUSTRY_CASES, LAB_MODULES } from "../data/industryCases";
import { IndustryId, ModuleId } from "../types/lab";

interface SidebarNavProps {
  activeModule: ModuleId;
  onSelectModule: (id: ModuleId) => void;
  activeIndustry: IndustryId;
  onSelectIndustry: (id: IndustryId) => void;
  onResetCase: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const GROUPS = [
  "理论与案例基础",
  "需求与柔性规划",
  "JIT协同与调度",
  "绩效仿真与决策",
];

export function SidebarNav({
  activeModule,
  onSelectModule,
  activeIndustry,
  onSelectIndustry,
  onResetCase,
  mobileOpen,
  onCloseMobile,
}: SidebarNavProps) {
  const navContent = (
    <div className="flex h-full flex-col bg-white border-r border-[#E4E7EC]">
      <div className="px-5 py-5 border-b border-[#EAECF0] flex items-center justify-between gap-2">
        <div>
          <h1 className="text-[15px] font-semibold tracking-tight text-[#182230] leading-snug">
            供应链敏捷制造实验室
          </h1>
          <p className="text-[11px] text-[#667085] mt-0.5">
            JIT与协同制造实验体系
          </p>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-1.5 rounded-md text-[#667085] hover:bg-[#F2F4F7]"
          aria-label="关闭导航"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Global Industry Context Slicer in Sidebar */}
      <div className="px-4 py-3.5 border-b border-[#EAECF0] bg-[#FAFBFD]">
        <div className="flex items-center justify-between mb-1.5">
          <label
            htmlFor="global-industry-slice"
            className="text-[11px] font-medium text-[#475467]"
          >
            当前实验行业切片
          </label>
          <button
            type="button"
            onClick={onResetCase}
            className="inline-flex items-center gap-1 text-[11px] text-[#1D4ED8] hover:text-[#1E40AF] font-medium"
            title="恢复该行业基准参数"
          >
            <RotateCcw className="w-3 h-3" />
            <span>重置基准</span>
          </button>
        </div>
        <select
          id="global-industry-slice"
          value={activeIndustry}
          onChange={(e) => onSelectIndustry(e.target.value as IndustryId)}
          className="w-full rounded-lg border border-[#D0D5DD] bg-white px-2.5 py-1.5 text-xs font-medium text-[#182230] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
        >
          {INDUSTRY_CASES.map((c) => (
            <option key={c.id} value={c.id}>
              {c.shortName} · {c.name}
            </option>
          ))}
        </select>
      </div>

      {/* 11 Modules Navigation */}
      <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-4" aria-label="功能模块导航">
        {GROUPS.map((group) => {
          const items = LAB_MODULES.filter((m) => m.group === group);
          return (
            <div key={group}>
              <div className="px-2.5 mb-1.5 text-[11px] font-medium text-[#667085]">
                {group}
              </div>
              <ul className="space-y-0.5">
                {items.map((mod) => {
                  const isActive = mod.id === activeModule;
                  return (
                    <li key={mod.id}>
                      <button
                        type="button"
                        onClick={() => {
                          onSelectModule(mod.id);
                          onCloseMobile();
                        }}
                        className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left text-[13px] transition-colors duration-150 ${
                          isActive
                            ? "bg-[#EFF4FF] text-[#1D4ED8] font-semibold"
                            : "text-[#344054] hover:bg-[#F2F4F7] hover:text-[#182230] font-normal"
                        }`}
                      >
                        <span
                          className={`font-mono-num text-[11px] shrink-0 w-5 ${
                            isActive ? "text-[#1D4ED8]" : "text-[#98A2B3]"
                          }`}
                        >
                          {mod.code}
                        </span>
                        <span className="truncate">{mod.title}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>
    </div>
  );

  return (
    <>
      {/* Desktop persistent sidebar */}
      <aside className="hidden lg:block w-[264px] shrink-0 h-screen sticky top-0">
        {navContent}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#101828]/35 backdrop-blur-[1px]"
            onClick={onCloseMobile}
          />
          <aside className="relative z-10 w-[272px] max-w-[85vw] h-full shadow-xl">
            {navContent}
          </aside>
        </div>
      ) : null}
    </>
  );
}
