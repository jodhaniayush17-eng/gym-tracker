# Gym Tracker

Personal workout tracker that runs in the browser (phone and PC). No login and no server: data is saved on the device.

## Features
- **Home**: today's planned workout with its muscle map and a ▶ Start button, today's cardio, a week strip, weekly stats and quick body-weight entry.
- **Workout session**: after Start, a workout timer runs and exercises appear one at a time (Previous / Next, or tap a chip to jump). Tick ✓ for each set; blank fields are filled from last time's weight and the target reps. The **rest timer starts only when you tap "Start rest"**. Finish shows a summary with duration, sets, volume and new PRs.
- **⇄ Swap**: if a machine is busy, pick another exercise that trains the same muscle. You can filter by the equipment that's free and choose whether to update the preset too.
- **Muscle map**: front and back views. Target muscles show in red, assisting muscles in orange.
- **Cardio section**: a live stopwatch (Start → Stop & save, then add km, steps and kcal) or manual entry. It's linked by date to that day's strength workout and shows total active time.
- **Progress**: graphs of heaviest set and estimated 1RM for each exercise, a PR table, and history with workout durations.
- **More**: Plan (weekly schedule, presets, custom exercises), Body weight, Export and Settings.
- **Export**: choose a date range and press one button to get an `.xlsx` file. **Daily Report** combines workout and cardio for each day; **Sessions** lists every strength and cardio session with start/end times. It also includes Workout Log, Cardio, Body Weight and PRs.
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
