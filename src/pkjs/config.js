module.exports = [
  {
    "type": "heading",
    "defaultValue": "NBA Watchface"
  },
  {
    "type": "section",
    "items": [
      {
        "type": "heading",
        "defaultValue": "Team"
      },
      {
        "type": "select",
        "messageKey": "TEAM",
        "label": "Favorite Team",
        "defaultValue": "WSH",
        "options": [
          { "label": "Atlanta Hawks", "value": "ATL" },
          { "label": "Boston Celtics", "value": "BOS" },
          { "label": "Brooklyn Nets", "value": "BKN" },
          { "label": "Charlotte Hornets", "value": "CHA" },
          { "label": "Chicago Bulls", "value": "CHI" },
          { "label": "Cleveland Cavaliers", "value": "CLE" },
          { "label": "Dallas Mavericks", "value": "DAL" },
          { "label": "Denver Nuggets", "value": "DEN" },
          { "label": "Detroit Pistons", "value": "DET" },
          { "label": "Golden State Warriors", "value": "GS" },
          { "label": "Houston Rockets", "value": "HOU" },
          { "label": "Indiana Pacers", "value": "IND" },
          { "label": "LA Clippers", "value": "LAC" },
          { "label": "Los Angeles Lakers", "value": "LAL" },
          { "label": "Memphis Grizzlies", "value": "MEM" },
          { "label": "Miami Heat", "value": "MIA" },
          { "label": "Milwaukee Bucks", "value": "MIL" },
          { "label": "Minnesota Timberwolves", "value": "MIN" },
          { "label": "New Orleans Pelicans", "value": "NO" },
          { "label": "New York Knicks", "value": "NY" },
          { "label": "Oklahoma City Thunder", "value": "OKC" },
          { "label": "Orlando Magic", "value": "ORL" },
          { "label": "Philadelphia 76ers", "value": "PHI" },
          { "label": "Phoenix Suns", "value": "PHX" },
          { "label": "Portland Trail Blazers", "value": "POR" },
          { "label": "Sacramento Kings", "value": "SAC" },
          { "label": "San Antonio Spurs", "value": "SA" },
          { "label": "Toronto Raptors", "value": "TOR" },
          { "label": "Utah Jazz", "value": "UTAH" },
          { "label": "Washington Wizards", "value": "WSH" }
        ]
      }
    ]
  },
  {
    "type": "section",
    "items": [
      {
        "type": "heading",
        "defaultValue": "Weather"
      },
      {
        "type": "input",
        "messageKey": "WEATHER_CITY",
        "label": "City",
        "defaultValue": "",
        "description":
          "<strong>Format matters.</strong> Use <strong>City, State</strong> or " +
          "<strong>City, Country</strong>, with a comma.<br>" +
          "&#10004; Washington, DC &nbsp; &#10004; Paris, FR &nbsp; &#10004; Springfield, IL<br>" +
          "&#10008; washington dc (no comma, so the city isn't found)<br>" +
          "Leave blank to hide the weather. Your location is never used.",
        "attributes": {
          "placeholder": "e.g. Washington, DC"
        }
      },
      {
        "type": "radiogroup",
        "messageKey": "WEATHER_UNITS",
        "label": "Temperature",
        "defaultValue": "F",
        "options": [
          { "label": "°F (Fahrenheit)", "value": "F" },
          { "label": "°C (Celsius)", "value": "C" }
        ]
      }
    ]
  },
  {
    "type": "section",
    "items": [
      {
        "type": "heading",
        "defaultValue": "Score Updates"
      },
      {
        "type": "radiogroup",
        "messageKey": "REFRESH_MODE",
        "label": "Update Mode",
        "defaultValue": "live",
        "description": "Live checks every minute during a game. Interval checks on a fixed schedule.",
        "options": [
          { "label": "Live scores", "value": "live" },
          { "label": "Fixed interval", "value": "interval" }
        ]
      },
      {
        "type": "select",
        "messageKey": "INTERVAL_MIN",
        "label": "Interval",
        "defaultValue": "15",
        "options": [
          { "label": "Every 5 minutes", "value": "5" },
          { "label": "Every 15 minutes", "value": "15" },
          { "label": "Every 30 minutes", "value": "30" },
          { "label": "Every hour", "value": "60" }
        ]
      },
      {
        "type": "section",
        "items": [
          {
            "type": "heading",
            "defaultValue": "Clock"
          },
          {
            "type": "radiogroup",
            "messageKey": "CLOCK_FORMAT",
            "label": "Time Format",
            "defaultValue": "12",
            "options": [
              { "label": "12-hour (with AM/PM)", "value": "12" },
              { "label": "24-hour", "value": "24" }
            ]
          }
        ]
      },
    ]
  },
  {
    "type": "submit",
    "defaultValue": "Save Settings"
  }
];
