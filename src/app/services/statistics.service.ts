import { Injectable, inject } from '@angular/core';
import {
  Firestore,
  Timestamp,
  collection,
  getDocs,
  query,
  where,
} from '@angular/fire/firestore';

import { MovementRecord, Statistics } from '../models/statistics.model';
import { StockProduct } from '../models/stock-product.model';
import { StatisticsCalculator } from './statistics-calculator';

const ONE_DAY = 24 * 60 * 60 * 1000;
const WINDOW_DAYS = 365;

@Injectable({
  providedIn: 'root',
})
export class StatisticsService {
  private readonly firestore = inject(Firestore);
  private readonly calculator = new StatisticsCalculator();

  // Lectura unica (no en vivo) cada vez que se abre la pantalla: son unos
  // cientos de movimientos al ano y el menu oculto solo lo abre el duenio.
  async load(): Promise<Statistics> {
    const now = new Date();
    const windowStart = new Date(now.getTime() - WINDOW_DAYS * ONE_DAY);

    const [productsSnapshot, movementsSnapshot] = await Promise.all([
      getDocs(collection(this.firestore, 'products')),
      getDocs(
        query(
          collection(this.firestore, 'stockMovements'),
          where('createdAt', '>=', windowStart),
        ),
      ),
    ]);

    const products = productsSnapshot.docs.map((snapshot) => ({
      id: snapshot.id,
      ...snapshot.data(),
    })) as StockProduct[];

    const movements: MovementRecord[] = movementsSnapshot.docs.map(
      (snapshot) => {
        const data = snapshot.data();

        return {
          productId: data['productId'],
          quantity: data['quantity'],
          date: (data['createdAt'] as Timestamp).toDate(),
        };
      },
    );

    return this.calculator.calculate(products, movements, now);
  }
}
