<?php

namespace App\Http\Controllers;

use App\Models\ClassMembership;
use App\Models\Lesson;
use App\Models\LessonIssueReport;
use App\Models\SchoolClass;
use Illuminate\Http\Request;

class LessonIssueReportController extends Controller
{
    public function store(Request $request, Lesson $lesson)
    {
        $user = $request->user();
        abort_unless($user->role === 'student' && $lesson->published_at !== null
            && ClassMembership::where('class_id', $lesson->class_id)->where('student_id', $user->id)->where('status', 'approved')->exists(), 403);
        $validated = $request->validate(['message' => ['required', 'string', 'max:1000']]);

        return response()->json(LessonIssueReport::create([
            'lesson_id' => $lesson->id, 'class_id' => $lesson->class_id, 'student_id' => $user->id, 'message' => $validated['message'],
        ]), 201);
    }

    public function index(Request $request, SchoolClass $schoolClass)
    {
        $user = $request->user();
        abort_unless($user->role === 'teacher' && $schoolClass->teacher_id === $user->id, 403);

        return response()->json(LessonIssueReport::query()->where('class_id', $schoolClass->id)->with(['student:id,name', 'lesson:id,title'])->latest()->get());
    }
}
