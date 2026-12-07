<?php

namespace App\Jobs;

use App\Events\ClassUpdated;
use App\Models\AiGeneration;
use App\Services\Lesson\LessonPhotoExplanationService;
use App\Services\Lesson\LessonSummaryService;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Throwable;

class GenerateAiContent implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public int $tries = 2;

    public int $timeout = 120;

    public function __construct(public int $generationId) {}

    public function handle(
        LessonSummaryService $summaryService,
        LessonPhotoExplanationService $explanationService,
    ): void {
        $generation = AiGeneration::findOrFail($this->generationId);
        $generation->update(['status' => 'processing', 'message' => null]);

        try {
            $result = $generation->type === 'summary'
                ? $summaryService->generate($generation->lesson()->firstOrFail())
                : $explanationService->generate($generation->lessonFile()->firstOrFail());
        } catch (\RuntimeException $exception) {
            $generation->update(['status' => 'failed', 'message' => $exception->getMessage()]);

            return;
        }

        $updated = AiGeneration::query()
            ->whereKey($generation->id)
            ->where('status', 'processing')
            ->update([
                'status' => 'completed',
                'ai_summary_id' => $result->id,
                'message' => null,
            ]);

        if ($updated === 0) {
            $result->delete();

            return;
        }

        $classId = $generation->lesson?->class_id ?? $generation->lessonFile?->lesson?->class_id;
        if ($classId) {
            ClassUpdated::dispatchSafely($classId, $generation->type === 'summary' ? 'summary.generated' : 'explanation.generated');
        }
    }

    public function failed(?Throwable $exception): void
    {
        AiGeneration::whereKey($this->generationId)->update([
            'status' => 'failed',
            'message' => 'AI generation failed. Please try again.',
        ]);
    }
}
