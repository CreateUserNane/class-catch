<?php

namespace App\Services\Lesson;

use App\Models\AiSummary;
use App\Models\Lesson;
use App\Services\Ai\AiManager;
use App\Services\TextExtraction\TextExtractorManager;
use Illuminate\Support\Facades\Storage;
use RuntimeException;

class LessonSummaryService
{
    public function __construct(
        private readonly TextExtractorManager $extractor,
        private readonly AiManager $ai,
    ) {}

    public function generate(Lesson $lesson): AiSummary
    {
        $files = $lesson->files()->where('type', 'material')->get();
        $photos = $lesson->files()->where('type', 'photo')->where('status', 'approved')->get();

        if ($files->isEmpty() && $photos->isEmpty()) {
            throw new RuntimeException('No learning materials or classroom photos are available for this lesson.');
        }

        $materialText = '';
        $textPrefix = "Lesson: {$lesson->title}\n";
        $maxCharacters = max(1000, (int) config('ai.summary_max_characters', 120000));
        $maxMaterialCharacters = max(1, $maxCharacters - mb_strlen($textPrefix));
        if (trim((string) $lesson->description) !== '') {
            $materialText .= mb_substr("Description: {$lesson->description}\n", 0, $maxMaterialCharacters);
        }

        foreach ($files as $file) {
            try {
                $extracted = $this->extractor->extract($file);
            } catch (\Throwable $exception) {
                throw new RuntimeException(
                    'Could not extract text from "'.$file->original_name
                        .'". Make sure it is a valid PDF, PowerPoint (.ppt or .pptx), or Word (.docx) file.',
                    previous: $exception,
                );
            }

            if (trim($extracted) !== '') {
                $remainingCharacters = $maxMaterialCharacters - mb_strlen($materialText);
                if ($remainingCharacters <= 0) {
                    $materialText .= "\n[Additional lesson text was omitted to fit the AI input limit.]";
                    break;
                }

                $materialText .= mb_substr($extracted, 0, $remainingCharacters)."\n\n";
                if (mb_strlen($extracted) > $remainingCharacters) {
                    $materialText .= '[Additional lesson text was omitted to fit the AI input limit.]';
                    break;
                }
            }
        }

        $maxImages = max(1, (int) config('ai.summary_max_images', 8));
        $imagePaths = $photos->take($maxImages)
            ->map(fn ($photo) => Storage::disk(Storage::disk('private')->exists($photo->path) ? 'private' : 'public')->path($photo->path))
            ->filter(fn ($path) => is_file($path))
            ->values()
            ->all();

        if ($photos->count() > $maxImages) {
            $materialText .= "\n[Only the first {$maxImages} approved classroom photos were included.]";
        }

        $materialText = mb_substr($materialText, 0, $maxMaterialCharacters);

        if (trim($materialText) === '' && $imagePaths === []) {
            throw new RuntimeException('No readable text or classroom photos are available for this lesson.');
        }

        $text = $textPrefix.$materialText;
        $summary = $this->ai->provider()->summarize(trim($text), $imagePaths);

        return AiSummary::create([
            'lesson_id' => $lesson->id,
            'lesson_file_id' => null,
            'type' => 'summary',
            'content' => $summary,
        ]);
    }
}
