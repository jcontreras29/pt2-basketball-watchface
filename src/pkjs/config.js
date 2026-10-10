module.exports = [
  {
    "type": "heading",
    "defaultValue": "Wizards Watchface"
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
