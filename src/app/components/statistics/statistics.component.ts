import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  inject,
  output,
  signal,
} from '@angular/core';

import { Statistics } from '../../models/statistics.model';
import { StatisticsService } from '../../services/statistics.service';

type StatisticsTab = 'duration' | 'monthly' | 'alerts';
type LoadStatus = 'loading' | 'ready' | 'error';

const NUMBER_FORMAT = new Intl.NumberFormat('es-ES', {
  maximumFractionDigits: 1,
});

const DATE_FORMAT = new Intl.DateTimeFormat('es-ES', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

@Component({
  selector: 'app-statistics',
  standalone: true,
  imports: [],
  templateUrl: './statistics.component.html',
  styleUrl: './statistics.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StatisticsComponent implements OnInit {
  private readonly statisticsService = inject(StatisticsService);

  readonly back = output<void>();

  readonly tab = signal<StatisticsTab>('duration');
  readonly status = signal<LoadStatus>('loading');
  readonly statistics = signal<Statistics | null>(null);

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    this.status.set('loading');

    try {
      this.statistics.set(await this.statisticsService.load());
      this.status.set('ready');
    } catch {
      this.status.set('error');
    }
  }

  selectTab(tab: StatisticsTab): void {
    this.tab.set(tab);
  }

  format(value: number): string {
    return NUMBER_FORMAT.format(value);
  }

  monthsLabel(months: number): string {
    const value = this.format(months);

    return value === '1' ? '1 mes' : `${value} meses`;
  }

  formatDate(date: Date): string {
    return DATE_FORMAT.format(date);
  }

  // Menos de 1 mes de stock es critico; hasta 2 meses (la reserva de
  // seguridad actual del pedido) es aviso.
  durationLevel(months: number | null): 'none' | 'danger' | 'warning' | 'ok' {
    if (months === null) {
      return 'none';
    }

    if (months <= 1) {
      return 'danger';
    }

    return months <= 2 ? 'warning' : 'ok';
  }
}
