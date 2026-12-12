/**
 * Google Maps configuration for the Site Explorer.
 *
 * Resolution order at runtime:
 *   1. `?gmapsKey=...&mapId=...` URL params (saved to localStorage for next visits)
 *   2. Key saved from the in-app "Map settings" dialog (localStorage)
 *   3. The defaults below
 *
 * Without a key the viewer runs in "Satellite preview" mode (Three.js + Esri World Imagery),
 * so everything still works for demos. With a key it overlays the 3D layout on Google Maps
 * (vector map, tilt/rotate) via WebGLOverlayView.
 *
 * Key requirements: Google Cloud project with billing, "Maps JavaScript API" enabled,
 * HTTP-referrer restriction set to your domains. For tilt/rotation use a *vector* Map ID
 * (Cloud Console → Map Management) or the built-in `DEMO_MAP_ID` for testing.
 */
export const SITE_EXPLORER_CONFIG = {
  googleMapsApiKey: '',
  googleMapId: 'DEMO_MAP_ID'
};

export const GMAPS_KEY_STORAGE = 'sx.gmaps.key';
export const GMAPS_MAPID_STORAGE = 'sx.gmaps.mapId';
