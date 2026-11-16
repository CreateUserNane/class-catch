<?php

namespace App\Console\Commands;

use App\Models\LessonFile;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Storage;

class MigrateLessonFilesToPrivate extends Command
{
    protected $signature = 'lesson-files:move-to-private {--apply : Copy files to private storage and remove public copies}';

    protected $description = 'Move existing lesson files from public storage to private storage.';

    public function handle(): int
    {
        $public = Storage::disk('public');
        $private = Storage::disk('private');
        $files = LessonFile::query()->get(['id', 'path']);
        $moved = 0;
        $skipped = 0;

        foreach ($files as $file) {
            if ($private->exists($file->path)) {
                if ($this->option('apply') && $public->exists($file->path)) {
                    $public->delete($file->path);
                }
                $skipped++;
                continue;
            }

            if (! $public->exists($file->path)) {
                $this->warn("File record {$file->id} has no stored object; skipped.");
                $skipped++;
                continue;
            }

            if (! $this->option('apply')) {
                $this->line("Would move file record {$file->id}.");
                $moved++;
                continue;
            }

            $stream = $public->readStream($file->path);
            if ($stream === false) {
                $this->error("Could not read file record {$file->id}.");
                return self::FAILURE;
            }

            try {
                $written = $private->writeStream($file->path, $stream);
            } finally {
                if (is_resource($stream)) {
                    fclose($stream);
                }
            }

            if ($written === false || ! $private->exists($file->path)) {
                $this->error("Could not safely copy file record {$file->id}; public source kept.");
                return self::FAILURE;
            }

            $sourceHash = hash_file('sha256', $public->path($file->path));
            $privateHash = hash_file('sha256', $private->path($file->path));
            if ($sourceHash === false || $privateHash === false || ! hash_equals($sourceHash, $privateHash)) {
                $private->delete($file->path);
                $this->error("Verification failed for file record {$file->id}; public source kept.");
                return self::FAILURE;
            }

            $public->delete($file->path);
            $moved++;
        }

        $this->info(($this->option('apply') ? 'Moved ' : 'Would move ').$moved.' file(s); skipped '.$skipped.'.');
        if (! $this->option('apply')) {
            $this->comment('Run again with --apply after taking a storage backup to perform the migration.');
        }

        return self::SUCCESS;
    }
}
