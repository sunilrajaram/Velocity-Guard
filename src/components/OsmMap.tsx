import React, { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

interface OsmMapProps {
  center: { lat: number; lng: number };
  zoom: number;
  isCurrentlySpeeding: boolean;
}

export default function OsmMap({ center, zoom, isCurrentlySpeeding }: OsmMapProps) {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);

  // Initialize Map
  useEffect(() => {
    if (!mapContainerRef.current) return;

    // Create map instance
    const map = L.map(mapContainerRef.current, {
      zoomControl: false,
      attributionControl: true,
    }).setView([center.lat, center.lng], zoom);

    mapInstanceRef.current = map;

    // Sleek, high-contrast dark theme CartoDB basemap matching the overall UI
    L.tileLayer("https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>',
      subdomains: "abcd",
      maxZoom: 20
    }).addTo(map);

    // Zoom control at the top-right
    L.control.zoom({ position: "topright" }).addTo(map);

    // High-performance divIcon that scales beautifully and supports live theme status transitions
    const customIcon = L.divIcon({
      className: "custom-gps-marker",
      html: `
        <div class="relative flex items-center justify-center w-6 h-6">
          <div class="absolute w-6 h-6 rounded-full bg-indigo-500/20 animate-ping"></div>
          <div class="absolute w-3.5 h-3.5 rounded-full border border-white bg-indigo-500 shadow-[0_0_10px_#6366f1]" id="marker-dot"></div>
        </div>
      `,
      iconSize: [24, 24],
      iconAnchor: [12, 12]
    });

    const marker = L.marker([center.lat, center.lng], { icon: customIcon }).addTo(map);
    markerRef.current = marker;

    return () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, []);

  // Update center smoothly when GPS coords change
  useEffect(() => {
    if (mapInstanceRef.current) {
      mapInstanceRef.current.setView([center.lat, center.lng], mapInstanceRef.current.getZoom(), {
        animate: true,
        duration: 0.5
      });
    }
    if (markerRef.current) {
      markerRef.current.setLatLng([center.lat, center.lng]);
    }
  }, [center.lat, center.lng]);

  // Update marker color and glow on speeding warning state changes
  useEffect(() => {
    if (!markerRef.current) return;
    const dot = document.getElementById("marker-dot");
    if (dot) {
      if (isCurrentlySpeeding) {
        dot.className = "absolute w-3.5 h-3.5 rounded-full border border-white bg-rose-500 shadow-[0_0_12px_#f43f5e] transition-all duration-300";
      } else {
        dot.className = "absolute w-3.5 h-3.5 rounded-full border border-white bg-indigo-500 shadow-[0_0_12px_#6366f1] transition-all duration-300";
      }
    }
  }, [isCurrentlySpeeding]);

  return (
    <div 
      ref={mapContainerRef} 
      className="w-full h-full rounded-2xl overflow-hidden"
      style={{ background: "#0b0f19" }}
    />
  );
}
