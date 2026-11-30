import { StockProduct } from '../models/stock-product.model';
import {
  ConsumptionSpike,
  CorrectionStat,
  IdleProduct,
  MonthColumn,
  MonthlyConsumptionRow,
  MovementRecord,
  Statistics,
  StockDurationRow,
} from '../models/statistics.model';

const ONE_DAY = 24 * 60 * 60 * 1000;
const MAX_MONTH_COLUMNS = 6;
const SPIKE_RATIO = 1.5;
const SPIKE_MIN_UNITS = 3;
const IDLE_DAYS = 30;

// Mismo criterio que el calculo del consumo mensual de las Cloud Functions
// (functions/src/firestore.service.ts): un hueco de mas de 2 minutos entre
// movimientos del mismo producto cierra una "sesion" de clics, y solo cuenta
// como consumo real la sesion de un unico movimiento negativo. Las sesiones de
// varios clics son correcciones manuales de conteo.
const SESSION_GAP_MS = 2 * 60 * 1000;

interface ProductSessions {
  genuine: MovementRecord[];
  bursts: MovementRecord[][];
}

export class StatisticsCalculator {
  calculate(
    products: StockProduct[],
    movements: MovementRecord[],
    now: Date = new Date(),
  ): Statistics {
    const activeProducts = products.filter((product) => product.activo);
    const sessionsByProduct = this.groupByProduct(movements);

    const trackedSince = movements.length
      ? new Date(Math.min(...movements.map((movement) => movement.date.getTime())))
      : null;

    const monthColumns = this.buildMonthColumns(
      trackedSince,
      sessionsByProduct,
      now,
    );

    return {
      trackedSince,
      movementCount: movements.length,
      durations: this.buildDurations(activeProducts),
      monthColumns,
      monthly: this.buildMonthly(activeProducts, sessionsByProduct, monthColumns),
      spikes: this.buildSpikes(activeProducts, sessionsByProduct, now),
      idle: this.buildIdle(activeProducts, sessionsByProduct, now),
      corrections: this.buildCorrections(activeProducts, sessionsByProduct),
    };
  }

  private groupByProduct(
    movements: MovementRecord[],
  ): Map<string, ProductSessions> {
    const byProduct = new Map<string, MovementRecord[]>();

    for (const movement of movements) {
      const list = byProduct.get(movement.productId) ?? [];

      list.push(movement);
      byProduct.set(movement.productId, list);
    }

    const result = new Map<string, ProductSessions>();

    for (const [productId, list] of byProduct) {
      const sorted = [...list].sort(
        (a, b) => a.date.getTime() - b.date.getTime(),
      );

      const sessions: MovementRecord[][] = [];

      for (const movement of sorted) {
        const current = sessions[sessions.length - 1];
        const previous = current?.[current.length - 1];

        if (
          previous &&
          movement.date.getTime() - previous.date.getTime() <= SESSION_GAP_MS
        ) {
          current.push(movement);
        } else {
          sessions.push([movement]);
        }
      }

      result.set(productId, {
        genuine: sessions
          .filter((session) => session.length === 1 && session[0].quantity < 0)
          .map((session) => session[0]),
        bursts: sessions.filter((session) => session.length > 1),
      });
    }

    return result;
  }

  private buildDurations(products: StockProduct[]): StockDurationRow[] {
    return products
      .map((product) => ({
        productId: product.id,
        nombre: product.nombre,
        unidad: product.unidad,
        stock: product.stock,
        consumoMensual: product.consumoMensual,
        mesesRestantes:
          product.consumoMensual > 0
            ? product.stock / product.consumoMensual
            : null,
      }))
      .sort((a, b) => {
        if (a.mesesRestantes === null && b.mesesRestantes === null) {
          return a.nombre.localeCompare(b.nombre, 'es');
        }

        if (a.mesesRestantes === null) {
          return 1;
        }

        if (b.mesesRestantes === null) {
          return -1;
        }

        return a.mesesRestantes - b.mesesRestantes;
      });
  }

  private buildMonthColumns(
    trackedSince: Date | null,
    sessionsByProduct: Map<string, ProductSessions>,
    now: Date,
  ): MonthColumn[] {
    if (!trackedSince) {
      return [];
    }

    const firstGenuine = [...sessionsByProduct.values()]
      .flatMap((sessions) => sessions.genuine)
      .reduce<Date | null>(
        (earliest, movement) =>
          !earliest || movement.date < earliest ? movement.date : earliest,
        null,
      );

    const start = firstGenuine ?? trackedSince;
    const columns: MonthColumn[] = [];
    const cursor = new Date(start.getFullYear(), start.getMonth(), 1);
    const currentKey = this.monthKey(now);
    const trackedKey = this.monthKey(trackedSince);

    while (this.monthKey(cursor) <= currentKey) {
      const key = this.monthKey(cursor);

      columns.push({
        key,
        label: this.monthLabel(cursor, now),
        partial:
          key === currentKey ||
          (key === trackedKey && trackedSince.getDate() > 1),
      });

      cursor.setMonth(cursor.getMonth() + 1);
    }

    return columns.slice(-MAX_MONTH_COLUMNS);
  }

  private buildMonthly(
    products: StockProduct[],
    sessionsByProduct: Map<string, ProductSessions>,
    columns: MonthColumn[],
  ): MonthlyConsumptionRow[] {
    return products
      .map((product) => {
        const months = columns.map(() => 0);

        for (const movement of sessionsByProduct.get(product.id)?.genuine ?? []) {
          const index = columns.findIndex(
            (column) => column.key === this.monthKey(movement.date),
          );

          if (index >= 0) {
            months[index] += Math.abs(movement.quantity);
          }
        }

        return {
          productId: product.id,
          nombre: product.nombre,
          unidad: product.unidad,
          months,
          total: months.reduce((sum, value) => sum + value, 0),
        };
      })
      .sort(
        (a, b) => b.total - a.total || a.nombre.localeCompare(b.nombre, 'es'),
      );
  }

  private buildSpikes(
    products: StockProduct[],
    sessionsByProduct: Map<string, ProductSessions>,
    now: Date,
  ): ConsumptionSpike[] {
    const since = now.getTime() - 30 * ONE_DAY;

    return products
      .map((product) => {
        const last30Days = (sessionsByProduct.get(product.id)?.genuine ?? [])
          .filter((movement) => movement.date.getTime() >= since)
          .reduce((sum, movement) => sum + Math.abs(movement.quantity), 0);

        return {
          productId: product.id,
          nombre: product.nombre,
          unidad: product.unidad,
          last30Days,
          consumoMensual: product.consumoMensual,
          ratio:
            product.consumoMensual > 0 ? last30Days / product.consumoMensual : 0,
        };
      })
      .filter(
        (row) => row.last30Days >= SPIKE_MIN_UNITS && row.ratio >= SPIKE_RATIO,
      )
      .sort((a, b) => b.ratio - a.ratio);
  }

  private buildIdle(
    products: StockProduct[],
    sessionsByProduct: Map<string, ProductSessions>,
    now: Date,
  ): IdleProduct[] {
    return products
      .filter((product) => product.stock > 0)
      .map((product) => {
        const genuine = sessionsByProduct.get(product.id)?.genuine ?? [];
        const last = genuine.reduce<Date | null>(
          (latest, movement) =>
            !latest || movement.date > latest ? movement.date : latest,
          null,
        );

        return {
          productId: product.id,
          nombre: product.nombre,
          unidad: product.unidad,
          stock: product.stock,
          daysSinceLastConsumption: last
            ? Math.floor((now.getTime() - last.getTime()) / ONE_DAY)
            : null,
        };
      })
      .filter(
        (row) =>
          row.daysSinceLastConsumption === null ||
          row.daysSinceLastConsumption >= IDLE_DAYS,
      )
      .sort((a, b) => {
        if (a.daysSinceLastConsumption === null) {
          return 1;
        }

        if (b.daysSinceLastConsumption === null) {
          return -1;
        }

        return b.daysSinceLastConsumption - a.daysSinceLastConsumption;
      });
  }

  private buildCorrections(
    products: StockProduct[],
    sessionsByProduct: Map<string, ProductSessions>,
  ): CorrectionStat[] {
    return products
      .map((product) => {
        const bursts = sessionsByProduct.get(product.id)?.bursts ?? [];

        return {
          productId: product.id,
          nombre: product.nombre,
          bursts: bursts.length,
          clicks: bursts.reduce((sum, session) => sum + session.length, 0),
        };
      })
      .filter((row) => row.bursts > 0)
      .sort((a, b) => b.clicks - a.clicks);
  }

  private monthKey(date: Date): string {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
  }

  private monthLabel(date: Date, now: Date): string {
    const month = new Intl.DateTimeFormat('es-ES', { month: 'short' })
      .format(date)
      .replace('.', '');
    const label = month.charAt(0).toUpperCase() + month.slice(1);

    return date.getFullYear() === now.getFullYear()
      ? label
      : `${label} ${String(date.getFullYear()).slice(-2)}`;
  }
}
