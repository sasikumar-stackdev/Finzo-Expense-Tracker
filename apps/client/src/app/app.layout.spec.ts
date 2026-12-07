import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, RouteReuseStrategy, Router, withHashLocation } from '@angular/router';
import { IonicRouteStrategy, provideIonicAngular } from '@ionic/angular/standalone';
import { AppComponent } from './app.component';
import { appRoutes } from './app.routes';
import { registerAppIcons } from './core/icons';

describe('AppComponent layout clickability', () => {
  let fixture: ComponentFixture<AppComponent>;
  let router: Router;

  beforeEach(async () => {
    registerAppIcons();
    await TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [
        { provide: RouteReuseStrategy, useClass: IonicRouteStrategy },
        provideIonicAngular({ mode: 'md' }),
        provideRouter(appRoutes, withHashLocation())
      ]
    }).compileComponents();

    router = TestBed.inject(Router);
    fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    await router.navigateByUrl('/tabs/records');
    await fixture.whenStable();
    await new Promise((r) => setTimeout(r, 400));
    fixture.detectChanges();
  });

  it('renders records page without duplicate overlapping active pages after switching tabs', async () => {
    await router.navigateByUrl('/tabs/analysis');
    await fixture.whenStable();
    await new Promise((r) => setTimeout(r, 250));
    fixture.detectChanges();

    await router.navigateByUrl('/tabs/records');
    await fixture.whenStable();
    await new Promise((r) => setTimeout(r, 250));
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    const periodBtn = root.querySelector('.period-label-btn') as HTMLElement | null;
    expect(periodBtn).toBeTruthy();

    const rect = periodBtn!.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    expect(hit).toBeTruthy();
    expect(periodBtn!.contains(hit)).toBeTrue();
  });
});
