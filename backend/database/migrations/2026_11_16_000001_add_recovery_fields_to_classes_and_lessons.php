<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('classes', function (Blueprint $table) {
            $table->string('subject')->nullable()->after('name')->index();
        });

        Schema::table('lessons', function (Blueprint $table) {
            $table->date('session_date')->nullable()->after('title')->index();
            $table->text('instructions')->nullable()->after('description');
            $table->timestamp('published_at')->nullable()->after('instructions')->index();
            $table->index(['class_id', 'session_date']);
        });
        DB::table('lessons')->whereNull('published_at')->update(['published_at' => DB::raw('created_at')]);

        Schema::create('assignments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('class_id')->constrained('classes')->cascadeOnDelete();
            $table->foreignId('lesson_id')->nullable()->constrained('lessons')->nullOnDelete();
            $table->foreignId('teacher_id')->constrained('users')->cascadeOnDelete();
            $table->string('title');
            $table->text('instructions');
            $table->timestamp('due_at')->nullable()->index();
            $table->timestamps();
            $table->index(['class_id', 'due_at']);
        });

        Schema::create('assignment_progress', function (Blueprint $table) {
            $table->id();
            $table->foreignId('assignment_id')->constrained()->cascadeOnDelete();
            $table->foreignId('student_id')->constrained('users')->cascadeOnDelete();
            $table->string('status')->default('not_started');
            $table->timestamps();
            $table->unique(['assignment_id', 'student_id']);
            $table->index(['student_id', 'status']);
        });

        Schema::create('missed_class_dates', function (Blueprint $table) {
            $table->id();
            $table->foreignId('class_id')->constrained('classes')->cascadeOnDelete();
            $table->foreignId('student_id')->constrained('users')->cascadeOnDelete();
            $table->date('missed_date');
            $table->timestamps();
            $table->unique(['class_id', 'student_id', 'missed_date']);
            $table->index(['student_id', 'missed_date']);
        });

        Schema::create('system_evaluation_responses', function (Blueprint $table) {
            $table->id();
            $table->string('participant_reference', 64)->unique();
            $table->foreignId('participant_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('participant_role');
            $table->json('responses');
            $table->text('comments')->nullable();
            $table->boolean('consented');
            $table->timestamp('submitted_at')->index();
            $table->timestamps();
            $table->unique('participant_id');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('system_evaluation_responses');
        Schema::dropIfExists('missed_class_dates');
        Schema::dropIfExists('assignment_progress');
        Schema::dropIfExists('assignments');
        Schema::table('lessons', function (Blueprint $table) {
            $table->dropIndex(['class_id', 'session_date']);
            $table->dropIndex(['session_date']);
            $table->dropIndex(['published_at']);
            $table->dropColumn(['session_date', 'instructions', 'published_at']);
        });
        Schema::table('classes', function (Blueprint $table) {
            $table->dropIndex(['subject']);
            $table->dropColumn('subject');
        });
    }
};
