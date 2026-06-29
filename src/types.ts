export interface Coordinate {
  lat: number;
  lng: number;
}

export type SpeedUnit = "MPH" | "KPH";

export interface SpeedLimitInfo {
  speedLimit: number | string | null; // e.g. 50, "30 mph", "RU:urban", or null
  parsedValue: number | null; // Speed limit parsed into a clean number in km/h or mph depending on units
  units: SpeedUnit;
  highway: string | null;
  roadName: string;
  source: string;
  timestamp: number;
  rawTags?: Record<string, string>;
  debug?: string;
}

export interface SpeedRecord {
  timestamp: number;
  latitude: number;
  longitude: number;
  heading: number | null;
  actualSpeed: number; // always in m/s internally, or converted to target speed unit
  speedLimit: number | null; // parsed speed limit in target speed unit, or null
  isExceeding: boolean;
  roadName?: string;
}

export interface SpeedingViolation {
  id: string;
  timestamp: number;
  latitude: number;
  longitude: number;
  roadName: string;
  actualSpeed: number; // in user's selected unit
  speedLimit: number; // in user's selected unit
  amountOver: number; // actual - limit
}

export interface TripStats {
  isActive: boolean;
  startTime: number | null;
  endTime: number | null;
  durationSeconds: number;
  totalDistanceMeters: number;
  maxSpeedMetersPerSecond: number;
  averageSpeedMetersPerSecond: number;
  violationsCount: number;
  speedingViolations: SpeedingViolation[];
}

export interface AlertPreferences {
  voiceEnabled: boolean;
  soundEnabled: boolean;
  unit: SpeedUnit;
  toleranceOffset: number; // warn only if actualSpeed > speedLimit + offset (e.g. 0, 5, 10 mph/kph)
  toleranceType: "fixed" | "percent"; // fixed (e.g. +5 mph) or percentage (e.g. +10%)
}

export interface SimulationWaypoint {
  lat: number;
  lng: number;
  suggestedLimit: number; // in MPH
  roadName: string;
}

export interface SimulationRoute {
  id: string;
  name: string;
  description: string;
  defaultUnit: SpeedUnit;
  waypoints: SimulationWaypoint[];
}
