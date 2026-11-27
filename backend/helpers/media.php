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
        'assets/property-images/1hcqie3_1787650781_825939957_optOrig.jpg',
        'assets/property-images/720253549O-1772376432665.jpg',
        'assets/property-images/720253553O-1772376432719.jpg',
        'assets/property-images/720253561O-1772428294265.jpg',
        'assets/property-images/827321291O-1787826276727.jpg',
        'assets/property-images/827321293O-1787826288853.jpg',
        'assets/property-images/827321295O-1787826288162.jpg',
        'assets/property-images/827321303O-1787826300267.jpg',
        'assets/property-images/827321305O-1787826315281.jpg',
        'assets/property-images/839796447O-1789470919145.jpg',
        'assets/property-images/839796495O-1789470919174.jpg',
        'assets/property-images/839796579O-1789470919044.jpg',
        'assets/property-images/839796639O-1789470919182.jpg',
        'assets/property-images/839796711O-1789470918952.jpg',
        'assets/property-images/874395543O-1793616763614.jpg',
        'assets/property-images/874395545O-1793616736678.jpg',
        'assets/property-images/ei1pnrf_1732708496_533882301_optOrig.jpg',
        'assets/property-images/ggcdcef_1732708499_533882369_optOrig.jpg',
        'assets/property-images/mvgwws9_1787650789_825940059_optOrig.jpg',
        'assets/property-images/olvkqee_1732708499_533882381_optOrig.jpg',
        'assets/property-images/rgpqkam_1732708496_533882297_optOrig.jpg',
        'assets/property-images/ttud6hk_1787650791_825940073_optOrig.jpg',
        'assets/property-images/xkqucqe_1785234893_804262421_optOrig.jpg',
        'assets/property-images/xvy2jvn_1732708497_533882307_optOrig.jpg',
        'assets/property-images/ymbfupo_1787650787_825940045_optOrig.jpg',
    ];

    public static function isValidUrl(string $url): bool
    {
        $trimmed = trim($url);
        return $trimmed !== '' && (str_starts_with($trimmed, 'http') || str_starts_with($trimmed, '/') || str_starts_with($trimmed, 'assets/'));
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
