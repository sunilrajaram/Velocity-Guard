import { SpeedUnit } from "./types";

/**
 * Converts speed from meters/second directly to selected unit (MPH or KPH).
 */
export function convertSpeedFromMs(ms: number, unit: SpeedUnit): number {
  if (ms <= 0.05) return 0; // Filter out GPS drifting noise
  if (unit === "MPH") {
    return ms * 2.23694;
  }
  return ms * 3.6;
}

/**
 * Calculates distance between two coordinates in meters using the Haversine formula.
 */
export function getDistanceMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371e3; // Earth's radius in meters
  const phi1 = (lat1 * Math.PI) / 180;
  const phi2 = (lat2 * Math.PI) / 180;
  const deltaPhi = ((lat2 - lat1) * Math.PI) / 180;
  const deltaLambda = ((lng2 - lng1) * Math.PI) / 180;

  const a =
    Math.sin(deltaPhi / 2) * Math.sin(deltaPhi / 2) +
    Math.cos(phi1) * Math.cos(phi2) * Math.sin(deltaLambda / 2) * Math.sin(deltaLambda / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return R * c;
}

/**
 * Standard fallbacks for speed limits based on the highway classification
 * if a road has no explicit maxspeed tag in the database.
 */
export function getDefaultLimitForHighway(highway: string | null, unit: SpeedUnit): number {
  if (!highway) return unit === "MPH" ? 25 : 40;

  const highwayLower = highway.toLowerCase();
  
  if (unit === "MPH") {
    if (highwayLower.includes("motorway")) return 65;
    if (highwayLower.includes("trunk")) return 55;
    if (highwayLower.includes("primary")) return 45;
    if (highwayLower.includes("secondary")) return 35;
    if (highwayLower.includes("tertiary")) return 30;
    if (highwayLower.includes("residential")) return 25;
    if (highwayLower.includes("living_street") || highwayLower.includes("walk")) return 15;
    return 25; // Standard fallback
  } else {
    // Metric defaults (KPH)
    if (highwayLower.includes("motorway")) return 120;
    if (highwayLower.includes("trunk")) return 100;
    if (highwayLower.includes("primary")) return 80;
    if (highwayLower.includes("secondary")) return 70;
    if (highwayLower.includes("tertiary")) return 50;
    if (highwayLower.includes("residential")) return 50;
    if (highwayLower.includes("living_street") || highwayLower.includes("walk")) return 20;
    return 50; // Standard fallback
  }
}

/**
 * Parses OSM raw `maxspeed` strings into a unified number (in MPH or KPH depending on preference).
 */
export function parseOsmMaxspeed(
  rawSpeed: string | number | null, 
  highway: string | null, 
  targetUnit: SpeedUnit
): { value: number; isFallback: boolean; originalText: string } {
  if (!rawSpeed) {
    const fallback = getDefaultLimitForHighway(highway, targetUnit);
    return { value: fallback, isFallback: true, originalText: "Not Explicitly Tagged" };
  }

  const cleanStr = String(rawSpeed).trim().toLowerCase();

  // Test explicit unit declarations
  const hasMph = cleanStr.includes("mph") || cleanStr.includes("miles");
  const hasKmh = cleanStr.includes("km/h") || cleanStr.includes("kmh") || cleanStr.includes("kph");

  // Extract digits
  const digitMatch = cleanStr.match(/^([0-9]+)/);
  if (digitMatch) {
    const numericVal = parseInt(digitMatch[1], 10);
    
    // Determine input unit
    let inputUnit: SpeedUnit = "KPH"; // OSM defaults to KPH unless specified
    if (hasMph) inputUnit = "MPH";
    else if (hasKmh) inputUnit = "KPH";
    // Check UK / USA standard designations (if speed is e.g. 30, 40, 50, 60, 70, in MPH countries it can mean MPH)
    // But since OSM stores values globally, standard OSM numeric tags are always in km/h unless specified with "mph"
    
    // Convert if mismatch with targetUnit
    if (inputUnit === targetUnit) {
      return { value: numericVal, isFallback: false, originalText: String(rawSpeed) };
    } else {
      // Conversion
      if (inputUnit === "MPH" && targetUnit === "KPH") {
        return { value: Math.round(numericVal * 1.60934), isFallback: false, originalText: String(rawSpeed) };
      } else {
        // KPH to MPH
        return { value: Math.round(numericVal / 1.60934), isFallback: false, originalText: String(rawSpeed) };
      }
    }
  }

  // Handle textual tags e.g. "RU:urban", "GB:national", etc.
  if (cleanStr.includes("urban")) {
    const val = targetUnit === "MPH" ? 30 : 50;
    return { value: val, isFallback: false, originalText: cleanStr };
  }
  if (cleanStr.includes("rural") || cleanStr.includes("national")) {
    const val = targetUnit === "MPH" ? 60 : 90;
    return { value: val, isFallback: false, originalText: cleanStr };
  }
  if (cleanStr.includes("motorway")) {
    const val = targetUnit === "MPH" ? 70 : 120;
    return { value: val, isFallback: false, originalText: cleanStr };
  }
  if (cleanStr.includes("walk") || cleanStr.includes("living_street")) {
    const val = targetUnit === "MPH" ? 15 : 20;
    return { value: val, isFallback: false, originalText: cleanStr };
  }

  // Fallback if everything fails
  const fallback = getDefaultLimitForHighway(highway, targetUnit);
  return { value: fallback, isFallback: true, originalText: cleanStr };
}

/**
 * Formats duration from seconds into HH:MM:SS or MM:SS format.
 */
export function formatDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;

  const mStr = String(m).padStart(2, "0");
  const sStr = String(s).padStart(2, "0");

  if (h > 0) {
    return `${h}:${mStr}:${sStr}`;
  }
  return `${mStr}:${sStr}`;
}
