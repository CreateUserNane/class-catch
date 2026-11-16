<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable(['participant_reference', 'participant_id', 'participant_role', 'responses', 'comments', 'consented', 'submitted_at'])]
class SystemEvaluationResponse extends Model
{
    protected function casts(): array
    {
        return ['responses' => 'array', 'consented' => 'boolean', 'submitted_at' => 'immutable_datetime'];
    }

    public function participant(): BelongsTo
    {
        return $this->belongsTo(User::class, 'participant_id');
    }
}
