<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        DB::table('lesson_files')
            ->where('type', 'photo')
            ->where('status', 'pending')
            ->update(['status' => 'approved']);
    }

    public function down(): void
    {
        // Publishing existing photos is a one-way data update.
    }
};
