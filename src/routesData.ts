import { SimulationRoute } from "./types";

export const SIMULATION_ROUTES: SimulationRoute[] = [
  {
    id: "mountain-view",
    name: "Silicon Valley Tech Cruiser (CA, USA)",
    description: "Cruising from Sunnyvale, passing Shoreline Amphitheatre and Googleplex, then entering the US-101 Freeway.",
    defaultUnit: "MPH",
    waypoints: [
      { lat: 37.4025, lng: -122.0792, suggestedLimit: 25, roadName: "Evelyn Avenue" },
      { lat: 37.4068, lng: -122.0768, suggestedLimit: 30, roadName: "MiddleField Road" },
      { lat: 37.4115, lng: -122.0740, suggestedLimit: 35, roadName: "MiddleField Road" },
      { lat: 37.4170, lng: -122.0722, suggestedLimit: 35, roadName: "N Shoreline Blvd" },
      { lat: 37.4220, lng: -122.0780, suggestedLimit: 35, roadName: "N Shoreline Blvd" },
      { lat: 37.4275, lng: -122.0835, suggestedLimit: 25, roadName: "Amphitheatre Parkway (Googleplex)" },
      { lat: 37.4298, lng: -122.0811, suggestedLimit: 25, roadName: "Charleston Road" },
      { lat: 37.4245, lng: -122.0674, suggestedLimit: 40, roadName: "San Antonio Road" },
      { lat: 37.4192, lng: -122.0632, suggestedLimit: 45, roadName: "San Antonio Road" },
      // Turning onto CA-101 North
      { lat: 37.4208, lng: -122.0712, suggestedLimit: 65, roadName: "US-101 North" },
      { lat: 37.4285, lng: -122.0845, suggestedLimit: 65, roadName: "US-101 North (Baylands Freeway)" },
      { lat: 37.4382, lng: -122.0990, suggestedLimit: 65, roadName: "US-101 North" },
      { lat: 37.4475, lng: -122.1128, suggestedLimit: 65, roadName: "US-101 North (Palo Alto Exit)" },
    ],
  },
  {
    id: "sf-hills",
    name: "San Francisco Hills & Coast (CA, USA)",
    description: "Winding down Lombard Street, crossing Marina Boulevard, and speedway driving on Great Highway.",
    defaultUnit: "MPH",
    waypoints: [
      { lat: 37.8021, lng: -122.4188, suggestedLimit: 15, roadName: "Lombard Street (World's Crookedest Street)" },
      { lat: 37.8016, lng: -122.4225, suggestedLimit: 25, roadName: "Lombard Street" },
      { lat: 37.8042, lng: -122.4332, suggestedLimit: 30, roadName: "Marina Boulevard" },
      { lat: 37.8055, lng: -122.4418, suggestedLimit: 35, roadName: "Marina Boulevard (Scenic Bay)" },
      { lat: 37.7985, lng: -122.4491, suggestedLimit: 25, roadName: "Presidio Boulevard" },
      { lat: 37.7915, lng: -122.4645, suggestedLimit: 30, roadName: "Park Presidio Blvd" },
      { lat: 37.7852, lng: -122.4835, suggestedLimit: 30, roadName: "Geary Boulevard" },
      { lat: 37.7792, lng: -122.5108, suggestedLimit: 25, roadName: "Point Lobos Avenue" },
      // Speeds up along the coast
      { lat: 37.7684, lng: -122.5085, suggestedLimit: 40, roadName: "Great Highway" },
      { lat: 37.7538, lng: -122.5082, suggestedLimit: 40, roadName: "Great Highway (Ocean Beach Park)" },
      { lat: 37.7395, lng: -122.5080, suggestedLimit: 35, roadName: "Sloat Boulevard" },
    ],
  },
  {
    id: "german-autobahn",
    name: "Munich to Salzburg Autobahn (A8, Germany)",
    description: "Starting in pedestrian-safe Munich city center, moving to national highways, and then fully unleashing on the unlimited A8 Autobahn.",
    defaultUnit: "KPH",
    waypoints: [
      { lat: 48.1351, lng: 11.5820, suggestedLimit: 30, roadName: "Marienplatz Pedestrian Border" },
      { lat: 48.1305, lng: 11.5950, suggestedLimit: 50, roadName: "Zweibrückenstraße" },
      { lat: 48.1182, lng: 11.6110, suggestedLimit: 60, roadName: "Rosenheimer Straße" },
      { lat: 48.1030, lng: 11.6320, suggestedLimit: 80, roadName: "Innsbrucker Ring (Urban Highway)" },
      { lat: 48.0855, lng: 11.6450, suggestedLimit: 100, roadName: "A8 Autobahn Eintritt" },
      { lat: 48.0552, lng: 11.6780, suggestedLimit: 120, roadName: "A8 Autobahn (Restricted Zone)" },
      // Unlimited zone - tagged in OSM maxspeed as undefined or we can indicate custom 'Unlimited' limit (treated as 300 to show alert logic)
      { lat: 48.0190, lng: 11.7190, suggestedLimit: 130, roadName: "A8 Autobahn (Recommended Limit Zone)" },
      { lat: 47.9620, lng: 11.7750, suggestedLimit: 999, roadName: "A8 Autobahn (No Speed Limit - FREIE FAHRT!)" },
      { lat: 47.9150, lng: 11.8320, suggestedLimit: 999, roadName: "A8 Autobahn (Unlimited Speed)" },
      { lat: 47.8820, lng: 11.8890, suggestedLimit: 120, roadName: "A8 Autobahn (Tunnel Entrance Warning)" },
      { lat: 47.8430, lng: 11.9540, suggestedLimit: 80, roadName: "Weyarn Descent (Restricted)" },
    ],
  },
];
