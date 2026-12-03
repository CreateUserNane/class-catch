<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('ai_generations', function (Blueprint $table) {
            $table->id();
            $table->foreignId('requester_id')->constrained('users')->cascadeOnDelete();
            $table->foreignId('lesson_id')->nullable()->constrained('lessons')->cascadeOnDelete();
            $table->foreignId('lesson_file_id')->nullable()->constrained('lesson_files')->cascadeOnDelete();
            $table->foreignId('ai_summary_id')->nullable()->constrained('ai_summaries')->nullOnDelete();
            $table->string('type');
            $table->string('status')->default('pending')->index();
            $table->text('message')->nullable();
            $table->timestamps();
            $table->index(['lesson_id', 'type', 'status']);
            $table->index(['lesson_file_id', 'type', 'status']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('ai_generations');
    }
};
