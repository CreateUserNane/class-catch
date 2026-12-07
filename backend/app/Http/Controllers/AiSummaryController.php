<?php

namespace App\Http\Controllers;

use App\Jobs\GenerateAiContent;
use App\Models\AiGeneration;
use App\Models\AiSummary;
use App\Models\ClassMembership;
use App\Models\Lesson;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;

class AiSummaryController extends Controller
{
    public function generate(Request $request, Lesson $lesson)
    {
        $user = $request->user();
        $schoolClass = $lesson->schoolClass;

        if ($user->role !== 'teacher' || $schoolClass->teacher_id !== $user->id) {
            abort(403, 'Only the class teacher can generate a lesson summary.');
        }

        $lock = Cache::lock('ai-generation:lesson-summary:'.$lesson->id, 120);
        if (! $lock->get()) {
            return response()->json(['message' => 'A summary is already being generated for this lesson.'], 409);
        }

        try {
            $generation = AiGeneration::query()
                ->where('lesson_id', $lesson->id)
                ->where('type', 'summary')
                ->whereIn('status', ['pending', 'processing'])
                ->latest('id')
                ->first();

            if ($generation && (int) $generation->requester_id !== (int) $user->id) {
                return response()->json(['message' => 'A summary is already being generated for this lesson.'], 409);
            }

            if (! $generation) {
                $generation = AiGeneration::create([
                    'requester_id' => $user->id,
                    'lesson_id' => $lesson->id,
                    'type' => 'summary',
                    'status' => 'pending',
                ]);
                GenerateAiContent::dispatch($generation->id);
            }
        } finally {
            $lock->release();
        }

        $generation->refresh();

        return response()->json([
            'id' => $generation->id,
            'status' => $generation->status,
            'message' => $generation->message,
            'result' => $generation->result,
        ], 202);
    }

    public function index(Request $request, Lesson $lesson)
    {
        $user = $request->user();
        $schoolClass = $lesson->schoolClass;

        if (! $this->canView($user, $schoolClass)) {
            abort(403, 'You cannot view this lesson summary.');
        }
        if ($user->role === 'student' && $lesson->published_at === null) {
            abort(404, 'This recap is not published.');
        }

        $summary = AiSummary::where('lesson_id', $lesson->id)
            ->where('type', 'summary')
            ->latest()
            ->first();

        if (! $summary) {
            return response()->json([
                'message' => 'No lesson summary is available yet.',
            ], 404);
        }

        return response()->json($summary);
    }

    private function canView($user, $schoolClass): bool
    {
        if ($user->role === 'teacher' && $schoolClass->teacher_id === $user->id) {
            return true;
        }

        if ($user->role === 'student') {
            return ClassMembership::where('class_id', $schoolClass->id)
                ->where('student_id', $user->id)
                ->where('status', 'approved')
                ->exists();
        }

        return false;
    }
}
