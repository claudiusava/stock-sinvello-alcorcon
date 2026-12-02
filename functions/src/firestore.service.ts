import { initializeApp } from 'firebase-admin/app';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';

import { ClickMovement, classifyMovements } from './consumption-classifier';
import { StockProduct } from './models/stock-product.model';
import { InventorySettings } from './models/inventory-settings.model';

initializeApp();

const db = getFirestore();

const ONE_DAY = 24 * 60 * 60 * 1000;
const MAX_DAYS = 365;
const MIN_TRACKED_DAYS = 14;
const DAYS_PER_MONTH = 30.44;

export class FirestoreService {
  async getProducts(): Promise<StockProduct[]> {
    const snapshot = await db.collection('products').get();

    return snapshot.docs.map((doc) => ({
      id: doc.id,
      ...doc.data(),
    })) as StockProduct[];
  }

  async getSettings(): Promise<InventorySettings> {
    const snapshot = await db
      .collection('inventorySettings')
      .doc('general')
      .get();

    return snapshot.data() as InventorySettings;
  }

  async refreshMonthlyConsumption(): Promise<void> {
    const now = new Date();

    const windowStart = new Date(now.getTime() - (MAX_DAYS - 1) * ONE_DAY);

    const [productsSnapshot, movementsSnapshot] = await Promise.all([
      db.collection('products').get(),
      db
        .collection('stockMovements')
        .where('createdAt', '>=', Timestamp.fromDate(windowStart))
        .get(),
    ]);

    const movements: ClickMovement[] = movementsSnapshot.docs.map((doc) => {
      const data = doc.data();

      return {
        productId: data.productId,
        quantity: data.quantity,
        date: (data.createdAt as Timestamp).toDate(),
      };
    });

    const classifications = classifyMovements(movements);
    const batch = db.batch();

    for (const product of productsSnapshot.docs) {
      const genuineConsumptions =
        classifications.get(product.id)?.consumptions ?? [];

      if (genuineConsumptions.length === 0) {
        continue;
      }

      const totalConsumed = genuineConsumptions.reduce(
        (sum, consumption) => sum + consumption.units,
        0,
      );

      const earliestMovement = genuineConsumptions[0].date;

      const daysTracked = Math.max(
        1,
        Math.floor((now.getTime() - earliestMovement.getTime()) / ONE_DAY) + 1,
      );

      if (daysTracked < MIN_TRACKED_DAYS) {
        continue;
      }

      const consumoMensual = Number(
        ((totalConsumed / daysTracked) * DAYS_PER_MONTH).toFixed(2),
      );

      batch.update(product.ref, {
        consumoMensual,
      });
    }

    await batch.commit();
  }
}
