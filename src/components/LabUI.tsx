import React, { useState } from "react";

interface ParameterSliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit: string;
  hint?: string;
  formatValue?: (val: number) => string;
  onChange: (val: number) => void;
}

export function ParameterSlider({
  label,
  value,
  min,
  max,
  step = 1,
  unit,
  hint,
  formatValue,
  onChange,
}: ParameterSliderProps) {
  const display = formatValue ? formatValue(value) : String(value);
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <label className="text-[13px] font-medium text-[#344054]">{label}</label>
        <span className="font-mono-num text-[13px] font-semibold text-[#182230]">
          {display}
          <span className="ml-1 text-[11px] font-normal text-[#667085]">{unit}</span>
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="lab-slider w-full cursor-pointer"
        aria-label={label}
      />
      <div className="flex items-center justify-between text-[11px] text-[#98A2B3] font-mono-num">
        <span>{min}{unit}</span>
        {hint ? <span className="font-sans text-[#667085] truncate max-w-[160px]">{hint}</span> : null}
        <span>{max}{unit}</span>
      </div>
    </div>
  );
}

interface SegmentedOption<T extends string> {
  value: T;
  label: string;
}

export function SegmentedSlicer<T extends string>({
  options,
  value,
  onChange,
  size = "sm",
}: {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (val: T) => void;
  size?: "sm" | "md";
}) {
  return (
    <div className="inline-flex items-center rounded-lg bg-[#EEF1F5] p-1 border border-[#E4E7EC]">
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange(opt.value)}
            className={`whitespace-nowrap shrink-0 rounded-md font-medium transition-colors duration-150 ${
              size === "sm" ? "px-3 py-1.5 text-xs" : "px-3.5 py-2 text-[13px]"
            } ${
              active
                ? "bg-white text-[#182230] shadow-xs"
                : "text-[#475467] hover:text-[#182230]"
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export interface KpiItem {
  label: string;
  value: string;
  unit?: string;
  note?: string;
  tone?: "normal" | "good" | "warn" | "alert";
}

export function MetricStrip({ items }: { items: KpiItem[] }) {
  const toneClass = (tone?: KpiItem["tone"]) => {
    switch (tone) {
      case "good":
        return "text-[#0F766E]";
      case "warn":
        return "text-[#B45309]";
      case "alert":
        return "text-[#B91C1C]";
      default:
        return "text-[#182230]";
    }
  };

  return (
    <div className="grid grid-cols-2 md:grid-cols-4 bg-white border border-[#E4E7EC] rounded-xl divide-y md:divide-y-0 md:divide-x divide-[#EAECF0]">
      {items.map((item, idx) => (
        <div key={idx} className="px-5 py-4 flex flex-col justify-between gap-1">
          <div className="text-xs text-[#667085]">{item.label}</div>
          <div className={`text-2xl font-semibold font-mono-num tracking-tight ${toneClass(item.tone)}`}>
            {item.value}
            {item.unit ? (
              <span className="ml-1 text-xs font-normal text-[#667085]">{item.unit}</span>
            ) : null}
          </div>
          {item.note ? (
            <div className="text-[11px] text-[#667085] truncate">{item.note}</div>
          ) : null}
        </div>
      ))}
    </div>
  );
}

export interface ChartSeries {
  name: string;
  color: string;
  values: number[];
  dashed?: boolean;
}

export function InteractiveLineChart({
  labels,
  series,
  height = 240,
  yUnit = "",
  referenceLine,
}: {
  labels: string[];
  series: ChartSeries[];
  height?: number;
  yUnit?: string;
  referenceLine?: { value: number; label: string; color?: string };
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const width = 680;
  const padL = 46;
  const padR = 18;
  const padT = 18;
  const padB = 28;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const allVals = [
    ...series.flatMap((s) => s.values),
    ...(referenceLine ? [referenceLine.value] : []),
  ].filter((v) => Number.isFinite(v));
  const minRaw = allVals.length > 0 ? Math.min(...allVals) : 0;
  const maxRaw = allVals.length > 0 ? Math.max(...allVals) : 10;
  const minVal = Math.max(0, Math.floor(minRaw * 0.85));
  const maxVal = Math.max(minVal + 1, Math.ceil(maxRaw * 1.12));

  const xPos = (i: number) =>
    labels.length <= 1 ? padL + plotW / 2 : padL + (i / (labels.length - 1)) * plotW;
  const yPos = (v: number) => {
    const safeV = Number.isFinite(v) ? v : minVal;
    return padT + plotH - ((safeV - minVal) / (maxVal - minVal)) * plotH;
  };

  const gridTicks = [0, 0.25, 0.5, 0.75, 1].map((t) =>
    Math.round(minVal + t * (maxVal - minVal))
  );

  return (
    <div className="w-full">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
        <div className="flex flex-wrap items-center gap-4 text-xs text-[#475467]">
          {series.map((s) => (
            <div key={s.name} className="flex items-center gap-1.5">
              <span
                className="inline-block w-3 h-0.5 rounded-full"
                style={{
                  backgroundColor: s.color,
                  borderBottom: s.dashed ? `2px dashed ${s.color}` : undefined,
                }}
              />
              <span>{s.name}</span>
            </div>
          ))}
          {referenceLine ? (
            <div className="flex items-center gap-1.5 text-[#667085]">
              <span
                className="inline-block w-3 h-0 border-t border-dashed"
                style={{ borderColor: referenceLine.color || "#B45309" }}
              />
              <span>{referenceLine.label}</span>
            </div>
          ) : null}
        </div>
        {hoverIdx !== null && labels[hoverIdx] ? (
          <div className="text-xs font-mono-num text-[#344054]">
            {labels[hoverIdx]}
            {series.map((s) => (
              <span key={s.name} className="ml-3">
                {s.name}: <strong>{s.values[hoverIdx]?.toFixed(1)}{yUnit}</strong>
              </span>
            ))}
          </div>
        ) : (
          <span className="text-[11px] text-[#98A2B3]">悬停曲线查看切片数值</span>
        )}
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto overflow-visible select-none"
        onMouseLeave={() => setHoverIdx(null)}
      >
        {gridTicks.map((tick, idx) => {
          const y = yPos(tick);
          return (
            <g key={idx}>
              <line
                x1={padL}
                y1={y}
                x2={width - padR}
                y2={y}
                stroke="#EAECF0"
                strokeWidth="1"
              />
              <text
                x={padL - 8}
                y={y + 3.5}
                textAnchor="end"
                className="fill-[#98A2B3] text-[10px] font-mono"
              >
                {tick}
              </text>
            </g>
          );
        })}

        {referenceLine ? (
          <line
            x1={padL}
            y1={yPos(referenceLine.value)}
            x2={width - padR}
            y2={yPos(referenceLine.value)}
            stroke={referenceLine.color || "#B45309"}
            strokeWidth="1.25"
            strokeDasharray="5 4"
          />
        ) : null}

        {series.map((s) => {
          const pts = s.values
            .map((v, i) => `${xPos(i).toFixed(1)},${yPos(v).toFixed(1)}`)
            .join(" ");
          return (
            <g key={s.name}>
              <polyline
                fill="none"
                stroke={s.color}
                strokeWidth="2.2"
                strokeDasharray={s.dashed ? "5 4" : undefined}
                strokeLinecap="round"
                strokeLinejoin="round"
                points={pts}
              />
              {hoverIdx !== null && s.values[hoverIdx] !== undefined ? (
                <circle
                  cx={xPos(hoverIdx)}
                  cy={yPos(s.values[hoverIdx])}
                  r="4"
                  fill="#FFFFFF"
                  stroke={s.color}
                  strokeWidth="2"
                />
              ) : null}
            </g>
          );
        })}

        {hoverIdx !== null ? (
          <line
            x1={xPos(hoverIdx)}
            y1={padT}
            x2={xPos(hoverIdx)}
            y2={padT + plotH}
            stroke="#CBD5E1"
            strokeWidth="1"
            strokeDasharray="3 3"
          />
        ) : null}

        {labels.map((lbl, i) => {
          const stepShow = Math.max(1, Math.ceil(labels.length / 8));
          const x = xPos(i);
          return (
            <g key={lbl + i}>
              {i % stepShow === 0 || i === labels.length - 1 ? (
                <text
                  x={x}
                  y={height - 6}
                  textAnchor="middle"
                  className="fill-[#98A2B3] text-[10px] font-mono"
                >
                  {lbl}
                </text>
              ) : null}
              <rect
                x={x - plotW / Math.max(1, labels.length * 2)}
                y={padT}
                width={plotW / Math.max(1, labels.length)}
                height={plotH}
                fill="transparent"
                onMouseEnter={() => setHoverIdx(i)}
              />
            </g>
          );
        })}
      </svg>
    </div>
  );
}
