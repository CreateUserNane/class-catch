<?php

namespace App\Http\Controllers;

use App\Models\ClassMembership;
use App\Models\Lesson;
use Illuminate\Http\Request;

class RecapController extends Controller
{
    public function index(Request $request)
    {
        $request->validate([
            'class_id' => ['sometimes', 'integer', 'min:1'],
            'subject' => ['sometimes', 'string', 'max:100'],
            'from' => ['sometimes', 'date_format:Y-m-d'],
            'to' => ['sometimes', 'date_format:Y-m-d', 'after_or_equal:from'],
            'search' => ['sometimes', 'string', 'max:255'],
            'page' => ['sometimes', 'integer', 'min:1'],
            'per_page' => ['sometimes', 'integer', 'min:1', 'max:100'],
        ]);
        $user = $request->user();
        abort_unless($user->role === 'student', 403);
        $classIds = ClassMembership::where('student_id', $user->id)->where('status', 'approved')->select('class_id');
        $recaps = Lesson::query()->whereIn('class_id', $classIds)
            ->whereNotNull('session_date')->whereNotNull('published_at')
            ->when($request->filled('class_id'), fn ($query) => $query->where('class_id', $request->integer('class_id')))
            ->when($request->filled('subject'), fn ($query) => $query->whereHas('schoolClass', fn ($class) => $class->where('subject', $request->string('subject'))))
            ->when($request->filled('from'), fn ($query) => $query->whereDate('session_date', '>=', $request->string('from')))
            ->when($request->filled('to'), fn ($query) => $query->whereDate('session_date', '<=', $request->string('to')))
            ->when($request->filled('search'), fn ($query) => $query->where('title', 'like', '%'.$request->string('search').'%'))
            ->with([
                'schoolClass:id,name,subject',
                'files' => fn ($files) => $files->where(function ($visible) {
                    $visible->where('type', 'material')->orWhere(fn ($photo) => $photo->where('type', 'photo')->where('status', 'approved'));
                }),
                'assignments',
            ])
            ->orderByDesc('session_date')
            ->paginate(max(1, min($request->integer('per_page', 20), 100)));

        return response()->json($recaps);
    }
}
