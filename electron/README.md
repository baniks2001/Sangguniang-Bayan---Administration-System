# SB Admin System - Electron App

This Electron app provides a desktop version of the SB Admin System that runs locally on your machine.

## Features

- **Auto-Setup**: Automatically checks and installs Node.js dependencies
- **Background Services**: Backend runs in the background, frontend is displayed
- **Native App Feel**: No browser address bar or menu - looks like a native desktop app
- **Splash Screen**: Shows initialization progress during startup

## Prerequisites

- **Node.js v18+** must be installed on your system
  - Download from: https://nodejs.org
  - The app will prompt you if Node.js is not found

## Running the Electron App

### First Time Setup

1. Open terminal in `admin-site` folder
2. Install Electron dependencies:
   ```bash
   npm install
   ```

### Running in Development Mode

```bash
npm run electron
```

This will:
1. Show a splash screen with progress
2. Check for Node.js
3. Check and install backend dependencies (if needed)
4. Check and install frontend dependencies (if needed)
5. Start the backend server (port 5000)
6. Start the frontend dev server (port 3000)
7. Open the main application window

### Building for Production

To create an installer/distributable:

**Windows:**
```bash
npm run build:win
```

**macOS:**
```bash
npm run build:mac
```

**Linux:**
```bash
npm run build:linux
```

Built files will be in the `dist/` folder.

## How It Works

1. **Main Process** (`electron/main.js`): Controls the application lifecycle
2. **Splash Window**: Shows during initialization with status updates
3. **Main Window**: Displays the React frontend (no browser chrome)
4. **Backend Server**: Express.js server running on localhost:5000
5. **Frontend**: React app served on localhost:3000 (dev) or loaded from build files (production)

## File Structure

```
electron/
├── main.js        # Main Electron process
├── preload.js     # Preload script for secure IPC
├── splash.html    # Splash screen UI
├── icon.png       # Application icon
└── README.md      # This file
```

## Troubleshooting

### App won't start
- Check that Node.js is installed: `node --version`
- Delete `node_modules` folders and run `npm install` manually
- Check `.env` file has correct MongoDB connection string

### Backend won't connect
- Verify MongoDB Atlas connection string in `.env`
- Check your internet connection
- Ensure database IP whitelist includes your current IP

### Frontend shows connection error
- Wait a bit longer - React dev server can take 30+ seconds to start
- Check that ports 3000 and 5000 are not in use by other applications

## Development Tips

- The main window hides the menu bar for a native app feel
- Press `F12` or `Ctrl+Shift+I` to open DevTools for debugging
- The splash screen shows real-time status updates
- Backend logs appear in the terminal where you ran `npm run electron`
