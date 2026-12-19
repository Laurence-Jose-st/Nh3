# Nh3

## Description

A web dashboard that displays live and historical readings from an IoT device. Devices publish sensor values over MQTT (TLS) to a HiveMQ broker, a Node.js backend saves them, and the React website shows them in real time.

The website is built first using a data simulator because the physical IoT device is not available yet. The real device will connect later using the same topics and message format.

## Features

- Sign up and log in
- Add a device with a device code (for example `NH3-123`) and run setup checks (valid code, device online, correct readings and settings)
- Dashboard with the latest value of each sensor, a device Online/Offline badge, and a trend chart
- History page with date filter, data table, and CSV export
- Alerts when a reading goes outside its limits (set by an admin)
- Responsive layout for phone and desktop
- Data simulator for testing without hardware

## Tech Stack

| Layer | Choice |
|---|---|
| MQTT broker | HiveMQ Cloud (MQTT over TLS) |
| Backend | Node.js + Express, `mqtt.js` |
| Live updates | WebSocket (Socket.IO or `ws`) |
| Database | PostgreSQL |
| Authentication | JWT or sessions, passwords hashed with bcrypt |
| Frontend | React (Vite) + Tailwind CSS |
| Charts | Recharts or Chart.js |
| Simulator | Node.js script using `mqtt.js` |
| Hosting | Render (backend), Vercel or Netlify (frontend) |
| Design | Figma |
| Planning | GitHub Issues, Projects, and sprints |

## Project Structure

```
iot-sensor-dashboard/
├── backend/        Node.js + Express API, MQTT subscriber, WebSocket server
├── frontend/       React + Vite + Tailwind website
├── simulator/      Script that publishes fake sensor readings
├── docs/           Wireframes, Figma links, client notes, and user stories
├── .env.example    Environment variable names (no real values)
├── .gitignore
└── README.md
```

## Wireframes

https://www.figma.com/design/Z9tqaFUHmnddpQGfG7fUgo/Sample-Nh3-Website?t=cwvobGl2YqJUwAR5-1
