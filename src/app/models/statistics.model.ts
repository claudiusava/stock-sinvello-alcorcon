export interface StockDurationRow {
  productId: string;
  nombre: string;
  unidad: string;
  stock: number;
  consumoMensual: number;
  // null cuando todavia no hay consumo medido (producto nuevo o sin salidas).
  mesesRestantes: number | null;
}

export interface MonthColumn {
  key: string;
  label: string;
  // Mes con datos a medias: el primero si los datos empezaron a mitad de mes,
  // y el mes en curso.
  partial: boolean;
}

export interface MonthlyConsumptionRow {
  productId: string;
  nombre: string;
  unidad: string;
  months: number[];
  total: number;
}

export interface ConsumptionSpike {
  productId: string;
  nombre: string;
  unidad: string;
  last30Days: number;
  consumoMensual: number;
  ratio: number;
}

export interface IdleProduct {
  productId: string;
  nombre: string;
  unidad: string;
  stock: number;
  // null si el producto no tiene ningun consumo registrado.
  daysSinceLastConsumption: number | null;
}

export interface CorrectionStat {
  productId: string;
  nombre: string;
  bursts: number;
  clicks: number;
}

export interface Statistics {
  trackedSince: Date | null;
  movementCount: number;
  durations: StockDurationRow[];
  monthColumns: MonthColumn[];
  monthly: MonthlyConsumptionRow[];
  spikes: ConsumptionSpike[];
  idle: IdleProduct[];
  corrections: CorrectionStat[];
}

export interface MovementRecord {
  productId: string;
  quantity: number;
  date: Date;
}
