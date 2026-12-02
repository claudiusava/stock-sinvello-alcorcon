import { ClickMovement, classifyMovements } from './consumption-classifier';

function clicks(
  productId: string,
  quantity: number,
  start: string,
  count: number,
): ClickMovement[] {
  const first = new Date(start).getTime();

  return Array.from({ length: count }, (_, index) => ({
    productId,
    quantity,
    date: new Date(first + index * 1000),
  }));
}

describe('classifyMovements', () => {
  it('cuenta una resta suelta como una unidad consumida', () => {
    const result = classifyMovements(clicks('a', -1, '2026-11-10T10:00:00', 1));

    expect(result.get('a')?.consumptions.map((c) => c.units)).toEqual([1]);
  });

  it('no cuenta ni como consumo ni como correccion una subida suelta', () => {
    const result = classifyMovements(clicks('a', 1, '2026-11-10T10:00:00', 1));

    expect(result.get('a')?.consumptions).toEqual([]);
    expect(result.get('a')?.corrections).toEqual([]);
  });

  it('cuenta como consumo una rafaga que solo resta (sacar 4 botes a la vez)', () => {
    const result = classifyMovements(clicks('a', -1, '2026-11-10T10:00:00', 4));

    expect(result.get('a')?.consumptions.map((c) => c.units)).toEqual([4]);
    expect(result.get('a')?.corrections).toEqual([]);
  });

  it('trata como correccion una rafaga que sube y baja', () => {
    const result = classifyMovements([
      ...clicks('a', -1, '2026-11-10T10:00:00', 2),
      ...clicks('a', 1, '2026-11-10T10:00:10', 2),
    ]);

    expect(result.get('a')?.consumptions).toEqual([]);
    expect(result.get('a')?.corrections.length).toBe(1);
  });

  it('trata como correccion una rafaga de resta demasiado grande', () => {
    const result = classifyMovements(clicks('a', -1, '2026-11-10T10:00:00', 28));

    expect(result.get('a')?.consumptions).toEqual([]);
    expect(result.get('a')?.corrections.length).toBe(1);
  });

  it('trata como correccion la rafaga que quita justo lo que se sumo hace unos dias', () => {
    const result = classifyMovements([
      ...clicks('a', 1, '2026-11-04T14:00:00', 6),
      ...clicks('a', -1, '2026-11-11T10:00:00', 6),
    ]);

    expect(result.get('a')?.consumptions).toEqual([]);
    expect(result.get('a')?.corrections.length).toBe(2);
  });

  it('trata como correccion la resta que arregla una subida el mismo dia', () => {
    const result = classifyMovements([
      ...clicks('a', 1, '2026-09-25T10:00:00', 17),
      ...clicks('a', -1, '2026-09-25T12:00:00', 3),
    ]);

    expect(result.get('a')?.consumptions).toEqual([]);
  });

  it('cuenta el gasto normal despues de una reposicion grande', () => {
    const result = classifyMovements([
      ...clicks('a', 1, '2026-09-04T15:00:00', 20),
      ...clicks('a', -1, '2026-09-18T16:00:00', 3),
    ]);

    expect(result.get('a')?.consumptions.map((c) => c.units)).toEqual([3]);
  });

  it('descarta las rafagas de una operacion masiva (varios productos a la vez)', () => {
    const result = classifyMovements([
      ...clicks('a', -1, '2026-11-04T14:00:00', 4),
      ...clicks('b', 1, '2026-11-04T14:03:00', 6),
      ...clicks('c', 1, '2026-11-04T14:05:00', 6),
      ...clicks('d', 1, '2026-11-04T14:08:00', 6),
    ]);

    expect(result.get('a')?.consumptions).toEqual([]);
    expect(result.get('a')?.corrections.length).toBe(1);
  });

  it('no confunde dos productos con rafagas a la vez con una operacion masiva', () => {
    const result = classifyMovements([
      ...clicks('aloe-250', -1, '2026-10-22T18:08:00', 4),
      ...clicks('aloe-500', -1, '2026-10-22T18:08:30', 4),
    ]);

    expect(result.get('aloe-250')?.consumptions.map((c) => c.units)).toEqual([4]);
    expect(result.get('aloe-500')?.consumptions.map((c) => c.units)).toEqual([4]);
  });
});
