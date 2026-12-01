# Gym Tracker

Personal workout tracker that runs in the browser (phone and PC). No login and no server: data is saved on the device.

## Features
- **Today**: the workout for the day loads automatically from your weekly schedule. Log kg and reps for each set and tick ✓ to mark a set done; blank fields are filled from last time's weight and the target reps. "Last time" and your PR are shown for each exercise.
- **⇄ Swap**: if a machine is busy, pick another exercise that trains the same muscle. You can filter by the equipment that's free and choose whether to update the preset too.
- **Muscle map**: front and back views. Target muscles show in red, assisting muscles in orange.
- **Rest timer**: starts on its own when you tick a set (default 90 s, set in Export → Settings). It beeps and vibrates when rest is over.
- **Cardio and steps**: log type, minutes, km, steps and kcal for any day, including rest days.
- **Plan**: an editable weekly schedule, presets you can create, duplicate or edit, and custom exercises.
- **Progress**: graphs of heaviest set and estimated 1RM for each exercise, a PR table, a 14-day steps chart, and history.
- **Body**: body weight log with a chart and 7-day average.
- **Export**: choose a date range and press one button to get an `.xlsx` file with five sheets (Workout Log, Daily Summary, Cardio, Body Weight, PRs).
- **Backup and restore**: a JSON file you can use to move data between devices.

## Run it
- **On a PC:** double-click `index.html`. Everything works, but offline install needs the server option below.
- **With a local server (recommended):** run `node serve.js`, then open http://localhost:5173.
  The "Network" URL it prints opens the app on your phone over the same Wi-Fi.
- **Phone, anywhere:** put this folder on free static hosting such as GitHub Pages or Netlify Drop, open the URL on your phone,
  then use **Add to Home Screen**. It works offline after the first visit.

> Data is stored separately for each browser and each device. Use Export → Backup/Restore to move data, and back up now and then.

## Files
- `index.html`, `css/style.css`: app shell and styles
- `js/data.js`: exercise library (about 85 exercises) and the default bro-split presets
- `js/anatomy.js`: SVG muscle map
- `js/charts.js`: SVG charts
- `js/app.js`: app logic
- `vendor/xlsx.full.min.js`: SheetJS 0.18.5, used for the Excel export
- `sw.js`, `manifest.webmanifest`: offline support and home-screen install
