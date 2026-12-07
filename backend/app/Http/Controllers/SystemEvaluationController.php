<?php

namespace App\Http\Controllers;

use App\Models\SystemEvaluationResponse;
use Illuminate\Database\QueryException;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\StreamedResponse;

class SystemEvaluationController extends Controller
{
    private const QUESTIONS = [
        'features' => 'The system provides the features I need.',
        'navigation' => 'The system is easy to navigate.',
        'missed_information' => 'I can easily find missed classroom information.',
        'materials' => 'I can locate learning materials without difficulty.',
        'tasks_deadlines' => 'I can easily monitor my assignments and deadlines.',
        'organization' => 'Information is presented in an organized manner.',
        'learnability' => 'I can learn how to use the system quickly.',
        'reliability' => 'The system works as expected.',
        'clarity' => 'The interface is visually clear and consistent.',
        'satisfaction' => 'I am satisfied with my experience using ClassCatch.',
    ];

    public function store(Request $request)
    {
        $user = $request->user();
        abort_unless(in_array($user->role, ['teacher', 'student'], true), 403);
        $validated = $request->validate([
            'consented' => ['required', 'accepted'],
            'responses' => ['required', 'array', 'size:10'],
            'responses.*' => ['required', 'integer', 'between:1,5'],
            'comments' => ['nullable', 'string', 'max:3000'],
        ]);
        $responses = $validated['responses'];
        abort_if(count(array_diff(array_keys(self::QUESTIONS), array_keys($responses))) > 0, 422, 'Answer all ten questions.');
        abort_if($user->evaluationResponse()->exists(), 409, 'You have already submitted an evaluation.');

        try {
            $record = $user->evaluationResponse()->create([
                'participant_reference' => hash('sha256', Str::uuid()->toString()),
                'participant_role' => $user->role,
                'responses' => $responses,
                'comments' => $validated['comments'] ?? null,
                'consented' => true,
                'submitted_at' => now(),
            ]);
        } catch (QueryException $exception) {
            if (! $user->evaluationResponse()->exists()) {
                throw $exception;
            }

            abort(409, 'You have already submitted an evaluation.');
        }

        return response()->json(['message' => 'Thank you. Your evaluation has been submitted.', 'id' => $record->id], 201);
    }

    public function mine(Request $request)
    {
        $user = $request->user();
        abort_unless(in_array($user->role, ['teacher', 'student'], true), 403);
        $record = $user->evaluationResponse()->first();

        return response()->json([
            'submitted' => $record !== null,
            'responses' => $record?->responses,
            'comments' => $record?->comments,
            'submitted_at' => $record?->submitted_at,
        ]);
    }

    public function update(Request $request)
    {
        $user = $request->user();
        abort_unless(in_array($user->role, ['teacher', 'student'], true), 403);
        $record = $user->evaluationResponse()->firstOrFail();
        $validated = $request->validate([
            'consented' => ['required', 'accepted'],
            'responses' => ['required', 'array', 'size:10'],
            'responses.*' => ['required', 'integer', 'between:1,5'],
            'comments' => ['nullable', 'string', 'max:3000'],
        ]);
        abort_if(count(array_diff(array_keys(self::QUESTIONS), array_keys($validated['responses']))) > 0, 422, 'Answer all ten questions.');

        $record->update([
            'responses' => $validated['responses'],
            'comments' => $validated['comments'] ?? null,
            'submitted_at' => now(),
        ]);

        return response()->json(['message' => 'Your evaluation has been updated.']);
    }

    public function results(Request $request)
    {
        $this->authorizeResearcher($request);
        $records = SystemEvaluationResponse::query()->latest('submitted_at')->get();
        $questionAverages = [];
        $distribution = array_fill_keys(['1', '2', '3', '4', '5'], 0);
        foreach (self::QUESTIONS as $key => $label) {
            $values = $records->map(fn ($record) => (int) ($record->responses[$key] ?? 0))->filter(fn ($rating) => $rating >= 1 && $rating <= 5);
            $questionAverages[$key] = ['label' => $label, 'average' => $values->isEmpty() ? null : round($values->avg(), 2)];
        }
        $ratings = $records->flatMap(fn ($record) => collect($record->responses)->values())->map(fn ($value) => (string) $value);
        foreach ($ratings as $rating) {
            if (isset($distribution[$rating])) {
                $distribution[$rating]++;
            }
        }
        $allRatings = $ratings->map(fn ($value) => (int) $value);

        return response()->json([
            'total_participants' => $records->count(),
            'teacher_count' => $records->where('participant_role', 'teacher')->count(),
            'student_count' => $records->where('participant_role', 'student')->count(),
            'question_averages' => $questionAverages,
            'overall_mean' => $allRatings->isEmpty() ? null : round($allRatings->avg(), 2),
            'target' => 4.0,
            'target_achieved' => $allRatings->isNotEmpty() && $allRatings->avg() >= 4.0,
            'distribution' => $distribution,
            'comments' => $records->whereNotNull('comments')->map(fn ($record) => ['role' => $record->participant_role, 'comment' => $record->comments, 'submitted_at' => $record->submitted_at])->values(),
        ]);
    }

    public function export(Request $request): StreamedResponse
    {
        $this->authorizeResearcher($request);
        $records = SystemEvaluationResponse::query()->latest('submitted_at')->get();

        return response()->streamDownload(function () use ($records): void {
            $output = fopen('php://output', 'w');
            fwrite($output, "\xEF\xBB\xBF");
            fputcsv($output, ['participant_reference', 'role', 'submitted_at', ...array_keys(self::QUESTIONS), 'comments']);
            foreach ($records as $record) {
                $responses = array_map(fn (string $key): mixed => $record->responses[$key] ?? '', array_keys(self::QUESTIONS));
                fputcsv($output, [$record->participant_reference, $record->participant_role, $record->submitted_at?->toIso8601String(), ...$responses, $this->escapeCsvFormula($record->comments)]);
            }
            fclose($output);
        }, 'classcatch-evaluation.csv', ['Content-Type' => 'text/csv; charset=UTF-8']);
    }

    private function authorizeResearcher(Request $request): void
    {
        $allowed = array_filter(array_map('trim', explode(',', (string) config('evaluation.researcher_emails'))));
        abort_unless(in_array(strtolower($request->user()->email), array_map('strtolower', $allowed), true), 403, 'Researcher access is not authorized.');
    }

    private function escapeCsvFormula(?string $value): ?string
    {
        if ($value !== null && preg_match('/^[\s\x00-\x1F]*[=+\-@]/', $value) === 1) {
            return "'".$value;
        }

        return $value;
    }
}
