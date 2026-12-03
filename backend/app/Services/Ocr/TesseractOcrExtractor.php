<?php

namespace App\Services\Ocr;

use App\Services\Ocr\Contracts\OcrExtractor;
use RuntimeException;
use Symfony\Component\Process\Exception\ProcessTimedOutException;
use Symfony\Component\Process\ExecutableFinder;
use Symfony\Component\Process\Process;

class TesseractOcrExtractor implements OcrExtractor
{
    private ?string $binary;

    public function __construct()
    {
        $this->binary = $this->resolveBinary();
    }

    public function extract(string $path): string
    {
        if (! $this->binary) {
            return '';
        }

        $outputBase = sys_get_temp_dir().DIRECTORY_SEPARATOR.'classcatch_ocr_'.bin2hex(random_bytes(16));
        $outputPath = $outputBase.'.txt';
        $process = new Process([$this->binary, $path, $outputBase]);
        $process->setTimeout(max(1, (int) config('ocr.timeout', 30)));

        try {
            $process->run();
            if (! $process->isSuccessful()) {
                throw new RuntimeException('OCR could not process this image. Try another image file.');
            }

            $text = is_file($outputPath) ? file_get_contents($outputPath) : '';

            return trim(is_string($text) ? $text : '');
        } catch (ProcessTimedOutException $exception) {
            throw new RuntimeException('OCR processing took too long. Try a smaller image.', previous: $exception);
        } finally {
            if (is_file($outputPath)) {
                @unlink($outputPath);
            }
        }
    }

    public function isAvailable(): bool
    {
        return $this->binary !== null;
    }

    private function resolveBinary(): ?string
    {
        $configured = config('ocr.binary');

        if (is_string($configured) && $configured !== '' && is_file($configured)) {
            return $configured;
        }

        return (new ExecutableFinder)->find('tesseract');
    }
}
