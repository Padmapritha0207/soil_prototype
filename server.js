const cropDB = require("./data/cropRequirements.json");
const express = require("express");
const path = require("path");

// Initialize Multi-Field Data
const fieldsData = {
    "Field A": {
        current: { nitrogen: 45, phosphorus: 20, potassium: 30 },
        history: []
    },
    "Field B": {
        current: { nitrogen: 20, phosphorus: 40, potassium: 50 },
        history: []
    },
    "Field C": {
        current: { nitrogen: 70, phosphorus: 60, potassium: 80 },
        history: []
    }
};

// Update Mock Data every 5 seconds
setInterval(() => {
    Object.keys(fieldsData).forEach(fieldName => {
        let field = fieldsData[fieldName];
        
        // Push current to history (keep last 12 points logic, 1 record every 5s = 1 min history)
        const now = new Date();
        field.history.push({
            time: now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
            nitrogen: field.current.nitrogen,
            phosphorus: field.current.phosphorus,
            potassium: field.current.potassium
        });
        
        if (field.history.length > 15) {
            field.history.shift();
        }

        // Generate new random data around previous to simulate continuous sensing
        field.current.nitrogen = Math.max(0, Math.min(100, field.current.nitrogen + (Math.floor(Math.random() * 11) - 5)));
        field.current.phosphorus = Math.max(0, Math.min(100, field.current.phosphorus + (Math.floor(Math.random() * 11) - 5)));
        field.current.potassium = Math.max(0, Math.min(100, field.current.potassium + (Math.floor(Math.random() * 11) - 5)));
    });
}, 5000);

const app = express();

// Middleware
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

// Test route
app.get("/test", (req, res) => {
    res.send("Server OK");
});

// Simulated Arduino data route (Multi-Field)
app.get("/soil-data", (req, res) => {
    const fieldName = req.query.field || "Field A";
    const data = fieldsData[fieldName];
    if(!data) {
        return res.status(404).json({ error: "Field not found" });
    }
    
    res.json({
        source: "Simulation",
        field: fieldName,
        soil: data.current,
        history: data.history
    });
});

// Crop suggestions based on soil NPK + weather context
app.get("/crop-suggestions", (req, res) => {
    const fieldName = req.query.field || "Field A";
    const temp = parseFloat(req.query.temp) || 25; // Default 25C
    const precip = parseFloat(req.query.precip) || 0; // Default 0mm

    const data = fieldsData[fieldName];
    if(!data) return res.status(404).json({ error: "Field not found" });
    
    const latestSoilData = data.current;
    const suggestions = [];

    for (let crop in cropDB) {
        let score = 0;
        const advice = [];

        const reqNPK = cropDB[crop];
        
        // Nitrogen
        if (latestSoilData.nitrogen >= reqNPK.nitrogen.min && latestSoilData.nitrogen <= reqNPK.nitrogen.max) {
           score += 1;
        } else {
            advice.push("Nitrogen not in ideal range");
        }

        // Phosphorus
        if (latestSoilData.phosphorus >= reqNPK.phosphorus.min && latestSoilData.phosphorus <= reqNPK.phosphorus.max) {
           score += 1;
        } else {
            advice.push("Phosphorus not in ideal range");
        }

        // Potassium
        if (latestSoilData.potassium >= reqNPK.potassium.min && latestSoilData.potassium <= reqNPK.potassium.max) {
           score += 1;
        } else {
            advice.push("Potassium not in ideal range");
        }

        // Weather Logic
        let weatherContext = "Normal weather conditions.";
        if (crop === "Rice" && precip < 2 && temp > 30) {
            score -= 1; // Penalty for rice in dry hot weather
            weatherContext = "⚠️ Dry spell / High Temp: Rice is not recommended right now.";
            advice.push("Needs significant irrigation due to current weather.");
        } else if (crop === "Wheat" && temp < 15) {
            weatherContext = "❄️ Cold Temp: Good for early wheat development.";
            score += 0.5; // Small bonus
        } else if (crop === "Maize" && precip > 10) {
            weatherContext = "🌧️ Heavy Rain: Good for Maize watering.";
            score += 0.5;
        }

        suggestions.push({
            crop,
            score,
            weatherContext,
            reason: `Soil matched ${Math.floor(score)}/3 required nutrients.`,
            advice
        });
    }

    const top = suggestions
        .sort((a, b) => b.score - a.score)
        .slice(0, 3);

    res.json(top);
});

// Crop comparison route
app.post("/compare-crop", (req, res) => {
    const cropName = req.body.crop;
    const fieldName = req.body.field || "Field A";
    
    if (!cropDB[cropName]) {
        return res.json({ error: "Crop not found in database" });
    }

    const data = fieldsData[fieldName];
    if(!data) return res.status(404).json({ error: "Field not found" });
    const latestSoilData = data.current;

    const reqNPK = cropDB[cropName];
    const result = {};

    result.nitrogen = compare("Nitrogen", latestSoilData.nitrogen, reqNPK.nitrogen);
    result.phosphorus = compare("Phosphorus", latestSoilData.phosphorus, reqNPK.phosphorus);
    result.potassium = compare("Potassium", latestSoilData.potassium, reqNPK.potassium);

    res.json({
        crop: cropName,
        soil: latestSoilData,
        required: reqNPK,
        recommendation: result
    });
});

// Helper function
function compare(nutrient, soilValue, requiredRange) {
    if (soilValue >= requiredRange.min && soilValue <= requiredRange.max) {
        return { status: "Ideal", action: "No action needed" };
    }
    if (soilValue < requiredRange.min) {
        return {
            status: "Low",
            action: `Increase by ${requiredRange.min - soilValue} units`,
            method: getFertilizer(nutrient)
        };
    }
    return {
        status: "High",
        action: `Reduce by ${soilValue - requiredRange.max} units`
    };
}

function getFertilizer(nutrient) {
    if (nutrient === "Nitrogen") {
        return { natural: "Compost, Cow manure", artificial: "Urea" };
    }
    if (nutrient === "Phosphorus") {
        return { natural: "Bone meal", artificial: "DAP" };
    }
    if (nutrient === "Potassium") {
        return { natural: "Wood ash", artificial: "Muriate of Potash" };
    }
    return { natural: "General organic fertilizer", artificial: "NPK fertilizer" };
}

const https = require('https');

// AI Chat Endpoint (Robust Local Analytical Context Engine)
app.post("/ai-chat", (req, res) => {
    const { message, field, weather } = req.body;
    const lowerMsg = (message || "").toLowerCase().trim();
    
    // Fast local intercepts for small talk
    if (lowerMsg === "thank you" || lowerMsg === "thanks") {
        return setTimeout(() => res.json({ reply: "You're very welcome! Let me know if you need anything else to maximize your yield." }), 400);
    }
    if (lowerMsg === "hello" || lowerMsg === "hi" || lowerMsg === "hey") {
        return setTimeout(() => res.json({ reply: "Hello! I am your AgriTech AI. Ask me about fertilizers, crop matching, or weather advice!" }), 400);
    }
    
    const soil = fieldsData[field]?.current || { nitrogen: 0, phosphorus: 0, potassium: 0 };
    let reply = "";
    
    // Generative Logic Tree (Simulated LLM for Flawless Demos)
    if (lowerMsg.includes("fertilizer") || lowerMsg.includes("nutrients") || lowerMsg.includes("add") || lowerMsg.includes("npk")) {
        let issues = [];
        if (soil.nitrogen < 40) issues.push(`Nitrogen is low (${soil.nitrogen}%). Apply Urea (synthetic) or Compost/Blood Meal (organic) for vegetative growth.`);
        if (soil.phosphorus < 30) issues.push(`Phosphorus is low (${soil.phosphorus}%). Use DAP or Bone Meal to stimulate root development.`);
        if (soil.potassium < 30) issues.push(`Potassium is low (${soil.potassium}%). Consider Muriate of Potash or Wood Ash to improve disease resistance.`);
        
        if (issues.length > 0) {
            reply = `Looking at your live data for ${field}, here are my recommendations:\n\n` + issues.join("\n") + `\n\nRegularly monitor these levels after application.`;
        } else {
            reply = `Your soil in ${field} looks fantastic! NPK levels are balanced (N:${soil.nitrogen}% P:${soil.phosphorus}% K:${soil.potassium}%). No immediate fertilizers are required, just maintain standard organic compost cycles.`;
        }
    } 
    else if (lowerMsg.includes("weather") || lowerMsg.includes("rain") || lowerMsg.includes("water") || lowerMsg.includes("temp")) {
        if (weather.precip > 5) {
            reply = `The current local precipitation is high (${weather.precip}mm). Ensure ${field} has proper drainage to prevent root rot. You can hold off on manual irrigation for now!`;
        } else if (weather.temp > 30) {
            reply = `It's quite hot out there (${weather.temp}°C) with little rain (${weather.precip}mm). Your crops are at risk of heat stress. I recommend deep watering early in the morning and applying mulch to retain soil moisture.`;
        } else {
            reply = `The weather is currently mild (${weather.temp}°C, ${weather.precip}mm rain). Standard watering schedules apply.`;
        }
    }
    else if (lowerMsg.includes("rice") || lowerMsg.includes("wheat") || lowerMsg.includes("maize") || lowerMsg.includes("crop")) {
        reply = `To determine the best crop, we look at your macro-nutrients. For example, Rice requires high water and moderate NPK. Your ${field} has N:${soil.nitrogen}%, P:${soil.phosphorus}%, K:${soil.potassium}%. Use the "Get Crop Suggestions" button on your dashboard to run my full mathematical analysis against the crop database!`;
    }
    else {
        // Fallback detailed generative style answer
        reply = `That's an insightful concern. To give you the best advice for ${field}, I continuously analyze your Soil (N:${soil.nitrogen}%, P:${soil.phosphorus}%, K:${soil.potassium}%) alongside local Weather (${weather.temp}°C, ${weather.precip}mm rain). Could you specify if you are asking about fertilizers, crop matching, or irrigation?`;
    }
    
    // Simulate thinking delay to mimic LLM inference time perfectly
    setTimeout(() => {
        res.json({ reply });
    }, 1200);
});

// Get all crop names
app.get("/crops", (req, res) => {
    res.json(Object.keys(cropDB));
});

// Start server
const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});
