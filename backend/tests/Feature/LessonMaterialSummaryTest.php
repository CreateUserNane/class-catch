<?php

namespace Tests\Feature;

use App\Jobs\GenerateAiContent;
use App\Models\AiSummary;
use App\Models\Lesson;
use App\Models\LessonFile;
use App\Models\SchoolClass;
use App\Models\User;
use App\Services\Ai\AiManager;
use App\Services\Ai\Contracts\AiProvider;
use App\Services\TextExtraction\PptxTextExtractor;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use PhpOffice\PhpPresentation\IOFactory;
use PhpOffice\PhpPresentation\PhpPresentation;
use Tests\TestCase;

class LessonMaterialSummaryTest extends TestCase
{
    use RefreshDatabase;

    public function test_pdf_pptx_and_docx_materials_can_be_uploaded_and_summarized(): void
    {
        Storage::fake('private');
        $summarizedText = [];
        $provider = $this->mock(AiProvider::class);
        $provider->shouldReceive('summarize')->times(3)->andReturnUsing(function (string $text) use (&$summarizedText): string {
            $summarizedText[] = $text;

            return 'Generated summary';
        });
        $manager = $this->mock(AiManager::class);
        $manager->shouldReceive('provider')->times(3)->andReturn($provider);

        [$teacher, $lesson] = $this->createLesson();
        Sanctum::actingAs($teacher);

        foreach ([
            ['notes.pdf', 'application/pdf', fn () => $this->createPdf('PDF lesson text')],
            ['slides.pptx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation', fn () => $this->createPptx('PowerPoint lesson text')],
            ['notes.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', fn () => $this->createDocx('Word lesson text')],
        ] as [$name, $mimeType, $createFile]) {
            $path = $createFile();
            try {
                $this->postJson('/api/lessons/'.$lesson->id.'/files', [
                    'file' => new UploadedFile($path, $name, $mimeType, null, true),
                ])->assertCreated();
                $this->postJson('/api/lessons/'.$lesson->id.'/summary')
                    ->assertAccepted()
                    ->assertJsonPath('status', 'completed')
                    ->assertJsonPath('result.content', 'Generated summary');
            } finally {
                @unlink($path);
            }
        }

        $this->assertStringContainsString('PDF lesson text', $summarizedText[0]);
        $this->assertStringContainsString('PowerPoint lesson text', $summarizedText[1]);
        $this->assertStringContainsString('Word lesson text', $summarizedText[2]);
        $this->assertSame(1, AiSummary::where('lesson_id', $lesson->id)->where('type', 'summary')->count());
    }

    public function test_legacy_doc_upload_is_rejected_with_supported_format_guidance(): void
    {
        Storage::fake('private');
        [$teacher, $lesson] = $this->createLesson();
        Sanctum::actingAs($teacher);

        $this->postJson('/api/lessons/'.$lesson->id.'/files', [
            'file' => UploadedFile::fake()->create('old-notes.doc', 1, 'application/msword'),
        ])->assertUnprocessable()->assertJsonValidationErrors('file');
    }

    public function test_ai_summary_generation_is_rate_limited(): void
    {
        [$teacher, $lesson] = $this->createLesson();
        Sanctum::actingAs($teacher);

        for ($attempt = 0; $attempt < 3; $attempt++) {
            $this->postJson('/api/lessons/'.$lesson->id.'/summary')->assertAccepted();
        }

        $this->postJson('/api/lessons/'.$lesson->id.'/summary')->assertTooManyRequests();
    }

    public function test_concurrent_ai_summary_generation_for_the_same_lesson_is_rejected(): void
    {
        [$teacher, $lesson] = $this->createLesson();
        Sanctum::actingAs($teacher);
        $lock = Cache::lock('ai-generation:lesson-summary:'.$lesson->id, 120);
        $lock->get();

        $this->postJson('/api/lessons/'.$lesson->id.'/summary')
            ->assertStatus(409)
            ->assertJsonPath('message', 'A summary is already being generated for this lesson.');

        $lock->release();
    }

    public function test_ai_generation_is_queued_and_its_status_is_available_to_its_requester(): void
    {
        Queue::fake();
        [$teacher, $lesson] = $this->createLesson();
        Sanctum::actingAs($teacher);

        $response = $this->postJson('/api/lessons/'.$lesson->id.'/summary')
            ->assertAccepted()
            ->assertJsonPath('status', 'pending');

        Queue::assertPushed(GenerateAiContent::class);
        $this->getJson('/api/ai-generations/'.$response->json('id'))
            ->assertOk()
            ->assertJsonPath('status', 'pending');
    }

    public function test_ai_generation_status_is_private_to_its_requester(): void
    {
        Queue::fake();
        [$teacher, $lesson] = $this->createLesson();
        Sanctum::actingAs($teacher);
        $generationId = $this->postJson('/api/lessons/'.$lesson->id.'/summary')
            ->assertAccepted()
            ->json('id');

        Sanctum::actingAs(User::factory()->teacher()->create());
        $this->getJson('/api/ai-generations/'.$generationId)->assertNotFound();

        Sanctum::actingAs(User::factory()->student()->create());
        $this->getJson('/api/ai-generations/'.$generationId)->assertNotFound();
    }

    public function test_lesson_upload_limits_cap_file_count_and_combined_storage(): void
    {
        Storage::fake('private');
        [$teacher, $lesson] = $this->createLesson();
        Sanctum::actingAs($teacher);

        for ($index = 0; $index < 20; $index++) {
            $this->createMaterialRecord($lesson, $teacher, 'lesson-materials/file-'.$index.'.pdf', 1);
        }

        $pdfPath = $this->createPdf('Additional material');
        try {
            $this->postJson('/api/lessons/'.$lesson->id.'/files', [
                'file' => new UploadedFile($pdfPath, 'additional.pdf', 'application/pdf', null, true),
            ])->assertStatus(422)->assertJsonPath('message', 'This lesson has reached its 20-file limit.');
        } finally {
            @unlink($pdfPath);
        }

        LessonFile::where('lesson_id', $lesson->id)->delete();
        $this->createMaterialRecord($lesson, $teacher, 'lesson-materials/large.pdf', 52428800);
        $pdfPath = $this->createPdf('Additional material');
        try {
            $this->postJson('/api/lessons/'.$lesson->id.'/files', [
                'file' => new UploadedFile($pdfPath, 'additional.pdf', 'application/pdf', null, true),
            ])->assertStatus(422)->assertJsonPath('message', 'This lesson has reached its 50 MB total file limit.');
        } finally {
            @unlink($pdfPath);
        }
    }

    public function test_summary_input_is_capped_before_calling_the_ai_provider(): void
    {
        config(['ai.summary_max_characters' => 1000]);
        Storage::fake('private');
        $summarizedText = '';
        $provider = $this->mock(AiProvider::class);
        $provider->shouldReceive('summarize')->once()->andReturnUsing(function (string $text) use (&$summarizedText): string {
            $summarizedText = $text;

            return 'Generated summary';
        });
        $manager = $this->mock(AiManager::class);
        $manager->shouldReceive('provider')->once()->andReturn($provider);
        [$teacher, $lesson] = $this->createLesson();
        Sanctum::actingAs($teacher);

        $path = $this->createDocx(str_repeat('Course material ', 200));
        try {
            $this->postJson('/api/lessons/'.$lesson->id.'/files', [
                'file' => new UploadedFile($path, 'notes.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', null, true),
            ])->assertCreated();
            $this->postJson('/api/lessons/'.$lesson->id.'/summary')
                ->assertAccepted()
                ->assertJsonPath('status', 'completed');
        } finally {
            @unlink($path);
        }

        $this->assertLessThanOrEqual(1000, mb_strlen($summarizedText));
    }

    public function test_legacy_ppt_is_read_by_the_powerpoint97_reader(): void
    {
        if (! function_exists('imagecreatefromstring')) {
            $this->markTestSkipped('The legacy PowerPoint fixture contains images and requires the GD extension.');
        }

        $path = base_path('vendor/phpoffice/phppresentation/tests/resources/files/Sample_00_01.ppt');
        if (! is_file($path)) {
            $this->markTestSkipped('The installed presentation package does not include its legacy PowerPoint test fixture.');
        }

        $text = (new PptxTextExtractor)->extract($path, 'application/vnd.ms-powerpoint');
        $this->assertStringContainsString('PHPPowerPoint', $text);
    }

    public function test_existing_legacy_doc_gets_an_actionable_summary_error(): void
    {
        Storage::fake('private');
        [$teacher, $lesson] = $this->createLesson();
        $path = 'lesson-materials/old-notes.doc';
        Storage::disk('private')->put($path, 'legacy Word content');
        LessonFile::create([
            'lesson_id' => $lesson->id,
            'uploaded_by' => $teacher->id,
            'type' => 'material',
            'original_name' => 'old-notes.doc',
            'path' => $path,
            'mime_type' => 'application/msword',
            'size' => 19,
            'status' => 'approved',
        ]);
        Sanctum::actingAs($teacher);

        $this->postJson('/api/lessons/'.$lesson->id.'/summary')
            ->assertAccepted()
            ->assertJsonPath('status', 'failed')
            ->assertJsonPath('message', 'Could not extract text from "old-notes.doc". Make sure it is a valid PDF, PowerPoint (.ppt or .pptx), or Word (.docx) file.');
    }

    /** @return array{User, Lesson} */
    private function createLesson(): array
    {
        $teacher = User::factory()->teacher()->create();
        $schoolClass = SchoolClass::create([
            'teacher_id' => $teacher->id,
            'name' => 'Material extraction',
            'subject' => 'English',
            'code' => strtoupper(fake()->unique()->bothify('MAT###??')),
        ]);
        $lesson = Lesson::create([
            'class_id' => $schoolClass->id,
            'teacher_id' => $teacher->id,
            'title' => 'Supported materials',
            'description' => null,
            'session_date' => '2026-12-01',
            'instructions' => 'Review the uploaded material.',
            'published_at' => now(),
        ]);

        return [$teacher, $lesson];
    }

    private function createMaterialRecord(Lesson $lesson, User $teacher, string $path, int $size): LessonFile
    {
        return LessonFile::create([
            'lesson_id' => $lesson->id,
            'uploaded_by' => $teacher->id,
            'type' => 'material',
            'original_name' => basename($path),
            'path' => $path,
            'mime_type' => 'application/pdf',
            'size' => $size,
            'status' => 'approved',
        ]);
    }

    private function createDocx(string $text): string
    {
        $path = tempnam(sys_get_temp_dir(), 'classcatch-docx-');
        $archive = new \ZipArchive;
        $archive->open($path, \ZipArchive::CREATE | \ZipArchive::OVERWRITE);
        $archive->addFromString('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
        $archive->addFromString('word/document.xml', '<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>'.htmlspecialchars($text, ENT_XML1).'</w:t></w:r></w:p><w:sectPr/></w:body></w:document>');
        $archive->close();

        return $path;
    }

    private function createPptx(string $text): string
    {
        $path = tempnam(sys_get_temp_dir(), 'classcatch-pptx-');
        $presentation = new PhpPresentation;
        $presentation->getActiveSlide()->createRichTextShape()->createTextRun($text);
        IOFactory::createWriter($presentation, 'PowerPoint2007')->save($path);

        return $path;
    }

    private function createPdf(string $text): string
    {
        $stream = 'BT /F1 12 Tf 72 720 Td ('.$text.') Tj ET';
        $objects = [
            '<< /Type /Catalog /Pages 2 0 R >>',
            '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
            '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
            '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
            '<< /Length '.strlen($stream)." >>\nstream\n{$stream}\nendstream",
        ];
        $pdf = "%PDF-1.4\n";
        $offsets = [];
        foreach ($objects as $index => $object) {
            $offsets[] = strlen($pdf);
            $pdf .= ($index + 1)." 0 obj\n{$object}\nendobj\n";
        }
        $xrefOffset = strlen($pdf);
        $pdf .= "xref\n0 6\n0000000000 65535 f \n";
        foreach ($offsets as $offset) {
            $pdf .= sprintf("%010d 00000 n \n", $offset);
        }
        $pdf .= "trailer\n<< /Root 1 0 R /Size 6 >>\nstartxref\n{$xrefOffset}\n%%EOF";

        $path = tempnam(sys_get_temp_dir(), 'classcatch-pdf-');
        file_put_contents($path, $pdf);

        return $path;
    }
}
