# Running Character Clash Arena

## Servers Currently Running

### Backend Server
- **URL**: http://localhost:5000
- **Started**: Via `npx tsx src/app.ts` in server directory
- **Status**: âœ… Running
- **API Endpoints**:
  - POST /api/discover-characters - Topic + count â†’ character list
  - POST /api/get-character-image - Character name + universe â†’ image URL
  - POST /api/simulate-battle - Team 1/Team 2 names â†’ battle result

### Frontend Development Server
- **URL**: http://localhost:3000
- **Started**: Via `npm run dev` in client directory
- **Status**: âœ… Running
- **Framework**: Vite 7.3.8 with React 18 + TypeScript

## How to Access

1. Ensure both terminals are open:
   - Terminal 1: Running backend server (port 5000)
   - Terminal 2: Running frontend (port 3000)

2. Open browser to: http://localhost:3000

3. The application will automatically connect to the backend server

## Manual Server Startup (if needed)

### Backend
```bash
# In character-clash-arena/server directory
npx tsx src/app.ts
# Server starts on port 5000
# Output: "Server running on port 5000"
```

### Frontend
```bash
# In character-clash-arena/client directory
npm run dev
# Frontend starts on port 3000
# Output: "Local: http://localhost:3000"
```

## Troubleshooting

### Port Already in Use (EADDRINUSE)
If port 5000 or 3000 is already occupied:
1. Kill existing node processes: `Get-Process | Where-Object { $_.ProcessName -eq "node" } | Stop-Process -Force`
2. Or change ports in respective config files:
   - Server: modify `PORT` in `server/src/app.ts`
   - Client: modify `port` in `client/vite.config.ts`

### Connection Issues
- Ensure both servers are running before accessing the browser
- Browser should be at http://localhost:3000 (not 5000)
- The frontend app connects to backend at http://localhost:5000 automatically

### No Internet/Wikipedia Issues
- The character discovery service uses Wikipedia API
- If offline or Wikipedia blocked, fallback placeholder images shown
- Battle simulation still works locally with name-based heuristics

## Development Commands

### Client (port 3000)
```bash
cd character-clash-arena/client
npm run dev    # Start Vite dev server
npm run build  # Build for production
npm run lint   # Run ESLint
```

### Server (port 5000)
```bash
cd character-clash-arena/server
npx tsx src/app.ts   # Start with auto-reload
npm run build       # Compile TypeScript
npm start           # Start compiled Node.js server
```

## File Structure Reference

```
character-clash-arena/
â”œâ”€â”€ client/          # React frontend (port 3000)
â”‚   â”œâ”€â”€ package.json
â”‚   â”œâ”€â”€ vite.config.ts
â”‚   â”œâ”€â”€ tsconfig.json
â”‚   â”œâ”€â”€ src/
â”‚       â”œâ”€â”€ App.tsx
â”‚       â”œâ”€â”€ main.tsx
â”‚       â”œâ”€â”€ pages/        # 6 game screens
â”‚       â”œâ”€â”€ components/   # Navbar, CharacterCard, etc.
â”‚       â”œâ”€â”€ store/        # Zustand game state
â”‚       â”œâ”€â”€ services/     # API services
â”‚       â”œâ”€â”€ types/        # TypeScript interfaces
â”‚       â””â”€â”€ styles/       # CSS/Tailwind
â”‚
â”œâ”€â”€ server/          # Express backend (port 5000)
â”‚   â”œâ”€â”€ package.json
â”‚   â”œâ”€â”€ tsconfig.json
â”‚   â”œâ”€â”€ src/
â”‚       â”œâ”€â”€ app.ts
â”‚       â”œâ”€â”€ routes.ts
â”‚       â”œâ”€â”€ services/     # Wikipedia services
â”‚       â”œâ”€â”€ config.ts
â”‚       â””â”€â”€ middleware/
â”‚
â”œâ”€â”€ vercel.json      # Deployment config
â”œâ”€â”€ .gitignore
â”œâ”€â”€ README.md        # Full documentation
â”œâ”€â”€ PROJECT_SUMMARY.md # Project overview
â””â”€â”€ CHANGES_LOG.md     # Change history
```

## Features Verified Working
- âœ… Character generation from topic + count
- âœ… Progressive reveal one at a time
- âœ… Gallery team assignment (no stats displayed)
- âœ… Battle simulation with deterministic results
- âœ… Session persistence (LocalStorage)
- âœ… Page refresh gracefulness
- âœ… New game reset
- âœ… Responsive design (mobile/tablet/desktop)
- âœ… Cyberpunk dark theme UI
- âœ… Only image + name on character cards

The application is fully operational with both servers running. Simply open http://localhost:3000 in your browser to start playing!