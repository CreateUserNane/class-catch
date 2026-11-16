<?php

namespace Tests\Feature;

use App\Models\Assignment;
use App\Models\ClassMembership;
use App\Models\SchoolClass;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class RecoveryWorkflowTest extends TestCase
{
    use RefreshDatabase;

    public function test_teacher_can_publish_a_dated_recap_and_manage_assignments_while_students_only_update_their_progress(): void
    {
        $teacher = User::factory()->teacher()->create();
        $student = User::factory()->student()->create();
        $schoolClass = SchoolClass::create(['teacher_id' => $teacher->id, 'name' => 'Biology 101', 'subject' => 'Biology', 'code' => 'BIO101']);
        ClassMembership::create(['class_id' => $schoolClass->id, 'student_id' => $student->id, 'status' => 'approved']);

        Sanctum::actingAs($teacher);
        $this->putJson('/api/classes/'.$schoolClass->id, ['subject' => 'Biology'])
            ->assertOk()->assertJsonPath('subject', 'Biology');
        $this->postJson('/api/classes/'.$schoolClass->id.'/lessons', ['title' => 'Incomplete recap'])
            ->assertUnprocessable()->assertJsonValidationErrors(['session_date', 'instructions']);
        $recap = $this->postJson('/api/classes/'.$schoolClass->id.'/lessons', [
            'title' => 'Cell structure', 'session_date' => '2026-11-10', 'instructions' => 'Review the cell diagram.', 'published' => true,
        ])->assertCreated()->assertJsonPath('session_date', '2026-11-10')->json();
        $assignment = $this->postJson('/api/classes/'.$schoolClass->id.'/assignments', [
            'title' => 'Label a cell', 'instructions' => 'Label the provided diagram.', 'due_at' => '2026-11-20T23:59:00+08:00', 'lesson_id' => $recap['id'],
        ])->assertCreated()->json();
        $draft = $this->postJson('/api/classes/'.$schoolClass->id.'/lessons', [
            'title' => 'Private draft', 'session_date' => '2026-11-11', 'instructions' => 'Not published yet.', 'published' => false,
        ])->assertCreated()->json();

        Sanctum::actingAs($student);
        $this->putJson('/api/classes/'.$schoolClass->id, ['subject' => 'Unauthorized edit'])->assertForbidden();
        $this->postJson('/api/missed-dates', ['class_id' => $schoolClass->id, 'missed_date' => '2026-11-10'])
            ->assertCreated()->assertJsonPath('recap.id', $recap['id']);
        $this->getJson('/api/recaps?subject=Biology&from=2026-11-10&to=2026-11-10')
            ->assertOk()->assertJsonPath('data.0.id', $recap['id']);
        $this->getJson('/api/assignments?subject=Biology')
            ->assertOk()->assertJsonPath('data.0.status', 'not_started');
        $this->getJson('/api/lessons/'.$draft['id'])->assertNotFound();
        $this->getJson('/api/lessons/'.$draft['id'].'/files')->assertNotFound();
        $this->putJson('/api/assignments/'.$assignment['id'], ['title' => 'Changed by student'])->assertForbidden();
        $this->putJson('/api/assignments/'.$assignment['id'].'/progress', ['status' => 'in_progress'])
            ->assertOk()->assertJsonPath('status', 'in_progress');

        Sanctum::actingAs(User::factory()->student()->create());
        $this->getJson('/api/recaps')->assertOk()->assertJsonCount(0, 'data');
        $this->putJson('/api/assignments/'.$assignment['id'].'/progress', ['status' => 'completed'])->assertForbidden();
    }

    public function test_evaluation_requires_consent_and_all_ten_answers_and_researcher_results_are_protected(): void
    {
        $student = User::factory()->student()->create();
        $questions = ['features', 'navigation', 'missed_information', 'materials', 'tasks_deadlines', 'organization', 'learnability', 'reliability', 'clarity', 'satisfaction'];
        $responses = array_fill_keys($questions, 4);

        Sanctum::actingAs($student);
        $this->postJson('/api/system-evaluation', ['consented' => true, 'responses' => $responses])
            ->assertCreated();
        $this->postJson('/api/system-evaluation', ['consented' => true, 'responses' => $responses])
            ->assertStatus(409);
        $this->getJson('/api/system-evaluation/results')->assertForbidden();

        config(['evaluation.researcher_emails' => 'researcher@example.test']);
        $researcher = User::factory()->teacher()->create(['email' => 'researcher@example.test']);
        Sanctum::actingAs($researcher);
        $this->getJson('/api/user')->assertOk()->assertJsonPath('can_view_evaluation_results', true);
        $this->getJson('/api/system-evaluation/results')
            ->assertOk()->assertJsonPath('overall_mean', 4)->assertJsonPath('target_achieved', true);
        $this->get('/api/system-evaluation/export')->assertOk()->assertHeader('content-type', 'text/csv; charset=UTF-8');
    }

    public function test_deadline_groups_are_calculated_from_due_date_and_completed_work_is_not_overdue(): void
    {
        Carbon::setTestNow(Carbon::parse('2026-11-16 09:00:00', 'Asia/Manila'));
        $teacher = User::factory()->teacher()->create();
        $student = User::factory()->student()->create();
        $schoolClass = SchoolClass::create(['teacher_id' => $teacher->id, 'name' => 'History', 'subject' => 'History', 'code' => 'HIST101']);
        ClassMembership::create(['class_id' => $schoolClass->id, 'student_id' => $student->id, 'status' => 'approved']);
        $makeAssignment = fn (string $title, ?string $dueAt) => Assignment::create([
            'class_id' => $schoolClass->id,
            'teacher_id' => $teacher->id,
            'title' => $title,
            'instructions' => 'Complete this task.',
            'due_at' => $dueAt ? Carbon::parse($dueAt, 'Asia/Manila')->utc() : null,
        ]);
        $overdue = $makeAssignment('Overdue task', '2026-11-15 23:59:00');
        $dueSoon = $makeAssignment('Soon task', '2026-11-18 23:59:00');
        $upcoming = $makeAssignment('Upcoming task', '2026-11-22 23:59:00');
        $noDeadline = $makeAssignment('Flexible task', null);

        Sanctum::actingAs($student);
        $statuses = collect($this->getJson('/api/assignments')->assertOk()->json('data'))->keyBy('title');
        $this->assertSame('overdue', $statuses['Overdue task']['deadline_status']);
        $this->assertSame('due_soon', $statuses['Soon task']['deadline_status']);
        $this->assertSame('upcoming', $statuses['Upcoming task']['deadline_status']);
        $this->assertSame('no_due_date', $statuses['Flexible task']['deadline_status']);
        $this->getJson('/api/assignments?subject=History&status=due_soon&due_from=2026-11-18&due_to=2026-11-19')
            ->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $dueSoon->id);
        $this->putJson('/api/assignments/'.$overdue->id.'/progress', ['status' => 'completed'])
            ->assertOk()->assertJsonPath('deadline_status', 'completed');
        Carbon::setTestNow();
    }
}
