<?php

namespace App\Http\Controllers;

use App\Models\ClassMembership;
use App\Models\Lesson;
use Illuminate\Http\Request;

class WorkspaceController extends Controller
{
    public function show(Request $request)
    {
        $user = $request->user();

        if ($user->role === 'teacher') {
            $classes = $user->classes()
                ->where('is_archived', false)
                ->with(['teacher', 'representative'])
                ->withCount(['memberships as students_count' => fn ($query) => $query->where('status', 'approved')])
                ->withCount(['memberships as pending_requests_count' => fn ($query) => $query->where('status', 'pending')])
                ->latest()
                ->get();

            $lessons = Lesson::query()
                ->whereIn('class_id', $classes->modelKeys())
                ->with(['teacher', 'schoolClass.teacher', 'schoolClass.representative', 'summary'])
                ->latest()
                ->limit(100)
                ->get();
        } elseif ($user->role === 'student') {
            $memberships = ClassMembership::query()
                ->where('student_id', $user->id)
                ->with(['schoolClass.teacher', 'schoolClass.representative'])
                ->get();

            $classes = $memberships->map(function (ClassMembership $membership) {
                $schoolClass = $membership->schoolClass;
                if ($schoolClass) {
                    $schoolClass->setAttribute('membership_status', $membership->status);
                }

                return $schoolClass;
            })->filter()->values();

            $approvedClassIds = $memberships->where('status', 'approved')->pluck('class_id');
            $lessons = Lesson::query()
                ->whereIn('class_id', $approvedClassIds)
                ->whereNotNull('published_at')
                ->with(['teacher', 'schoolClass.teacher', 'schoolClass.representative', 'summary'])
                ->latest()
                ->limit(100)
                ->get();
        } else {
            abort(403, 'This workspace is not available for your account.');
        }

        return response()->json(['classes' => $classes, 'lessons' => $lessons]);
    }
}
