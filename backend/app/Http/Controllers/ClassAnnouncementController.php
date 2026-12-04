<?php

namespace App\Http\Controllers;

use App\Models\ClassAnnouncement;
use App\Models\ClassMembership;
use App\Models\SchoolClass;
use Illuminate\Http\Request;

class ClassAnnouncementController extends Controller
{
    public function index(Request $request, SchoolClass $schoolClass)
    {
        $user = $request->user();
        if ($user->role === 'teacher') {
            abort_unless($schoolClass->teacher_id === $user->id, 403);
        } else {
            abort_unless(ClassMembership::where('class_id', $schoolClass->id)->where('student_id', $user->id)->where('status', 'approved')->exists(), 403);
        }

        return response()->json(ClassAnnouncement::query()->where('class_id', $schoolClass->id)->with('teacher:id,name')->latest()->get());
    }

    public function store(Request $request, SchoolClass $schoolClass)
    {
        $user = $request->user();
        abort_unless($user->role === 'teacher' && $schoolClass->teacher_id === $user->id, 403);
        $validated = $request->validate(['message' => ['required', 'string', 'max:1000']]);
        $announcement = ClassAnnouncement::create(['class_id' => $schoolClass->id, 'teacher_id' => $user->id, 'message' => $validated['message']]);

        return response()->json($announcement->load('teacher:id,name'), 201);
    }
}
