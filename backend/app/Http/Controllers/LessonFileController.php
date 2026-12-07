<?php

namespace App\Http\Controllers;

use App\Events\ClassUpdated;
use App\Models\ClassMembership;
use App\Models\Lesson;
use App\Models\LessonFile;
use App\Models\PhotoModerationEvent;
use App\Models\SchoolClass;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;

class LessonFileController extends Controller
{
    private const MAX_FILES_PER_LESSON = 20;

    private const MAX_PHOTOS_PER_LESSON = 8;

    private const MAX_STORAGE_BYTES_PER_LESSON = 52428800;

    public function index(Request $request, Lesson $lesson)
    {
        $user = $request->user();
        $schoolClass = $lesson->schoolClass;

        if (! $this->canView($user, $schoolClass)) {
            abort(403, 'You cannot view files for this lesson.');
        }
        if ($user->role === 'student' && $lesson->published_at === null) {
            abort(404, 'This recap is not published.');
        }

        return response()->json($this->visibleFiles($lesson, $user));
    }

    public function uploadMaterial(Request $request, Lesson $lesson)
    {
        $user = $request->user();
        $schoolClass = $lesson->schoolClass;

        if ($user->role !== 'teacher' || $schoolClass->teacher_id !== $user->id) {
            abort(403, 'Only the class teacher can upload materials.');
        }

        $validated = $request->validate([
            'file' => ['required', 'file', 'mimes:pdf,ppt,pptx,docx', 'max:10240'],
        ]);

        $file = $validated['file'];
        $result = DB::transaction(function () use ($lesson, $file, $user): LessonFile|JsonResponse {
            Lesson::query()->whereKey($lesson->id)->lockForUpdate()->firstOrFail();

            $limitResponse = $this->uploadLimitResponse($lesson, $file->getSize(), 'material');
            if ($limitResponse) {
                return $limitResponse;
            }

            $path = $file->store('lesson-materials', 'private');
            if (! is_string($path) || $path === '') {
                return response()->json(['message' => 'The file could not be stored. Please try again.'], 500);
            }

            return LessonFile::create([
                'lesson_id' => $lesson->id,
                'uploaded_by' => $user->id,
                'type' => 'material',
                'original_name' => $file->getClientOriginalName(),
                'path' => $path,
                'mime_type' => $file->getMimeType(),
                'size' => $file->getSize(),
                'status' => 'approved',
            ]);
        });
        if ($result instanceof JsonResponse) {
            return $result;
        }
        $lessonFile = $result;
        $lesson->clearGeneratedSummary();

        ClassUpdated::dispatchSafely($schoolClass->id, 'file.uploaded');

        return response()->json($lessonFile, 201);
    }

    public function uploadPhoto(Request $request, Lesson $lesson)
    {
        $user = $request->user();
        $schoolClass = $lesson->schoolClass;

        $isTeacher = $user->role === 'teacher' && $schoolClass->teacher_id === $user->id;
        $isRepresentative = $user->role === 'student' && $schoolClass->representative_id === $user->id;

        if (! $isTeacher && ! $isRepresentative) {
            abort(403, 'Only the class teacher or assigned student representative can upload photos.');
        }

        if ($isRepresentative) {
            $isMember = ClassMembership::where('class_id', $schoolClass->id)
                ->where('student_id', $user->id)
                ->where('status', 'approved')
                ->exists();

            if (! $isMember) {
                abort(403, 'You must be an approved class member to upload photos.');
            }
        }

        $validated = $request->validate([
            'file' => ['required', 'file', 'mimes:jpg,jpeg,png,webp,gif', 'max:5120'],
        ]);

        $file = $validated['file'];
        $result = DB::transaction(function () use ($lesson, $file, $user, $isTeacher): LessonFile|JsonResponse {
            Lesson::query()->whereKey($lesson->id)->lockForUpdate()->firstOrFail();

            $limitResponse = $this->uploadLimitResponse($lesson, $file->getSize(), 'photo');
            if ($limitResponse) {
                return $limitResponse;
            }

            $path = $file->store('classroom-photos', 'private');
            if (! is_string($path) || $path === '') {
                return response()->json(['message' => 'The photo could not be stored. Please try again.'], 500);
            }

            return LessonFile::create([
                'lesson_id' => $lesson->id,
                'uploaded_by' => $user->id,
                'type' => 'photo',
                'original_name' => $file->getClientOriginalName(),
                'path' => $path,
                'mime_type' => $file->getMimeType(),
                'size' => $file->getSize(),
                'status' => $isTeacher ? 'approved' : 'pending',
            ]);
        });
        if ($result instanceof JsonResponse) {
            return $result;
        }
        $lessonFile = $result;
        if ($lessonFile->status === 'approved') {
            $lesson->clearGeneratedSummary();
        }

        ClassUpdated::dispatchSafely($schoolClass->id, 'photo.uploaded');

        return response()->json($lessonFile, 201);
    }

    public function destroy(Request $request, LessonFile $lessonFile)
    {
        $user = $request->user();
        $schoolClass = $lessonFile->lesson->schoolClass;

        $isTeacher = $user->role === 'teacher' && $schoolClass->teacher_id === $user->id;
        $isRepresentativeDeletingOwnPhoto = $user->role === 'student'
            && $schoolClass->representative_id === $user->id
            && $lessonFile->type === 'photo'
            && (int) $lessonFile->uploaded_by === (int) $user->id
            && ClassMembership::where('class_id', $schoolClass->id)
                ->where('student_id', $user->id)
                ->where('status', 'approved')
                ->exists();

        if (! $isTeacher && ! $isRepresentativeDeletingOwnPhoto) {
            abort(403, 'Only the class teacher or the representative who uploaded this photo can delete it.');
        }

        if ($lessonFile->type === 'material' || $lessonFile->status === 'approved') {
            $lessonFile->lesson->clearGeneratedSummary();
        }
        Storage::disk('private')->delete($lessonFile->path);
        Storage::disk('public')->delete($lessonFile->path);
        $lessonFile->delete();

        ClassUpdated::dispatchSafely($schoolClass->id, 'file.deleted');

        return response()->json([
            'message' => 'File deleted successfully.',
        ]);
    }

    public function moderatePhoto(Request $request, LessonFile $lessonFile)
    {
        $user = $request->user();
        $schoolClass = $lessonFile->lesson->schoolClass;

        if ($user->role !== 'teacher' || $schoolClass->teacher_id !== $user->id) {
            abort(403, 'Only the class teacher can review classroom photos.');
        }

        if ($lessonFile->type !== 'photo') {
            abort(422, 'Only classroom photos can be reviewed.');
        }

        $validated = $request->validate([
            'status' => ['required', 'in:approved,rejected'],
        ]);

        $lessonFile->update(['status' => $validated['status']]);
        PhotoModerationEvent::create(['lesson_file_id' => $lessonFile->id, 'teacher_id' => $user->id, 'status' => $validated['status']]);
        $lessonFile->lesson->clearGeneratedSummary();

        ClassUpdated::dispatchSafely($schoolClass->id, 'photo.moderated');

        return response()->json($lessonFile->load(['uploader', 'moderationHistory.teacher']));
    }

    public function content(Request $request, LessonFile $lessonFile)
    {
        $user = $request->user();
        $lesson = $lessonFile->lesson;
        $schoolClass = $lesson->schoolClass;
        $isTeacher = $user->role === 'teacher' && $schoolClass->teacher_id === $user->id;
        $isMember = $user->role === 'student' && ClassMembership::where('class_id', $schoolClass->id)
            ->where('student_id', $user->id)
            ->where('status', 'approved')
            ->exists();

        abort_unless($isTeacher || $isMember, 403, 'You cannot access this file.');
        if (! $isTeacher && $lesson->published_at === null) {
            abort(404, 'This recap is not published.');
        }
        if ($lessonFile->type === 'photo' && $lessonFile->status !== 'approved'
            && ! $isTeacher && (int) $lessonFile->uploaded_by !== (int) $user->id) {
            abort(404, 'This photo is not available.');
        }

        $disk = Storage::disk('private')->exists($lessonFile->path) ? 'private' : 'public';
        abort_unless(Storage::disk($disk)->exists($lessonFile->path), 404, 'File not found.');

        return Storage::disk($disk)->download($lessonFile->path, $lessonFile->original_name, [
            'Content-Type' => $lessonFile->mime_type ?: 'application/octet-stream',
            'X-Content-Type-Options' => 'nosniff',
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

    private function visibleFiles(Lesson $lesson, User $user)
    {
        $schoolClass = $lesson->schoolClass;
        $isTeacher = $user->role === 'teacher' && $schoolClass->teacher_id === $user->id;

        return $lesson->files()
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
            ->get();
    }

    private function uploadLimitResponse(Lesson $lesson, int $fileSize, string $type): ?JsonResponse
    {
        $files = $lesson->files()->get(['type', 'size']);

        if ($files->count() >= self::MAX_FILES_PER_LESSON) {
            return response()->json(['message' => 'This lesson has reached its 20-file limit.'], 422);
        }

        if ($type === 'photo' && $files->where('type', 'photo')->count() >= self::MAX_PHOTOS_PER_LESSON) {
            return response()->json(['message' => 'This lesson can have up to 8 classroom photos.'], 422);
        }

        if ($files->sum('size') + $fileSize > self::MAX_STORAGE_BYTES_PER_LESSON) {
            return response()->json(['message' => 'This lesson has reached its 50 MB total file limit.'], 422);
        }

        return null;
    }
}
