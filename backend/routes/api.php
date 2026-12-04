<?php

use App\Http\Controllers\AiExplanationController;
use App\Http\Controllers\AiGenerationController;
use App\Http\Controllers\AiSummaryController;
use App\Http\Controllers\AssignmentController;
use App\Http\Controllers\AuthController;
use App\Http\Controllers\ClassAnnouncementController;
use App\Http\Controllers\ClassController;
use App\Http\Controllers\ClassMembershipController;
use App\Http\Controllers\LessonController;
use App\Http\Controllers\LessonFileController;
use App\Http\Controllers\LessonIssueReportController;
use App\Http\Controllers\MissedClassDateController;
use App\Http\Controllers\RecapController;
use App\Http\Controllers\RepresentativeController;
use App\Http\Controllers\SystemEvaluationController;
use App\Http\Controllers\WorkspaceController;
use Illuminate\Support\Facades\Route;

Route::post('/register', [AuthController::class, 'register'])->middleware('throttle:5,1');
Route::post('/login', [AuthController::class, 'login'])->middleware('throttle:5,1');

Route::middleware('auth:sanctum')->group(function () {
    Route::post('/logout', [AuthController::class, 'logout']);
    Route::get('/user', [AuthController::class, 'user']);
    Route::put('/user', [AuthController::class, 'updateProfile']);
    Route::get('/workspace', [WorkspaceController::class, 'show']);

    Route::get('/classes', [ClassController::class, 'index']);
    Route::post('/classes', [ClassController::class, 'store']);
    Route::put('/classes/{schoolClass}', [ClassController::class, 'update']);

    Route::post('/classes/join', [ClassMembershipController::class, 'join']);
    Route::get('/classes/joined', [ClassMembershipController::class, 'joined']);
    Route::get('/classes/{schoolClass}/join-requests', [ClassMembershipController::class, 'joinRequests']);
    Route::post('/classes/{schoolClass}/join-requests/{membership}/approve', [ClassMembershipController::class, 'approve']);
    Route::post('/classes/{schoolClass}/join-requests/{membership}/reject', [ClassMembershipController::class, 'reject']);
    Route::get('/classes/{schoolClass}', [ClassController::class, 'show']);
    Route::get('/classes/{schoolClass}/announcements', [ClassAnnouncementController::class, 'index']);
    Route::post('/classes/{schoolClass}/announcements', [ClassAnnouncementController::class, 'store']);
    Route::get('/classes/{schoolClass}/issue-reports', [LessonIssueReportController::class, 'index']);

    Route::get('/classes/{schoolClass}/students', [ClassMembershipController::class, 'members']);

    Route::put('/classes/{schoolClass}/representative', [RepresentativeController::class, 'assign']);
    Route::delete('/classes/{schoolClass}/representative', [RepresentativeController::class, 'remove']);

    Route::get('/classes/{schoolClass}/lessons', [LessonController::class, 'index']);
    Route::post('/classes/{schoolClass}/lessons', [LessonController::class, 'store']);
    Route::post('/classes/{schoolClass}/assignments', [AssignmentController::class, 'store']);
    Route::get('/assignments', [AssignmentController::class, 'index']);
    Route::put('/assignments/{assignment}', [AssignmentController::class, 'update']);
    Route::delete('/assignments/{assignment}', [AssignmentController::class, 'destroy']);
    Route::put('/assignments/{assignment}/progress', [AssignmentController::class, 'progress']);
    Route::get('/missed-dates', [MissedClassDateController::class, 'index']);
    Route::post('/missed-dates', [MissedClassDateController::class, 'store']);
    Route::get('/recaps', [RecapController::class, 'index']);
    Route::get('/lessons/{lesson}', [LessonController::class, 'show']);
    Route::post('/lessons/{lesson}/issue-reports', [LessonIssueReportController::class, 'store']);
    Route::put('/lessons/{lesson}', [LessonController::class, 'update']);
    Route::delete('/lessons/{lesson}', [LessonController::class, 'destroy']);

    Route::get('/lessons/{lesson}/files', [LessonFileController::class, 'index']);
    Route::post('/lessons/{lesson}/files', [LessonFileController::class, 'uploadMaterial']);
    Route::post('/lessons/{lesson}/photos', [LessonFileController::class, 'uploadPhoto']);
    Route::delete('/lesson-files/{lessonFile}', [LessonFileController::class, 'destroy']);
    Route::get('/lesson-files/{lessonFile}/content', [LessonFileController::class, 'content'])->name('lesson-files.content');
    Route::patch('/lesson-files/{lessonFile}/moderation', [LessonFileController::class, 'moderatePhoto']);

    Route::post('/lessons/{lesson}/summary', [AiSummaryController::class, 'generate'])->middleware('throttle:3,1');
    Route::get('/lessons/{lesson}/summary', [AiSummaryController::class, 'index']);

    Route::post('/lesson-files/{lessonFile}/explanation', [AiExplanationController::class, 'generate'])->middleware('throttle:3,1');
    Route::get('/lesson-files/{lessonFile}/explanation', [AiExplanationController::class, 'index']);
    Route::get('/ai-generations/{aiGeneration}', [AiGenerationController::class, 'show']);
    Route::post('/system-evaluation', [SystemEvaluationController::class, 'store']);
    Route::get('/system-evaluation/mine', [SystemEvaluationController::class, 'mine']);
    Route::put('/system-evaluation', [SystemEvaluationController::class, 'update']);
    Route::get('/system-evaluation/results', [SystemEvaluationController::class, 'results']);
    Route::get('/system-evaluation/export', [SystemEvaluationController::class, 'export']);
});
