<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable(['lesson_file_id', 'teacher_id', 'status'])]
class PhotoModerationEvent extends Model
{
    public function teacher(): BelongsTo
    {
        return $this->belongsTo(User::class, 'teacher_id');
    }

    public function lessonFile(): BelongsTo
    {
        return $this->belongsTo(LessonFile::class);
    }
}
