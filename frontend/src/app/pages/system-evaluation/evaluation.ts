import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Router } from '@angular/router';
import { AppShell } from '../../shared/shell/shell';
import { ClassService } from '../../services/class.service';
import { AuthService } from '../../services/auth.service';

@Component({ selector: 'app-evaluation', standalone: true, changeDetection: ChangeDetectionStrategy.OnPush, imports: [AppShell, FormsModule, RouterLink], templateUrl: './evaluation.html', styleUrl: './evaluation.css' })
export class Evaluation implements OnInit {
  private readonly api = inject(ClassService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  protected readonly role = this.auth.user;
  protected readonly answers: Record<string, number | null> = {};
  protected readonly consent = signal(false);
  protected readonly comments = signal('');
  protected readonly submitting = signal(false);
  protected readonly hasSubmitted = signal(false);
  protected readonly editing = signal(false);
  protected readonly loadingSubmission = signal(false);
  protected readonly submissionLoaded = signal(false);
  protected readonly error = signal('');
  protected readonly results = signal<Record<string, unknown> | null>(null);
  protected readonly isResults = this.router.url.endsWith('/results');
  protected readonly loadingResults = signal(false);
  protected readonly questions = [
    ['features', 'The system provides the features I need.'], ['navigation', 'The system is easy to navigate.'],
    ['missed_information', 'I can easily find missed classroom information.'], ['materials', 'I can locate learning materials without difficulty.'],
    ['tasks_deadlines', 'I can easily monitor my assignments and deadlines.'], ['organization', 'Information is presented in an organized manner.'],
    ['learnability', 'I can learn how to use the system quickly.'], ['reliability', 'The system works as expected.'],
    ['clarity', 'The interface is visually clear and consistent.'], ['satisfaction', 'I am satisfied with my experience using ClassCatch.'],
  ];
  protected readonly ratings = [5, 4, 3, 2, 1];

  ngOnInit(): void {
    if (this.isResults) this.loadResults();
    else this.loadMySubmission();
  }

  protected loadMySubmission(): void {
    this.loadingSubmission.set(true);
    this.error.set('');
    this.api.getMyEvaluation().subscribe({
      next: (submission) => {
        this.hasSubmitted.set(submission.submitted);
        if (submission.responses) Object.assign(this.answers, submission.responses);
        this.comments.set(submission.comments ?? '');
        this.consent.set(submission.submitted);
        this.submissionLoaded.set(true);
        this.loadingSubmission.set(false);
      },
      error: (err) => {
        this.error.set(err?.error?.message || 'Could not check your evaluation status.');
        this.loadingSubmission.set(false);
      },
    });
  }

  protected editSubmission(): void {
    this.editing.set(true);
    this.error.set('');
  }

  protected cancelEditing(): void {
    this.editing.set(false);
    this.loadMySubmission();
  }

  protected objectEntries(value: unknown): Array<[string, any]> {
    if (Array.isArray(value)) return value.map((item, index) => [String(index), item]);
    return value && typeof value === 'object' ? Object.entries(value) : [];
  }

  protected submit(): void {
    this.error.set('');
    if (!this.consent()) { this.error.set('Please confirm consent before submitting.'); return; }
    if (this.questions.some(([key]) => !this.answers[key])) { this.error.set('Please answer all ten statements.'); return; }
    this.submitting.set(true);
    const payload = { consented: true, responses: this.answers as Record<string, number>, comments: this.comments() };
    const request = this.hasSubmitted() ? this.api.updateEvaluation(payload) : this.api.submitEvaluation(payload);
    request.subscribe({
      next: () => { this.submitting.set(false); this.hasSubmitted.set(true); this.editing.set(false); this.submissionLoaded.set(true); },
      error: (err) => { this.submitting.set(false); this.error.set(err?.error?.message || 'Could not submit the evaluation.'); },
    });
  }

  protected loadResults(): void {
    this.loadingResults.set(true);
    this.api.getEvaluationResults().subscribe({
      next: (result) => { this.results.set(result); this.loadingResults.set(false); },
      error: (err) => { this.error.set(err?.error?.message || 'Researcher access is not authorized.'); this.loadingResults.set(false); },
    });
  }

  protected exportCsv(): void {
    this.api.exportEvaluationResults().subscribe({ next: (blob) => {
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'classcatch-evaluation.csv';
      link.hidden = true;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
    }, error: (err) => this.error.set(err?.error?.message || 'Could not export evaluation data.') });
  }
}
