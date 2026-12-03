<?php

namespace App\Http\Controllers;

use App\Models\AiGeneration;
use Illuminate\Http\Request;

class AiGenerationController extends Controller
{
    public function show(Request $request, AiGeneration $aiGeneration)
    {
        abort_unless($aiGeneration->requester_id === $request->user()->id, 404);

        return response()->json($this->present($aiGeneration));
    }

    private function present(AiGeneration $generation): array
    {
        return [
            'id' => $generation->id,
            'status' => $generation->status,
            'message' => $generation->message,
            'result' => $generation->result,
        ];
    }
}
