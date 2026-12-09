<?php

namespace App\Http\Controllers;

use App\Events\ClassUpdated;
use App\Models\Assignment;
use App\Models\AssignmentProgress;
use App\Models\ClassMembership;
use App\Models\SchoolClass;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Validation\Rule;

class AssignmentController extends Controller
{
    public function index(Request $request)
    {
        $user = $request->user();
        $allowedStatuses = $user->role === 'student'
            ? [...AssignmentProgress::STATUSES, 'due_soon', 'overdue', 'upcoming', 'no_due_date']
            : ['due_soon', 'overdue', 'upcoming', 'no_due_date'];

        $request->validate([
            'class_id' => ['sometimes', 'integer', 'min:1'],
            'subject' => ['sometimes', 'string', 'max:100'],
            'due_from' => ['sometimes', 'date_format:Y-m-d'],
            'due_to' => ['sometimes', 'date_format:Y-m-d', 'after_or_equal:due_from'],
            'status' => ['sometimes', Rule::in($allowedStatuses)],
            'search' => ['sometimes', 'string', 'max:255'],
            'page' => ['sometimes', 'integer', 'min:1'],
            'per_page' => ['sometimes', 'integer', 'min:1', 'max:100'],
        ]);
        $query = Assignment::query()->with(['schoolClass:id,name,subject', 'lesson:id,title,session_date']);

        if ($user->role === 'student') {
            $classIds = ClassMembership::where('student_id', $user->id)->where('status', 'approved')->select('class_id');
            $query->whereIn('class_id', $classIds)
                ->where(fn ($builder) => $builder->whereNull('lesson_id')->orWhereHas('lesson', fn ($lesson) => $lesson->whereNotNull('published_at')))
                ->with(['progress' => fn ($builder) => $builder->where('student_id', $user->id)]);
        } else {
            $query->whereHas('schoolClass', fn ($builder) => $builder->where('teacher_id', $user->id));
        }

        $query->when($request->filled('class_id'), fn ($builder) => $builder->where('class_id', $request->integer('class_id')))
            ->when($request->filled('subject'), fn ($builder) => $builder->whereHas('schoolClass', fn ($class) => $class->where('subject', $request->string('subject'))))
            ->when($request->filled('due_from'), fn ($builder) => $builder->where('due_at', '>=', Carbon::parse($request->string('due_from')->toString(), config('app.timezone'))->startOfDay()->utc()))
            ->when($request->filled('due_to'), fn ($builder) => $builder->where('due_at', '<=', Carbon::parse($request->string('due_to')->toString(), config('app.timezone'))->endOfDay()->utc()))
            ->when($request->filled('search'), fn ($builder) => $builder->where('title', 'like', '%'.$request->string('search').'%'));

        if ($request->filled('status')) {
            $requestedStatus = $request->string('status')->toString();
            if ($user->role === 'student' && in_array($requestedStatus, AssignmentProgress::STATUSES, true)) {
                if ($requestedStatus === 'not_started') {
                    $query->where(function ($statusQuery) use ($user, $requestedStatus) {
                        $statusQuery->whereDoesntHave('progress', fn ($builder) => $builder->where('student_id', $user->id))
                            ->orWhereHas('progress', fn ($builder) => $builder->where('student_id', $user->id)->where('status', $requestedStatus));
                    });
                } else {
                    $query->whereHas('progress', fn ($builder) => $builder->where('student_id', $user->id)->where('status', $requestedStatus));
                }
            } elseif (in_array($requestedStatus, ['overdue', 'due_soon', 'upcoming'], true)) {
                $query->where(function ($builder) use ($user, $requestedStatus) {
                    if ($user->role === 'student') {
                        $builder->whereDoesntHave('progress', fn ($progress) => $progress->where('student_id', $user->id)->where('status', 'completed'));
                    }

                    $now = now(config('app.timezone'));
                    if ($requestedStatus === 'overdue') {
                        $builder->whereNotNull('due_at')->where('due_at', '<', $now->utc());
                    } elseif ($requestedStatus === 'due_soon') {
                        $dueSoonCutoff = $now->copy()->startOfDay()->addDays(3)->subSecond()->utc();
                        $builder->whereBetween('due_at', [$now->utc(), $dueSoonCutoff]);
                    } else {
                        $upcomingCutoff = $now->copy()->startOfDay()->addDays(3)->subSecond()->utc();
                        $builder->where('due_at', '>', $upcomingCutoff);
                    }
                });
            } elseif ($requestedStatus === 'no_due_date') {
                $query->whereNull('due_at');
            }
        }

        $assignments = $query->orderByRaw('due_at IS NULL')->orderBy('due_at')->paginate(max(1, min($request->integer('per_page', 20), 100)));
        $assignments->getCollection()->transform(fn (Assignment $assignment) => $this->present($assignment, $user));

        return response()->json($assignments);
    }

    public function store(Request $request, SchoolClass $schoolClass)
    {
        $user = $request->user();
        $this->ensureTeacherOwns($user, $schoolClass);
        $validated = $this->validateAssignment($request, $schoolClass);
        $assignment = Assignment::create($validated + ['class_id' => $schoolClass->id, 'teacher_id' => $user->id]);
        ClassUpdated::dispatchSafely($schoolClass->id, 'assignment.created');

        return response()->json($assignment->load('schoolClass:id,name,subject'), 201);
    }

    public function update(Request $request, Assignment $assignment)
    {
        $schoolClass = $assignment->schoolClass;
        $this->ensureTeacherOwns($request->user(), $schoolClass);
        $assignment->update($this->validateAssignment($request, $schoolClass, true));
        ClassUpdated::dispatchSafely($schoolClass->id, 'assignment.updated');

        return response()->json($assignment->fresh()->load('schoolClass:id,name,subject'));
    }

    public function destroy(Request $request, Assignment $assignment)
    {
        $schoolClass = $assignment->schoolClass;
        $this->ensureTeacherOwns($request->user(), $schoolClass);
        $assignment->delete();
        ClassUpdated::dispatchSafely($schoolClass->id, 'assignment.deleted');

        return response()->json(['message' => 'Assignment deleted.']);
    }

    public function progress(Request $request, Assignment $assignment)
    {
        $user = $request->user();
        if ($user->role !== 'student' || ! ClassMembership::where('class_id', $assignment->class_id)->where('student_id', $user->id)->where('status', 'approved')->exists()) {
            abort(403, 'Only approved students in this class can update task progress.');
        }

        if ($assignment->lesson_id !== null && $assignment->lesson?->published_at === null) {
            abort(404, 'This assignment is not available yet.');
        }

        $validated = $request->validate(['status' => ['required', Rule::in(AssignmentProgress::STATUSES)]]);
        $progress = AssignmentProgress::updateOrCreate(
            ['assignment_id' => $assignment->id, 'student_id' => $user->id],
            ['status' => $validated['status']],
        );

        return response()->json(['status' => $progress->status, 'deadline_status' => $this->deadlineStatus($assignment, $progress->status)]);
    }

    private function validateAssignment(Request $request, SchoolClass $schoolClass, bool $sometimes = false): array
    {
        $required = $sometimes ? 'sometimes' : 'required';
        $validated = $request->validate([
            'title' => [$required, 'string', 'max:255'],
            'instructions' => [$required, 'string', 'max:10000'],
            'due_at' => ['sometimes', 'nullable', 'date'],
            'lesson_id' => ['sometimes', 'nullable', 'integer', Rule::exists('lessons', 'id')->where('class_id', $schoolClass->id)],
        ]);
        if (array_key_exists('due_at', $validated) && $validated['due_at'] !== null) {
            $dueAt = Carbon::parse($validated['due_at'], config('app.timezone'));
            if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $validated['due_at']) === 1) {
                $dueAt->endOfDay();
            }

            $validated['due_at'] = $dueAt->utc();
        }

        return $validated;
    }

    private function ensureTeacherOwns(User $user, SchoolClass $schoolClass): void
    {
        if ($user->role !== 'teacher' || $schoolClass->teacher_id !== $user->id) {
            abort(403, 'Only the class teacher can manage assignments.');
        }
    }

    private function present(Assignment $assignment, User $user): array
    {
        $progress = $user->role === 'student' ? $assignment->progress->first() : null;
        $status = $user->role === 'student' ? ($progress?->status ?? 'not_started') : null;

        return $assignment->toArray() + [
            'status' => $status,
            'deadline_status' => $this->deadlineStatus($assignment, $status ?? 'not_started'),
        ];
    }

    private function deadlineStatus(Assignment $assignment, string $status): string
    {
        if ($status === 'completed') {
            return 'completed';
        }
        if ($assignment->due_at === null) {
            return 'no_due_date';
        }
        $now = now(config('app.timezone'));
        $dueDate = $assignment->due_at->setTimezone(config('app.timezone'));
        if ($dueDate->lt($now)) {
            return 'overdue';
        }
        if ($dueDate->lte($now->copy()->startOfDay()->addDays(3)->subSecond())) {
            return 'due_soon';
        }

        return 'upcoming';
    }
}
