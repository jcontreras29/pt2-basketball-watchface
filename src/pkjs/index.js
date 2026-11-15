var Clay = require('@rebble/clay');
var clayConfig = require('./config');
var clay = new Clay(clayConfig, null, { autoHandleEvents: false });

Pebble.addEventListener('showConfiguration', function () {
  Pebble.openURL(clay.generateUrl());
});

Pebble.addEventListener('webviewclosed', function (e) {
  if (e && !e.response) return;

  var settings = clay.getSettings(e.response, false);
  localStorage.setItem("refreshMode", settings.REFRESH_MODE.value);
  localStorage.setItem("intervalMinutes", settings.INTERVAL_MIN.value);

  if (settings.CLOCK_FORMAT) localStorage.setItem("clockFormat", settings.CLOCK_FORMAT.value);

  var city = settings.WEATHER_CITY ? String(settings.WEATHER_CITY.value || "").trim() : weatherCity();
  var units = settings.WEATHER_UNITS && settings.WEATHER_UNITS.value === "C" ? "C" : "F";
  if (city !== weatherCity() || units !== weatherUnits()) {
    localStorage.setItem("weatherCity", city);
    localStorage.setItem("weatherUnits", units);
    localStorage.removeItem("lastWeather");
    weatherInProgress = false;
    refreshWeather();
  }

  var team = settings.TEAM && TEAMS[settings.TEAM.value] ? settings.TEAM.value : myTeam();
  if (team !== myTeam()) {
    localStorage.setItem("team", team);
    // Everything saved so far belongs to the old team
    localStorage.removeItem("finalResult");
    localStorage.removeItem("gameDateKey");
    localStorage.removeItem("lastResult");
    localStorage.removeItem("nextDueAt");
    lastResult = null;
    requestInProgress = false;
    refresh();
    return;
  }

  if (lastResult) {
    sendToWatch(lastResult);
    scheduleNextRefresh(lastResult);
  } else {
    refresh();
  }
});

var SCOREBOARD_URL =
"https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard";

  var LIVE_REFRESH_MS = 60 * 1000;

  var refreshTimer = null;
  var lastResult = null;
  var requestInProgress = false;
  var requestStartedAt = 0;
  var nextDueAt = 0;

  var SIX_HOURS = 6 * 60 * 60 * 1000;

// ESPN abbreviation: [background, accent], as 0xRRGGBB
var TEAMS = {
  ATL: [0x26282A, 0xE03A3E], BOS: [0x007A33, 0xBA9653],
  BKN: [0x000000, 0xFFFFFF], CHA: [0x1D1160, 0x00788C],
  CHI: [0x000000, 0xCE1141], CLE: [0x860038, 0xFDBB30],
  DAL: [0x002B5E, 0x00538C], DEN: [0x0E2240, 0xFEC524],
  DET: [0x1D42BA, 0xC8102E], GS: [0x1D428A, 0xFFC72C],
  HOU: [0x000000, 0xCE1141], IND: [0x002D62, 0xFDBB30],
  LAC: [0x1D428A, 0xC8102E], LAL: [0x552583, 0xFDB927],
  MEM: [0x12173F, 0x5D76A9], MIA: [0x000000, 0x98002E],
  MIL: [0x00471B, 0xEEE1C6], MIN: [0x0C2340, 0x78BE20],
  NO: [0x0C2340, 0xB4975A], NY: [0x006BB6, 0xF58426],
  OKC: [0x002D62, 0xEF3B24], ORL: [0x0077C0, 0xC4CED4],
  PHI: [0x006BB6, 0xED174C], PHX: [0x1D1160, 0xE56020],
  POR: [0x000000, 0xE03A3E], SAC: [0x5A2D81, 0x63727A],
  SA: [0x000000, 0xC4CED4], TOR: [0x000000, 0xCE1141],
  UTAH: [0x002B5C, 0xF9A01B], WSH: [0x071A35, 0xD22630]
};

function myTeam() {
  var team = localStorage.getItem("team");
  return team && TEAMS[team] ? team : "WSH";
}
  var WEEKDAYS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
  var MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN",
"JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

function formatGameTime(date) {
  var h = date.getHours();
  var m = date.getMinutes();
  var mm = m < 10 ? "0" + m : "" + m;

  if (localStorage.getItem("clockFormat") === "24") {
    return (h < 10 ? "0" + h : "" + h) + ":" + mm;
  }

  var suffix = h >= 12 ? "PM" : "AM";
  h = h % 12;
  if (h === 0) h = 12;
  return h + ":" + mm + " " + suffix;
}

function formatGameDay(date) {
  return WEEKDAYS[date.getDay()] + " " + MONTHS[date.getMonth()] + " " + date.getDate();
}

function periodLabel(period) {
  if (period <= 4) return "Q" + period;
  if (period === 5) return "OT";
  return (period - 4) + "OT";
}

function recordOf(team) {
  var list = team.records || [];
  var i;

  for (i = 0; i < list.length; i++) {
    if (list[i].type === "total" && list[i].summary) return list[i].summary;
  }

  return list.length && list[0].summary ? list[0].summary : "";
}

function loadStoredFinal() {
  var raw = localStorage.getItem("finalResult");
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch (e) {
    return null;
  }
}

function yyyymmdd(date) {
  var month = String(date.getMonth() + 1);
  var day = String(date.getDate());

  if (month.length < 2) month = "0" + month;
  if (day.length < 2) day = "0" + day;

  return String(date.getFullYear()) + month + day;
}

function findTeamEvent(data, team) {
  var events = data.events || [];
  var i;
  var j;
  var competitors;

  for (i = 0; i < events.length; i++) {
    if (!events[i].competitions || !events[i].competitions.length) {
      continue;
    }

    competitors = events[i].competitions[0].competitors || [];

    for (j = 0; j < competitors.length; j++) {
      if (competitors[j].team && competitors[j].team.abbreviation === team) {
        return events[i];
      }
    }
  }

  return null;
}

function normalizeEvent(event, team) {
  var competition = event.competitions[0];
  var teams = competition.competitors || [];
  var mine = null;
  var opponent = null;
  var statusInfo = competition.status || {};
  var status = statusInfo.type || {};
  var i;
  var state;
  var detail;
  var context = "";
  var label;
  var start;

  for (i = 0; i < teams.length; i++) {
    if (!teams[i].team) continue;

    if (teams[i].team.abbreviation === team) {
      mine = teams[i];
    } else {
      opponent = teams[i];
    }
  }

  if (!mine || !opponent) return null;

  if (status.state === "in") {
    state = "live";
    detail = status.shortDetail || "LIVE";
    label = ((status.name || "") + " " + (status.description || "") + " " +
    (status.detail || "")).toLowerCase();

    if (label.indexOf("half") !== -1) {
      context = "HALFTIME";
    } else if (label.indexOf("end of") !== -1) {
      context = "END " + periodLabel(statusInfo.period || 1);
    } else {
      context = periodLabel(statusInfo.period || 1) + " " + (statusInfo.displayClock || "");
    }
  } else if (status.completed === true) {
    state = "final";
    detail = "FINAL";
    context = "FINAL";
  } else {
    state = "scheduled";
    detail = status.detail || event.date || "UPCOMING";
    start = new Date(event.date);

    if (!isNaN(start.getTime())) {
      context = start.toDateString() === new Date().toDateString()
      ? formatGameTime(start)
      : formatGameDay(start);
    }
  }

  var wRec = recordOf(mine);
  var oRec = recordOf(opponent);
  var recordText = "";

  if (state === "scheduled" && wRec && oRec) {
    recordText = wRec + "|" + oRec;
  }

  return {
    state: state,
    wasScore: Number(mine.score || 0),
    opponentScore: Number(opponent.score || 0),
    opponent: opponent.team.abbreviation || "???",
    detail: detail,
    context: context,
    eventId: event.id || "",
    eventDate: event.date || "",
    isHome: mine.homeAway === "home",
    records: recordText
  };
}

function fetchDate(date, callback) {
  var xhr = new XMLHttpRequest();
  var key = typeof date === "string" ? date : yyyymmdd(date);
  var url = SCOREBOARD_URL + "?dates=" + key;

  console.log("REQUEST " + key);
  localStorage.setItem("lastRequestAt", String(Date.now()));

  xhr.open("GET", url, true);
  xhr.timeout = 15000;

  xhr.onload = function () {
    var data;

    if (xhr.status < 200 || xhr.status >= 300) {
      callback(new Error("Scoreboard HTTP " + xhr.status));
      return;
    }

    try {
      data = JSON.parse(xhr.responseText);
    } catch (error) {
      callback(error);
      return;
    }

    callback(null, data);
  };

  xhr.onerror = function () {
    callback(new Error("Scoreboard network error"));
  };

  xhr.ontimeout = function () {
    callback(new Error("Scoreboard request timed out"));
  };

  xhr.send();
}

function finishFinal(result, callback, continueSearch) {
  var prior = loadStoredFinal();
  var startMs;
  var until;

  if (!prior || prior.eventId !== result.eventId) {
    startMs = new Date(result.eventDate).getTime();
    if (isNaN(startMs)) {
      result.finalUntil = Date.now() + SIX_HOURS;
    } else {
      // Keep the final up until 8:30 AM the day after tipoff
      until = new Date(startMs);
      until.setDate(until.getDate() + 1);
      until.setHours(8, 30, 0, 0);
      result.finalUntil = until.getTime();
    }
    localStorage.setItem("finalResult", JSON.stringify(result));
    prior = result;
  }

  if (Date.now() < prior.finalUntil) {
    callback(null, prior);
  } else {
    continueSearch();
  }
}

function getTeamGame(team, callback) {
  var now = new Date();
  var offset = 0;
  var stored = loadStoredFinal();
  var knownKey = localStorage.getItem("gameDateKey");

  if (stored && Date.now() < stored.finalUntil) {
    callback(null, stored);
    return;
  }

  // The finished game's own date can't tell us about the next game
  if (stored && stored.dateKey && stored.dateKey === knownKey) knownKey = null;

  function handle(result) {
    if (result.state === "live" || result.state === "scheduled") {
      localStorage.setItem("gameDateKey", result.dateKey);
      callback(null, result);
      return;
    }

    finishFinal(result, callback, search);
  }

  function search() {
    var date;
    var key;

    if (offset > 7) {
      localStorage.removeItem("gameDateKey");
      callback(null, {
        state: "none",
        wasScore: 0,
        opponentScore: 0,
        opponent: "---",
        detail: "NO GAME FOUND",
        context: "",
        eventId: "",
        eventDate: "",
        isHome: false,
        records: ""
      });
      return;
    }

    date = new Date(now.getTime());
    date.setDate(now.getDate() + offset);
    offset++;
    key = yyyymmdd(date);

    // Skip days up to and including the finished game's day
    if (stored && stored.dateKey && key <= stored.dateKey) {
      search();
      return;
    }

    fetchDate(key, function (error, data) {
      var event;
      var result;

      if (error) {
        callback(error);
        return;
      }

      event = findTeamEvent(data, team);

      if (!event) {
        search();
        return;
      }

      result = normalizeEvent(event, team);

      if (!result) {
        search();
        return;
      }

      result.dateKey = key;
      handle(result);
    });
  }

  // Fast path: we know the game's date, so ask for just that day
  if (knownKey) {
    fetchDate(knownKey, function (error, data) {
      var event;
      var result;

      if (error) {
        callback(error);
        return;
      }

      event = findTeamEvent(data, team);
      result = event ? normalizeEvent(event, team) : null;

      if (result) {
        result.dateKey = knownKey;
        handle(result);
      } else {
        search();
      }
    });
    return;
  }

  search();
}

// Built fresh every time it is sent, so a saved result never shows
// yesterday's wording (date vs. time) after midnight
function contextFor(result) {
  var start;

  if (result.state === "scheduled" && result.eventDate) {
    start = new Date(result.eventDate);
    if (!isNaN(start.getTime())) {
      return start.toDateString() === new Date().toDateString()
      ? formatGameTime(start)
      : formatGameDay(start);
    }
  }

  if (result.state === "final") return "FINAL";

  return result.context || "";
}

var sendSeq = 0;

function sendToWatch(result, stale, attempt, seq) {
  var payload;
  var team = myTeam();

  if (attempt === undefined) {
    sendSeq++;
    seq = sendSeq;
    attempt = 0;
  }

  // a newer message has replaced this one, so don't send stale data
  if (seq !== sendSeq) return;

  payload = {
    GAME_STATE: result.state,
    WAS_SCORE: result.wasScore,
    OPP_SCORE: result.opponentScore,
    OPPONENT: result.opponent,
    GAME_DETAIL: result.detail,
    IS_HOME: result.isHome ? 1 : 0,
    CONTEXT: contextFor(result) || " ",
    STALE: stale ? 1 : 0,
    RECORDS: result.records || " ",
    CLOCK_FORMAT: localStorage.getItem("clockFormat") === "24" ? 24 : 12,
    TEAM: team,
    TEAM_BG: TEAMS[team][0],
    TEAM_ACCENT: TEAMS[team][1]
  };

  console.log("Sending (try " + (attempt + 1) + "): " + JSON.stringify(payload));

  Pebble.sendAppMessage(
    payload,
    function () {
      console.log("Score update delivered");
    },
    function (error) {
      console.log("Watch message failed: " + JSON.stringify(error));

      if (attempt < 4) {
        setTimeout(function () {
          sendToWatch(result, stale, attempt + 1, seq);
        }, (attempt + 1) * 5000);
      }
    }
  );
}

function armTimer(delay) {
  if (refreshTimer !== null) {
    clearTimeout(refreshTimer);
  }

  nextDueAt = Date.now() + delay;
  localStorage.setItem("nextDueAt", String(nextDueAt));
  refreshTimer = setTimeout(refresh, delay);
}

function scheduleNextRefresh(result) {
  var mode = localStorage.getItem("refreshMode") || "live";
  var minutes = parseInt(localStorage.getItem("intervalMinutes"), 10) || 15;
  var DAY = 24 * 60 * 60 * 1000;
  var delay = DAY;
  var untilStart;
  var midnight;
  var toMidnight;

  if (mode === "interval") {
    delay = minutes * 60 * 1000;
  } else if (result && result.state === "live") {
    delay = LIVE_REFRESH_MS;
  } else if (result && result.state === "scheduled" && result.eventDate) {
    untilStart = new Date(result.eventDate).getTime() - Date.now();
    midnight = new Date();
    midnight.setHours(24, 0, 0, 0);
    toMidnight = midnight.getTime() - Date.now() + 60 * 1000;

    if (untilStart <= 0) delay = LIVE_REFRESH_MS;
    else if (untilStart <= 30 * 60 * 1000) delay = Math.max(untilStart, 60 * 1000);
    else delay = Math.min(untilStart - 30 * 60 * 1000, toMidnight);
  } else if (result && result.state === "final" && result.finalUntil) {
    delay = Math.max(result.finalUntil - Date.now() + 1000, 60 * 1000);
  } else if (result && result.state === "none") {
    delay = 3 * DAY;
  }

  armTimer(delay);
}

// Returns null when there is nothing trustworthy saved
function loadSavedState() {
  var raw = localStorage.getItem("lastResult");
  var requestAt = parseInt(localStorage.getItem("lastRequestAt"), 10);
  var due = parseInt(localStorage.getItem("nextDueAt"), 10);
  var result;

  if (!raw || isNaN(requestAt) || isNaN(due)) return null;
  if (requestAt > Date.now() + 60000) return null;

  try {
    result = JSON.parse(raw);
  } catch (e) {
    return null;
  }

  if (!result || !result.state) return null;

  return { result: result, due: due };
}

function startup() {
  var saved = loadSavedState();
  var now = Date.now();

  if (!saved) {
    console.log("STARTUP: no saved data, full search");
    refresh();
    return;
  }

  if (saved.result.state === "live" || now >= saved.due) {
    console.log("STARTUP: saved data is live or due, refreshing");
    refresh();
    return;
  }

  console.log("STARTUP: using saved data, next request in " +
  Math.round((saved.due - now) / 1000) + "s");
  lastResult = saved.result;
  sendToWatch(lastResult);
  armTimer(saved.due - now);
}

function refresh() {
  if (requestInProgress && Date.now() - requestStartedAt < 30000) return;

  requestInProgress = true;
  requestStartedAt = Date.now();

  // Safety net: if this request never comes back, try again soon
  armTimer(lastResult && lastResult.state === "live" ? LIVE_REFRESH_MS : 2 * 60 * 1000);

  var team = myTeam();

  getTeamGame(team, function (error, result) {
    requestInProgress = false;

    // The team was changed while this request was out
    if (team !== myTeam()) return;

    if (error) {
      console.log("Scoreboard error: " + String(error));

      if (lastResult) {
        sendToWatch(lastResult, true);
        armTimer(lastResult.state === "live" ? LIVE_REFRESH_MS : 5 * 60 * 1000);
      } else {
        armTimer(2 * 60 * 1000);
      }
      return;
    }

    lastResult = result;
    localStorage.setItem("lastResult", JSON.stringify(result));
    sendToWatch(result);
    scheduleNextRefresh(result);
  });
}

// Weather from Open-Meteo (no API key). Only the city typed in settings is
// sent; the device location is never used.

var GEOCODE_URL = "https://geocoding-api.open-meteo.com/v1/search";
var FORECAST_URL = "https://api.open-meteo.com/v1/forecast";
var WEATHER_REFRESH_MS = 30 * 60 * 1000;
var WEATHER_RETRY_MS = 10 * 60 * 1000;

var weatherTimer = null;
var weatherDueAt = 0;
var weatherInProgress = false;
var weatherSeq = 0;

var US_STATES = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California",
  CO: "Colorado", CT: "Connecticut", DE: "Delaware", DC: "District of Columbia",
  FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois",
  IN: "Indiana", IA: "Iowa", KS: "Kansas", KY: "Kentucky", LA: "Louisiana",
  ME: "Maine", MD: "Maryland", MA: "Massachusetts", MI: "Michigan",
  MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana",
  NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey",
  NM: "New Mexico", NY: "New York", NC: "North Carolina", ND: "North Dakota",
  OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania",
  RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota",
  TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont", VA: "Virginia",
  WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming"
};

function weatherCity() {
  return localStorage.getItem("weatherCity") || "";
}

function weatherUnits() {
  return localStorage.getItem("weatherUnits") === "C" ? "C" : "F";
}

// Lowercase letters only, so "D.C." and "dc" compare equal
function squash(text) {
  return String(text || "").toLowerCase().replace(/[^a-z]/g, "");
}

function getJSON(url, callback) {
  var xhr = new XMLHttpRequest();

  xhr.open("GET", url, true);
  xhr.timeout = 15000;

  xhr.onload = function () {
    var data;

    if (xhr.status < 200 || xhr.status >= 300) {
      callback(new Error("HTTP " + xhr.status));
      return;
    }

    try {
      data = JSON.parse(xhr.responseText);
    } catch (error) {
      callback(error);
      return;
    }

    callback(null, data);
  };

  xhr.onerror = function () {
    callback(new Error("network error"));
  };

  xhr.ontimeout = function () {
    callback(new Error("timed out"));
  };

  xhr.send();
}

// "City" or "City, State/Country". Calls back with null if nothing matched.
function geocode(city, callback) {
  var cached = null;
  var comma = city.indexOf(",");
  var name = (comma === -1 ? city : city.slice(0, comma)).trim();
  var qualifier = comma === -1 ? "" : city.slice(comma + 1).trim();
  var wanted = [];

  try {
    cached = JSON.parse(localStorage.getItem("weatherPlace"));
  } catch (e) {
    cached = null;
  }

  if (cached && cached.city === city) {
    callback(null, cached);
    return;
  }

  if (qualifier) {
    wanted.push(squash(qualifier));
    if (US_STATES[qualifier.toUpperCase()]) wanted.push(squash(US_STATES[qualifier.toUpperCase()]));
    if (qualifier.toUpperCase() === "DC") wanted.push("washingtondc");
  }

  getJSON(GEOCODE_URL + "?name=" + encodeURIComponent(name) + "&count=10&language=en&format=json",
    function (error, data) {
      var results;
      var place;
      var i;
      var j;
      var fields;

      if (error) {
        callback(error);
        return;
      }

      results = data.results || [];
      if (!results.length) {
        callback(null, null);
        return;
      }

      place = results[0];

      search:
      for (i = 0; i < results.length; i++) {
        fields = [squash(results[i].admin1), squash(results[i].country), squash(results[i].country_code)];
        for (j = 0; j < wanted.length; j++) {
          if (fields[0].indexOf(wanted[j]) === 0 || fields[1].indexOf(wanted[j]) === 0 ||
              fields[2] === wanted[j]) {
            place = results[i];
            break search;
          }
        }
      }

      console.log("Weather city: " + place.name + ", " + (place.admin1 || "") + ", " + (place.country_code || ""));

      place = { city: city, lat: place.latitude, lon: place.longitude };
      localStorage.setItem("weatherPlace", JSON.stringify(place));
      callback(null, place);
    });
}

// WMO weather code to the watch's icon number (isDay 0 = after sunset: moon instead of sun)
function weatherIcon(code, isDay) {
  var night = isDay === 0;
  if (code <= 1) return night ? 7 : 0;         // clear
  if (code === 2) return night ? 8 : 1;        // partly cloudy
  if (code === 3) return 2;                    // cloudy
  if (code === 45 || code === 48) return 3;    // fog
  if (code >= 95) return 6;                    // thunderstorm
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 5;  // snow
  return 4;                                    // drizzle, rain, showers
}

// First Unix time (seconds) in the list that's still ahead, or 0
function nextAfterNow(times) {
  var now = Date.now() / 1000;
  var i;

  if (!times) return 0;
  for (i = 0; i < times.length; i++) {
    if (typeof times[i] === "number" && times[i] > now) return times[i];
  }
  return 0;
}

// weather === null tells the watch to hide the weather
function sendWeather(weather, attempt, seq) {
  var payload;

  if (attempt === undefined) {
    weatherSeq++;
    seq = weatherSeq;
    attempt = 0;
  }

  if (seq !== weatherSeq) return;

  payload = weather
  ? { WEATHER_TEMP: weather.temp, WEATHER_ICON: weather.icon, WEATHER_UNITS: weather.units,
      SUN_RISE: weather.rise || 0, SUN_SET: weather.set || 0 }
  : { WEATHER_TEMP: 0, WEATHER_ICON: -1, WEATHER_UNITS: weatherUnits(), SUN_RISE: 0, SUN_SET: 0 };

  console.log("Sending weather (try " + (attempt + 1) + "): " + JSON.stringify(payload));

  Pebble.sendAppMessage(
    payload,
    function () {},
    function (error) {
      console.log("Weather message failed: " + JSON.stringify(error));

      if (attempt < 4) {
        setTimeout(function () {
          sendWeather(weather, attempt + 1, seq);
        }, (attempt + 1) * 5000);
      }
    }
  );
}

function armWeatherTimer(delay) {
  if (weatherTimer !== null) {
    clearTimeout(weatherTimer);
    weatherTimer = null;
  }

  if (delay === null) {
    weatherDueAt = Infinity;
    return;
  }

  weatherDueAt = Date.now() + delay;
  weatherTimer = setTimeout(refreshWeather, delay);
}

function refreshWeather() {
  var city = weatherCity();
  var units = weatherUnits();

  if (!city) {
    armWeatherTimer(null);
    sendWeather(null);
    return;
  }

  if (weatherInProgress) return;
  weatherInProgress = true;

  // Safety net: if a request never comes back, try again later
  armWeatherTimer(WEATHER_RETRY_MS);

  geocode(city, function (error, place) {
    if (city !== weatherCity()) return;

    if (error) {
      weatherInProgress = false;
      console.log("Weather geocode error: " + String(error));
      return;
    }

    if (!place) {
      weatherInProgress = false;
      console.log("Weather: no city found for \"" + city + "\"");
      armWeatherTimer(null);
      sendWeather(null);
      return;
    }

    getJSON(FORECAST_URL + "?latitude=" + place.lat + "&longitude=" + place.lon +
      "&current=temperature_2m,weather_code,is_day" +
      "&daily=sunrise,sunset&timeformat=unixtime&timezone=auto&forecast_days=2" +
      "&temperature_unit=" +
      (units === "C" ? "celsius" : "fahrenheit"),
      function (error, data) {
        var current;
        var weather;

        // Settings changed while this request was out
        if (city !== weatherCity() || units !== weatherUnits()) return;

        weatherInProgress = false;
        current = data && data.current;

        if (error || !current || typeof current.temperature_2m !== "number") {
          console.log("Weather error: " + String(error || "no current conditions"));
          return;
        }

        weather = {
          city: city,
          units: units,
          temp: Math.round(current.temperature_2m),
          icon: weatherIcon(current.weather_code, current.is_day),
          rise: nextAfterNow(data.daily && data.daily.sunrise),
          set: nextAfterNow(data.daily && data.daily.sunset),
          at: Date.now()
        };

        localStorage.setItem("lastWeather", JSON.stringify(weather));
        sendWeather(weather);
        armWeatherTimer(WEATHER_REFRESH_MS);
      });
  });
}

// Resend recent saved weather, or fetch new weather if there is none
function syncWeather() {
  var saved = null;
  var age;

  try {
    saved = JSON.parse(localStorage.getItem("lastWeather"));
  } catch (e) {
    saved = null;
  }

  age = saved ? Date.now() - saved.at : Infinity;

  // Caches from before sunrise/sunset support have no rise time, so fetch fresh
  if (saved && saved.city === weatherCity() && saved.units === weatherUnits() &&
      typeof saved.rise === "number" && age >= 0 && age < WEATHER_REFRESH_MS) {
    sendWeather(saved);
    armWeatherTimer(WEATHER_REFRESH_MS - age);
  } else {
    refreshWeather();
  }
}

Pebble.addEventListener("ready", function () {
  console.log("NBA watchface companion ready");
  startup();
  syncWeather();
});

Pebble.addEventListener("appmessage", function (event) {
  var kind = event.payload ? event.payload.REFRESH_NOW : undefined;
  var overdue = Date.now() >= nextDueAt - 5000;

  console.log("From watch: " + JSON.stringify(event.payload) + " overdue=" + overdue);

  if (overdue || !lastResult) {
    refresh();
  } else if (kind === 1) {
    // watch reconnected: just resend what we have, no request
    sendToWatch(lastResult);
  }

  if (kind === 1 || Date.now() >= weatherDueAt) syncWeather();
});
