<?php

namespace App\Http\Controllers;

use App\Events\ClassUpdated;
use App\Models\ClassMembership;
use App\Models\Lesson;
use App\Models\SchoolClass;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;

class LessonController extends Controller
{
    public function index(Request $request, SchoolClass $schoolClass)
    {
        $request->validate([
            'session_date' => ['sometimes', 'date_format:Y-m-d'],
            'from' => ['sometimes', 'date_format:Y-m-d'],
            'to' => ['sometimes', 'date_format:Y-m-d', 'after_or_equal:from'],
        ]);
        $user = $request->user();

        if (! $this->canView($user, $schoolClass)) {
            abort(403, 'You cannot view lessons for this class.');
        }

        $isTeacher = $user->role === 'teacher' && $schoolClass->teacher_id === $user->id;

        $lessons = $schoolClass->lessons()
            ->when($request->filled('session_date'), fn ($query) => $query->whereDate('session_date', $request->string('session_date')))
            ->when($request->filled('from'), fn ($query) => $query->whereDate('session_date', '>=', $request->string('from')))
            ->when($request->filled('to'), fn ($query) => $query->whereDate('session_date', '<=', $request->string('to')))
            ->when(! $isTeacher, fn ($query) => $query->whereNotNull('published_at'))
            ->with([
                'teacher',
                'schoolClass.teacher',
                'schoolClass.representative',
                'summary',
                'summary.lessonFile.uploader',
                'assignments',
                'files' => function ($query) use ($isTeacher, $user) {
                    $query->with(['uploader', 'moderationHistory.teacher'])
                        ->when(! $isTeacher, function ($query) use ($user) {
                            $query->where(function ($visible) use ($user) {
                                $visible->where('type', 'material')
                                    ->orWhere(function ($photo) use ($user) {
                                        $photo->where('type', 'photo')
                                            ->where(function ($status) use ($user) {
                                                $status->where('status', 'approved')
                                                    ->orWhere('uploaded_by', $user->id);
                                            });
                                    });
                            });
                        })
                        ->latest();
                },
            ])
            ->latest()
            ->get();

        return response()->json($lessons);
    }

    public function store(Request $request, SchoolClass $schoolClass)
    {
        $user = $request->user();

        if (! $this->canManageClassContent($user, $schoolClass)) {
            abort(403, 'Only the class teacher or assigned class representative can create lessons.');
        }

        $validated = $request->validate([
            'title' => ['required', 'string', 'max:255'],
            'description' => ['nullable', 'string', 'max:2000'],
            'session_date' => ['required', 'date_format:Y-m-d'],
            'instructions' => ['required', 'string', 'max:10000'],
            'published' => ['sometimes', 'boolean'],
        ]);

        $lesson = Lesson::create([
            'class_id' => $schoolClass->id,
            // Keep ownership with the class teacher; representative posting is delegated content entry.
            'teacher_id' => $schoolClass->teacher_id,
            'title' => $validated['title'],
            'description' => $validated['description'] ?? null,
            'session_date' => $validated['session_date'] ?? null,
            'instructions' => $validated['instructions'] ?? null,
            'published_at' => ($validated['published'] ?? true) ? now() : null,
        ]);

        ClassUpdated::dispatchSafely($schoolClass->id, 'lesson.created');

        return response()->json($lesson, 201);
    }

    public function show(Request $request, Lesson $lesson)
    {
        $user = $request->user();
        $schoolClass = $lesson->schoolClass;

        if (! $this->canView($user, $schoolClass)) {
            abort(403, 'You cannot view this lesson.');
        }

        if ($user->role === 'student' && $lesson->published_at === null) {
            abort(404, 'This recap is not published.');
        }

        $lesson->load([
            'teacher',
            'schoolClass.teacher',
            'schoolClass.representative',
            'summary',
            'summary.lessonFile.uploader',
            'assignments',
        ]);

        $isTeacher = $user->role === 'teacher' && $schoolClass->teacher_id === $user->id;
        $lesson->setRelation('files', $lesson->files()
            ->with('uploader')
            ->when(! $isTeacher, function ($query) use ($user) {
                $query->where(function ($visible) use ($user) {
                    $visible->where('type', 'material')
                        ->orWhere(function ($photo) use ($user) {
                            $photo->where('type', 'photo')
                                ->where(function ($status) use ($user) {
                                    $status->where('status', 'approved')
                                        ->orWhere('uploaded_by', $user->id);
                                });
                        });
                });
            })
            ->latest()
            ->get());

        return response()->json($lesson);
    }

    public function update(Request $request, Lesson $lesson)
    {
        $user = $request->user();
        $schoolClass = $lesson->schoolClass;

        if ($user->role !== 'teacher' || $schoolClass->teacher_id !== $user->id) {
            abort(403, 'Only the class teacher can update this lesson.');
        }

        $validated = $request->validate([
            'title' => ['sometimes', 'required', 'string', 'max:255'],
            'description' => ['sometimes', 'nullable', 'string', 'max:2000'],
            'session_date' => ['sometimes', 'nullable', 'date_format:Y-m-d'],
            'instructions' => ['sometimes', 'nullable', 'string', 'max:10000'],
            'published' => ['sometimes', 'boolean'],
        ]);

        if (array_key_exists('published', $validated)) {
            $validated['published_at'] = $validated['published'] ? ($lesson->published_at ?? now()) : null;
            unset($validated['published']);
        }

        $lesson->update($validated);
        $lesson->clearGeneratedSummary();

        ClassUpdated::dispatchSafely($schoolClass->id, 'lesson.updated');

        return response()->json($lesson->load([
            'teacher',
            'schoolClass.teacher',
        ]));
    }

    public function destroy(Request $request, Lesson $lesson)
    {
        $user = $request->user();
        $schoolClass = $lesson->schoolClass;

        if ($user->role !== 'teacher' || $schoolClass->teacher_id !== $user->id) {
            abort(403, 'Only the class teacher can delete this lesson.');
        }

        foreach ($lesson->files as $file) {
            Storage::disk('private')->delete($file->path);
            Storage::disk('public')->delete($file->path);
            $file->delete();
        }

        $lesson->delete();

        ClassUpdated::dispatchSafely($schoolClass->id, 'lesson.deleted');

        return response()->json([
            'message' => 'Lesson deleted successfully.',
        ]);
    }

    private function canView(User $user, SchoolClass $schoolClass): bool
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

    private function canManageClassContent(User $user, SchoolClass $schoolClass): bool
    {
        if ($user->role === 'teacher' && $schoolClass->teacher_id === $user->id) {
            return true;
        }

        return $user->role === 'student'
            && $schoolClass->representative_id === $user->id
            && ClassMembership::where('class_id', $schoolClass->id)
                ->where('student_id', $user->id)
                ->where('status', 'approved')
                ->exists();
    }
}
