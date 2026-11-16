import { AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, OnDestroy, ViewChild, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-landing',
  imports: [RouterLink],
  templateUrl: './landing.html',
  styleUrl: './landing.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LandingPage implements AfterViewInit, OnDestroy {
  @ViewChild('pencilTrail') private pencilTrail?: ElementRef<HTMLCanvasElement>;

  protected readonly previewRole = signal<'teacher' | 'student'>('teacher');
  protected readonly workflowStep = signal(0);
  private trailContext: CanvasRenderingContext2D | null = null;
  private trailPoints: Array<{ x: number; y: number; time: number }> = [];
  private trailFrame = 0;
  private landingElement: HTMLElement | null = null;

  private readonly onPointerMove = (event: PointerEvent): void => {
    if (event.pointerType === 'touch') return;
    const last = this.trailPoints[this.trailPoints.length - 1];
    if (last && Math.hypot(event.clientX - last.x, event.clientY - last.y) < 2) return;

    this.trailPoints.push({ x: event.clientX, y: event.clientY, time: performance.now() });
    if (this.trailPoints.length > 140) this.trailPoints.splice(0, this.trailPoints.length - 140);
    if (!this.trailFrame) this.trailFrame = requestAnimationFrame(this.drawPencilTrail);
  };

  private readonly resizePencilTrail = (): void => {
    const canvas = this.pencilTrail?.nativeElement;
    const context = this.trailContext;
    if (!canvas || !context) return;
    const scale = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(window.innerWidth * scale);
    canvas.height = Math.round(window.innerHeight * scale);
    context.setTransform(scale, 0, 0, scale, 0, 0);
  };

  private readonly drawPencilTrail = (): void => {
    const canvas = this.pencilTrail?.nativeElement;
    const context = this.trailContext;
    if (!canvas || !context) return;

    const now = performance.now();
    const lifetime = 1100;
    this.trailPoints = this.trailPoints.filter((point) => now - point.time < lifetime);
    context.clearRect(0, 0, window.innerWidth, window.innerHeight);

    for (let index = 1; index < this.trailPoints.length; index += 1) {
      const previous = this.trailPoints[index - 1];
      const current = this.trailPoints[index];
      const age = now - current.time;
      const fade = Math.max(0, 1 - age / lifetime);
      context.beginPath();
      context.moveTo(previous.x, previous.y);
      context.lineTo(current.x, current.y);
      context.strokeStyle = `rgba(39, 50, 74, ${fade * 0.62})`;
      context.lineWidth = Math.max(0.7, 1.8 - Math.hypot(current.x - previous.x, current.y - previous.y) * 0.025);
      context.lineCap = 'round';
      context.stroke();
    }

    if (this.trailPoints.length > 1) {
      this.trailFrame = requestAnimationFrame(this.drawPencilTrail);
    } else {
      this.trailFrame = 0;
    }
  };

  ngAfterViewInit(): void {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !window.matchMedia('(pointer: fine)').matches) return;
    const canvas = this.pencilTrail?.nativeElement;
    this.landingElement = canvas?.parentElement ?? null;
    this.trailContext = canvas?.getContext('2d') ?? null;
    if (!this.landingElement || !this.trailContext) return;

    this.resizePencilTrail();
    this.landingElement.addEventListener('pointermove', this.onPointerMove, { passive: true });
    window.addEventListener('resize', this.resizePencilTrail, { passive: true });
  }

  ngOnDestroy(): void {
    this.landingElement?.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('resize', this.resizePencilTrail);
    if (this.trailFrame) cancelAnimationFrame(this.trailFrame);
  }

  protected setPreviewRole(role: 'teacher' | 'student'): void {
    this.previewRole.set(role);
  }

  protected setWorkflowStep(step: number): void {
    this.workflowStep.set(step);
  }
}
