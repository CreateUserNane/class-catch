<?php

namespace Tests\Feature;

use App\Services\Ai\GeminiProvider;
use App\Services\Ai\OpenAiProvider;
use Illuminate\Support\Facades\Config;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class AiProviderErrorSanitizationTest extends TestCase
{
    public function test_openai_error_body_is_not_exposed_to_callers(): void
    {
        $this->assertProviderErrorIsSanitized(new OpenAiProvider);
    }

    public function test_gemini_error_body_is_not_exposed_to_callers(): void
    {
        $this->assertProviderErrorIsSanitized(new GeminiProvider);
    }

    private function assertProviderErrorIsSanitized(OpenAiProvider|GeminiProvider $provider): void
    {
        Config::set('ai.api_key', 'test-key');
        Config::set('ai.base_url', 'https://ai.test');
        Config::set('ai.model', 'test-model');
        Http::fake(['*' => Http::response(['error' => 'PRIVATE_UPSTREAM_DETAILS'], 500)]);

        try {
            $provider->summarize('test lesson');
            $this->fail('Expected the provider request to fail.');
        } catch (\RuntimeException $exception) {
            $this->assertStringNotContainsString('PRIVATE_UPSTREAM_DETAILS', $exception->getMessage());
            $this->assertSame('The AI provider could not complete the request. Try again later.', $exception->getMessage());
        }
    }
}
