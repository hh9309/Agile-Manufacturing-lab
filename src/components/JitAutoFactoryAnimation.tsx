import React, { useEffect, useRef, useState } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import { DisturbanceScenario } from "../types/lab";
import { SegmentedSlicer } from "./LabUI";

interface Props {
  scenario: DisturbanceScenario;
  taktTimeSec: number;
  kanbanCards: number;
}

interface VehicleState {
  id: number;
  trim: "EV-S1" | "EV-P2" | "EV-X3";
  color: string;
  x: number; // 0..1000 normalized track coordinate
}

interface AgvState {
  id: number;
  lane: 0 | 1 | 2;
  progress: number; // 0..1 from supplier to line-side, 1..2 returning
  hasCargo: boolean;
}

const TRIM_CYCLE: { trim: VehicleState["trim"]; color: string }[] = [
  { trim: "EV-S1", color: "#1D4ED8" },
  { trim: "EV-P2", color: "#0F766E" },
  { trim: "EV-S1", color: "#1D4ED8" },
  { trim: "EV-X3", color: "#B45309" },
];

const STATIONS = [
  { id: "S1", x: 110, label: "S1 白车身焊装", sub: "机械臂定位" },
  { id: "S2", x: 300, label: "S2 三电合装", sub: "瓶颈关键工位" },
  { id: "S3", x: 495, label: "S3 座舱内饰", sub: "SPS套料装配" },
  { id: "S4", x: 690, label: "S4 智能标定", sub: "光学激光检测" },
  { id: "S5", x: 875, label: "S5 终检下线", sub: "整车准时交付" },
];

const SUPPLIERS = [
  { id: "SUP1", x: 300, targetStationX: 300, name: "CTP电池包仓", cargo: "电池总成", lane: 0 as const },
  { id: "SUP2", x: 495, targetStationX: 495, name: "智能座舱仓", cargo: "座椅仪表", lane: 1 as const },
  { id: "SUP3", x: 690, targetStationX: 690, name: "电驱检测仓", cargo: "标定模块", lane: 2 as const },
];

export function JitAutoFactoryAnimation({
  scenario,
  taktTimeSec,
  kanbanCards,
}: Props) {
  const [running, setRunning] = useState<boolean>(true);
  const [speed, setSpeed] = useState<"1x" | "2x">("1x");
  const [flowMode, setFlowMode] = useState<"jit" | "push">("jit");
  const [tick, setTick] = useState<number>(0);

  const stateRef = useRef<{
    time: number;
    nextVehicleId: number;
    delivered: number;
    vehicles: VehicleState[];
    agvs: AgvState[];
  }>({
    time: 0,
    nextVehicleId: 5,
    delivered: 18,
    vehicles: [
      { id: 1, trim: "EV-S1", color: "#1D4ED8", x: 110 },
      { id: 2, trim: "EV-P2", color: "#0F766E", x: 315 },
      { id: 3, trim: "EV-S1", color: "#1D4ED8", x: 525 },
      { id: 4, trim: "EV-X3", color: "#B45309", x: 745 },
    ],
    agvs: [
      { id: 1, lane: 0, progress: 0.25, hasCargo: true },
      { id: 2, lane: 1, progress: 0.72, hasCargo: true },
      { id: 3, lane: 2, progress: 1.35, hasCargo: false },
    ],
  });

  useEffect(() => {
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced) {
      setRunning(false);
    }
  }, []);

  useEffect(() => {
    if (!running) return;
    let rafId = 0;
    let lastTs = performance.now();

    const step = (now: number) => {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;

      const s = stateRef.current;
      const mult = speed === "2x" ? 1.85 : 1.0;
      s.time += dt * mult;

      // Speed adjustments based on active disturbance scenario
      const isBreakdown = scenario === "breakdown";
      const isSurge = scenario === "surge";
      const isShortage = scenario === "shortage";

      const baseConveyorSpeed =
        (isSurge ? 68 : 48) * mult * (isBreakdown ? 0.55 : 1);

      // Update vehicles left-to-right with anti-collision spacing
      const minGap = flowMode === "jit" ? 168 : 88;
      const sorted = [...s.vehicles].sort((a, b) => b.x - a.x);

      for (let i = 0; i < sorted.length; i++) {
        const v = sorted[i];
        const ahead = i > 0 ? sorted[i - 1] : null;

        let localSpeed = baseConveyorSpeed;

        // Station S2 slowdown under breakdown or material shortage
        if (isBreakdown && v.x > 255 && v.x < 335) {
          localSpeed = baseConveyorSpeed * 0.22;
        }
        if (isShortage && v.x > 275 && v.x < 325) {
          localSpeed = baseConveyorSpeed * 0.35;
        }

        // Prevent overlap with ahead car (simulates WIP queuing before S2)
        if (ahead && ahead.x - v.x < minGap) {
          localSpeed = Math.min(localSpeed, 0);
        }

        v.x += localSpeed * dt;
      }

      // Remove delivered vehicles at x >= 975
      const remaining: VehicleState[] = [];
      for (const v of sorted) {
        if (v.x >= 975) {
          s.delivered += 1;
        } else {
          remaining.push(v);
        }
      }

      // Spawn new vehicle at S1 entry if space allows
      const maxWipOnLine = flowMode === "jit" ? 5 : isSurge || isBreakdown ? 8 : 6;
      const minX = remaining.length > 0 ? Math.min(...remaining.map((v) => v.x)) : 999;
      const spawnThreshold = flowMode === "jit" ? 195 : 105;

      if (remaining.length < maxWipOnLine && minX > spawnThreshold) {
        const idx = s.nextVehicleId % TRIM_CYCLE.length;
        remaining.push({
          id: s.nextVehicleId++,
          trim: TRIM_CYCLE[idx].trim,
          color: TRIM_CYCLE[idx].color,
          x: 42,
        });
      }

      s.vehicles = remaining;

      // Update JIS Milk-Run AGVs
      const agvSpeed = (isShortage ? 0.16 : 0.34) * mult;
      s.agvs.forEach((agv) => {
        agv.progress += agvSpeed * dt;
        if (agv.progress >= 2) {
          agv.progress = 0;
          agv.hasCargo = true;
        } else if (agv.progress >= 1) {
          agv.hasCargo = false;
        }
      });

      setTick((t) => (t + 1) % 1000000);
      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [running, speed, scenario, flowMode]);

  const handleResetAnim = () => {
    stateRef.current = {
      time: 0,
      nextVehicleId: 5,
      delivered: 18,
      vehicles: [
        { id: 1, trim: "EV-S1", color: "#1D4ED8", x: 110 },
        { id: 2, trim: "EV-P2", color: "#0F766E", x: 315 },
        { id: 3, trim: "EV-S1", color: "#1D4ED8", x: 525 },
        { id: 4, trim: "EV-X3", color: "#B45309", x: 745 },
      ],
      agvs: [
        { id: 1, lane: 0, progress: 0.25, hasCargo: true },
        { id: 2, lane: 1, progress: 0.72, hasCargo: true },
        { id: 3, lane: 2, progress: 1.35, hasCargo: false },
      ],
    };
    setTick((t) => t + 1);
  };

  const sim = stateRef.current;
  const conveyorOffset = (sim.time * 42) % 28;
  const wipCount = sim.vehicles.length;

  const scenarioBadgeText =
    scenario === "normal"
      ? "稳态混流节拍"
      : scenario === "surge"
      ? "急单激增 (+42%)"
      : scenario === "breakdown"
      ? "S2 合装工位故障"
      : "上游电池供料延迟";

  return (
    <div className="bg-white border border-[#E4E7EC] rounded-xl overflow-hidden">
      {/* Header & Controls */}
      <div className="px-6 py-4 border-b border-[#EAECF0] flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-[15px] font-semibold text-[#182230]">
            准时制汽车总装线实时运作数字仿真（实例动画）
          </h3>
          <p className="text-xs text-[#667085] mt-0.5">
            联动上方扰动情景（{scenarioBadgeText}），直观展示多车型混流、机械臂装配、JIS AGV 供料与看板限流控制
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <SegmentedSlicer
            value={flowMode}
            onChange={setFlowMode}
            options={[
              { value: "jit", label: "JIT 看板限流" },
              { value: "push", label: "推式积压对照" },
            ]}
          />
          <SegmentedSlicer
            value={speed}
            onChange={setSpeed}
            options={[
              { value: "1x", label: "1× 常速" },
              { value: "2x", label: "2× 倍速" },
            ]}
          />
          <button
            type="button"
            onClick={() => setRunning((r) => !r)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1D4ED8] text-white text-xs font-medium hover:bg-[#1E40AF] transition-colors whitespace-nowrap"
          >
            {running ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{running ? "暂停" : "播放"}</span>
          </button>
          <button
            type="button"
            onClick={handleResetAnim}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#D0D5DD] bg-white text-xs text-[#344054] hover:bg-[#F9FAFB]"
            aria-label="重置动画状态"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Live Factory SVG Stage */}
      <div className="p-4 sm:p-6 bg-[#FAFBFD]">
        <svg
          viewBox="0 0 1000 370"
          className="w-full h-auto rounded-xl border border-[#E4E7EC] bg-[#FFFFFF] select-none"
          aria-label="准时制汽车制造总装线动画场景"
          data-frame={tick}
        >
          <defs>
            <pattern
              id="floorGrid"
              width="40"
              height="40"
              patternUnits="userSpaceOnUse"
            >
              <path
                d="M 40 0 L 0 0 0 40"
                fill="none"
                stroke="#F2F4F7"
                strokeWidth="1"
              />
            </pattern>
            <linearGradient id="laserBeam" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0EA5E9" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#0EA5E9" stopOpacity="0.02" />
            </linearGradient>
          </defs>

          {/* Subtle Shopfloor Blueprint Grid */}
          <rect width="1000" height="370" fill="url(#floorGrid)" />

          {/* Zone Header Band */}
          <rect x="0" y="0" width="1000" height="34" fill="#F8FAFC" />
          <line x1="0" y1="34" x2="1000" y2="34" stroke="#E4E7EC" strokeWidth="1" />
          <text x="20" y="21" className="fill-[#475467] text-[11px] font-medium">
            上游 JIS 准时排序供料区（Milk-Run AGV）
          </text>
          <text x="980" y="21" textAnchor="end" className="fill-[#182230] text-[11px] font-mono">
            节拍 Takt {taktTimeSec.toFixed(0)}s · 线内WIP {wipCount}台 · 看板 {kanbanCards}卡 · 累计下线 {sim.delivered}台
          </text>

          {/* Upper Row: 3 JIS Suppliers & AGV Guideways */}
          {SUPPLIERS.map((sup) => {
            const isShort = scenario === "shortage" && sup.lane === 0;
            const agv = sim.agvs.find((a) => a.lane === sup.lane);
            const t = agv ? (agv.progress <= 1 ? agv.progress : 2 - agv.progress) : 0;
            const agvY = 92 + t * 94;
            const pulseY = 188 - ((sim.time * 70 + sup.lane * 35) % 96);

            return (
              <g key={sup.id}>
                {/* Guideway Track */}
                <line
                  x1={sup.x - 10}
                  y1="96"
                  x2={sup.x - 10}
                  y2="205"
                  stroke="#CBD5E1"
                  strokeWidth="2.5"
                />
                {/* Kanban Signal Return Line */}
                <line
                  x1={sup.x + 14}
                  y1="96"
                  x2={sup.x + 14}
                  y2="205"
                  stroke={isShort ? "#DC2626" : "#0F766E"}
                  strokeWidth="1.2"
                  strokeDasharray="4 3"
                />
                {/* Kanban Pulse Dot */}
                <circle
                  cx={sup.x + 14}
                  cy={pulseY}
                  r="3"
                  fill={isShort ? "#DC2626" : "#0F766E"}
                />

                {/* Supplier Dock Box */}
                <g transform={`translate(${sup.x - 70}, 44)`}>
                  <rect
                    width="140"
                    height="46"
                    rx="7"
                    fill={isShort ? "#FEF2F2" : "#F8FAFC"}
                    stroke={isShort ? "#DC2626" : "#CBD5E1"}
                    strokeWidth="1.2"
                  />
                  <text
                    x="10"
                    y="19"
                    className="fill-[#182230] text-[11px] font-semibold"
                  >
                    {sup.name}
                  </text>
                  <text
                    x="10"
                    y="35"
                    className={`text-[10px] ${
                      isShort ? "fill-[#B91C1C] font-semibold" : "fill-[#0F766E]"
                    }`}
                  >
                    {isShort ? "供料延迟告警" : `JIS准时供料 · ${sup.cargo}`}
                  </text>
                </g>

                {/* Moving JIS AGV Shuttle */}
                <g transform={`translate(${sup.x - 24}, ${agvY})`}>
                  <rect
                    width="28"
                    height="18"
                    rx="4"
                    fill="#1E293B"
                  />
                  {/* AGV Sensor Strip */}
                  <rect x="2" y="2" width="24" height="3" rx="1" fill="#38BDF8" />
                  {/* Cargo Module */}
                  {agv?.hasCargo && !isShort ? (
                    <rect
                      x="5"
                      y="7"
                      width="18"
                      height="8"
                      rx="1.5"
                      fill={sup.lane === 0 ? "#1D4ED8" : sup.lane === 1 ? "#0F766E" : "#D97706"}
                    />
                  ) : null}
                </g>
              </g>
            );
          })}

          {/* Line-Side Kanban Buffer Indicator between S1 and S2 */}
          <g transform="translate(185, 200)">
            <rect
              width="66"
              height="22"
              rx="4"
              fill={flowMode === "jit" ? "#F0FDFA" : "#FEF2F2"}
              stroke={flowMode === "jit" ? "#0F766E" : "#DC2626"}
              strokeWidth="1"
            />
            <text
              x="33"
              y="14"
              textAnchor="middle"
              className={`text-[9.5px] font-medium ${
                flowMode === "jit" ? "fill-[#0F766E]" : "fill-[#B91C1C]"
              }`}
            >
              {flowMode === "jit" ? "看板限流区" : "推式缓冲池"}
            </text>
          </g>

          {/* Main Assembly Line Conveyor Track */}
          <g transform="translate(0, 270)">
            {/* Track Frame */}
            <rect x="24" y="14" width="952" height="22" rx="4" fill="#E2E8F0" stroke="#CBD5E1" />
            {/* Moving Skillet Slats */}
            {Array.from({ length: 34 }, (_, idx) => {
              const slatX = 28 + idx * 28 + conveyorOffset;
              if (slatX > 970) return null;
              return (
                <line
                  key={idx}
                  x1={slatX}
                  y1="16"
                  x2={slatX}
                  y2="34"
                  stroke="#94A3B8"
                  strokeWidth="1.5"
                />
              );
            })}
          </g>

          {/* 5 Assembly Stations (Robots, Gantry, Laser Scanner) */}
          {STATIONS.map((st, idx) => {
            const isFault = scenario === "breakdown" && st.id === "S2";
            const armSwing = isFault ? 0 : Math.sin(sim.time * 3.4 + idx * 1.2) * 14;
            const liftOffset = isFault ? 0 : Math.abs(Math.sin(sim.time * 2.2)) * 10;

            return (
              <g key={st.id}>
                {/* Station Floor Pad */}
                <rect
                  x={st.x - 62}
                  y="224"
                  width="124"
                  height="78"
                  rx="8"
                  fill={isFault ? "#FEF2F2" : "#F8FAFC"}
                  stroke={isFault ? "#DC2626" : "#CBD5E1"}
                  strokeWidth={isFault ? "1.6" : "1"}
                  strokeDasharray={isFault ? "none" : "4 3"}
                />

                {/* S1 Welding Robot Arm */}
                {st.id === "S1" ? (
                  <g transform={`translate(${st.x}, 226)`}>
                    <rect x="-12" y="-8" width="24" height="10" rx="2" fill="#334155" />
                    <g transform={`rotate(${armSwing})`}>
                      <line x1="0" y1="0" x2="-16" y2="26" stroke="#1E293B" strokeWidth="4.5" strokeLinecap="round" />
                      <circle cx="-16" cy="26" r="3" fill="#2563EB" />
                      <line x1="-16" y1="26" x2="6" y2="38" stroke="#475467" strokeWidth="3" strokeLinecap="round" />
                      {/* Subtle weld flash */}
                      {Math.sin(sim.time * 12) > 0.65 && running ? (
                        <circle cx="8" cy="40" r="4" fill="#F59E0B" opacity="0.85" />
                      ) : null}
                    </g>
                  </g>
                ) : null}

                {/* S2 Gantry & Battery Marriage Lift */}
                {st.id === "S2" ? (
                  <g transform={`translate(${st.x}, 216)`}>
                    <line x1="-38" y1="0" x2="38" y2="0" stroke={isFault ? "#DC2626" : "#1E293B"} strokeWidth="4" />
                    <line x1="-34" y1="0" x2="-34" y2="68" stroke="#64748B" strokeWidth="2.5" />
                    <line x1="34" y1="0" x2="34" y2="68" stroke="#64748B" strokeWidth="2.5" />
                    {/* Lifting Hoist */}
                    <line x1="0" y1="2" x2="0" y2={16 + liftOffset} stroke="#1D4ED8" strokeWidth="2" />
                    <rect x="-14" y={16 + liftOffset} width="28" height="7" rx="2" fill={isFault ? "#DC2626" : "#1D4ED8"} />
                  </g>
                ) : null}

                {/* S3 Dual Cockpit Assembly Arms */}
                {st.id === "S3" ? (
                  <g transform={`translate(${st.x}, 224)`}>
                    <g transform={`translate(-22, 0) rotate(${armSwing * 0.7})`}>
                      <line x1="0" y1="0" x2="8" y2="28" stroke="#0F766E" strokeWidth="4" strokeLinecap="round" />
                    </g>
                    <g transform={`translate(22, 0) rotate(${-armSwing * 0.7})`}>
                      <line x1="0" y1="0" x2="-8" y2="28" stroke="#0F766E" strokeWidth="4" strokeLinecap="round" />
                    </g>
                  </g>
                ) : null}

                {/* S4 ADAS Laser Calibration Arch */}
                {st.id === "S4" ? (
                  <g transform={`translate(${st.x}, 218)`}>
                    <path d="M -36 66 L -36 4 L 36 4 L 36 66" fill="none" stroke="#334155" strokeWidth="3" />
                    <polygon
                      points={`${-12 + Math.sin(sim.time * 4) * 14},6 ${12 + Math.sin(sim.time * 4) * 14},6 24,62 -24,62`}
                      fill="url(#laserBeam)"
                    />
                  </g>
                ) : null}

                {/* S5 Final Delivery Gate */}
                {st.id === "S5" ? (
                  <g transform={`translate(${st.x}, 218)`}>
                    <path d="M -32 66 L -32 4 L 32 4 L 32 66" fill="none" stroke="#0F766E" strokeWidth="2.5" />
                    <circle cx="0" cy="4" r="4" fill="#10B981" />
                  </g>
                ) : null}

                {/* Station Labels */}
                <text
                  x={st.x}
                  y="324"
                  textAnchor="middle"
                  className="fill-[#182230] text-[11px] font-semibold"
                >
                  {st.label}
                </text>
                <text
                  x={st.x}
                  y="340"
                  textAnchor="middle"
                  className={`text-[10px] ${
                    isFault ? "fill-[#B91C1C] font-semibold" : "fill-[#667085]"
                  }`}
                >
                  {isFault ? "设备故障停机降效" : st.sub}
                </text>
              </g>
            );
          })}

          {/* Moving Vehicles Transforming Across Assembly Stations */}
          {sim.vehicles.map((v) => {
            const hasBatteryAndWheels = v.x >= 285;
            const hasFullBody = v.x >= 480;
            const isVerified = v.x >= 700;

            return (
              <g key={v.id} transform={`translate(${v.x - 34}, 244)`}>
                {/* Vehicle Trim Tag */}
                <text
                  x="34"
                  y="-6"
                  textAnchor="middle"
                  className="fill-[#475467] text-[9px] font-mono"
                >
                  {v.trim}
                </text>

                {/* Base Chassis Frame (S1+) */}
                <rect
                  x="4"
                  y="24"
                  width="60"
                  height="10"
                  rx="3"
                  fill={hasFullBody ? v.color : "#94A3B8"}
                />

                {/* Upper Cabin Profile */}
                {hasFullBody ? (
                  <path
                    d="M 10 24 L 18 10 L 48 10 L 58 24 Z"
                    fill={v.color}
                  />
                ) : (
                  <path
                    d="M 10 24 L 18 10 L 48 10 L 58 24 Z"
                    fill="none"
                    stroke="#64748B"
                    strokeWidth="1.6"
                    strokeDasharray="3 2"
                  />
                )}

                {/* Cabin Windows once S3 installed */}
                {hasFullBody ? (
                  <path
                    d="M 20 13 L 32 13 L 32 22 L 14 22 Z M 35 13 L 46 13 L 53 22 L 35 22 Z"
                    fill="#E0F2FE"
                  />
                ) : null}

                {/* Underbody CTP Battery Pack (added at S2) */}
                {hasBatteryAndWheels ? (
                  <rect x="18" y="33" width="32" height="3.5" rx="1" fill="#0F766E" />
                ) : null}

                {/* Wheels (added at S2) */}
                {hasBatteryAndWheels ? (
                  <g>
                    <circle cx="17" cy="36" r="6" fill="#1E293B" />
                    <circle cx="17" cy="36" r="2.5" fill="#CBD5E1" />
                    <circle cx="51" cy="36" r="6" fill="#1E293B" />
                    <circle cx="51" cy="36" r="2.5" fill="#CBD5E1" />
                  </g>
                ) : (
                  <g>
                    <rect x="14" y="34" width="6" height="4" fill="#CBD5E1" />
                    <rect x="48" y="34" width="6" height="4" fill="#CBD5E1" />
                  </g>
                )}

                {/* Illuminated Headlight after S4/S5 QA pass */}
                {isVerified ? (
                  <g>
                    <rect x="61" y="26" width="3" height="4" rx="1" fill="#FACC15" />
                    <polygon points="64,26 78,22 78,34 64,30" fill="#FEF08A" opacity="0.45" />
                  </g>
                ) : null}
              </g>
            );
          })}

          {/* Legend Footer Strip */}
          <g transform="translate(20, 358)">
            <text x="0" y="0" className="fill-[#667085] text-[10px]">
              图例：蓝/绿/琥珀色车身代表混流车型（EV-S1 / EV-P2 / EV-X3） · 实线黑轨为 JIS AGV 配送路径 · 虚线为电子看板拉动信号
            </text>
          </g>
        </svg>
      </div>

      {/* Concise ~300-char Mechanism Explanation */}
      <div className="px-6 py-4 bg-white border-t border-[#EAECF0]">
        <div className="text-xs font-semibold text-[#182230] mb-1.5">
          仿真机理阐述
        </div>
        <p className="text-xs text-[#475467] leading-relaxed">
          该数字仿真直观呈现多车型混流汽车总装线的准时制（JIT）协同运行机理。主装配线由S1白车身焊装、S2三电合装（瓶颈工位）、S3座舱内饰、S4智能标定与S5终检下线组成，蓝、绿、琥珀三色车身代表EV-S1、EV-P2与EV-X3混流车型，沿输送节拍依次完成焊接、电池底盘合装、内饰装配与激光标定后交付。产线上方配置三组准时排序（JIS）物料仓与AGV循环供料轨道，虚线脉动实时传递电子看板拉动信号，确保电池包、座舱总成按需同步抵达线边。切换“JIT看板限流”与“推式积压对照”模式，并联动稳态、急单激增、S2故障与供料延迟等扰动情景，可直观对比看板上限如何锁定在制品（WIP）、抑制拥堵堆积，体现拉动供料对交付韧性的支撑。
        </p>
      </div>
    </div>
  );
}
