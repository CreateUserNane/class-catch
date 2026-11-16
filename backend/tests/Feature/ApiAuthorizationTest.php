<?php

namespace Tests\Feature;

use App\Models\ClassMembership;
use App\Models\Lesson;
use App\Models\LessonFile;
use App\Models\SchoolClass;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ApiAuthorizationTest extends TestCase
{
    use RefreshDatabase;

    private User $teacher;

    private User $otherTeacher;

    private User $student;

    private User $otherStudent;

    private SchoolClass $schoolClass;

    private Lesson $lesson;

    protected function setUp(): void
    {
        parent::setUp();

        $this->teacher = User::factory()->teacher()->create();
        $this->otherTeacher = User::factory()->teacher()->create();
        $this->student = User::factory()->student()->create();
        $this->otherStudent = User::factory()->student()->create();

        $this->schoolClass = SchoolClass::create([
            'teacher_id' => $this->teacher->id,
            'name' => 'Audit Science',
            'description' => null,
            'code' => 'AUDIT101',
        ]);

        $this->lesson = Lesson::create([
            'class_id' => $this->schoolClass->id,
            'teacher_id' => $this->teacher->id,
            'title' => 'Matter and energy',
            'description' => null,
            'published_at' => now(),
        ]);
    }

    public function test_protected_api_rejects_guests_and_registration_requires_valid_fields(): void
    {
        $this->get('/api/classes')
            ->assertUnauthorized()
            ->assertHeader('content-type', 'application/json');

        $this->postJson('/api/register', [])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['name', 'email', 'password', 'role']);
    }

    public function test_teacher_owns_class_and_lesson_write_operations(): void
    {
        Sanctum::actingAs($this->teacher);

        $classResponse = $this->postJson('/api/classes', [
            'name' => 'Created class',
            'description' => 'A class made in the audit test.',
        ])->assertCreated();

        $createdClassId = $classResponse->json('id');
        $this->assertDatabaseHas('classes', ['id' => $createdClassId, 'teacher_id' => $this->teacher->id]);

        Sanctum::actingAs($this->student);

        $this->postJson('/api/classes', ['name' => 'Student class'])->assertForbidden();
        $this->postJson('/api/classes/'.$this->schoolClass->id.'/lessons', ['title' => 'Student lesson'])
            ->assertForbidden();
        $this->putJson('/api/lessons/'.$this->lesson->id, ['title' => 'Changed by student'])
            ->assertForbidden();
        $this->deleteJson('/api/lessons/'.$this->lesson->id)->assertForbidden();

        Sanctum::actingAs($this->otherTeacher);

        $this->putJson('/api/lessons/'.$this->lesson->id, ['title' => 'Changed by another teacher'])
            ->assertForbidden();
        $this->deleteJson('/api/lessons/'.$this->lesson->id)->assertForbidden();

        Sanctum::actingAs($this->teacher);

        $lessonResponse = $this->postJson('/api/classes/'.$this->schoolClass->id.'/lessons', [
            'title' => 'New lesson',
            'description' => 'Lesson description.',
            'session_date' => '2026-11-12',
            'instructions' => 'Review the attached lesson notes.',
        ])->assertCreated();

        $createdLessonId = $lessonResponse->json('id');

        $this->putJson('/api/lessons/'.$createdLessonId, ['title' => 'Updated lesson'])
            ->assertOk()
            ->assertJsonPath('title', 'Updated lesson');

        $this->deleteJson('/api/lessons/'.$createdLessonId)->assertOk();
        $this->assertDatabaseMissing('lessons', ['id' => $createdLessonId]);
    }

    public function test_student_join_request_stays_private_until_the_class_teacher_approves_it(): void
    {
        Sanctum::actingAs($this->student);

        $this->getJson('/api/classes/'.$this->schoolClass->id)->assertForbidden();

        $this->postJson('/api/classes/join', ['code' => strtolower($this->schoolClass->code)])
            ->assertCreated()
            ->assertJsonPath('status', 'pending');

        $membership = ClassMembership::query()->where('student_id', $this->student->id)->firstOrFail();

        $this->postJson('/api/classes/join', ['code' => $this->schoolClass->code])
            ->assertOk()
            ->assertJsonPath('status', 'pending');

        $this->assertDatabaseCount('class_memberships', 1);
        $this->getJson('/api/classes/'.$this->schoolClass->id.'/lessons')->assertForbidden();

        Sanctum::actingAs($this->otherTeacher);

        $this->postJson('/api/classes/'.$this->schoolClass->id.'/join-requests/'.$membership->id.'/approve')
            ->assertForbidden();

        Sanctum::actingAs($this->teacher);

        $this->postJson('/api/classes/'.$this->schoolClass->id.'/join-requests/'.$membership->id.'/approve')
            ->assertOk()
            ->assertJsonPath('status', 'approved');

        Sanctum::actingAs($this->student);

        $this->getJson('/api/classes/'.$this->schoolClass->id)->assertOk();
        $this->getJson('/api/classes/'.$this->schoolClass->id.'/lessons')->assertOk();

        Sanctum::actingAs($this->otherStudent);

        $this->getJson('/api/classes/'.$this->schoolClass->id)->assertForbidden();
        $this->getJson('/api/lessons/'.$this->lesson->id)->assertForbidden();
    }

    public function test_representative_photos_remain_hidden_from_other_students_until_approved(): void
    {
        Storage::fake('public');

        $this->schoolClass->update(['representative_id' => $this->student->id]);

        $this->student->classMemberships()->create([
            'class_id' => $this->schoolClass->id,
            'status' => 'approved',
        ]);
        $this->otherStudent->classMemberships()->create([
            'class_id' => $this->schoolClass->id,
            'status' => 'approved',
        ]);

        Sanctum::actingAs($this->student);

        $photoResponse = $this->postJson('/api/lessons/'.$this->lesson->id.'/photos', [
            'file' => UploadedFile::fake()->createWithContent(
                'board.png',
                base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jX5sAAAAASUVORK5CYII=') ?: '',
            ),
        ])->assertCreated()
            ->assertJsonPath('type', 'photo')
            ->assertJsonPath('status', 'pending');

        $photoId = $photoResponse->json('id');
        $photo = LessonFile::findOrFail($photoId);

        Storage::disk('public')->assertExists($photo->path);

        Sanctum::actingAs($this->otherStudent);

        $this->getJson('/api/lessons/'.$this->lesson->id.'/files')->assertOk()->assertExactJson([]);
        $this->getJson('/api/lesson-files/'.$photoId.'/explanation')->assertForbidden();

        Sanctum::actingAs($this->teacher);

        $this->patchJson('/api/lesson-files/'.$photoId.'/moderation', ['status' => 'approved'])
            ->assertOk()
            ->assertJsonPath('status', 'approved');

        Sanctum::actingAs($this->otherStudent);

        $this->getJson('/api/lessons/'.$this->lesson->id.'/files')
            ->assertOk()
            ->assertJsonCount(1)
            ->assertJsonPath('0.id', $photoId);

        Sanctum::actingAs($this->student);

        $this->deleteJson('/api/lesson-files/'.$photoId)->assertForbidden();
        $this->postJson('/api/lessons/'.$this->lesson->id.'/files', [
            'file' => UploadedFile::fake()->create('notes.pdf', 10, 'application/pdf'),
        ])->assertForbidden();

        Sanctum::actingAs($this->teacher);

        $this->deleteJson('/api/lesson-files/'.$photoId)->assertOk();
        $this->assertDatabaseMissing('lesson_files', ['id' => $photoId]);
        Storage::disk('public')->assertMissing($photo->path);
    }

    public function test_login_issues_a_token_and_logout_revokes_that_token(): void
    {
        $this->postJson('/api/login', [
            'email' => $this->teacher->email,
            'password' => 'incorrect-password',
        ])->assertUnprocessable()
            ->assertJsonValidationErrors('email');

        $loginResponse = $this->postJson('/api/login', [
            'email' => $this->teacher->email,
            'password' => 'password',
        ])->assertOk()
            ->assertJsonStructure(['user' => ['id', 'role'], 'token']);

        $token = $loginResponse->json('token');

        $this->withToken($token)->getJson('/api/user')
            ->assertOk()
            ->assertJsonPath('id', $this->teacher->id);

        $this->withToken($token)->postJson('/api/logout')->assertOk();

        $this->assertDatabaseMissing('personal_access_tokens', [
            'token' => hash('sha256', explode('|', $token, 2)[1]),
        ]);
        Auth::forgetGuards();

        $this->withToken($token)->getJson('/api/user')->assertUnauthorized();
    }

    public function test_login_is_rate_limited_to_five_attempts_per_minute(): void
    {
        for ($attempt = 0; $attempt < 5; $attempt++) {
            $this->postJson('/api/login', [
                'email' => 'missing@example.test',
                'password' => 'incorrect-password',
            ])->assertUnprocessable();
        }

        $this->postJson('/api/login', [
            'email' => 'missing@example.test',
            'password' => 'incorrect-password',
        ])->assertStatus(429);
    }
}
