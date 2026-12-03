import { TestBed } from '@angular/core/testing';
import { RealtimeService } from './realtime.service';

describe('RealtimeService', () => {
  let realtime: RealtimeService;

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({});
    realtime = TestBed.inject(RealtimeService);
  });

  afterEach(() => {
    vi.useRealTimers();
    TestBed.resetTestingModule();
  });

  it('refreshes a watched class every minute without an initial refresh', () => {
    const onUpdate = vi.fn();
    realtime.watchClass(12).subscribe(onUpdate);

    vi.advanceTimersByTime(59_999);
    expect(onUpdate).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(onUpdate).toHaveBeenCalledOnce();
  });

  it('coalesces simultaneous class updates into one dashboard refresh', () => {
    const onUpdate = vi.fn();
    realtime.watchClasses([12, 13, 14]).subscribe(onUpdate);

    vi.advanceTimersByTime(60_250);

    expect(onUpdate).toHaveBeenCalledOnce();
  });
});
