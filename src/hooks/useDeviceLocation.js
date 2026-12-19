import { useCallback, useEffect, useRef, useState } from 'react';

export function useDeviceLocation() {
  const isSupported = typeof navigator !== 'undefined' && Boolean(navigator.geolocation);
  const timeZone = typeof Intl !== 'undefined'
    ? Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
    : 'UTC';

  const [coords, setCoords] = useState(null);
  const [locationStatus, setLocationStatus] = useState(isSupported ? 'DETECTING' : 'UNSUPPORTED');
  const inFlightRef = useRef(false);

  const requestLocation = useCallback(() => {
    if (!isSupported) {
      setLocationStatus('UNSUPPORTED');
      return;
    }
    if (inFlightRef.current) {
      return;
    }
    inFlightRef.current = true;
    setLocationStatus('DETECTING');

    navigator.geolocation.getCurrentPosition(
      (position) => {
        inFlightRef.current = false;
        setCoords({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        });
        setLocationStatus('READY');
      },
      (err) => {
        inFlightRef.current = false;
        if (err?.code === 1) {
          setLocationStatus('DENIED');
        } else if (err?.code === 3) {
          setLocationStatus('TIMEOUT');
        } else {
          setLocationStatus('UNAVAILABLE');
        }
      },
      {
        enableHighAccuracy: false,
        timeout: 15000,
        maximumAge: 600000,
      },
    );
  }, [isSupported]);

  useEffect(() => {
    if (!isSupported) return undefined;

    // Delay slightly so React StrictMode dev double-mount cancels the first pass before prompting
    const bootTimer = setTimeout(() => {
      requestLocation();
    }, 60);

    let permStatus = null;
    if (navigator.permissions?.query) {
      navigator.permissions.query({ name: 'geolocation' })
        .then((status) => {
          permStatus = status;
          status.onchange = () => {
            if (status.state === 'granted') {
              inFlightRef.current = false;
              requestLocation();
            } else if (status.state === 'denied') {
              setLocationStatus('DENIED');
            }
          };
        })
        .catch(() => {});
    }

    return () => {
      clearTimeout(bootTimer);
      if (permStatus) {
        permStatus.onchange = null;
      }
    };
  }, [isSupported, requestLocation]);

  const getContextPayload = useCallback(() => ({
    latitude: coords?.latitude ?? null,
    longitude: coords?.longitude ?? null,
    timeZone,
    localTime: new Date().toLocaleString('en-US', {
      weekday: 'short',
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    }),
  }), [coords, timeZone]);

  return {
    coords,
    locationStatus,
    timeZone,
    requestLocation,
    getContextPayload,
  };
}
