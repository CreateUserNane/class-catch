<?php

return [
    'binary' => env('TESSERACT_BINARY'),
    'timeout' => (int) env('TESSERACT_TIMEOUT', 30),
];
