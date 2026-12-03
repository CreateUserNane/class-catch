<?php

namespace Tests\Feature;

use App\Models\ClassMembership;
use App\Models\Lesson;
use App\Models\SchoolClass;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class WorkspaceTest extends TestCase
{
    use RefreshDatabase;

    public function test_teacher_workspace_batches_only_owned_classes_and_lessons(): void
    {
        $teacher = User::factory()->teacher()->create();
        $otherTeacher = User::factory()->teacher()->create();
        $owned = SchoolClass::create(['teacher_id' => $teacher->id, 'name' => 'Owned', 'code' => 'OWNED001']);
        $other = SchoolClass::create(['teacher_id' => $otherTeacher->id, 'name' => 'Other', 'code' => 'OTHER001']);
        $ownLesson = Lesson::create(['class_id' => $owned->id, 'teacher_id' => $teacher->id, 'title' => 'Owned lesson']);
        Lesson::create(['class_id' => $other->id, 'teacher_id' => $otherTeacher->id, 'title' => 'Private lesson']);

        Sanctum::actingAs($teacher);
        $this->getJson('/api/workspace')
            ->assertOk()
            ->assertJsonCount(1, 'classes')
            ->assertJsonCount(1, 'lessons')
            ->assertJsonPath('classes.0.id', $owned->id)
            ->assertJsonPath('lessons.0.id', $ownLesson->id);
    }

    public function test_student_workspace_includes_only_approved_membership_published_lessons(): void
    {
        $teacher = User::factory()->teacher()->create();
        $student = User::factory()->student()->create();
        $approvedClass = SchoolClass::create(['teacher_id' => $teacher->id, 'name' => 'Approved', 'code' => 'APPROVED1']);
        $pendingClass = SchoolClass::create(['teacher_id' => $teacher->id, 'name' => 'Pending', 'code' => 'PENDING01']);
        ClassMembership::create(['class_id' => $approvedClass->id, 'student_id' => $student->id, 'status' => 'approved']);
        ClassMembership::create(['class_id' => $pendingClass->id, 'student_id' => $student->id, 'status' => 'pending']);
        $published = Lesson::create(['class_id' => $approvedClass->id, 'teacher_id' => $teacher->id, 'title' => 'Published', 'published_at' => now()]);
        Lesson::create(['class_id' => $approvedClass->id, 'teacher_id' => $teacher->id, 'title' => 'Draft']);
        Lesson::create(['class_id' => $pendingClass->id, 'teacher_id' => $teacher->id, 'title' => 'Pending class lesson', 'published_at' => now()]);

        Sanctum::actingAs($student);
        $this->getJson('/api/workspace')
            ->assertOk()
            ->assertJsonCount(2, 'classes')
            ->assertJsonCount(1, 'lessons')
            ->assertJsonPath('lessons.0.id', $published->id);
    }
}
