// OJO: este archivo esta duplicado a proposito en
// src/app/services/consumption-classifier.ts (la app y las Cloud Functions son
// proyectos separados y no pueden compartir codigo). Si se cambia uno, hay que
// cambiar el otro igual. Los tests estan en el de la app.

export interface ClickMovement {
  productId: string;
  quantity: number;
  date: Date;
}

export interface Consumption {
  date: Date;
  units: number;
}

export interface ProductClassification {
  // Unidades gastadas de verdad, en orden cronologico.
  consumptions: Consumption[];
  // Sesiones de varios clics que NO se cuentan como consumo (correcciones de
  // conteo, reposiciones, inventarios...).
  corrections: ClickMovement[][];
}

// Un hueco de mas de 2 minutos entre movimientos del mismo producto cierra una
// "sesion" de clics.
const SESSION_GAP_MS = 2 * 60 * 1000;

// Una sesion de varios clics que solo resta (por ejemplo, sacar 4 botes del
// almacen a la vez) se cuenta como consumo hasta este tamano. Las mas grandes
// son conteos de inventario, no un gasto normal.
const MAX_BURST_UNITS = 6;

// Las trabajadoras corrigen el conteo con clics en +/-. Una sesion de varios
// clics que solo resta puede ser un gasto real o una correccion; estas dos
// reglas descartan las correcciones mas claras:
//  - Deshace una subida reciente (se sumo de mas y se quito despues).
//  - Forma parte de una operacion masiva: varios productos distintos con
//    sesiones de varios clics a la vez (recepcion de pedido, inventario).
const UNDO_SAME_DAY_MS = 24 * 60 * 60 * 1000;
const UNDO_EXACT_MS = 14 * 24 * 60 * 60 * 1000;
const BULK_WINDOW_MS = 30 * 60 * 1000;
const BULK_MIN_OTHER_PRODUCTS = 3;

export function classifyMovements(
  movements: ClickMovement[],
): Map<string, ProductClassification> {
  const sessionsByProduct = groupSessions(movements);
  const multiClickStarts = collectMultiClickStarts(sessionsByProduct);
  const result = new Map<string, ProductClassification>();

  for (const [productId, sessions] of sessionsByProduct) {
    const classification: ProductClassification = {
      consumptions: [],
      corrections: [],
    };

    sessions.forEach((session, index) => {
      if (session.length === 1) {
        if (session[0].quantity < 0) {
          classification.consumptions.push({
            date: session[0].date,
            units: -session[0].quantity,
          });
        }

        return;
      }

      const units = -session.reduce((sum, movement) => sum + movement.quantity, 0);
      const onlySubtracts = session.every((movement) => movement.quantity < 0);

      if (
        onlySubtracts &&
        units <= MAX_BURST_UNITS &&
        !undoesRecentIncrease(sessions, index, units) &&
        !isBulkOperation(multiClickStarts, productId, session[0].date)
      ) {
        classification.consumptions.push({ date: session[0].date, units });
      } else {
        classification.corrections.push(session);
      }
    });

    result.set(productId, classification);
  }

  return result;
}

function groupSessions(
  movements: ClickMovement[],
): Map<string, ClickMovement[][]> {
  const byProduct = new Map<string, ClickMovement[]>();

  for (const movement of movements) {
    const list = byProduct.get(movement.productId) ?? [];

    list.push(movement);
    byProduct.set(movement.productId, list);
  }

  const result = new Map<string, ClickMovement[][]>();

  for (const [productId, list] of byProduct) {
    const sorted = [...list].sort((a, b) => a.date.getTime() - b.date.getTime());
    const sessions: ClickMovement[][] = [];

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

    result.set(productId, sessions);
  }

  return result;
}

function collectMultiClickStarts(
  sessionsByProduct: Map<string, ClickMovement[][]>,
): { productId: string; time: number }[] {
  const starts: { productId: string; time: number }[] = [];

  for (const [productId, sessions] of sessionsByProduct) {
    for (const session of sessions) {
      if (session.length > 1) {
        starts.push({ productId, time: session[0].date.getTime() });
      }
    }
  }

  return starts;
}

function isBulkOperation(
  multiClickStarts: { productId: string; time: number }[],
  productId: string,
  date: Date,
): boolean {
  const others = new Set(
    multiClickStarts
      .filter(
        (start) =>
          start.productId !== productId &&
          Math.abs(start.time - date.getTime()) <= BULK_WINDOW_MS,
      )
      .map((start) => start.productId),
  );

  return others.size >= BULK_MIN_OTHER_PRODUCTS;
}

// Una resta que cancela una subida reciente: hasta un dia despues vale
// cualquier cantidad que no supere lo subido; hasta 14 dias solo si quita
// justo lo mismo que se habia sumado.
function undoesRecentIncrease(
  sessions: ClickMovement[][],
  index: number,
  units: number,
): boolean {
  const start = sessions[index][0].date.getTime();

  for (let i = index - 1; i >= 0; i--) {
    const previous = sessions[i];
    const gap = start - previous[previous.length - 1].date.getTime();

    if (gap > UNDO_EXACT_MS) {
      return false;
    }

    const increase = previous.reduce((sum, movement) => sum + movement.quantity, 0);
    const onlyAdds = previous.length > 1 && previous.every((m) => m.quantity > 0);

    if (!onlyAdds) {
      continue;
    }

    if (units === increase || (gap <= UNDO_SAME_DAY_MS && units <= increase)) {
      return true;
    }
  }

  return false;
}
