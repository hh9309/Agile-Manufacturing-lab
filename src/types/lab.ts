export type ModuleId =
  | "m01"
  | "m02"
  | "m03"
  | "m04"
  | "m05"
  | "m06"
  | "m07"
  | "m08"
  | "m09"
  | "m10"
  | "m11";

export type IndustryId =
  | "auto"
  | "electronics"
  | "apparel"
  | "equipment"
  | "appliance"
  | "custom";

export type ProductionMode = "pull" | "push";

export type DisturbanceScenario =
  | "normal"
  | "surge"
  | "breakdown"
  | "shortage";

export interface StationSpec {
  id: string;
  name: string;
  processType: string;
  baseCycleSec: number; // Base processing time per unit (sec)
  machines: number;
  operators: number;
  defectPct: number; // %
  automationLevel: number; // 0-1
}

export interface ProductFamily {
  id: string;
  code: string;
  name: string;
  sharePct: number;
  cycleMultiplier: number;
  unitMargin: number; // CNY
  setupWeight: number;
}

export interface SupplierNode {
  id: string;
  name: string;
  material: string;
  distanceKm: number;
  leadTimeHours: number;
  deliveriesPerDay: number;
  jitScore: number; // 0-100
  onTimePct: number;
  unitCost: number;
}

export interface IndustryCase {
  id: IndustryId;
  name: string;
  shortName: string;
  sector: string;
  summary: string;
  painPoints: string[];
  agilePractices: string[];
  defaultParams: LabParameters;
  stations: StationSpec[];
  products: ProductFamily[];
  suppliers: SupplierNode[];
  benchmarkOtd: number;
  benchmarkTurnover: number;
}

export interface LabParameters {
  dailyDemand: number; // D: units/day
  demandVolatilityPct: number; // CV %
  shiftHours: number; // H: effective hours per shift
  shifts: number; // 1, 2, or 3
  batchSize: number; // Q: units/batch
  setupMinutes: number; // T_setup: changeover minutes
  flexibility: number; // 0.2 - 0.98 cross-training & quick-die index
  kanbanContainer: number; // C: units per kanban bin
  safetyFactor: number; // alpha: 0.05 - 0.35
  productionMode: ProductionMode;
  supplierSyncLevel: number; // 0.3 - 0.98 JIT supply coordination
}

export interface StationComputed extends StationSpec {
  effectiveCycleSec: number;
  hourlyCapacity: number;
  dailyCapacity: number;
  utilizationPct: number;
  isBottleneck: boolean;
  setupShareSec: number;
}

export interface LabMetrics {
  totalDailyHours: number;
  taktTimeSec: number;
  bottleneckCycleSec: number;
  bottleneckStationName: string;
  bottleneckUtilPct: number;
  dailyCapacity: number;
  capacityGapUnits: number;
  lineBalancePct: number;
  throughputPerHour: number;
  wipUnits: number;
  leadTimeHours: number;
  kanbanCards: number;
  otdPct: number;
  inventoryTurnover: number;
  unitCost: number;
  costBreakdown: {
    material: number;
    processing: number;
    setup: number;
    holding: number;
    qualityPenalty: number;
  };
  pushComparison: {
    wipUnits: number;
    leadTimeHours: number;
    otdPct: number;
    unitCost: number;
  };
}

export interface SimTick {
  day: number;
  demand: number;
  pullOutput: number;
  pushOutput: number;
  pullWip: number;
  pushWip: number;
  pullOtd: number;
  pushOtd: number;
  backlogPull: number;
  backlogPush: number;
}

export interface ModuleMeta {
  id: ModuleId;
  code: string;
  title: string;
  shortTitle: string;
  group: string;
  subtitle: string;
}
