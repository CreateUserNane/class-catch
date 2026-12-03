<?php

namespace App\Services\TextExtraction;

use DOMDocument;
use DOMXPath;
use RuntimeException;
use ZipArchive;

class DocxTextExtractor implements TextExtractor
{
    public function extract(string $path, string $mimeType): string
    {
        $archive = new ZipArchive;
        if ($archive->open($path) !== true) {
            throw new RuntimeException('The DOCX archive could not be opened.');
        }

        try {
            $xml = $archive->getFromName('word/document.xml');
        } finally {
            $archive->close();
        }

        if (! is_string($xml)) {
            throw new RuntimeException('The DOCX document body could not be found.');
        }

        $document = new DOMDocument;
        $previousErrorMode = libxml_use_internal_errors(true);
        try {
            $loaded = $document->loadXML($xml, LIBXML_NONET | LIBXML_NOBLANKS);
        } finally {
            libxml_clear_errors();
            libxml_use_internal_errors($previousErrorMode);
        }

        if (! $loaded) {
            throw new RuntimeException('The DOCX document body is not valid XML.');
        }

        $xpath = new DOMXPath($document);
        $xpath->registerNamespace('w', 'http://schemas.openxmlformats.org/wordprocessingml/2006/main');
        $paragraphs = [];

        foreach ($xpath->query('//w:p') as $paragraph) {
            $paragraphText = '';
            foreach ($xpath->query('.//w:t | .//w:tab | .//w:br', $paragraph) as $node) {
                $paragraphText .= match ($node->localName) {
                    'tab' => "\t",
                    'br' => "\n",
                    default => $node->textContent,
                };
            }

            if (trim($paragraphText) !== '') {
                $paragraphs[] = $paragraphText;
            }
        }

        return trim(implode("\n", $paragraphs));
    }
}
