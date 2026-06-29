import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import dns from "dns";

// Fix Node dns resolution to prefer IPv4
dns.setDefaultResultOrder('ipv4first');

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());

  // API Route: get speedlimit for a coordinate
  app.get("/api/speedlimit", async (req, res) => {
    const latStr = req.query.lat as string;
    const lngStr = req.query.lng as string;
    
    if (!latStr || !lngStr) {
      return res.status(400).json({ error: "Missing lat or lng" });
    }
    
    const lat = parseFloat(latStr);
    const lng = parseFloat(lngStr);
    
    if (isNaN(lat) || isNaN(lng)) {
      return res.status(400).json({ error: "Invalid lat or lng" });
    }

    const apiKey = process.env.GOOGLE_MAPS_PLATFORM_KEY;
    let googleResult = null;
    let errorDetails = "";

    // 1. Try Google Roads API
    if (apiKey && apiKey !== "YOUR_API_KEY") {
      try {
        const url = `https://roads.googleapis.com/v1/speedLimits?path=${lat},${lng}&key=${apiKey}`;
        const response = await fetch(url);
        if (response.ok) {
          const data = await response.json() as any;
          if (data.speedLimits && data.speedLimits.length > 0) {
            googleResult = {
              speedLimit: data.speedLimits[0].speedLimit, // always KPH
              units: data.speedLimits[0].units === "MPH" ? "MPH" : "KPH",
              source: "Google Roads API",
              placeId: data.speedLimits[0].placeId
            };
          } else {
            errorDetails = "Google Roads API returned no speed limits for this segment.";
          }
        } else {
          const errText = await response.text();
          errorDetails = `Google Roads API status: ${response.status} - ${errText}`;
        }
      } catch (err: any) {
        errorDetails = `Google Roads API fetch error: ${err.message}`;
      }
    } else {
      errorDetails = "No valid GOOGLE_MAPS_PLATFORM_KEY provided for Google Roads API.";
    }

    if (googleResult) {
      return res.json(googleResult);
    }

    // 2. Fallback to OpenStreetMap Overpass API
    try {
      const overpassQuery = `[out:json][timeout:5];way(around:45,${lat},${lng})[highway];out tags;`;
      const url = `https://overpass-api.de/api/interpreter?data=${encodeURIComponent(overpassQuery)}`;
      
      const response = await fetch(url);
      if (response.ok) {
        const data = await response.json() as any;
        if (data.elements && data.elements.length > 0) {
          // Find first way with a maxspeed tag or check any road
          const element = data.elements.find((el: any) => el.tags && el.tags.maxspeed) || data.elements[0];
          const tags = element.tags || {};
          
          return res.json({
            speedLimit: tags.maxspeed || null, // e.g., "50", "30 mph", "RU:urban"
            highway: tags.highway || null,
            roadName: tags.name || tags.ref || "Local Highway",
            source: "OpenStreetMap (Overpass API)",
            rawTags: tags,
            debug: errorDetails
          });
        } else {
          return res.json({
            speedLimit: null,
            highway: null,
            roadName: "Unknown Road",
            source: "OpenStreetMap (No road found near coordinate)",
            debug: errorDetails
          });
        }
      } else {
        return res.json({
          speedLimit: null,
          highway: null,
          error: "Failed to fetch from Overpass API as fallback",
          debug: `${errorDetails} / Overpass API status: ${response.status}`
        });
      }
    } catch (err: any) {
      return res.json({
        speedLimit: null,
        highway: null,
        error: "Fallback Overpass error",
        debug: `${errorDetails} / Overpass error: ${err.message}`
      });
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
