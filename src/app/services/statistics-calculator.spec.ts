import { MovementRecord } from '../models/statistics.model';
import { StockProduct } from '../models/stock-product.model';
import { StatisticsCalculator } from './statistics-calculator';

function product(overrides: Partial<StockProduct>): StockProduct {
  return {
    id: 'gel',
    nombre: 'Gel',
    unidad: 'garrafas',
    stock: 4,
    activo: true,
    consumoMensual: 2,
    ...overrides,
  };
}

function movement(productId: string, quantity: number, iso: string): MovementRecord {
  return { productId, quantity, date: new Date(iso) };
}

describe('StatisticsCalculator', () => {
  const calculator = new StatisticsCalculator();
  const now = new Date('2026-11-30T12:00:00');

  it('calcula los meses restantes y ordena de menos a mas', () => {
    const stats = calculator.calculate(
      [
        product({ id: 'a', nombre: 'A', stock: 10, consumoMensual: 2 }),
        product({ id: 'b', nombre: 'B', stock: 4, consumoMensual: 4 }),
        product({ id: 'c', nombre: 'C', stock: 3, consumoMensual: 0 }),
      ],
      [],
      now,
    );

    expect(stats.durations.map((row) => row.productId)).toEqual(['b', 'a', 'c']);
    expect(stats.durations[0].mesesRestantes).toBe(1);
    expect(stats.durations[2].mesesRestantes).toBeNull();
  });

  it('ignora los productos inactivos', () => {
    const stats = calculator.calculate(
      [product({ id: 'x', activo: false })],
      [movement('x', -1, '2026-11-10T10:00:00')],
      now,
    );

    expect(stats.durations).toEqual([]);
    expect(stats.monthly).toEqual([]);
  });

  it('cuenta como consumo solo los -1 sueltos y no las rafagas de correccion', () => {
    const stats = calculator.calculate(
      [product({})],
      [
        movement('gel', -1, '2026-11-10T10:00:00'),
        // rafaga de correccion: tres clics seguidos
        movement('gel', -1, '2026-11-12T10:00:00'),
        movement('gel', 1, '2026-11-12T10:00:10'),
        movement('gel', 1, '2026-11-12T10:00:20'),
        // reposicion suelta
        movement('gel', 1, '2026-11-15T10:00:00'),
      ],
      now,
    );

    const nov = stats.monthColumns.length - 1;

    expect(stats.monthly[0].months[nov]).toBe(1);
    expect(stats.corrections).toEqual([
      { productId: 'gel', nombre: 'Gel', bursts: 1, clicks: 3 },
    ]);
  });

  it('marca como incompletos el primer mes (si empezo a mitad) y el actual', () => {
    const stats = calculator.calculate(
      [product({})],
      [
        movement('gel', -1, '2026-09-12T10:00:00'),
        movement('gel', -1, '2026-10-12T10:00:00'),
      ],
      now,
    );

    expect(stats.monthColumns.map((column) => column.partial)).toEqual([
      true,
      false,
      true,
    ]);
  });

  it('avisa cuando el consumo de los ultimos 30 dias se dispara', () => {
    const stats = calculator.calculate(
      [product({ consumoMensual: 2 })],
      [
        movement('gel', -1, '2026-11-05T10:00:00'),
        movement('gel', -1, '2026-11-10T10:00:00'),
        movement('gel', -1, '2026-11-15T10:00:00'),
      ],
      now,
    );

    expect(stats.spikes.length).toBe(1);
    expect(stats.spikes[0].ratio).toBe(1.5);
  });

  it('no avisa de un consumo normal ni de pocas unidades', () => {
    const stats = calculator.calculate(
      [product({ consumoMensual: 2 }), product({ id: 'b', nombre: 'B', consumoMensual: 0.5 })],
      [
        movement('gel', -1, '2026-11-05T10:00:00'),
        movement('gel', -1, '2026-11-10T10:00:00'),
        movement('b', -1, '2026-11-05T10:00:00'),
        movement('b', -1, '2026-11-10T10:00:00'),
      ],
      now,
    );

    expect(stats.spikes).toEqual([]);
  });

  it('detecta el stock parado y los productos sin consumos', () => {
    const stats = calculator.calculate(
      [
        product({ id: 'old', nombre: 'Old' }),
        product({ id: 'new', nombre: 'New' }),
        product({ id: 'recent', nombre: 'Recent' }),
        product({ id: 'empty', nombre: 'Empty', stock: 0 }),
      ],
      [
        movement('old', -1, '2026-09-01T10:00:00'),
        movement('recent', -1, '2026-11-20T10:00:00'),
      ],
      now,
    );

    expect(stats.idle.map((row) => row.productId)).toEqual(['old', 'new']);
    expect(stats.idle[0].daysSinceLastConsumption).toBe(90);
    expect(stats.idle[1].daysSinceLastConsumption).toBeNull();
  });
});
