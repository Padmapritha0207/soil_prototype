let nitrogenGauge, phosphorusGauge, potassiumGauge;
let historyChart = null;

let currentField = 'Field A';
let currentWeather = { temp: 25, precip: 0 };

// --- INTERACTIVE SELECTOR ---
function selectField(fieldName) {
  currentField = fieldName;
  
  // Update Buttons UI
  document.querySelectorAll('.tab-btn').forEach(btn => {
      btn.classList.remove('active');
      if (btn.innerText.includes(fieldName)) btn.classList.add('active');
  });

  // Re-fetch data for the new field automatically
  getSoilData();
  
  // Clear suggestions
  const ul = document.getElementById("crops");
  if(ul) ul.innerHTML = `<li class="empty-state">Click "Get Crop Suggestions" to view analysis for ${fieldName}.</li>`;
  const div = document.getElementById("comparisonResult");
  if(div) div.innerHTML = `<div class="empty-state">Select a crop to view detailed nutrient requirements.</div>`;
}

// --- DARK MODE TOGGLE ---
const themeToggle = document.getElementById('themeToggle');
const prefersDarkScheme = window.matchMedia("(prefers-color-scheme: dark)");

function applyTheme(theme) {
  document.body.setAttribute("data-theme", theme);
  localStorage.setItem("theme", theme);
  themeToggle.innerText = theme === "dark" ? "☀️" : "🌙";
  
  // Re-render chart text colors if chart exists
  if(historyChart) {
    historyChart.options.scales.x.ticks.color = theme === 'dark' ? '#A0A0A0' : '#7F8C8D';
    historyChart.options.scales.y.ticks.color = theme === 'dark' ? '#A0A0A0' : '#7F8C8D';
    historyChart.options.plugins.legend.labels.color = theme === 'dark' ? '#F0F0F0' : '#2C3E50';
    historyChart.update();
  }
}

const savedTheme = localStorage.getItem("theme");
if (savedTheme) {
  applyTheme(savedTheme);
} else if (prefersDarkScheme.matches) {
  applyTheme("dark");
}

themeToggle.addEventListener("click", () => {
  let currentTheme = document.body.getAttribute("data-theme");
  let newTheme = currentTheme === "dark" ? "light" : "dark";
  applyTheme(newTheme);
});


// --- WEATHER & GEOLOCATION ---
function fetchWeatherContext() {
  const weatherText = document.getElementById("weatherText");
  
  const getWeather = (lat, lon) => {
    fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,precipitation`)
      .then(res => res.json())
      .then(data => {
        currentWeather.temp = data.current.temperature_2m;
        currentWeather.precip = data.current.precipitation;
        
        weatherText.innerHTML = `Local: <strong>${parseFloat(currentWeather.temp).toFixed(1)}°C</strong> | Precip: <strong>${currentWeather.precip}mm</strong>`;
      })
      .catch(err => {
         console.error("Weather fetch failed:", err);
         weatherText.innerText = "Weather unavailable (using default)";
      });
  };

  const fallbackToIP = () => {
    fetch('https://get.geojs.io/v1/ip/geo.json')
      .then(res => res.json())
      .then(data => {
        getWeather(data.latitude, data.longitude);
      })
      .catch(err => {
        weatherText.innerText = "Location access failed. Using defaults.";
      });
  };

  if ("geolocation" in navigator) {
    navigator.geolocation.getCurrentPosition(
      (position) => {
        getWeather(position.coords.latitude, position.coords.longitude);
      },
      (error) => {
        // Run IP fallback if browser blocks GPS or it's unserved http context
        fallbackToIP();
      },
      { timeout: 5000 }
    );
  } else {
    fallbackToIP();
  }
}

// Fetch on load
window.addEventListener('load', fetchWeatherContext);


// --- GAUGES INIT ---
function createCarSpeedometer(canvasId, value, gaugeVar, labelId) {
  const target = document.getElementById(canvasId);
  const label = document.getElementById(labelId);
  
  if (!gaugeVar) {
    const opts = {
      angle: -0.2, // The span of the gauge arc
      lineWidth: 0.2, // The line thickness
      radiusScale: 1, // Relative radius
      pointer: {
        length: 0.55, strokeWidth: 0.035, color: '#2E7D32'
      },
      limitMax: false, limitMin: false,     
      colorStart: '#6FADCF', colorStop: '#8FC0DA', strokeColor: '#E0E0E0',
      generateGradient: true, highDpiSupport: true, 
      staticLabels: {
        font: "10px Inter, sans-serif", labels: [0, 20, 40, 60, 80, 100], color: "#7F8C8D", fractionDigits: 0 
      },
      staticZones: [
         {strokeStyle: "#E74C3C", min: 0, max: 20},  
         {strokeStyle: "#F1C40F", min: 20, max: 40}, 
         {strokeStyle: "#2ECC71", min: 40, max: 80}, 
         {strokeStyle: "#E74C3C", min: 80, max: 100} 
      ],
      renderTicks: {
        divisions: 5, divWidth: 1.1, divLength: 0.7, divColor: '#BDC3C7',
        subDivisions: 3, subLength: 0.5, subWidth: 0.6, subColor: '#ECF0F1'
      }
    };
    gaugeVar = new Gauge(target).setOptions(opts);
    gaugeVar.maxValue = 100;
    gaugeVar.setMinValue(0);
    gaugeVar.animationSpeed = 45; 
  }
  
  gaugeVar.set(value);
  if(label) label.innerText = `${value}%`;
  
  return gaugeVar;
}

// --- HISTORICAL TREND CHART ---
function initOrUpdateChart(historyData) {
    document.getElementById('chartContainer').style.display = 'block';
    
    const labels = historyData.map(d => d.time);
    const nData = historyData.map(d => d.nitrogen);
    const pData = historyData.map(d => d.phosphorus);
    const kData = historyData.map(d => d.potassium);

    const isDark = document.body.getAttribute('data-theme') === 'dark';
    const textColor = isDark ? '#F0F0F0' : '#2C3E50';
    const gridColor = isDark ? '#333333' : '#E0E6ED';

    if(historyChart) {
        historyChart.data.labels = labels;
        historyChart.data.datasets[0].data = nData;
        historyChart.data.datasets[1].data = pData;
        historyChart.data.datasets[2].data = kData;
        
        // Ensure themes sync dynamically
        historyChart.options.scales.x.ticks.color = textColor;
        historyChart.options.scales.x.grid.color = gridColor;
        historyChart.options.scales.y.ticks.color = textColor;
        historyChart.options.scales.y.grid.color = gridColor;
        historyChart.options.plugins.legend.labels.color = textColor;
        
        historyChart.update();
        return;
    }

    const ctx = document.getElementById('historyChart').getContext('2d');
    historyChart = new Chart(ctx, {
        type: 'line',
        data: {
            labels: labels,
            datasets: [
                {
                    label: 'Nitrogen (N) %',
                    data: nData,
                    borderColor: '#3498db',
                    backgroundColor: 'rgba(52, 152, 219, 0.1)',
                    borderWidth: 2,
                    fill: true,
                    tension: 0.3
                },
                {
                    label: 'Phosphorus (P) %',
                    data: pData,
                    borderColor: '#9b59b6',
                    backgroundColor: 'rgba(155, 89, 182, 0.1)',
                    borderWidth: 2,
                    fill: true,
                    tension: 0.3
                },
                {
                    label: 'Potassium (K) %',
                    data: kData,
                    borderColor: '#e67e22',
                    backgroundColor: 'rgba(230, 126, 34, 0.1)',
                    borderWidth: 2,
                    fill: true,
                    tension: 0.3
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { labels: { color: textColor, font: { family: 'Inter' } } }
            },
            scales: {
                x: {
                    grid: { color: gridColor },
                    ticks: { color: textColor, maxTicksLimit: 8 }
                },
                y: {
                    min: 0,
                    max: 100,
                    grid: { color: gridColor },
                    ticks: { color: textColor }
                }
            }
        }
    });
}

// --- DATA FETCHING ---
function getSoilData() {
  const btn = document.querySelector('button[onclick="getSoilData()"]');
  const originalText = btn.innerHTML;
  btn.innerHTML = '⏳ Analyzing...';
  btn.disabled = true;

  fetch(`/soil-data?field=${encodeURIComponent(currentField)}`)
    .then(res => res.json())
    .then(data => {
      let soil = data.soil || data; 
      
      // Make gauges visible
      document.getElementById('gauges-container').style.display = 'flex';

      // Animate Gauges
      setTimeout(() => {
        nitrogenGauge = createCarSpeedometer("nitrogenGauge", soil.nitrogen, nitrogenGauge, "n-val");
        phosphorusGauge = createCarSpeedometer("phosphorusGauge", soil.phosphorus, phosphorusGauge, "p-val");
        potassiumGauge = createCarSpeedometer("potassiumGauge", soil.potassium, potassiumGauge, "k-val");         
      }, 100);

      // Render Historical Chart
      if (data.history && data.history.length > 0) {
          initOrUpdateChart(data.history);
      }

      // Restore button
      btn.innerHTML = '✅ Data Captured';
      setTimeout(() => { btn.innerHTML = originalText; btn.disabled = false; }, 2000);
    })
    .catch(err => {
      console.error("Error fetching soil data:", err);
      btn.innerHTML = '❌ Error';
      setTimeout(() => { btn.innerHTML = originalText; btn.disabled = false; }, 2000);
    });
}

function suggestCrops() {
  const btn = document.querySelector('button[onclick="suggestCrops()"]');
  const originalText = btn.innerHTML;
  btn.innerHTML = '⏳ Running AI...';
  btn.disabled = true;

  fetch(`/crop-suggestions?field=${encodeURIComponent(currentField)}&temp=${currentWeather.temp}&precip=${currentWeather.precip}`)
    .then(res => res.json())
    .then(data => {
      const ul = document.getElementById("crops");
      const select = document.getElementById("cropInput");
      const compareBtn = document.getElementById("compareBtn");
      
      if(ul) ul.innerHTML = "";
      if(select) select.innerHTML = `<option value="" disabled selected>Select a crop to compare...</option>`;

      data.forEach((c, index) => {
        const priorityClass = index < 3 ? `priority-${index + 1}` : '';
        
        if(ul) {
          const li = document.createElement("li");
          li.className = `crop-item ${priorityClass}`;
          li.style.animationDelay = `${index * 0.1}s`;
          li.innerHTML = `
            <div style="display: flex; justify-content: space-between; align-items: flex-start;">
              <div>
                <span class="crop-name">Top ${index + 1}: ${c.crop}</span>
                <div class="crop-score" style="margin-top: 4px;">
                  Match Score: ${c.score}/3
                </div>
              </div>
            </div>
            <div class="weather-advice">${c.weatherContext}</div>
            <div class="crop-reason" style="margin-top: 5px;">${c.reason}</div>
          `;
          ul.appendChild(li);
        }

        if(select) {
          const option = document.createElement("option");
          option.value = c.crop;
          option.textContent = c.crop;
          select.appendChild(option);
        }
      });
      
      if(compareBtn) compareBtn.disabled = false;

      btn.innerHTML = '✅ Suggestions Ready';
      setTimeout(() => { btn.innerHTML = originalText; btn.disabled = false; }, 2000);
    })
    .catch(err => {
      console.error("Error fetching crop suggestions:", err);
      btn.innerHTML = '❌ Error';
      setTimeout(() => { btn.innerHTML = originalText; btn.disabled = false; }, 2000);
    });
}

function compareCrop() {
  const cropInput = document.getElementById("cropInput");
  if(!cropInput || !cropInput.value) return;
  
  const crop = cropInput.value;
  const btn = document.getElementById("compareBtn");
  btn.innerHTML = '...';
  
  fetch("/compare-crop", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ crop, field: currentField })
  })
  .then(res => res.json())
  .then(data => {
    displayComparison(data);
    btn.innerHTML = 'Compare';
  })
  .catch(err => {
    console.error("Error comparing crop:", err);
    btn.innerHTML = 'Compare';
  });
}

function displayComparison(data) {
  const div = document.getElementById("comparisonResult");
  if(!div) return;
  
  div.innerHTML = `<h3>Nutrient Breakdown: <span style="color:var(--text-main)">${data.crop}</span></h3>`;

  for (let nutrient in data.recommendation) {
    const r = data.recommendation[nutrient];
    const isGood = r.status === "Ideal";
    const statusClass = isGood ? "status-good" : "status-bad";

    let natural = "No action required.";
    let artificial = "No action required.";

    if (r.method && typeof r.method === "object") {
      natural = r.method.natural || natural;
      artificial = r.method.artificial || artificial;    
    }
 
    let html = `
      <div class="nutrient-card">
        <h4>
          <span>${nutrient.toUpperCase()} SENSOR</span>
          <span class="status-badge ${statusClass}">${r.status}</span>
        </h4>
        <p style="margin: 0 0 10px; font-size: 14px; color: var(--text-muted);">
          ${isGood ? `Current levels perfectly match the requirements for ${data.crop}.` : r.action}
        </p>
    `;
    
    if (!isGood) {
      html += `
        <div class="fertilizer-section">
          <div class="natural">
            <strong>🌿 Natural Optimization</strong>
            <p>${natural}</p>
          </div>
          <div class="artificial">
            <strong>🧪 Synthetic Supplement</strong>
            <p>${artificial}</p>
          </div>
        </div>
      `;
    }
    
    html += `</div>`;
    div.innerHTML += html;
  }
}

// --- AI ASSISTANT CHAT LOGIC ---
function toggleAIChat() {
    const chat = document.getElementById('aiChatWindow');
    chat.style.display = chat.style.display === 'none' ? 'flex' : 'none';
    if(chat.style.display === 'flex') {
        document.getElementById('aiChatInput').focus();
    }
}

function handleChatKeyPress(event) {
    if (event.key === 'Enter') {
        sendChatMessage();
    }
}

function sendChatMessage() {
    const input = document.getElementById('aiChatInput');
    const text = input.value.trim();
    if (!text) return;

    appendMessage(text, 'user-msg');
    input.value = '';

    // Show typing indicator
    const typingId = appendMessage("Thinking...", 'ai-msg', true);

    // Call backend Mock AI API
    fetch('/ai-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text, field: currentField, weather: currentWeather })
    })
    .then(res => res.json())
    .then(data => {
        const el = document.getElementById(typingId);
        if(el) el.remove();
        appendMessage(data.reply, 'ai-msg');
    })
    .catch(err => {
        const el = document.getElementById(typingId);
        if(el) el.remove();
        appendMessage("Sorry, I'm having trouble connecting to the server.", 'ai-msg');
    });
}

function appendMessage(text, className, isTyping = false) {
    const container = document.getElementById('aiChatMessages');
    const msgDiv = document.createElement('div');
    msgDiv.className = `message ${className}`;
    msgDiv.innerText = text;
    
    if (isTyping) {
        msgDiv.id = 'typingIndicator_' + Date.now();
        msgDiv.style.opacity = '0.6';
        msgDiv.style.fontStyle = 'italic';
    }
    
    container.appendChild(msgDiv);
    container.scrollTop = container.scrollHeight;
    return msgDiv.id;
}
