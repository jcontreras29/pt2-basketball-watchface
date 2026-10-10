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

  refresh();
});

var SCOREBOARD_URL =
"https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard";

var LIVE_REFRESH_MS = 60 * 1000;
var SCHEDULE_REFRESH_MS = 30 * 60 * 1000;

var refreshTimer = null;
var lastResult = null;
var requestInProgress = false;

var SIX_HOURS = 6 * 60 * 60 * 1000;
var NINE_HOURS = 9 * 60 * 60 * 1000;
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

function findWizardsEvent(data) {
  var events = data.events || [];
  var i;
  var j;
  var competitors;

  for (i = 0; i < events.length; i++) {
    if (!events[i].competitions ||
      !events[i].competitions.length) {
      continue;
      }

      competitors = events[i].competitions[0].competitors || [];

    for (j = 0; j < competitors.length; j++) {
      if (competitors[j].team &&
        competitors[j].team.abbreviation === "WSH") {
        return events[i];
        }
    }
  }

  return null;
}

function normalizeEvent(event) {
  var competition = event.competitions[0];
  var teams = competition.competitors || [];
  var wizards = null;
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

    if (teams[i].team.abbreviation === "WSH") {
      wizards = teams[i];
    } else {
      opponent = teams[i];
    }
  }

  if (!wizards || !opponent) return null;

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

  var wRec = recordOf(wizards);
  var oRec = recordOf(opponent);
  var recordText = "";

  if (state === "scheduled" && wRec && oRec) {
    recordText = wRec + "|" + oRec;
  }

  return {
    state: state,
    wasScore: Number(wizards.score || 0),
    opponentScore: Number(opponent.score || 0),
    opponent: opponent.team.abbreviation || "???",
    detail: detail,
    context: context,
    eventId: event.id || "",
    eventDate: event.date || "",
    isHome: wizards.homeAway === "home",
    records: recordText
  };
}

function fetchDate(date, callback) {
  var xhr = new XMLHttpRequest();
  var url = SCOREBOARD_URL + "?dates=" + yyyymmdd(date);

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

function getWizardsGame(callback) {
  var now = new Date();
  var offset = (lastResult && lastResult.state === "live") ? -1 : 0;
  var stored = loadStoredFinal();

  if (stored && Date.now() < stored.finalUntil) {
    callback(null, stored);
    return;
  }

  function checkNextDate() {
    var date;
    var event;
    var result;
    var prior;
    var startMs;

    if (offset > 7) {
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

    fetchDate(date, function (error, data) {
      if (error) {
        callback(error);
        return;
      }

      event = findWizardsEvent(data);

      if (!event) {
        checkNextDate();
        return;
      }

      result = normalizeEvent(event);

      if (!result) {
        checkNextDate();
        return;
      }

      if (result.state === "live" || result.state === "scheduled") {
        callback(null, result);
        return;
      }

      // Final game: show it for 6 hours, then move on to the next game
      prior = loadStoredFinal();

      if (!prior || prior.eventId !== result.eventId) {
        startMs = new Date(result.eventDate).getTime();
        result.finalUntil = isNaN(startMs)
        ? Date.now() + SIX_HOURS
        : Math.min(Date.now() + SIX_HOURS, startMs + NINE_HOURS);
        localStorage.setItem("finalResult", JSON.stringify(result));
        prior = result;
      }

      if (Date.now() < prior.finalUntil) {
        callback(null, prior);
        return;
      }

      checkNextDate();
    });
  }

  checkNextDate();
}

function sendToWatch(result, stale) {
  var payload = {
    GAME_STATE: result.state,
    WAS_SCORE: result.wasScore,
    OPP_SCORE: result.opponentScore,
    OPPONENT: result.opponent,
    GAME_DETAIL: result.detail,
    IS_HOME: result.isHome ? 1 : 0,
    CONTEXT: result.context || " ",
    STALE: stale ? 1 : 0,
    RECORDS: result.records || " ",
    CLOCK_FORMAT: localStorage.getItem("clockFormat") === "24" ? 24 : 12
  };

  console.log("Sending: " + JSON.stringify(payload));

  Pebble.sendAppMessage(
    payload,
    function () {
      console.log("Wizards update delivered");
    },
    function (error) {
      console.log("Watch message failed: " + JSON.stringify(error));
    }
  );
}

function scheduleNextRefresh(result) {
  var mode = localStorage.getItem("refreshMode") || "live";
  var minutes = parseInt(localStorage.getItem("intervalMinutes"), 10) || 15;
  var delay = SCHEDULE_REFRESH_MS;

  if (mode === "interval") {
    delay = minutes * 60 * 1000;
  } else if (result && result.state === "live") {
    delay = LIVE_REFRESH_MS;
  } else if (result && result.state === "scheduled" && result.eventDate) {
    var untilStart = new Date(result.eventDate).getTime() - Date.now();
    if (untilStart <= 0) delay = LIVE_REFRESH_MS;
    else if (untilStart < 30 * 60 * 1000) delay = Math.max(untilStart, 60 * 1000);
    else if (untilStart < 24 * 60 * 60 * 1000) delay = 30 * 60 * 1000;
    else delay = 3 * 60 * 60 * 1000;
  } else if (result && result.state === "final" && result.finalUntil) {
    delay = Math.min(SCHEDULE_REFRESH_MS, Math.max(result.finalUntil - Date.now() + 1000, 60 * 1000));
  }

  if (refreshTimer !== null) {
    clearTimeout(refreshTimer);
  }

  refreshTimer = setTimeout(refresh, delay);
}

function refresh() {
  if (requestInProgress) return;

  requestInProgress = true;

  getWizardsGame(function (error, result) {
    requestInProgress = false;

    if (error) {
      console.log("Scoreboard error: " + String(error));

      if (lastResult) {
        sendToWatch(lastResult, true);
      }

      // scheduleNextRefresh(lastResult);
      if (lastResult) {
        scheduleNextRefresh(lastResult);
      } else {
        if (refreshTimer !== null) clearTimeout(refreshTimer);
        refreshTimer = setTimeout(refresh, 900 * 1000);
      }
      return;
    }

    lastResult = result;
    sendToWatch(result);
    scheduleNextRefresh(result);
  });
}

Pebble.addEventListener("ready", function () {
  console.log("Wizards watchface companion ready");
  refresh();
});

Pebble.addEventListener("appmessage", function (event) {
  if (event.payload && event.payload.REFRESH_NOW) {
    refresh();
  }
});
