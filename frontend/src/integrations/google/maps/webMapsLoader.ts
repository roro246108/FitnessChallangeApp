export type GoogleLatLng = { lat: number; lng: number };

export interface GoogleBounds { extend(point: GoogleLatLng): void }
export interface GoogleMapInstance {
  setCenter(point: GoogleLatLng): void;
  setZoom(zoom: number): void;
  fitBounds(bounds: GoogleBounds): void;
}
export interface GoogleMarkerInstance {
  setMap(map: GoogleMapInstance | null): void;
  setPosition(point: GoogleLatLng): void;
}
export interface GoogleMapsApi {
  maps: {
    Map: new (element: HTMLElement, options: {
      center: GoogleLatLng;
      zoom: number;
      gestureHandling: string;
      mapTypeControl: boolean;
      fullscreenControl: boolean;
    }) => GoogleMapInstance;
    Marker: new (options: { map: GoogleMapInstance; position: GoogleLatLng; title: string; label?: string }) => GoogleMarkerInstance;
    LatLngBounds: new () => GoogleBounds;
  };
}

declare global { interface Window { google?: GoogleMapsApi } }

let mapsLoader: Promise<GoogleMapsApi> | null = null;

export function loadGoogleMaps(apiKey: string): Promise<GoogleMapsApi> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('Google Maps is available only in a browser.'));
  }
  if (window.google?.maps) return Promise.resolve(window.google);
  if (mapsLoader) return mapsLoader;

  mapsLoader = new Promise<GoogleMapsApi>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&v=weekly`;
    script.async = true;
    script.dataset.fitnessGoogleMaps = 'true';
    script.onload = () => {
      if (window.google?.maps) resolve(window.google);
      else {
        mapsLoader = null;
        reject(new Error('Google Maps did not initialize.'));
      }
    };
    script.onerror = () => {
      script.remove();
      mapsLoader = null;
      reject(new Error('Google Maps could not be loaded. Check the Web Maps key restrictions and network connection.'));
    };
    document.head.appendChild(script);
  });
  return mapsLoader;
}
