import Poco from "commodetto/Poco";
import Battery from "embedded:sensor/Battery";
import Message from "pebble/message";

const render = new Poco(screen);

const red = render.makeColor(210, 38, 48);
const white = render.makeColor(255, 255, 255);
const gray = render.makeColor(170, 180, 195);
const dimGray = render.makeColor(110, 120, 135);
const green = render.makeColor(80, 200, 100);
const yellow = render.makeColor(255, 200, 40);
const blue = render.makeColor(80, 160, 255);
const moonColor = render.makeColor(235, 235, 200);
const orange = render.makeColor(255, 140, 40);

// Team colors, replaced by whatever the phone sends (Wizards until then)
let teamAbbr = "WSH";
let background, accent, panel;

function setTeamColors(bgHex, accentHex) {
	const r = (bgHex >> 16) & 0xFF, g = (bgHex >> 8) & 0xFF, b = bgHex & 0xFF;
	background = render.makeColor(r, g, b);
	accent = render.makeColor((accentHex >> 16) & 0xFF, (accentHex >> 8) & 0xFF, accentHex & 0xFF);
	// Panel is the background lightened by 1/8
	panel = render.makeColor(r + ((255 - r) >> 3), g + ((255 - g) >> 3), b + ((255 - b) >> 3));
}
setTeamColors(0x071A35, 0xD22630);

// const font = new render.Font("Bitham-Bold", 42);
const font = new render.Font("Roboto-Bold", 49);
const headerFont = new render.Font("Gothic-Bold", 24);
const bottomFont = new render.Font("Gothic-Bold", 24);
const bottomFontSmall = new render.Font("Gothic-Bold", 18);
const tinyFont = new render.Font("Gothic-Bold", 14);


const months = [
	"JAN", "FEB", "MAR", "APR", "MAY", "JUN",
"JUL", "AUG", "SEP", "OCT", "NOV", "DEC"
];

const weekdays = [
	"SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"
];

let batteryPercent = 100;
let batteryCharging = false;
let bottomText = "LOADING";
let contextText = "LOADING";
let clock24 = false;
let gameState = "none";
let wasScore = 0;
let oppScore = 0;
let oppName = "";

let weatherTemp = 0;
let weatherIcon = -1;		// -1 = no weather to show
let weatherUnits = "F";
let weatherAt = 0;
let sunRise = 0;			// next sunrise / sunset for the weather city, Unix seconds (0 = unknown)
let sunSet = 0;

const battery = new Battery({
	onSample() {
		const sample = this.sample();
		batteryPercent = sample.percent;
		batteryCharging = !!sample.charging;
		draw();
	}
});
const firstSample = battery.sample();
batteryPercent = firstSample.percent;
batteryCharging = !!firstSample.charging;

let stale = false;
let phoneConnected = true;
let writable = false;
let refreshWanted = false;
let lastPingAt = 0;
let lastMessageAt = Date.now();

function requestRefresh(kind) {
	if (!writable) {
		refreshWanted = true;
		return;
	}
	refreshWanted = false;
	try {
		message.write(new Map([["REFRESH_NOW", kind || 1]]));
	} catch (e) {
		console.log("refresh request failed: " + e);
	}
}

const message = new Message({
	// Keys map to IDs by position (10000 + index), so this must match
	// package.json messageKeys exactly, in the same order
	keys: ["GAME_STATE", "WAS_SCORE", "OPP_SCORE", "OPPONENT", "GAME_DETAIL", "IS_HOME", "CONTEXT", "STALE", "RECORDS", "CLOCK_FORMAT", "REFRESH_NOW", "REFRESH_MODE", "INTERVAL_MIN", "TEAM", "TEAM_BG", "TEAM_ACCENT", "WEATHER_CITY", "WEATHER_UNITS", "WEATHER_TEMP", "WEATHER_ICON", "SUN_RISE", "SUN_SET"],
	onReadable() {
		const msg = this.read();

		if (msg.has("GAME_STATE")) {
			const state = msg.get("GAME_STATE");
			const was = msg.get("WAS_SCORE");
			const opp = msg.get("OPP_SCORE");
			const opponent = msg.get("OPPONENT");
			const isHome = msg.get("IS_HOME");
			const context = msg.get("CONTEXT");

			stale = !!msg.get("STALE");

			lastMessageAt = Date.now();

			gameState = state;
			wasScore = was;
			oppScore = opp;
			oppName = opponent;

			const team = msg.get("TEAM");
			if (team) teamAbbr = team;
			const teamBg = msg.get("TEAM_BG");
			const teamAccent = msg.get("TEAM_ACCENT");
			if (teamBg !== undefined && teamAccent !== undefined) setTeamColors(teamBg, teamAccent);

			const clockFormat = msg.get("CLOCK_FORMAT");
			if (clockFormat !== undefined) clock24 = (clockFormat === 24);
			// const records = msg.get("RECORDS");
			// recordsText = (state === "scheduled" && records && records !== " ") ? records : "";

			if (state === "live" || state === "final") {
				bottomText = teamAbbr + " " + was + "-" + opp + " " + opponent;
			} else if (state === "scheduled") {
				const records = msg.get("RECORDS");
				let text = teamAbbr + " " + (isHome ? "vs" : "@") + " " + opponent;
				if (records && records.indexOf("|") !== -1) {
					const parts = records.split("|");
					text = "(" + parts[0] + ") " + text + " (" + parts[1] + ")";
				}
				bottomText = text;
			} else {
				bottomText = "NO GAME";
			}

			contextText = context ? context : "";
			console.log("state=" + state + " context=[" + context + "] stale=" + stale);
		}

		if (msg.has("WEATHER_ICON")) {
			weatherIcon = msg.get("WEATHER_ICON");
			weatherTemp = msg.get("WEATHER_TEMP");
			weatherUnits = msg.get("WEATHER_UNITS") === "C" ? "C" : "F";
			weatherAt = Date.now();
			sunRise = msg.has("SUN_RISE") ? msg.get("SUN_RISE") : 0;
			sunSet = msg.has("SUN_SET") ? msg.get("SUN_SET") : 0;
			console.log("weather=" + weatherTemp + weatherUnits + " icon=" + weatherIcon +
				" rise=" + sunRise + " set=" + sunSet);
		}

		draw();
	},
	onWritable() {
		writable = true;
		if (refreshWanted) requestRefresh();
	},
	onSuspend() {
		writable = false;
	}
});

function connectionChanged() {
	phoneConnected = !!watch.connected.app;
	if (phoneConnected && watch.connected.pebblekit) requestRefresh();
	draw();
}
watch.addEventListener("connected", connectionChanged);
phoneConnected = !!watch.connected.app;


function drawDivider(y) {
	render.fillRectangle(accent, 4, y, render.width - 8, 3);
	render.fillRectangle(white, 4, y + 4, render.width - 8, 1);
}

function quietTimeOn() {
	try {
		return Natives.quietTimeActive() === 1;
	} catch (e) {
		console.log("quiet time check failed: " + e);
		return false;
	}
}

// Muted speaker, 14x14, top-left at (x, y)
function drawQuietIcon(x, y) {
	render.fillRectangle(gray, x + 1, y + 4, 4, 6);
	for (let i = 0; i < 4; i++) {
		render.fillRectangle(gray, x + 5 + i, y + 3 - i, 1, 8 + 2 * i);
	}
	for (let i = 0; i < 7; i++) {
		render.fillRectangle(red, x + 12 - 2 * i, y + 2 * i, 2, 2);
	}
}

const WEATHER_ICON_SIZE = 24;

// Draws a rectangle given in 16x16 icon-grid units, scaled to WEATHER_ICON_SIZE
function iconRect(color, x, y, gx, gy, gw, gh) {
	const s = WEATHER_ICON_SIZE / 16;
	const x0 = Math.round(gx * s), y0 = Math.round(gy * s);
	render.fillRectangle(color, x + x0, y + y0,
		Math.round((gx + gw) * s) - x0, Math.round((gy + gh) * s) - y0);
}

// Cloud, 16x10 grid units, shifted down by dy grid units
function drawCloud(color, x, y, dy) {
	iconRect(color, x, y, 7, dy + 2, 5, 1);
	iconRect(color, x, y, 6, dy + 3, 7, 4);
	iconRect(color, x, y, 2, dy + 5, 6, 2);
	iconRect(color, x, y, 1, dy + 7, 14, 4);
	iconRect(color, x, y, 0, dy + 8, 16, 2);
}

// Weather icons, WEATHER_ICON_SIZE square, top-left at (x, y). Numbers match weatherIcon() in pkjs.
function drawWeatherIcon(id, x, y) {
	if (id === 0) {				// clear
		iconRect(yellow, x, y, 5, 4, 6, 8);
		iconRect(yellow, x, y, 4, 5, 8, 6);
		iconRect(yellow, x, y, 7, 0, 2, 2);
		iconRect(yellow, x, y, 7, 14, 2, 2);
		iconRect(yellow, x, y, 0, 7, 2, 2);
		iconRect(yellow, x, y, 14, 7, 2, 2);
		iconRect(yellow, x, y, 2, 2, 2, 2);
		iconRect(yellow, x, y, 12, 2, 2, 2);
		iconRect(yellow, x, y, 2, 12, 2, 2);
		iconRect(yellow, x, y, 12, 12, 2, 2);
	} else if (id === 1) {		// partly cloudy
		iconRect(yellow, x, y, 2, 1, 5, 7);
		iconRect(yellow, x, y, 1, 2, 7, 5);
		drawCloud(gray, x, y, 4);
	} else if (id === 2) {		// cloudy
		drawCloud(gray, x, y, 2);
	} else if (id === 7) {		// clear night: crescent moon
		iconRect(moonColor, x, y, 5, 1, 5, 2);
		iconRect(moonColor, x, y, 3, 3, 4, 2);
		iconRect(moonColor, x, y, 2, 5, 4, 6);
		iconRect(moonColor, x, y, 3, 11, 4, 2);
		iconRect(moonColor, x, y, 5, 13, 5, 2);
	} else if (id === 8) {		// partly cloudy night: small moon behind a cloud
		iconRect(moonColor, x, y, 3, 0, 4, 1);
		iconRect(moonColor, x, y, 2, 1, 3, 2);
		iconRect(moonColor, x, y, 1, 3, 3, 4);
		drawCloud(gray, x, y, 4);
	} else if (id === 3) {		// fog
		iconRect(gray, x, y, 1, 3, 14, 2);
		iconRect(gray, x, y, 3, 7, 12, 2);
		iconRect(gray, x, y, 1, 11, 14, 2);
	} else {					// cloud with rain, snow or lightning below
		drawCloud(gray, x, y, -2);
		if (id === 4) {
			for (let i = 0; i < 3; i++) {
				iconRect(blue, x, y, 4 + 4 * i, 11, 1, 2);
				iconRect(blue, x, y, 3 + 4 * i, 13, 1, 2);
			}
		} else if (id === 5) {
			iconRect(white, x, y, 2, 11, 2, 2);
			iconRect(white, x, y, 7, 11, 2, 2);
			iconRect(white, x, y, 12, 11, 2, 2);
			iconRect(white, x, y, 4, 14, 2, 2);
			iconRect(white, x, y, 10, 14, 2, 2);
		} else {
			iconRect(yellow, x, y, 8, 9, 2, 3);
			iconRect(yellow, x, y, 6, 11, 3, 2);
			iconRect(yellow, x, y, 6, 13, 2, 3);
		}
	}
}

const SUN_ICON_SIZE = 14;

// Half-sun on the horizon with an arrow above: up = sunrise (orange), down = sunset (yellow)
function drawSunEvent(rising, x, y) {
	const c = rising ? orange : yellow;
	if (rising) {
		render.fillRectangle(c, x + 6, y, 2, 1);
		render.fillRectangle(c, x + 5, y + 1, 4, 1);
		render.fillRectangle(c, x + 4, y + 2, 6, 1);
		render.fillRectangle(c, x + 6, y + 3, 2, 3);
	} else {
		render.fillRectangle(c, x + 6, y, 2, 3);
		render.fillRectangle(c, x + 4, y + 3, 6, 1);
		render.fillRectangle(c, x + 5, y + 4, 4, 1);
		render.fillRectangle(c, x + 6, y + 5, 2, 1);
	}
	render.fillRectangle(c, x + 5, y + 7, 4, 1);
	render.fillRectangle(c, x + 3, y + 8, 8, 1);
	render.fillRectangle(c, x + 2, y + 9, 10, 3);
	render.fillRectangle(c, x, y + 12, SUN_ICON_SIZE, 2);
}

// Next sunrise or sunset that hasn't happened yet: { rising, text } or null
function nextSunEvent() {
	const nowSec = Date.now() / 1000;
	let at = 0, rising = false;
	if (sunRise > nowSec) { at = sunRise; rising = true; }
	if (sunSet > nowSec && (!at || sunSet < at)) { at = sunSet; rising = false; }
	if (!at) return null;

	const d = new Date(at * 1000);
	const h = d.getHours();
	const m = d.getMinutes();
	const hh = clock24 ? (h < 10 ? "0" + h : "" + h) : "" + (h % 12 === 0 ? 12 : h % 12);
	return { rising, text: hh + ":" + (m < 10 ? "0" + m : "" + m) };
}

function draw() {
	const now = new Date();

	const hours = now.getHours();
	const mins = now.getMinutes();
	const mm = mins < 10 ? "0" + mins : "" + mins;
	let time;
	let ampm = "";

	if (clock24) {
		time = (hours < 10 ? "0" + hours : "" + hours) + ":" + mm;
	} else {
		const h12 = hours % 12 === 0 ? 12 : hours % 12;
		time = h12 + ":" + mm;
		ampm = hours < 12 ? "AM" : "PM";
	}

	const date =
	weekdays[now.getDay()] + " " +
	months[now.getMonth()] + " " +
	String(now.getDate());

	const batteryText = batteryPercent + "%" + (batteryCharging ? "+" : "");
	const batteryColor = batteryCharging ? green : (batteryPercent <= 20 ? red : white);

	const timeWidth = render.getTextWidth(time, font);
	const ampmWidth = ampm ? render.getTextWidth(ampm, bottomFontSmall) : 0;
	const ampmGap = ampm ? 4 : 0;
	const clockWidth = timeWidth + ampmGap + ampmWidth;
	const batteryWidth = render.getTextWidth(batteryText, headerFont);

	let bFont = bottomFont;
	if (render.getTextWidth(bottomText, bFont) > render.width - 8) bFont = bottomFontSmall;
	if (render.getTextWidth(bottomText, bFont) > render.width - 8) bFont = tinyFont;

	const bottomWidth = render.getTextWidth(bottomText, bFont);

	// const dim = !phoneConnected || stale;
	const age = Date.now() - lastMessageAt;
	const staleLimit = gameState === "live" ? 10 * 60 * 1000
	: (gameState === "none" ? 4 * 24 * 60 * 60 * 1000 : 30 * 60 * 60 * 1000);
	const isStale = stale || age > staleLimit;
	const dim = !phoneConnected || isStale;

	let shownContext = contextText;
	let contextColor = gray;
	if (!phoneConnected) {
		shownContext = "NO PHONE";
		contextColor = red;
	} else if (isStale) {
		shownContext = "OLD DATA";
		contextColor = red;
	} else if (gameState === "final") {
		contextColor = wasScore > oppScore ? green : (wasScore < oppScore ? red : gray);
	}

	const contextWidth = render.getTextWidth(shownContext, bottomFontSmall);

	// Layout, working up from the bottom
	const bottomY = render.height - bottomFont.height - 6;
	const contextY = bottomY - bottomFontSmall.height - 2;
	const dividerY = contextY - 14;

	render.begin();

	render.fillRectangle(background, 0, 0, render.width, render.height);

	// Header
	render.drawText(date, headerFont, white, 4, 4);
	// render.drawText(batteryText, headerFont, white, render.width - batteryWidth - 4, 4);
	render.drawText(batteryText, headerFont, batteryColor, render.width - batteryWidth - 4, 4);
	// render.fillRectangle(red, 4, headerFont.height + 8, render.width - 8, 2);
	drawDivider(headerFont.height + 8);

	// Time (and weather under it), centered between the two red lines
	const areaTop = headerFont.height + 16;
	const areaBottom = dividerY;
	const showWeather = weatherIcon >= 0 && Date.now() - weatherAt < 3 * 60 * 60 * 1000;
	// Digits leave empty space at the bottom of the font box; this marks where they visually end
	// (also keeps the time's position the same as before the weather row was re-centered)
	const weatherGap = -4;
	const weatherRowHeight = Math.max(WEATHER_ICON_SIZE, bottomFont.height);
	const blockHeight = font.height + (showWeather ? weatherGap + weatherRowHeight : 0);
	const clockX = Math.round((render.width - clockWidth) / 2);
	const clockY = Math.round(areaTop + (areaBottom - areaTop - blockHeight) / 2);

	render.drawText(time, font, white, clockX, clockY);

	if (ampm) {
		render.drawText(
			ampm,
			bottomFontSmall,
			white,
			clockX + timeWidth + ampmGap,
			clockY + font.height - bottomFontSmall.height - 10
		);
	}

	if (showWeather) {
		const weatherText = weatherTemp + "\u00B0" + weatherUnits;
		const weatherTextWidth = render.getTextWidth(weatherText, bottomFont);
		const sun = nextSunEvent();
		const sunTextWidth = sun ? render.getTextWidth(sun.text, bottomFontSmall) : 0;
		const tempGroup = WEATHER_ICON_SIZE + 6 + weatherTextWidth;
		const sunGroup = SUN_ICON_SIZE + 3 + sunTextWidth;
		// With a sun time: equal gaps at the left edge, between the groups and at the right edge
		const gap = sun ? Math.round((render.width - tempGroup - sunGroup) / 3) : 0;
		const weatherX = sun ? gap : Math.round((render.width - tempGroup) / 2);
		// Weather row centered between the bottom of the digits and the lower divider
		const timeBottom = clockY + font.height + weatherGap;
		const weatherY = timeBottom + Math.round((dividerY - timeBottom - weatherRowHeight) / 2);
		drawWeatherIcon(weatherIcon, weatherX, weatherY + Math.round((weatherRowHeight - WEATHER_ICON_SIZE) / 2));
		render.drawText(weatherText, bottomFont, gray, weatherX + WEATHER_ICON_SIZE + 6,
			weatherY + Math.round((weatherRowHeight - bottomFont.height) / 2));

		if (sun) {
			const sunX = weatherX + tempGroup + gap;
			drawSunEvent(sun.rising, sunX, weatherY + Math.round((weatherRowHeight - SUN_ICON_SIZE) / 2));
			render.drawText(sun.text, bottomFontSmall, gray, sunX + SUN_ICON_SIZE + 3,
				weatherY + Math.round((weatherRowHeight - bottomFontSmall.height) / 2));
		}
	}

	if (quietTimeOn()) drawQuietIcon(6, areaTop + 2);

	// Bottom section
	// render.fillRectangle(red, 4, dividerY, render.width - 8, 2);
	drawDivider(dividerY);
	const panelTop = dividerY + 9;
	render.drawRoundRect(4, panelTop, render.width - 8, render.height - panelTop - 2, panel, 8);

	render.drawText(
		shownContext,
		bottomFontSmall,
		contextColor,
		Math.round((render.width - contextWidth) / 2),
					contextY
	);

	const baseColor = dim ? dimGray : white;
	const scoreY = bottomY + Math.round((bottomFont.height - bFont.height) / 2);

	if (gameState === "live" || gameState === "final") {
		const inPlay = gameState === "live";
		const wasColor = dim ? dimGray : ((inPlay && wasScore < oppScore) ? gray : white);
		const oppColor = dim ? dimGray : ((inPlay && oppScore < wasScore) ? gray : white);
		const parts = [
			[teamAbbr + " ", baseColor],
			[String(wasScore), wasColor],
			["-", baseColor],
			[String(oppScore), oppColor],
			[" " + oppName, baseColor]
		];
		let x = Math.round((render.width - bottomWidth) / 2);

		for (let i = 0; i < parts.length; i++) {
			render.drawText(parts[i][0], bFont, parts[i][1], x, scoreY);
			x += render.getTextWidth(parts[i][0], bFont);
		}
	} else {
		render.drawText(
			bottomText,
			bFont,
			baseColor,
			Math.round((render.width - bottomWidth) / 2),
						scoreY
		);
	}



	render.end();
}

watch.addEventListener("minutechange", () => {
	draw();

	const every = gameState === "live" ? 60 * 1000
		: (gameState === "scheduled" ? 5 * 60 * 1000 : 30 * 60 * 1000);
	if (phoneConnected && Date.now() - lastPingAt >= every - 5000) {
		lastPingAt = Date.now();
		console.log("safety ping to phone");
		requestRefresh(2);
	}
});
draw();
