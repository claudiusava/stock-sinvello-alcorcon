import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { StockProduct } from '../../models/stock-product.model';
import { StockService } from '../../services/stock.service';
import { ManageProductsComponent } from './manage-products.component';

const PRODUCTS: StockProduct[] = [
  {
    id: 'gel',
    nombre: 'Gel conductor 5L',
    unidad: 'garrafas',
    stock: 4,
    activo: true,
    consumoMensual: 3.95,
  },
];

describe('ManageProductsComponent', () => {
  let component: ManageProductsComponent;
  let fixture: ComponentFixture<ManageProductsComponent>;

  beforeEach(async () => {
    // StockService real necesita Firestore; aqui solo importa la lista.
    await TestBed.configureTestingModule({
      imports: [ManageProductsComponent],
      providers: [
        { provide: StockService, useValue: { products$: of(PRODUCTS) } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ManageProductsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('muestra los productos', () => {
    const text = (fixture.nativeElement as HTMLElement).textContent;

    expect(text).toContain('Gel conductor 5L');
  });
});
