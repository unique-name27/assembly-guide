/**
 * The tone curve the page draws with, as GLSL: `vec3 toneCurve( vec3 color )`. Colours are left
 * exactly as they are up to a knee, and only the brightest highlights are eased towards white.
 * (three.js's "neutral" curve also darkens every dark colour a little, which crushes a dark look.)
 * It is the curve of three.js's custom tone mapping as the stage sets it (stage.ts: keep the two
 * alike), for a picture drawn into a buffer of its own, which three.js does not tone map (see
 * pictures.ts).
 */
export const TONE_CURVE_GLSL = `vec3 toneCurve( vec3 color ) {
	float peak = max( color.r, max( color.g, color.b ) );
	const float knee = 0.8;
	if ( peak <= knee ) return color;
	float d = 1.0 - knee;
	float newPeak = 1.0 - d * d / ( peak + d - knee );
	color *= newPeak / peak;
	float g = 1.0 - 1.0 / ( 0.15 * ( peak - newPeak ) + 1.0 );
	return mix( color, vec3( newPeak ), g );
}`;
