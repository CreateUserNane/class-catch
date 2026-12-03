<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable(['requester_id', 'lesson_id', 'lesson_file_id', 'ai_summary_id', 'type', 'status', 'message'])]
class AiGeneration extends Model
{
    public function result(): BelongsTo
    {
        return $this->belongsTo(AiSummary::class, 'ai_summary_id');
    }

    public function lesson(): BelongsTo
    {
        return $this->belongsTo(Lesson::class);
    }

    public function lessonFile(): BelongsTo
    {
        return $this->belongsTo(LessonFile::class);
    }

    public function requester(): BelongsTo
    {
        return $this->belongsTo(User::class, 'requester_id');
    }
}
