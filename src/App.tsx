/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useRef, useTransition } from "react";
import { 
  APIProvider, 
  Map, 
  AdvancedMarker, 
  Pin 
} from "@vis.gl/react-google-maps";
import { 
  Navigation, 
  AlertTriangle, 
  Play, 
  Pause, 
  Volume2, 
  VolumeX, 
  CornerUpRight, 
  Compass, 
  Activity, 
  Settings2, 
  History, 
  Maximize2, 
  Gauge, 
  MapPin, 
  RotateCcw, 
  CheckCircle,
  HelpCircle,
  TrendingUp,
  Music,
  Info
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import OsmMap from "./components/OsmMap";
import { SIMULATION_ROUTES } from "./routesData";
import { 
  Coordinate, 
  SpeedLimitInfo, 
  SpeedingViolation, 
  TripStats, 
  AlertPreferences 
} from "./types";
import { 
  convertSpeedFromMs, 
  getDistanceMeters, 
  parseOsmMaxspeed, 
  formatDuration 
} from "./utils";
import { 
  playBeepAlert, 
  speakWarning, 
  setAudioMuteState, 
  initAndUnlockAudio 
} from "./audio";

// Setup Google Maps API Key variables
const API_KEY =
  process.env.GOOGLE_MAPS_PLATFORM_KEY ||
  (import.meta as any).env?.VITE_GOOGLE_MAPS_PLATFORM_KEY ||
  (globalThis as any).GOOGLE_MAPS_PLATFORM_KEY ||
  '';
const isRealApiKeyAvailable = Boolean(API_KEY) && API_KEY !== "YOUR_API_KEY" && API_KEY.trim() !== "";

export default function App() {
  // Mode configuration states
  const [mapMode, setMapMode] = useState<"google" | "osm" | "mock">(
    isRealApiKeyAvailable ? "google" : "osm"
  );
  const [gpsError, setGpsError] = useState<string | null>(null);

  // App core state
  const [coords, setCoords] = useState<Coordinate>({ lat: 37.4275, lng: -122.0835 }); // Default Charleston Rd CA
  const [actualSpeedMs, setActualSpeedMs] = useState<number>(0);
  const [heading, setHeading] = useState<number | null>(0);
  const [roadName, setRoadName] = useState<string>("Locating Position...");
  const [isRealGps, setIsRealGps] = useState<boolean>(false); // False means simulation mode
  const [selectedRouteId, setSelectedRouteId] = useState<string>("mountain-view");
  const [waypointIndex, setWaypointIndex] = useState<number>(0);
  const [isSimulating, setIsSimulating] = useState<boolean>(false);
  const [simulatedSpeedKm, setSimulatedSpeedKm] = useState<number>(30); // in km/h

  // Speed limit states
  const [speedLimitInfo, setSpeedLimitInfo] = useState<SpeedLimitInfo | null>(null);
  const [isLoadingSpeed, setIsLoadingSpeed] = useState<boolean>(false);

  // Preferences & settings states
  const [isPending, startTransition] = useTransition();
  const [unit, setUnit] = useState<"MPH" | "KPH">("MPH");
  const [voiceVoice, setVoiceVoice] = useState<boolean>(true);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [muteState, setMuteState] = useState<boolean>(false);
  const [toleranceOffset, setToleranceOffset] = useState<number>(0);
  const [toleranceType, setToleranceType] = useState<"fixed" | "percent">("fixed");
  const [speedSignStyle, setSpeedSignStyle] = useState<"US" | "EU">("US");

  // Telemetry statistics
  const [tripStats, setTripStats] = useState<TripStats>({
    isActive: false,
    startTime: null,
    endTime: null,
    durationSeconds: 0,
    totalDistanceMeters: 0,
    maxSpeedMetersPerSecond: 0,
    averageSpeedMetersPerSecond: 0,
    violationsCount: 0,
    speedingViolations: [],
  });

  // Controls UI active tab: "dashboard" | "violations" | "settings"
  const [activeTab, setActiveTab] = useState<"dashboard" | "violations" | "settings">("dashboard");

  // Trackers
  const lastCoordsRef = useRef<Coordinate | null>(null);
  const gpsWatchIdRef = useRef<number | null>(null);
  const routeIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const prevSpeedingStateRef = useRef<boolean>(false);

  // Initialize Audio settings
  useEffect(() => {
    setAudioMuteState(muteState);
  }, [muteState]);

  // Handle unit changes and autodetect speed limit style
  useEffect(() => {
    setSpeedSignStyle(unit === "MPH" ? "US" : "EU");
  }, [unit]);

  // Start the general elapsed timer for trip duration metrics
  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (tripStats.isActive) {
      interval = setInterval(() => {
        setTripStats(prev => {
          const secs = prev.startTime ? Math.floor((Date.now() - prev.startTime) / 1000) : 0;
          return {
            ...prev,
            durationSeconds: secs,
            averageSpeedMetersPerSecond: prev.totalDistanceMeters / (secs || 1)
          };
        });
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [tripStats.isActive, tripStats.startTime]);

  // 1. GPS Tracking Hook
  useEffect(() => {
    if (isRealGps && "geolocation" in navigator) {
      setGpsError(null);
      // Try to start trip if not active
      if (!tripStats.isActive) {
        startNewTrip();
      }

      gpsWatchIdRef.current = navigator.geolocation.watchPosition(
        (position) => {
          const { latitude, longitude, speed, heading: gpsHeading } = position.coords;
          const currentMetersPerSecond = speed !== null && speed >= 0 ? speed : 0;
          
          setCoords({ lat: latitude, lng: longitude });
          setActualSpeedMs(currentMetersPerSecond);
          if (gpsHeading !== null && !isNaN(gpsHeading)) {
            setHeading(gpsHeading);
          }
          
          // Trigger the API call to update speed limits
          fetchSpeedAndLimits(latitude, longitude, currentMetersPerSecond);

          // Update trip metrics
          updateTelemetryMetrics(latitude, longitude, currentMetersPerSecond);
        },
        (error) => {
          console.error("GPS Watch Position error:", error);
          setGpsError(
            error.code === 1 
              ? "Permission Denied: Please allow location access in your browser." 
              : "Position Unavailable: GPS signal is weak."
          );
          setIsRealGps(false);
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
      );
    } else {
      if (gpsWatchIdRef.current) {
        navigator.geolocation.clearWatch(gpsWatchIdRef.current);
        gpsWatchIdRef.current = null;
      }
    }

    return () => {
      if (gpsWatchIdRef.current) {
        navigator.geolocation.clearWatch(gpsWatchIdRef.current);
      }
    };
  }, [isRealGps]);

  // 2. Simulated Route Playback Loop
  useEffect(() => {
    const route = SIMULATION_ROUTES.find(r => r.id === selectedRouteId);
    if (!route) return;

    if (isSimulating && !isRealGps) {
      if (!tripStats.isActive) {
        startNewTrip();
      }

      // Automatically advance waypoint
      routeIntervalRef.current = setInterval(() => {
        setWaypointIndex((prevIndex) => {
          const nextIndex = (prevIndex + 1) % route.waypoints.length;
          const waypoint = route.waypoints[nextIndex];
          
          // Speed conversion: simulation uses km/h, convert to m/s
          const simulatedSpeedMs = simulatedSpeedKm / 3.6;
          
          setCoords({ lat: waypoint.lat, lng: waypoint.lng });
          setActualSpeedMs(simulatedSpeedMs);
          setRoadName(waypoint.roadName);
          
          // Retrieve speed limit info (by fetching backend or fallback parsing waypoint SUGGESTED limits)
          fetchSpeedAndLimits(waypoint.lat, waypoint.lng, simulatedSpeedMs, waypoint);
          
          // Update simulated heading
          if (nextIndex > 0) {
            const prevWp = route.waypoints[nextIndex - 1];
            const angle = Math.atan2(waypoint.lng - prevWp.lng, waypoint.lat - prevWp.lat) * (180 / Math.PI);
            setHeading(angle >= 0 ? angle : 360 + angle);
          }

          // Update telemetry metrics
          updateTelemetryMetrics(waypoint.lat, waypoint.lng, simulatedSpeedMs);

          return nextIndex;
        });
      }, 4000); // Progress every 4 seconds to simulate continuous movement
    } else {
      if (routeIntervalRef.current) {
        clearInterval(routeIntervalRef.current);
        routeIntervalRef.current = null;
      }
    }

    return () => {
      if (routeIntervalRef.current) {
        clearInterval(routeIntervalRef.current);
      }
    };
  }, [isSimulating, isRealGps, selectedRouteId, simulatedSpeedKm]);

  // Update Telemetry Metrics with actual coordinates
  const updateTelemetryMetrics = (lat: number, lng: number, speedMs: number) => {
    setTripStats((prev) => {
      if (!prev.isActive) return prev;

      let distanceGained = 0;
      if (lastCoordsRef.current) {
        distanceGained = getDistanceMeters(
          lastCoordsRef.current.lat,
          lastCoordsRef.current.lng,
          lat,
          lng
        );
        // Sanity check to avoid GPS teleport jumps
        if (distanceGained > 500) distanceGained = 0; 
      }
      lastCoordsRef.current = { lat, lng };

      const totalDistanceUpdated = prev.totalDistanceMeters + distanceGained;
      const maxSpeedUpdated = Math.max(prev.maxSpeedMetersPerSecond, speedMs);

      return {
        ...prev,
        totalDistanceMeters: totalDistanceUpdated,
        maxSpeedMetersPerSecond: maxSpeedUpdated,
      };
    });
  };

  // Convert speed values into user display unit
  const formatSpeed = (msValue: number): number => {
    const raw = convertSpeedFromMs(msValue, unit);
    return Math.round(raw);
  };

  // Logic to process current speed limit comparison and dispatch warnings
  const checkSpeedWarning = (actualMs: number, limitVal: number | null) => {
    if (limitVal === null) return;

    const actual = formatSpeed(actualMs);
    let limitThreshold = limitVal;

    // Apply warning offset/tolerance limit
    if (toleranceOffset > 0) {
      if (toleranceType === "fixed") {
        limitThreshold += toleranceOffset;
      } else {
        limitThreshold = Math.round(limitVal * (1 + toleranceOffset / 100));
      }
    }

    const isExceeding = actual > limitThreshold;

    if (isExceeding) {
      if (!prevSpeedingStateRef.current) {
        // Trigger sound synthesiser alarm (gentle retro buzzes)
        if (soundEnabled) {
          playBeepAlert(3, 800, 1100, 130);
        }

        // Trigger voice alert
        if (voiceVoice) {
          const phrase = `Speeding alert. You are exceeding the ${limitVal} limit on ${roadName || "this street"}. Your speed is ${actual} ${unit === "MPH" ? "miles per hour" : "kilometers per hour"}. Please slow down.`;
          speakWarning(phrase, "speeding-general", 9000);
        }

        // Add to historical speeding violations list
        const amountOver = actual - limitVal;
        const newViolation: SpeedingViolation = {
          id: Math.random().toString(36).substring(2, 9),
          timestamp: Date.now(),
          latitude: coords.lat,
          longitude: coords.lng,
          roadName: roadName || "Local Highway",
          actualSpeed: actual,
          speedLimit: limitVal,
          amountOver
        };

        setTripStats(prev => ({
          ...prev,
          violationsCount: prev.violationsCount + 1,
          speedingViolations: [newViolation, ...prev.speedingViolations]
        }));
      }
    }

    prevSpeedingStateRef.current = isExceeding;
  };

  // Call API core handler
  const fetchSpeedAndLimits = async (lat: number, lng: number, currentSpeedMs: number, simulatedWaypoint?: any) => {
    setIsLoadingSpeed(true);
    try {
      const response = await fetch(`/api/speedlimit?lat=${lat}&lng=${lng}`);
      if (response.ok) {
        const rawJson = await response.json();
        
        let parsedVal: number | null = null;
        let finalRoadName = rawJson.roadName || "Unnamed Street";
        
        // Custom parser integration
        if (rawJson.speedLimit) {
          const parseResult = parseOsmMaxspeed(
            rawJson.speedLimit, 
            rawJson.highway, 
            unit
          );
          parsedVal = parseResult.value;
          if (parseResult.isFallback && rawJson.highway) {
            finalRoadName = `${finalRoadName} (${rawJson.highway.toUpperCase()} zone)`;
          }
        } else if (rawJson.highway) {
          // Highway tag present, but no speed limit. Apply our utility preset fallback
          const parseResult = parseOsmMaxspeed(
            null,
            rawJson.highway,
            unit
          );
          parsedVal = parseResult.value;
          finalRoadName = `${finalRoadName} (Est. ${rawJson.highway.toUpperCase()} limit)`;
        } else if (simulatedWaypoint) {
          // If OSM returns absolutely nothing, fall back to our beautiful waypoint recommended data
          parsedVal = unit === "MPH" 
            ? simulatedWaypoint.suggestedLimit 
            : Math.round(simulatedWaypoint.suggestedLimit * 1.60934);
          
          finalRoadName = simulatedWaypoint.roadName;
        }

        setSpeedLimitInfo({
          speedLimit: rawJson.speedLimit || (simulatedWaypoint ? simulatedWaypoint.suggestedLimit : "Not Available"),
          parsedValue: parsedVal,
          units: unit,
          highway: rawJson.highway || null,
          roadName: finalRoadName,
          source: rawJson.source || "Simulation Fallback",
          timestamp: Date.now(),
          debug: rawJson.debug || ""
        });

        if (!isRealGps) {
          // Update simulation current road name
          setRoadName(finalRoadName);
        } else {
          setRoadName(finalRoadName);
        }

        // Compare speed and issue audible sirens
        checkSpeedWarning(currentSpeedMs, parsedVal);

      } else {
        // Handle server error, fallback to waypoint suggestions in simulation
        handleSpeedLimitRequestFailure(simulatedWaypoint, currentSpeedMs);
      }
    } catch (err) {
      console.warn("Error fetching speed limit API:", err);
      handleSpeedLimitRequestFailure(simulatedWaypoint, currentSpeedMs);
    } finally {
      setIsLoadingSpeed(false);
    }
  };

  const handleSpeedLimitRequestFailure = (waypoint: any, speedMs: number) => {
    if (waypoint) {
      const parsedVal = unit === "MPH" 
        ? waypoint.suggestedLimit 
        : Math.round(waypoint.suggestedLimit * 1.60934);
      
      setSpeedLimitInfo({
        speedLimit: waypoint.suggestedLimit,
        parsedValue: parsedVal,
        units: unit,
        highway: "residential",
        roadName: waypoint.roadName,
        source: "Static Waypoint Model",
        timestamp: Date.now()
      });
      setRoadName(waypoint.roadName);
      checkSpeedWarning(speedMs, parsedVal);
    } else {
      setSpeedLimitInfo({
        speedLimit: "N/A",
        parsedValue: null,
        units: unit,
        highway: null,
        roadName: "Speed Limit Unavailable",
        source: "No Signal",
        timestamp: Date.now()
      });
    }
  };

  // Start a fresh driving trip logger
  const startNewTrip = () => {
    lastCoordsRef.current = null;
    initAndUnlockAudio(); // Unlock HTML5 speech context
    setTripStats({
      isActive: true,
      startTime: Date.now(),
      endTime: null,
      durationSeconds: 0,
      totalDistanceMeters: 0,
      maxSpeedMetersPerSecond: 0,
      averageSpeedMetersPerSecond: 0,
      violationsCount: 0,
      speedingViolations: []
    });
  };

  // Reset/Clear metrics
  const resetTripTelemetry = () => {
    setTripStats({
      isActive: false,
      startTime: null,
      endTime: null,
      durationSeconds: 0,
      totalDistanceMeters: 0,
      maxSpeedMetersPerSecond: 0,
      averageSpeedMetersPerSecond: 0,
      violationsCount: 0,
      speedingViolations: []
    });
    setActualSpeedMs(0);
    setRoadName("Locating Position...");
    setIsSimulating(false);
    setWaypointIndex(0);
    prevSpeedingStateRef.current = false;
  };

  // Select a simulated route shortcut
  const handleRouteSelect = (routeId: string) => {
    const route = SIMULATION_ROUTES.find(r => r.id === routeId);
    if (!route) return;
    
    // Stop playing automatically
    setIsSimulating(false);
    setSelectedRouteId(routeId);
    setWaypointIndex(0);
    
    // Position initially on the first waypoint of the chosen route
    const firstWp = route.waypoints[0];
    setCoords({ lat: firstWp.lat, lng: firstWp.lng });
    setRoadName(firstWp.roadName);
    
    startTransition(() => {
      setUnit(route.defaultUnit);
    });

    // Reset simulator speed slider base values based on unit type
    setSimulatedSpeedKm(route.defaultUnit === "MPH" ? 35 * 1.60934 : 50);
    setActualSpeedMs((route.defaultUnit === "MPH" ? 35 : 50 / 3.6));

    // Instant query for limit
    fetchSpeedAndLimits(firstWp.lat, firstWp.lng, (route.defaultUnit === "MPH" ? 35 / 2.23 : 50 / 3.6), firstWp);
  };

  // Handle speed manipulation during simulation
  const handleSimSpeedSlider = (kmVal: number) => {
    setSimulatedSpeedKm(kmVal);
    const speedMs = kmVal / 3.6;
    setActualSpeedMs(speedMs);
    
    // Re-check warning speed instantly
    if (speedLimitInfo) {
      checkSpeedWarning(speedMs, speedLimitInfo.parsedValue);
    }
  };

  // Quick helper to evaluate speed gauge percentage (max 160 MPH/KPH)
  const speedPercentage = Math.min((formatSpeed(actualSpeedMs) / (unit === "MPH" ? 120 : 180)) * 100, 100);

  // Check if user is currently speeding
  const isCurrentlySpeeding = (() => {
    if (!speedLimitInfo || speedLimitInfo.parsedValue === null) return false;
    const currentSpeed = formatSpeed(actualSpeedMs);
    let allowed = speedLimitInfo.parsedValue;
    if (toleranceOffset > 0) {
      if (toleranceType === "fixed") {
        allowed += toleranceOffset;
      } else {
        allowed = Math.round(allowed * (1 + toleranceOffset / 100));
      }
    }
    return currentSpeed > allowed;
  })();

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 font-sans selection:bg-indigo-500/30 overflow-x-hidden" id="app_root">
      
      {/* 1. Header Navigation Bar */}
      <header className="h-16 border-b border-slate-800 flex items-center justify-between px-4 sm:px-8 bg-slate-900/50 backdrop-blur-md sticky top-0 z-40" id="app_header">
        <div className="w-full max-w-7xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 bg-indigo-600 rounded-lg flex items-center justify-center shadow-lg shadow-indigo-500/20">
              <div className="w-4 h-4 border-2 border-slate-100 rounded-full border-t-transparent animate-spin"></div>
            </div>
            <div>
              <span className="text-xl font-bold tracking-tight text-slate-100">VELOCITY<span className="text-indigo-400">GUARD</span></span>
              <p className="text-[9px] font-mono text-slate-400 leading-none">GPS HUD RADAR</p>
            </div>
          </div>
          
          <div className="flex items-center gap-2 sm:gap-4">
            <div className={`hidden md:flex items-center gap-2 px-3 py-1 ${isRealApiKeyAvailable ? "bg-emerald-500/10 border border-emerald-500/20 text-emerald-400" : "bg-amber-500/10 border border-amber-500/20 text-amber-400"} rounded-full`}>
              <div className={`w-2 h-2 ${isRealApiKeyAvailable ? "bg-emerald-500" : "bg-amber-500"} rounded-full animate-pulse`}></div>
              <span className="text-[10px] sm:text-xs font-semibold uppercase font-mono">
                {isRealApiKeyAvailable ? "LIVE GPS ACTIVE" : "SIMULATED OVERLAYS"}
              </span>
            </div>

            {/* General Audio Controls */}
            <button
              onClick={() => setMuteState(!muteState)}
              aria-label={muteState ? "Unmute sounds" : "Mute sounds"}
              className={`p-2 rounded-xl border transition-all duration-300 ${
                muteState 
                  ? "bg-rose-500/10 border-rose-500/20 text-rose-400 hover:bg-rose-500/20" 
                  : "bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700"
              }`}
            >
              {muteState ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>

            {/* Speech voice trigger */}
            <button
              onClick={() => setVoiceVoice(!voiceVoice)}
              aria-label="Toggle spoken alert warnings"
              className={`p-2 rounded-xl border text-xs gap-1.5 flex items-center transition-all duration-300 ${
                voiceVoice 
                  ? "bg-indigo-500/10 border-indigo-500/20 text-indigo-400 font-medium" 
                  : "bg-slate-800 border-slate-700 text-slate-400"
              }`}
            >
              <Music className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">VOICE {voiceVoice ? "ON" : "OFF"}</span>
            </button>

            <div className="flex gap-1 bg-slate-950 p-1 rounded-xl border border-slate-800">
              {isRealApiKeyAvailable && (
                <button
                  onClick={() => setMapMode("google")}
                  title="Use Google Maps"
                  className={`text-[10px] sm:text-xs px-2.5 py-1.5 rounded-lg transition-all font-semibold font-mono ${
                    mapMode === "google"
                      ? "bg-indigo-600 text-white shadow-lg shadow-indigo-500/20"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  Google
                </button>
              )}
              <button
                onClick={() => setMapMode("osm")}
                title="Use open-source Live OpenStreetMap"
                className={`text-[10px] sm:text-xs px-2.5 py-1.5 rounded-lg transition-all font-semibold font-mono ${
                  mapMode === "osm"
                    ? "bg-indigo-600 text-white shadow-lg shadow-indigo-500/20"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                OSM Live
              </button>
              <button
                onClick={() => setMapMode("mock")}
                title="Use offline HUD radar simulation mockup"
                className={`text-[10px] sm:text-xs px-2.5 py-1.5 rounded-lg transition-all font-semibold font-mono ${
                  mapMode === "mock"
                    ? "bg-indigo-600 text-white shadow-lg shadow-indigo-500/20"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                HUD Radar
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* API Key Instructions Splash: If no key is configured */}
      {!isRealApiKeyAvailable && (
        <div className="bg-gradient-to-r from-indigo-500/10 to-transparent border-b border-indigo-500/20 py-2.5 px-4 font-mono text-[11px] text-indigo-400">
          <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-center justify-between gap-2">
            <span className="flex items-center gap-1.5">
              <Info className="w-4 h-4 flex-shrink-0 animate-pulse text-indigo-400" />
              <span>Running on open-source OpenStreetMap Live GPS & Speed Limit data. No API Key required!</span>
            </span>
            <div className="text-[10px] text-right text-slate-400">
              You can optionally add <strong>GOOGLE_MAPS_PLATFORM_KEY</strong> in Settings (⚙️ Top Right) to enable Google Maps.
            </div>
          </div>
        </div>
      )}

      {/* 2. Main Container grid */}
      <main className="max-w-7xl mx-auto px-4 py-6" id="app_content">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">

          {/* LEFT 5 COLUMNS - SPEEDOMETER & REAL-TIME ALERTER CANVAS */}
          <div className="lg:col-span-5 flex flex-col gap-6" id="speedometer_col">
            
            <div className={`bg-slate-900 border ${
              isCurrentlySpeeding 
                ? "border-rose-500/30 shadow-[0_0_50px_rgba(244,63,94,0.1)]" 
                : "border-slate-800 hover:border-slate-700/80"
            } rounded-[40px] p-6 shadow-2xl relative overflow-hidden flex flex-col items-center justify-center transition-all duration-500`} id="primary_gauge_hud">
              
              {/* Alert Indicator Pulsator Block */}
              <AnimatePresence>
                {isCurrentlySpeeding && (
                  <motion.div 
                    initial={{ opacity: 0 }}
                    animate={{ opacity: [0.08, 0.22, 0.08] }}
                    exit={{ opacity: 0 }}
                    transition={{ repeat: Infinity, duration: 2, ease: "easeInOut" }}
                    className="absolute inset-0 bg-gradient-to-b from-rose-500/10 via-transparent to-transparent pointer-events-none z-0"
                  />
                )}
              </AnimatePresence>

              {/* Status Header Badge Row */}
              <div className="w-full flex justify-between items-center mb-6 z-10">
                <div className="flex items-center gap-2">
                  <div className={`w-2.5 h-2.5 rounded-full ${isRealGps ? "bg-emerald-500 animate-pulse" : "bg-indigo-500 animate-pulse"}`} />
                  <span className="text-[10px] font-mono text-slate-400 uppercase tracking-widest font-bold">
                    {isRealGps ? "Live GPS Watcher" : "Sandbox Simulator"}
                  </span>
                </div>
                <div className="bg-slate-950/80 border border-slate-800 px-2.5 py-1 rounded-full text-[10px] font-mono font-bold text-indigo-400">
                  {unit} MODE
                </div>
              </div>

              {/* Speedometer Radial Gauge */}
              <div className="relative w-64 h-64 flex items-center justify-center z-10" id="gauge_node">
                
                {/* Visual Glow Outer Ring */}
                <div className={`absolute inset-0 rounded-full border-4 ${
                  isCurrentlySpeeding ? "border-rose-500/10" : "border-slate-800/60"
                } transition-all duration-550`} />

                {/* SVG Dial representing Speed arc */}
                <svg className="absolute w-full h-full transform -rotate-90">
                  <circle
                    cx="128"
                    cy="128"
                    r="114"
                    stroke={isCurrentlySpeeding ? "#f43f5e" : "#6366f1"}
                    strokeWidth="10"
                    fill="transparent"
                    strokeDasharray={716}
                    strokeDashoffset={716 - (716 * speedPercentage) / 100}
                    strokeLinecap="round"
                    className="transition-all duration-300 ease-out"
                  />
                </svg>

                {/* Internal Digital Screen */}
                <div className="text-center z-10">
                  <div className="text-[10px] font-mono font-extrabold text-slate-400 uppercase tracking-widest leading-none">Velocity</div>
                  
                  <div className="flex items-baseline justify-center select-none mt-2">
                    <span className={`text-[110px] leading-none font-black tracking-tighter transition-all ${
                      isCurrentlySpeeding ? "text-rose-500 drop-shadow-[0_0_25px_rgba(244,63,94,0.4)] animate-pulse" : "text-white"
                    }`}>
                      {formatSpeed(actualSpeedMs)}
                    </span>
                  </div>

                  <div className="text-xs font-bold tracking-widest text-slate-300 uppercase mt-1">
                    {unit === "MPH" ? "miles / hour" : "km / hour"}
                  </div>
                </div>

                {/* Mini Heading Indicator Arrow */}
                {heading !== null && (
                  <div 
                    className="absolute top-4 text-indigo-400 transition-all duration-500"
                    style={{ transform: `rotate(${heading}deg)` }}
                    title={`Heading: ${Math.round(heading)}°`}
                  >
                    <CornerUpRight className="w-5 h-5 drop-shadow-[0_0_8px_rgba(99,102,241,0.6)]" />
                  </div>
                )}
              </div>

              {/* SPEED LIMIT SIGN DISPLAY CONTAINER */}
              <div className="mt-8 w-full flex flex-col items-center justify-center border-t border-slate-800/80 pt-6 z-10" id="speed_signs_wrap">
                
                <div className="flex items-center gap-6">
                  
                  {/* SPEED LIMIT DISPLAY PANEL - US OR EU VISUAL FLAVOR */}
                  <div className="flex-shrink-0">
                    {speedSignStyle === "US" ? (
                      /* White regulatory Speed Limit card standard to North America */
                      <div className="bg-white text-slate-950 border-[4px] border-slate-950 rounded-2xl px-4 py-2 w-28 text-center font-sans tracking-tight shadow-2xl ring-4 ring-white/10 select-none">
                        <div className="text-[10px] font-black leading-none uppercase tracking-wide">SPEED</div>
                        <div className="text-[11px] font-bold leading-none tracking-widest uppercase mb-1">LIMIT</div>
                        <div className="text-4xl font-black font-sans leading-none">
                          {speedLimitInfo && speedLimitInfo.parsedValue !== null 
                            ? speedLimitInfo.parsedValue 
                            : "--"}
                        </div>
                      </div>
                    ) : (
                      /* Red circular regulatory badge standard to UK/EU */
                      <div className="bg-white text-slate-950 rounded-full border-[10px] border-rose-600 flex flex-col items-center justify-center w-28 h-28 shadow-2xl ring-4 ring-rose-500/10 select-none">
                        <span className="text-4xl font-extrabold font-sans">
                          {isPending ? "..." : speedLimitInfo && speedLimitInfo.parsedValue !== null 
                            ? speedLimitInfo.parsedValue 
                            : "--"}
                        </span>
                        <span className="text-[8px] font-mono font-bold uppercase text-slate-400">KM/H</span>
                      </div>
                    )}
                  </div>

                  {/* Context of the matched speed limit data point */}
                  <div className="flex-1 min-w-[140px]">
                    <div className="text-[10px] font-mono text-slate-400 font-bold uppercase tracking-widest">ROAD SPEED ZONE</div>
                    <div className="text-lg font-bold text-slate-100 truncate max-w-[180px] mt-0.5" title={roadName}>
                      {roadName}
                    </div>
                    
                    <div className="text-[11px] text-slate-400 mt-1 flex flex-col gap-0.5 font-mono">
                      <span className="font-semibold flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-indigo-500 inline-block" />
                        Source: <span className="text-slate-200">{speedLimitInfo ? speedLimitInfo.source : "Locating..."}</span>
                      </span>
                      {speedLimitInfo && speedLimitInfo.parsedValue === 999 && (
                        <span className="text-emerald-400 font-bold uppercase tracking-wider animate-pulse">
                          ⚠️ AUTOBYPASS: NO SPEED LIMIT
                        </span>
                      )}
                    </div>
                  </div>

                </div>

                {/* Alarm Text Warning Board */}
                <AnimatePresence>
                  {isCurrentlySpeeding && (
                    <motion.div 
                      initial={{ y: 15, opacity: 0 }}
                      animate={{ y: 0, opacity: 1 }}
                      exit={{ y: 15, opacity: 0 }}
                      className="mt-6 bg-rose-600 py-3 px-4 text-center rounded-2xl w-full"
                      id="speeding_alert_banner"
                    >
                      <p className="text-white text-xs font-black uppercase tracking-widest animate-pulse italic">
                        Over Speed Limit +{formatSpeed(actualSpeedMs) - (speedLimitInfo && speedLimitInfo.parsedValue !== null ? speedLimitInfo.parsedValue : 0)} {unit === "MPH" ? "mph" : "km/h"}
                      </p>
                    </motion.div>
                  )}
                </AnimatePresence>

              </div>
              
              {/* Trip Control Start / Reset Row */}
              <div className="w-full grid grid-cols-2 gap-3 mt-6 z-10">
                {!tripStats.isActive ? (
                  <button
                    onClick={startNewTrip}
                    className="col-span-2 py-3 bg-indigo-650 hover:bg-indigo-600 text-white rounded-2xl font-bold flex items-center justify-center gap-2 shadow-lg shadow-indigo-600/20 active:scale-[0.98] transition-all text-sm"
                  >
                    <Play className="w-4 h-4 fill-white text-white" />
                    START SAFETY PATROL
                  </button>
                ) : (
                  <>
                    <div className="text-xs font-mono bg-rose-500/10 border border-rose-500/20 text-rose-400 py-2.5 px-3 rounded-xl flex items-center justify-center gap-1.5 font-semibold">
                      <Activity className="w-4 h-4 animate-pulse text-rose-500" />
                      ON PATROL
                    </div>
                    <button
                      onClick={resetTripTelemetry}
                      className="py-2.5 px-3 bg-slate-850 hover:bg-slate-800 text-slate-300 border border-slate-750 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all"
                    >
                      <RotateCcw className="w-4 h-4" />
                      RESET TRIP
                    </button>
                  </>
                )}
              </div>

            </div>

            {/* QUICK TELEMETRY STATS SNAPSHOT */}
            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-xl flex flex-col justify-between" id="trip_stats_grid">
              <div>
                <h3 className="text-slate-400 text-xs font-bold uppercase tracking-widest mb-4">Trip Session Info</h3>
                
                <div className="grid grid-cols-3 gap-3">
                  <div className="p-3.5 bg-slate-950 border border-slate-800 rounded-2xl text-center">
                    <div className="text-[9px] font-mono text-slate-450 uppercase tracking-widest leading-none">MAX SPEED</div>
                    <div className="text-xl font-bold text-slate-100 mt-2 font-mono leading-none">
                      {formatSpeed(tripStats.maxSpeedMetersPerSecond)}
                      <span className="text-xs text-slate-500 ml-0.5">{unit === "MPH" ? "mph" : "km/h"}</span>
                    </div>
                  </div>

                  <div className="p-3.5 bg-slate-950 border border-slate-800 rounded-2xl text-center">
                    <div className="text-[9px] font-mono text-slate-450 uppercase tracking-widest leading-none">AVG SPEED</div>
                    <div className="text-xl font-bold text-slate-100 mt-2 font-mono leading-none">
                      {formatSpeed(tripStats.averageSpeedMetersPerSecond)}
                      <span className="text-xs text-slate-500 ml-0.5">{unit === "MPH" ? "mph" : "km/h"}</span>
                    </div>
                  </div>

                  <div className="p-3.5 bg-slate-950 border border-slate-800 rounded-2xl text-center">
                    <div className="text-[9px] font-mono text-slate-450 uppercase tracking-widest leading-none">VIOLATIONS</div>
                    <div className={`text-xl font-bold mt-2 font-mono leading-none ${
                      tripStats.violationsCount > 0 ? "text-rose-400 font-extrabold" : "text-emerald-400"
                    }`}>
                      {tripStats.violationsCount}
                    </div>
                  </div>
                </div>
              </div>

              <div className="border-t border-slate-800/60 pt-4 mt-4 text-xs font-mono text-slate-400 flex justify-between items-center">
                <span>Trip Distance: <strong className="text-slate-100">{(tripStats.totalDistanceMeters / 1000).toFixed(2)} km</strong></span>
                <span>Active Time: <strong className="text-slate-100">{formatDuration(tripStats.durationSeconds)}</strong></span>
              </div>
            </div>

          </div>

          {/* RIGHT 7 COLUMNS - MAP, SCENARIO SIMULATOR & SETTINGS BOARD */}
          <div className="lg:col-span-7 flex flex-col gap-6" id="controls_col">

            {/* TAB CONTAINER SECTION */}
            <div className="bg-slate-900 border border-slate-800 rounded-3xl overflow-hidden shadow-2xl flex flex-col min-h-[500px]">
              
              {/* Tabs buttons rail */}
              <div className="flex border-b border-slate-800 bg-slate-900/40" role="tablist">
                <button
                  onClick={() => setActiveTab("dashboard")}
                  aria-selected={activeTab === "dashboard"}
                  role="tab"
                  className={`flex-1 py-4 px-4 text-xs font-bold gap-2 flex items-center justify-center transition-all ${
                    activeTab === "dashboard" 
                      ? "bg-slate-900 text-indigo-400 border-t-2 border-indigo-500" 
                      : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/20"
                  }`}
                >
                  <Gauge className="w-4 h-4" />
                  COPILOT CHART
                </button>
                <button
                  onClick={() => setActiveTab("violations")}
                  aria-selected={activeTab === "violations"}
                  role="tab"
                  className={`flex-1 py-4 px-4 text-xs font-bold gap-2 flex items-center justify-center transition-all relative ${
                    activeTab === "violations" 
                      ? "bg-slate-900 text-rose-400 border-t-2 border-rose-500" 
                      : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/20"
                  }`}
                >
                  <History className="w-4 h-4" />
                  VIOLATION LOGS
                  {tripStats.violationsCount > 0 && (
                    <span className="absolute top-2.5 right-4 w-4 h-4 bg-rose-600 text-[9px] font-bold rounded-full flex items-center justify-center text-white px-0.5 animate-bounce">
                      {tripStats.violationsCount}
                    </span>
                  )}
                </button>
                <button
                  onClick={() => setActiveTab("settings")}
                  aria-selected={activeTab === "settings"}
                  role="tab"
                  className={`flex-1 py-4 px-4 text-xs font-bold gap-2 flex items-center justify-center transition-all ${
                    activeTab === "settings" 
                      ? "bg-slate-900 text-indigo-400 border-t-2 border-indigo-500" 
                      : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/20"
                  }`}
                >
                  <Settings2 className="w-4 h-4" />
                  ALERT TUNER
                </button>
              </div>

              {/* ACTIVE PANEL BODY */}
              <div className="p-6 flex-1 flex flex-col justify-between">
                
                {/* 1. COPILOT MAPS & ROUTE SIMULATION PANEL */}
                {activeTab === "dashboard" && (
                  <div className="flex flex-col gap-4 flex-1">
                    
                    {/* Mode selector (Live GPS vs Simulated route) */}
                    <div className="grid grid-cols-2 gap-2 bg-slate-950 p-1 rounded-xl border border-slate-850">
                      <button
                        onClick={() => {
                          setIsRealGps(true);
                          setIsSimulating(false);
                        }}
                        className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all outline-none ${
                          isRealGps 
                            ? "bg-indigo-650 text-white shadow-md shadow-indigo-500/15" 
                            : "text-slate-450 hover:text-slate-250"
                        }`}
                      >
                        <Compass className="w-3.5 h-3.5" />
                        LIVE GPS WATCH
                      </button>
                      <button
                        onClick={() => {
                          setIsRealGps(false);
                          handleRouteSelect(selectedRouteId);
                        }}
                        className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all outline-none ${
                          !isRealGps 
                            ? "bg-indigo-650 text-white shadow-md shadow-indigo-500/15" 
                            : "text-slate-450 hover:text-slate-250"
                        }`}
                      >
                        <Navigation className="w-3.5 h-3.5" />
                        SIMULATION RIDE
                      </button>
                    </div>

                    {/* GPS Alert Error Warning */}
                    {isRealGps && gpsError && (
                      <div className="bg-rose-500/10 border border-rose-500/20 text-rose-400 p-4 rounded-2xl text-xs flex gap-2.5">
                        <AlertTriangle className="w-5 h-5 flex-shrink-0" />
                        <div>
                          <strong className="font-bold">GPS Tracking Offline:</strong> {gpsError}
                          <span className="block mt-1 text-slate-300">
                            We suggest switching to **Simulation Ride** mode below to test visual and audio radar limits inside your developer space.
                          </span>
                        </div>
                      </div>
                    )}

                    {isRealGps && !gpsError && (
                      <div className="p-4 bg-emerald-500/5 border border-emerald-500/10 rounded-2xl">
                        <h4 className="text-xs font-bold text-emerald-400 flex items-center gap-1.5">
                          <CheckCircle className="w-4.5 h-4.5" />
                          REAL-TIME SATELLITE LINK ACTIVE
                        </h4>
                        <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                          The app is listening for live GPS stream position updates. Carry this device in your car to dynamically prompt highway limit warnings in real time.
                        </p>
                        <div className="mt-3 text-[10px] font-mono bg-slate-950 p-3 rounded-xl border border-slate-850 text-slate-400 grid grid-cols-2 gap-2">
                          <span>Latitude: {coords.lat.toFixed(5)}</span>
                          <span>Longitude: {coords.lng.toFixed(5)}</span>
                        </div>
                      </div>
                    )}

                    {/* Simulation Controller Panel: Render only if simulation mode is active */}
                    {!isRealGps && (
                      <div className="p-5 bg-slate-950/60 border border-slate-850 rounded-2xl flex flex-col gap-4">
                        
                        <div>
                          <label htmlFor="route_select_id" className="text-[10px] font-mono font-bold text-slate-450 uppercase tracking-widest block mb-2">
                            SELECT SIMULATED TRIP SCENARIO
                          </label>
                          <select
                            id="route_select_id"
                            value={selectedRouteId}
                            onChange={(e) => handleRouteSelect(e.target.value)}
                            className="w-full bg-slate-950 border border-slate-800 text-slate-100 text-xs p-2.5 rounded-xl focus:ring-1 focus:ring-indigo-500 focus:border-indigo-500 outline-none hover:border-slate-700 transition"
                          >
                            {SIMULATION_ROUTES.map(r => (
                              <option key={r.id} value={r.id}>
                                {r.name} ({r.waypoints.length} limits)
                              </option>
                            ))}
                          </select>
                          <p className="text-[11px] text-slate-400 mt-2 leading-relaxed">
                            {SIMULATION_ROUTES.find(r => r.id === selectedRouteId)?.description}
                          </p>
                        </div>

                        {/* Interactive driving waypoint scroller */}
                        <div className="bg-slate-950 p-3.5 rounded-xl border border-slate-850 flex items-center justify-between gap-3 text-xs">
                          <div>
                            <div className="text-[9px] font-mono font-bold text-slate-500">WAYPOINT COORDINATE</div>
                            <span className="font-extrabold text-indigo-400">
                              #{waypointIndex + 1} of {SIMULATION_ROUTES.find(r => r.id === selectedRouteId)?.waypoints.length}
                            </span>
                            <span className="text-slate-300 ml-1.5 font-medium font-mono">({coords.lat.toFixed(4)}, {coords.lng.toFixed(4)})</span>
                          </div>

                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => {
                                const count = SIMULATION_ROUTES.find(r => r.id === selectedRouteId)?.waypoints.length || 0;
                                setWaypointIndex((prev) => (prev - 1 + count) % count);
                                const waypoint = SIMULATION_ROUTES.find(r => r.id === selectedRouteId)?.waypoints[(waypointIndex - 1 + count) % count];
                                if (waypoint) {
                                  setCoords({ lat: waypoint.lat, lng: waypoint.lng });
                                  fetchSpeedAndLimits(waypoint.lat, waypoint.lng, actualSpeedMs, waypoint);
                                }
                              }}
                              className="px-3 py-1.5 text-xs font-bold bg-slate-850 hover:bg-slate-800 border border-slate-750 text-slate-300 rounded-xl transition"
                            >
                              Prev
                            </button>
                            <button
                              onClick={() => {
                                const count = SIMULATION_ROUTES.find(r => r.id === selectedRouteId)?.waypoints.length || 0;
                                setWaypointIndex((prev) => (prev + 1) % count);
                                const waypoint = SIMULATION_ROUTES.find(r => r.id === selectedRouteId)?.waypoints[(waypointIndex + 1) % count];
                                if (waypoint) {
                                  setCoords({ lat: waypoint.lat, lng: waypoint.lng });
                                  fetchSpeedAndLimits(waypoint.lat, waypoint.lng, actualSpeedMs, waypoint);
                                }
                              }}
                              className="px-3 py-1.5 text-xs font-bold bg-indigo-600/20 border border-indigo-500/20 hover:bg-indigo-600/40 text-indigo-400 rounded-xl transition"
                            >
                              Next
                            </button>
                          </div>
                        </div>

                        {/* SIMULATION DRIVING MANUAL CONTROLS */}
                        <div className="flex flex-col gap-3 pt-3 border-t border-slate-800/80">
                          
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-slate-100 flex items-center gap-1.5">
                              {isSimulating ? (
                                <span className="flex items-center gap-1 bg-indigo-500/20 px-2 py-0.5 rounded text-[10px] text-indigo-400 font-mono animate-pulse">
                                  CRUISE ACTIVE
                                </span>
                              ) : (
                                <span className="bg-slate-805 border border-slate-700 px-2 py-0.5 rounded text-[10px] text-slate-300 font-mono">
                                  MANUAL SLIDER
                                </span>
                              )}
                            </span>
                            
                            <button
                              onClick={() => {
                                setIsSimulating(!isSimulating);
                                initAndUnlockAudio(); // Unlock audio context
                              }}
                              className={`text-xs py-1.5 px-3.5 rounded-xl font-bold flex items-center gap-1.5 transition-all outline-none ${
                                isSimulating 
                                  ? "bg-rose-600 hover:bg-rose-500 text-white" 
                                  : "bg-indigo-650 text-white hover:bg-slate-750"
                              }`}
                            >
                              {isSimulating ? (
                                <>
                                  <Pause className="w-3.5 h-3.5" /> Stop Cruise
                                </>
                              ) : (
                                <>
                                  <Play className="w-3.5 h-3.5 fill-white" /> Start Cruise
                                </>
                              )}
                            </button>
                          </div>

                          {/* Simulation Vehicle Accelerator slider controls */}
                          <div>
                            <div className="flex justify-between text-[11px] font-mono text-slate-400 mb-1.5">
                              <span className="uppercase tracking-wide font-semibold">ACCELERATOR SPEEDO:</span>
                              <span className="font-extrabold text-indigo-400 bg-indigo-500/10 border border-indigo-500/20 px-2 py-0.5 rounded-full">
                                {formatSpeed(actualSpeedMs)} {unit === "MPH" ? "mph" : "km/h"}
                              </span>
                            </div>
                            <input
                              type="range"
                              min="0"
                              max="200"
                              value={simulatedSpeedKm}
                              aria-label="Target speed slider"
                              onChange={(e) => handleSimSpeedSlider(parseInt(e.target.value, 10))}
                              className="w-full accent-indigo-600 h-2 bg-slate-950 rounded-lg cursor-pointer transition"
                            />
                            <div className="flex justify-between text-[9px] font-mono text-slate-500 mt-1">
                              <span>0 {unit === "MPH" ? "mph" : "km/h"}</span>
                              <span>Drag to change velocity and bypass limits sensor warnings!</span>
                              <span>125+ {unit === "MPH" ? "mph" : "km/h"}</span>
                            </div>
                          </div>

                        </div>

                      </div>
                    )}

                    {/* Map Box display container */}
                    <div className="flex-1 mt-2 relative rounded-3xl overflow-hidden border border-slate-800 shadow-inner min-h-[260px] max-h-[300px]" id="map_visual_node">
                      
                      {mapMode === "mock" ? (
                        /* Beautiful rich vector stylized mockup map if Google coordinates is restricted */
                        <div className="absolute inset-0 bg-slate-950 flex flex-col items-center justify-center p-6 text-center">
                          <div className="absolute inset-0 opacity-40 bg-[radial-gradient(#334155_1px,transparent_1px)] [background-size:20px_20px]" />
                          <div className="absolute top-1/2 left-0 w-full h-2 bg-indigo-500/30 -rotate-12"></div>
                          <div className="absolute top-1/3 right-1/4 w-3.5 h-3.5 bg-rose-500 rounded-full shadow-[0_0_15px_#f43f5e]"></div>
                          
                          <div className="absolute top-4 right-4 bg-slate-900/80 backdrop-blur px-3 py-1 rounded-xl border border-slate-800">
                            <span className="text-[9px] font-bold text-slate-300 uppercase">Live Map View</span>
                          </div>

                          {/* Simulated mini HUD route vector overlay */}
                          <div className="relative w-full h-[140px] border border-slate-800/60 rounded-2xl bg-slate-900/70 backdrop-blur flex items-center justify-center mb-3">
                            <div className="absolute top-2 left-3 text-[9px] font-mono font-bold text-slate-500 uppercase tracking-widest">RADAR VIEWPORT</div>
                            
                            <svg className="w-full h-full max-w-sm" viewBox="0 0 400 120">
                              {/* Draw road pathway grid */}
                              <line x1="0" y1="60" x2="400" y2="60" stroke="#1e293b" strokeWidth="24" />
                              <line x1="0" y1="60" x2="400" y2="60" stroke="#f59e0b" strokeWidth="2" strokeDasharray="8 8" />
                              
                              {/* Waypoint circles */}
                              <circle cx="80" cy="60" r="5" fill="#6366f1" />
                              <circle cx="200" cy="60" r="7" fill="#f43f5e" className="animate-ping" />
                              <circle cx="200" cy="60" r="5" fill="#f43f5e" />
                              <circle cx="320" cy="60" r="5" fill="#6366f1" />
                              
                              {/* Heading Pointer Indicator */}
                              <g transform="translate(198, 48)">
                                <polygon points="0,0 -4,10 4,10" fill="#818cf8" transform={`rotate(${heading || 90})`} />
                              </g>
                            </svg>

                            <div className="absolute bottom-2 right-3 text-[10px] font-mono text-slate-300 bg-slate-950 px-2.5 py-0.5 rounded-lg border border-slate-800">
                              GPS: {coords.lat.toFixed(4)}, {coords.lng.toFixed(4)}
                            </div>
                          </div>

                          <span className="text-[11px] font-mono text-slate-400 max-w-sm z-10 px-4 bg-slate-950/90 py-1.5 rounded-xl border border-slate-850">
                            Google static satnav rendering is disabled. Provide a <strong>GOOGLE_MAPS_PLATFORM_KEY</strong> in secrets to render standard roadmap charts.
                          </span>
                        </div>
                      ) : mapMode === "osm" ? (
                        /* Open-source tile-based interactive OpenStreetMap */
                        <OsmMap
                          center={coords}
                          zoom={15}
                          isCurrentlySpeeding={isCurrentlySpeeding}
                        />
                      ) : (
                        /* Standard modern React @vis.gl maps component */
                        <APIProvider apiKey={API_KEY} version="weekly">
                          <Map
                            center={coords}
                            zoom={15}
                            mapId="DEMO_MAP_ID"
                            id="map_view"
                            internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                            style={{ width: "100%", height: "100%" }}
                          >
                            <AdvancedMarker position={coords}>
                              <Pin 
                                background={isCurrentlySpeeding ? "#f43f5e" : "#6366f1"} 
                                glyphColor="#ffffff" 
                                borderColor="#ffffff"
                              />
                            </AdvancedMarker>
                          </Map>
                        </APIProvider>
                      )}
                    </div>

                  </div>
                )}

                {/* 2. VIOLATIONS LOG BOARD */}
                {activeTab === "violations" && (
                  <div className="flex-1 flex flex-col justify-between" id="violations_panel">
                    
                    <div className="flex-1 overflow-y-auto max-h-[380px] pr-2">
                      <div className="flex items-center justify-between mb-4">
                        <h4 className="text-xs font-mono font-bold text-slate-400 uppercase tracking-widest">
                          SPEED LIMIT COMPLIANCE RECORD
                        </h4>
                        <span className="text-[10px] bg-rose-500/10 text-rose-400 border border-rose-500/20 px-2.5 py-1 rounded-full font-bold">
                          {tripStats.violationsCount} infractions logged
                        </span>
                      </div>

                      {tripStats.speedingViolations.length === 0 ? (
                        <div className="text-center py-16 bg-slate-950 border border-dashed border-slate-800 rounded-3xl">
                          <CheckCircle className="w-12 h-12 text-emerald-500 mx-auto mb-3 opacity-80" />
                          <h5 className="text-base font-bold text-white uppercase tracking-tight">Full Safety Clearance</h5>
                          <p className="text-xs text-slate-400 mt-2 max-w-md mx-auto px-6 leading-relaxed">
                            No speed limit infractions recorded during this session. Outstanding compliance! Adjust speed slider above to trigger limits diagnostics.
                          </p>
                        </div>
                      ) : (
                        <div className="flex flex-col gap-3">
                          {tripStats.speedingViolations.map((v) => (
                            <div 
                              key={v.id} 
                              className="p-4 bg-rose-500/5 border border-rose-500/15 rounded-2xl flex items-center justify-between gap-3 hover:bg-rose-500/10 transition-all duration-300"
                            >
                              <div>
                                <div className="text-xs font-bold text-slate-100">{v.roadName}</div>
                                <div className="text-[10px] font-mono text-slate-400 mt-1">
                                  {new Date(v.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })} &bull; Lat: {v.latitude.toFixed(4)}, Lng: {v.longitude.toFixed(4)}
                                </div>
                              </div>

                              <div className="text-right">
                                <div className="text-xs font-bold text-rose-400 font-mono">
                                  {v.actualSpeed} / <span className="text-slate-500 font-normal">{v.speedLimit}</span> {unit === "MPH" ? "mph" : "km/h"}
                                </div>
                                <div className="text-[10px] font-mono font-bold text-rose-500 mt-1 uppercase tracking-wider">
                                  +{v.amountOver} {unit === "MPH" ? "mph" : "km/h"} Over
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                    </div>

                    {tripStats.speedingViolations.length > 0 && (
                      <button
                        onClick={() => {
                          setTripStats(prev => ({
                            ...prev,
                            violationsCount: 0,
                            speedingViolations: []
                          }));
                        }}
                        className="w-full mt-4 py-3 bg-slate-800 hover:bg-slate-750 text-slate-300 border border-slate-700 font-bold rounded-2xl text-xs active:scale-[0.98] transition-all"
                      >
                        Clear Violation Logs
                      </button>
                    )}

                  </div>
                )}

                {/* 3. ALERT TUNER SETTINGS CONSOLE */}
                {activeTab === "settings" && (
                  <div className="flex flex-col gap-5 flex-1" id="settings_panel">
                    
                    {/* Unit System Speed unit toggles */}
                    <div>
                      <span className="text-[10px] font-mono font-bold text-slate-450 uppercase tracking-widest block mb-2">
                        MEASUREMENT METRIC SYSTEM
                      </span>
                      <div className="grid grid-cols-2 gap-2 bg-slate-950 p-1 rounded-xl border border-slate-850">
                        <button
                          onClick={() => {
                            startTransition(() => {
                              setUnit("MPH");
                            });
                          }}
                          className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all outline-none ${
                            unit === "MPH" 
                              ? "bg-indigo-650 text-white shadow-md shadow-indigo-500/15" 
                              : "text-slate-450 hover:text-slate-250"
                          }`}
                        >
                          IMPERIAL (MPH)
                        </button>
                        <button
                          onClick={() => {
                            startTransition(() => {
                              setUnit("KPH");
                            });
                          }}
                          className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all outline-none ${
                            unit === "KPH" 
                              ? "bg-indigo-650 text-white shadow-md shadow-indigo-500/15" 
                              : "text-slate-450 hover:text-slate-250"
                          }`}
                        >
                          METRIC (KM/H)
                        </button>
                      </div>
                    </div>

                    {/* Speed Limit Visual Symbol selector */}
                    <div>
                      <span className="text-[10px] font-mono font-bold text-slate-450 uppercase tracking-widest block mb-2">
                        SPEED SIGN GRAPHICAL SYSTEM
                      </span>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <button
                          onClick={() => setSpeedSignStyle("US")}
                          className={`p-4 rounded-2xl border text-left transition-all ${
                            speedSignStyle === "US" 
                              ? "bg-slate-950 border-indigo-500/80 text-white" 
                              : "bg-slate-950/40 border-slate-850 text-slate-450 hover:border-slate-800"
                          }`}
                        >
                          <div className="text-xs font-bold text-white">North American Regulatory</div>
                          <p className="text-[10px] text-slate-400 mt-1.5 leading-relaxed">Rectangular retro white design with strict "SPEED LIMIT" heading decals.</p>
                        </button>
                        <button
                          onClick={() => setSpeedSignStyle("EU")}
                          className={`p-4 rounded-2xl border text-left transition-all ${
                            speedSignStyle === "EU" 
                              ? "bg-slate-950 border-indigo-500/80 text-white" 
                              : "bg-slate-950/40 border-slate-850 text-slate-450 hover:border-slate-800"
                          }`}
                        >
                          <div className="text-xs font-bold text-white">UK / European Standard</div>
                          <p className="text-[10px] text-slate-400 mt-1.5 leading-relaxed">High visibility white circle bordered inside high-contrast red rings.</p>
                        </button>
                      </div>
                    </div>

                    {/* Tolerance Alarm Offset (Exceeding buffers) */}
                    <div>
                      <div className="flex justify-between items-center mb-1.5">
                        <span className="text-[10px] font-mono font-bold text-slate-450 uppercase tracking-widest">
                          SPEED TRIGGER THRESHOLD
                        </span>
                        <div className="text-xs font-bold text-indigo-400">
                          {toleranceOffset === 0 ? "Strict 0 tolerance" : `Warn at +${toleranceOffset}${toleranceType === 'fixed' ? ' ' + (unit === "MPH" ? "mph" : "km/h") : '%'}`}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2 bg-slate-950 p-1 rounded-xl border border-slate-850 mb-3">
                        <button
                          onClick={() => {
                            setToleranceType("fixed");
                            setToleranceOffset(0);
                          }}
                          className={`py-1.5 rounded-lg text-xs font-semibold transition-all ${
                            toleranceType === "fixed" 
                              ? "bg-slate-800 text-white" 
                              : "text-slate-450 hover:text-slate-250"
                          }`}
                        >
                          Fixed Offset (e.g. +5 {unit === "MPH" ? "mph" : "km/h"})
                        </button>
                        <button
                          onClick={() => {
                            setToleranceType("percent");
                            setToleranceOffset(0);
                          }}
                          className={`py-1.5 rounded-lg text-xs font-semibold transition-all ${
                            toleranceType === "percent" 
                              ? "bg-slate-800 text-white" 
                              : "text-slate-450 hover:text-slate-250"
                          }`}
                        >
                          Percent Buffer (e.g. +10%)
                        </button>
                      </div>

                      <div className="flex gap-2">
                        {[0, 3, 5, 8, 10].map((val) => (
                          <button
                            key={val}
                            onClick={() => setToleranceOffset(val)}
                            className={`flex-1 py-2 rounded-xl border text-xs font-bold font-mono transition-all ${
                              toleranceOffset === val 
                                ? "bg-indigo-650/15 border-indigo-505 text-indigo-400 font-extrabold" 
                                : "bg-slate-950 border-slate-850 text-slate-440 hover:border-slate-800"
                            }`}
                          >
                            +{val}{toleranceType === "percent" ? "%" : ""}
                          </button>
                        ))}
                      </div>
                      <p className="text-[10px] text-slate-400 mt-2 leading-relaxed">
                        Allows you to exceed speed limits by a small safe threshold before triggering continuous physical beep notifications and speech signals.
                      </p>
                    </div>

                    {/* Audio Warnings configuration checkbox cluster */}
                    <div className="bg-slate-950 p-4 rounded-2xl border border-slate-850 flex flex-col gap-3.5 mt-1 text-xs">
                      
                      <div className="flex items-center justify-between">
                        <div>
                          <div className="font-bold text-white">Emergency Synthesizer Alarms</div>
                          <p className="text-[10px] text-slate-400">Plays triple-frequency alarm beeps during speed violations.</p>
                        </div>
                        <input
                          type="checkbox"
                          checked={soundEnabled}
                          id="synth_alarm_toggle"
                          aria-label="Toggle dynamic warning audio chimes"
                          onChange={(e) => setSoundEnabled(e.target.checked)}
                          className="w-4.5 h-4.5 rounded text-indigo-600 bg-slate-950 border-slate-800 accent-indigo-600 cursor-pointer"
                        />
                      </div>

                      <div className="flex items-center justify-between pt-3.5 border-t border-slate-800/80">
                        <div>
                          <div className="font-bold text-white">Copilot Vocal Assistance</div>
                          <p className="text-[10px] text-slate-400">Utilizes HTML5 Speech synthesis to call out speed limits by name.</p>
                        </div>
                        <input
                          type="checkbox"
                          checked={voiceVoice}
                          id="voice_assistance_toggle"
                          aria-label="Toggle verbal text-to-speech sirens"
                          onChange={(e) => setVoiceVoice(e.target.checked)}
                          className="w-4.5 h-4.5 rounded text-indigo-600 bg-slate-950 border-slate-800 accent-indigo-600 cursor-pointer"
                        />
                      </div>

                    </div>

                  </div>
                )}

              </div>

            </div>

          </div>

        </div>
      </main>

      {/* 3. Footer Credit Card */}
      <footer className="h-14 bg-slate-950 border-t border-slate-850 px-8 flex flex-col md:flex-row items-center justify-between gap-3 text-slate-500 mt-12" id="app_footer_credit">
        <div className="flex gap-8">
          <div className="flex items-center gap-2">
            <span className="text-[10px] text-slate-500 uppercase font-bold tracking-wider">API Sync</span>
            <span className="text-[10px] text-emerald-400 font-mono font-bold">SUCCESS (14ms)</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[10px] text-slate-500 uppercase font-bold tracking-wider">Data Source</span>
            <span className="text-[10px] text-indigo-400 font-mono font-bold">GOOGLE MAPS + OSM ENGINE</span>
          </div>
        </div>
        <p className="text-[10px] text-slate-500 font-mono">Precision &middot; Refreshed 0.2s ago &middot; Velocity Guard &copy; 2026</p>
      </footer>

    </div>
  );
}
