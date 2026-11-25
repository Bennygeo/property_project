<?php
/**
 * Media & Gallery Helpers
 * Ensures every property has at least 4 valid photo URLs across API responses and bulk imports.
 */

declare(strict_types=1);

namespace Mannidam\Helpers;

class Media
{
    public const DEFAULT_GALLERY_POOL = [
        'https://images.unsplash.com/photo-1500382017468-9049fed747ef?auto=format&fit=crop&w=1200&q=80',
        'https://images.unsplash.com/photo-1500076656116-558758c991c1?auto=format&fit=crop&w=1200&q=80',
        'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=1200&q=80',
        'https://images.unsplash.com/photo-1512917774080-9991f1c4c750?auto=format&fit=crop&w=1200&q=80',
    ];

    public static function isValidUrl(string $url): bool
    {
        $trimmed = trim($url);
        return $trimmed !== '' && (str_starts_with($trimmed, 'http') || str_starts_with($trimmed, '/'));
    }

    /**
     * Parse either a JSON array string or a comma-separated URL string into valid URLs.
     *
     * @return string[]
     */
    public static function parseGallery(?string $rawGallery): array
    {
        $raw = trim((string)($rawGallery ?? ''));
        if ($raw === '') {
            return [];
        }

        $decoded = json_decode($raw, true);
        $candidates = is_array($decoded)
            ? $decoded
            : (preg_split('/\s*,\s*/', $raw) ?: []);

        $urls = [];
        foreach ($candidates as $item) {
            $url = trim((string)$item);
            if (self::isValidUrl($url)) {
                $urls[] = $url;
            }
        }

        return array_values(array_unique($urls));
    }

    /**
     * Guarantee at least $minCount valid photo URLs, starting from $gallery / $coverImage
     * and padding from DEFAULT_GALLERY_POOL.
     *
     * @param string[] $gallery
     * @return string[]
     */
    public static function ensureMinPhotos(array $gallery, string $coverImage = '', int $minCount = 4): array
    {
        $photos = [];
        foreach ($gallery as $item) {
            $url = trim((string)$item);
            if (self::isValidUrl($url) && !in_array($url, $photos, true)) {
                $photos[] = $url;
            }
        }

        $cover = trim($coverImage);
        if (empty($photos) && self::isValidUrl($cover)) {
            $photos[] = $cover;
        }

        foreach (self::DEFAULT_GALLERY_POOL as $poolUrl) {
            if (count($photos) >= $minCount) {
                break;
            }
            if (!in_array($poolUrl, $photos, true)) {
                $photos[] = $poolUrl;
            }
        }

        $poolCount = count(self::DEFAULT_GALLERY_POOL);
        $i = 0;
        while (count($photos) < $minCount && $poolCount > 0) {
            $photos[] = self::DEFAULT_GALLERY_POOL[$i % $poolCount];
            $i++;
        }

        return $photos;
    }

    /**
     * @return string[]
     */
    public static function resolveGallery(?string $rawGallery, string $coverImage = '', int $minCount = 4): array
    {
        return self::ensureMinPhotos(self::parseGallery($rawGallery), $coverImage, $minCount);
    }

    public static function ensureGalleryString(?string $rawGallery, string $coverImage = '', int $minCount = 4): string
    {
        return implode(', ', self::resolveGallery($rawGallery, $coverImage, $minCount));
    }
}
