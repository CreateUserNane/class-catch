<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

#[Fillable(['class_id', 'teacher_id', 'title', 'description', 'session_date', 'instructions', 'published_at'])]
class Lesson extends Model
{
    use HasFactory;

    protected function casts(): array
    {
        return ['published_at' => 'immutable_datetime'];
    }

    public function schoolClass(): BelongsTo
    {
        return $this->belongsTo(SchoolClass::class, 'class_id');
    }

    public function teacher(): BelongsTo
    {
        return $this->belongsTo(User::class, 'teacher_id');
    }

    public function files(): HasMany
    {
        return $this->hasMany(LessonFile::class, 'lesson_id');
    }

    public function assignments(): HasMany
    {
        return $this->hasMany(Assignment::class);
    }

    public function summary(): HasOne
    {
        return $this->hasOne(AiSummary::class, 'lesson_id')
            ->where('type', 'summary')
            ->orderByDesc('ai_summaries.id');
    }

    public function clearGeneratedSummary(): void
    {
        $this->hasMany(AiSummary::class, 'lesson_id')
            ->where('type', 'summary')
            ->delete();
    }

    public function explanations(): HasMany
    {
        return $this->hasMany(AiSummary::class, 'lesson_id')->where('type', 'explanation');
    }
}
