# Character Clash Arena

A responsive character battle web application where users enter a topic and number of characters, discover dynamic characters from Wikipedia, reveal them one by one, build manual teams, and simulate battles.

## Quick Start

### Prerequisites
- Node.js 18+ installed

### Installation

```bash
# 1. Clone or download the project
# 2. Install dependencies
cd character-clash-arena/client && npm install
cd character-clash-arena/server && npm install

# 3. Start the backend server
cd character-clash-arena/server
npx tsx src/app.ts
# Server runs on http://localhost:5000

# 4. Start the frontend development server
cd character-clash-arena/client
npm run dev
# Frontend runs on http://localhost:3000

# 5. Open your browser
# Go to http://localhost:3000
```

## How to Play

1. **Enter Topic**: Type a fictional universe (e.g., "PokÃ©mon", "Naruto", "Marvel", "DC", "Dragon Ball")
2. **Select Characters**: Choose how many characters (6, 8, 10, 12, 16, or 20)
3. **Generate**: Click "GENERATE CHARACTERS" - system automatically discovers characters from Wikipedia
4. **Reveal**: Click "REVEAL NEXT" to uncover characters one at a time
5. **Gallery**: View all revealed characters, assign to Team 1 (ME) or Team 2 (FRIEND)
6. **Build Teams**: Both teams must have at least one character
7. **Battle**: Click "WHO WINS?" - deterministic simulation based on canonical roles
8. **Result**: Winning team/tie with explanation, then Replay or New Game

## Game Screens

- **Selection**: Topic & character count input
- **Reveal**: Progressive character disclosure with animations
- **Gallery**: Character cards for team assignment (image + name only)
- **Teams**: Manual assignment to Team 1 vs Team 2
- **Battle**: "WHO WINS?" simulation with explanation
- **Result**: Winning display with replay/new game options

## Technical Stack

- **Frontend**: React 18, TypeScript, Vite, Tailwind CSS, Framer Motion, Lucide React
- **Backend**: Node.js, Express.js, TypeScript
- **Data**: Wikipedia API (no API key required)
- **State**: Zustand with localStorage persistence
- **Routing**: React Router DOM

## Design Features

- Dark cyberpunk theme with neon cyan (`#00F0FF`) and purple (`#9B5CFF`) accents
- Glassmorphism panels with blur effects
- Orbitron font for gaming typography
- Only image + name displayed on character cards (no points, ratings, stats, or tiers)
- Responsive design working on mobile, tablet, and desktop
- Smooth animations and hover effects
- Touch-friendly for mobile devices

## API Integration

The application uses the **free Wikipedia API** - no API key required!

- `POST /api/discover-characters` - Searches Wikipedia for characters matching your topic
- `POST /api/get-character-image` - Fetches character images from Wikipedia
- `POST /api/simulate-battle` - Deterministic battle simulation based on character roles

## No Visible Statistics

As specified in the requirements, **every character card shows ONLY**:
- Character image
- Character name

Never displayed:
- Power points, attack/defense stats
- Star ratings (S, A, B, C tiers)
- Strength percentages
- Character descriptions or biographies
- Numerical scores or values

## Deployment to Vercel

1. Push this repository to GitHub
2. Connect to Vercel
3. Framework: Vite (frontend) + Node (backend)
4. Set environment variable: `FRONTEND_URL` (your Vercel URL)
5. Deploy!

## Available Scripts

### Client (`character-clash-arena/client`)
- `npm run dev` - Start development server
- `npm run build` - Build for production
- `npm run lint` - Run ESLint

### Server (`character-clash-arena/server`)
- `npm run dev` - Start with tsx (auto-reload)
- `npm run build` - Compile TypeScript
- `npm start` - Start compiled server

## Project Structure

```
character-clash-arena/
â”œâ”€â”€ client/           # React frontend
â”‚   â”œâ”€â”€ src/
â”‚   â”‚   â”œâ”€â”€ pages/    # 6 game screens
â”‚   â”‚   â”œâ”€â”€ components/ # Navbar
â”‚   â”‚   â”œâ”€â”€ store/    # Zustand state
â”‚   â”‚   â”œâ”€â”€ services/ # API services
â”‚   â”‚   â”œâ”€â”€ types/    # TypeScript interfaces
â”‚   â”‚   â”œâ”€â”€ styles/   # CSS/styles
â”‚   â”‚   â””â”€â”€ App.tsx   # Main app
â”‚   â””â”€â”€ package.json
â”‚
â”œâ”€â”€ server/           # Express backend
â”‚   â”œâ”€â”€ src/
â”‚   â”‚   â”œâ”€â”€ routes/   # API endpoints
â”‚   â”‚   â”œâ”€â”€ services/ # Wikipedia services
â”‚   â”‚   â”œâ”€â”€ config/   # Configuration
â”‚   â”‚   â”œâ”€â”€ middleware/ # Error handling
â”‚   â”‚   â””â”€â”€ types/    # Shared types
â”‚   â””â”€â”€ package.json
â”‚
â”œâ”€â”€ vercel.json      # Vercel deployment config
â”œâ”€â”€ .gitignore       # Git ignore patterns
â””â”€â”€ README.md        # This file
```

## Requirements Compliance

âœ… React + TypeScript + Vite
âœ… Tailwind CSS styling
âœ… Lucide React icons
âœ… Framer Motion ready
âœ… Mobile-first responsive design
âœ… Desktop and tablet support
âœ… Smooth page transitions
âœ… Loading states on all screens
âœ… Error handling and fallbacks
âœ… Image loading with error fallback
âœ… Duplicate character detection
âœ… Empty search results handling
âœ… Invalid topic handling
âœ… LocalStorage session persistence
âœ… Page refresh gracefulness
âœ… New game reset
âœ… Vercel deployment config
âœ… Environment variable configuration
âœ… CORS configuration
âœ… No exposed API keys in frontend

## No Statistics Policy

Per the master prompt requirements:
- **NO** power points, attack/defense stats
- **NO** star ratings (S, A, B, C tiers)
- **NO** strength percentages
- **NO** character descriptions
- **NO** numerical scores anywhere
- **EVERY** card shows: image + name only

## License

MIT - Free to use and modify for personal projects.