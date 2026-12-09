<?php

namespace App\Http\Controllers;

use App\Models\ClassMembership;
use App\Models\Lesson;
use App\Models\MissedClassDate;
use App\Models\SchoolClass;
use Illuminate\Http\Request;

class MissedClassDateController extends Controller
{
    public function index(Request $request)
    {
        $user = $request->user();
        abort_unless($user->role === 'student', 403);
        $missedDates = MissedClassDate::where('student_id', $user->id)
            ->whereHas('schoolClass.memberships', fn ($query) => $query->where('student_id', $user->id)->where('status', 'approved'))
            ->with('schoolClass:id,name,subject')
            ->latest('missed_date')
            ->paginate(max(1, min($request->integer('per_page', 20), 100)));

        return response()->json($missedDates);
    }

    public function store(Request $request)
    {
        $user = $request->user();
        abort_unless($user->role === 'student', 403);
        $validated = $request->validate([
            'class_id' => ['required', 'integer', 'exists:classes,id'],
            'missed_date' => ['required', 'date_format:Y-m-d', 'before_or_equal:today'],
        ]);
        abort_unless(ClassMembership::where('class_id', $validated['class_id'])->where('student_id', $user->id)->where('status', 'approved')->exists(), 403);
        $date = date('Y-m-d', strtotime($validated['missed_date']));
        $missedDateQuery = MissedClassDate::query()
            ->where('class_id', $validated['class_id'])
            ->where('student_id', $user->id)
            ->whereDate('missed_date', $date);
        $now = now();
        $created = MissedClassDate::insertOrIgnore([
            'class_id' => $validated['class_id'],
            'student_id' => $user->id,
            'missed_date' => $date,
            'created_at' => $now,
            'updated_at' => $now,
        ]) > 0;
        $missedDate = $missedDateQuery->firstOrFail();
        $schoolClass = SchoolClass::findOrFail($validated['class_id']);
        $recap = Lesson::where('class_id', $schoolClass->id)
            ->whereDate('session_date', $date)
            ->whereNotNull('published_at')
            ->with([
                'schoolClass:id,name,subject',
                'files' => fn ($files) => $files->where(function ($visible) {
                    $visible->where('type', 'material')->orWhere(fn ($photo) => $photo->where('type', 'photo')->where('status', 'approved'));
                }),
                'assignments',
            ])
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->first();

        return response()->json([
            'missed_date' => $missedDate,
            'recap' => $recap,
            'message' => $recap ? null : 'No published recap is available for this class and date yet.',
        ], $created ? 201 : 200);
    }
}
