const { app, BrowserWindow, dialog, ipcMain } = require('electron');
const path = require('path');
const { spawn, exec } = require('child_process');
const fs = require('fs');
const http = require('http');

// Paths
const ROOT_DIR = path.join(__dirname, '..');
const FRONTEND_DIR = path.join(ROOT_DIR, 'frontend');
const BACKEND_DIR = ROOT_DIR;

// Configuration
const BACKEND_PORT = 5000;
const FRONTEND_PORT = 3000;
const MAX_RETRIES = 30;
const RETRY_INTERVAL = 2000;

let mainWindow;
let backendProcess;
let frontendProcess;

// Helper: Check if Node.js is installed
function checkNodeJS() {
  return new Promise((resolve) => {
    exec('node --version', (error, stdout) => {
      if (error) {
        resolve({ installed: false, version: null });
      } else {
        resolve({ installed: true, version: stdout.trim() });
      }
    });
  });
}

// Helper: Check if node_modules exists
function checkNodeModules(targetDir) {
  const nodeModulesPath = path.join(targetDir, 'node_modules');
  return fs.existsSync(nodeModulesPath);
}

// Helper: Run npm install
function runNpmInstall(targetDir, window) {
  return new Promise((resolve, reject) => {
    window.webContents.send('status', { 
      message: `Installing dependencies in ${path.basename(targetDir)}...`,
      type: 'info'
    });

    const npmInstall = spawn('npm', ['install'], {
      cwd: targetDir,
      shell: true,
      stdio: 'pipe'
    });

    let output = '';
    npmInstall.stdout.on('data', (data) => {
      output += data.toString();
      const lines = data.toString().split('\n').filter(line => line.trim());
      if (lines.length > 0) {
        window.webContents.send('status', { 
          message: lines[lines.length - 1],
          type: 'progress'
        });
      }
    });

    npmInstall.stderr.on('data', (data) => {
      output += data.toString();
    });

    npmInstall.on('close', (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`npm install failed with code ${code}\n${output}`));
      }
    });
  });
}

// Helper: Wait for server to be ready
function waitForServer(port, maxRetries = MAX_RETRIES) {
  return new Promise((resolve, reject) => {
    let retries = 0;
    
    const checkServer = () => {
      http.get(`http://localhost:${port}/api/health`, (res) => {
        if (res.statusCode === 200) {
          resolve();
        } else {
          retry();
        }
      }).on('error', retry);
    };

    const retry = () => {
      retries++;
      if (retries >= maxRetries) {
        reject(new Error(`Server on port ${port} did not start in time`));
      } else {
        setTimeout(checkServer, RETRY_INTERVAL);
      }
    };

    checkServer();
  });
}

// Start Backend Server
function startBackend(window) {
  return new Promise((resolve, reject) => {
    window.webContents.send('status', { 
      message: 'Starting Server...',
      type: 'info'
    });

    backendProcess = spawn('node', ['server.js'], {
      cwd: BACKEND_DIR,
      shell: true,
      stdio: 'pipe',
      env: { 
        ...process.env, 
        NODE_ENV: 'development',
        PORT: String(BACKEND_PORT)
      }
    });

    backendProcess.stdout.on('data', (data) => {
      console.log(`[Backend] ${data}`);
      const line = data.toString().trim();
      if (line.includes('SB Admin Server Running')) {
        window.webContents.send('status', { 
          message: 'Server Started/Connected Successfully',
          type: 'success'
        });
      }
    });

    backendProcess.stderr.on('data', (data) => {
      console.error(`[Backend Error] ${data}`);
    });

    backendProcess.on('error', (error) => {
      reject(error);
    });

    // Wait for backend to be ready
    waitForServer(BACKEND_PORT)
      .then(() => resolve())
      .catch(reject);
  });
}

// Start Frontend
function startFrontend(window) {
  return new Promise((resolve, reject) => {
    window.webContents.send('status', { 
      message: 'Starting System.....',
      type: 'info'
    });

    frontendProcess = spawn('npm', ['start'], {
      cwd: FRONTEND_DIR,
      shell: true,
      stdio: 'pipe',
      env: {
        ...process.env,
        BROWSER: 'none', // Prevent browser from opening
        PORT: String(FRONTEND_PORT)
      }
    });

    let serverStarted = false;

    frontendProcess.stdout.on('data', (data) => {
      console.log(`[Frontend] ${data}`);
      const line = data.toString();
      
      // React dev server started
      if (line.includes('Starting the development server') || 
          line.includes('Compiled successfully') ||
          line.includes('Local:')) {
        if (!serverStarted) {
          serverStarted = true;
          window.webContents.send('status', { 
            message: 'System Starting...',
            type: 'success'
          });
          // Give it a moment to fully start
          setTimeout(resolve, 5000);
        }
      }
    });

    frontendProcess.stderr.on('data', (data) => {
      console.error(`[Frontend Error] ${data}`);
    });

    frontendProcess.on('error', (error) => {
      reject(error);
    });

    // Fallback timeout
    setTimeout(() => {
      if (!serverStarted) {
        serverStarted = true;
        resolve();
      }
    }, 30000);
  });
}

// Create Splash Window
function createSplashWindow() {
  const splash = new BrowserWindow({
    width: 500,
    height: 400,
    frame: false,
    alwaysOnTop: true,
    transparent: true,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false
    }
  });

  splash.loadFile(path.join(__dirname, 'splash.html'));
  return splash;
}

// Create Main Window
function createMainWindow() {
  const win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1200,
    minHeight: 700,
    show: false,
    title: 'SB Admin System',
    icon: path.join(FRONTEND_DIR, 'public', 'logo.ico'),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js')
    },
    autoHideMenuBar: true // Hide menu bar for native app feel
  });

  // Remove menu completely for kiosk-like experience
  win.setMenuBarVisibility(false);

  return win;
}

// Main initialization
async function initialize() {
  const splash = createSplashWindow();

  try {
    // Check Node.js
    splash.webContents.send('status', { 
      message: 'Checking Node.js installation...',
      type: 'info'
    });

    const nodeCheck = await checkNodeJS();
    if (!nodeCheck.installed) {
      throw new Error('Node.js is not installed. Please install Node.js v18 or higher from https://nodejs.org');
    }

    splash.webContents.send('status', { 
      message: `Node.js ${nodeCheck.version} found`,
      type: 'success'
    });

    // Check and install backend dependencies
    if (!checkNodeModules(BACKEND_DIR)) {
      splash.webContents.send('status', { 
        message: 'Backend dependencies not found. Installing...',
        type: 'warning'
      });
      await runNpmInstall(BACKEND_DIR, splash);
    } else {
      splash.webContents.send('status', { 
        message: 'Backend dependencies found',
        type: 'success'
      });
    }

    // Check and install frontend dependencies
    if (!checkNodeModules(FRONTEND_DIR)) {
      splash.webContents.send('status', { 
        message: 'Frontend dependencies not found. Installing...',
        type: 'warning'
      });
      await runNpmInstall(FRONTEND_DIR, splash);
    } else {
      splash.webContents.send('status', { 
        message: 'Frontend dependencies found',
        type: 'success'
      });
    }

    // Start backend
    await startBackend(splash);

    // Start frontend
    await startFrontend(splash);

    // Create and show main window
    mainWindow = createMainWindow();
    
    // Load the frontend
    splash.webContents.send('status', { 
      message: 'Loading application...',
      type: 'info'
    });

    // Wait a bit for frontend to be fully ready
    await new Promise(resolve => setTimeout(resolve, 3000));

    mainWindow.loadURL(`http://localhost:${FRONTEND_PORT}`);

    mainWindow.once('ready-to-show', () => {
      splash.close();
      mainWindow.maximize();
      mainWindow.show();
      mainWindow.focus();
    });

    mainWindow.on('closed', () => {
      mainWindow = null;
      // Kill processes when main window is closed
      cleanupProcesses();
      app.quit();
    });

  } catch (error) {
    console.error('Initialization error:', error);
    splash.webContents.send('status', { 
      message: `Error: ${error.message}`,
      type: 'error'
    });
    
    dialog.showErrorBox('Startup Error', error.message);
    
    setTimeout(() => {
      app.quit();
    }, 3000);
  }
}

// App event handlers
app.whenReady().then(initialize);

app.on('window-all-closed', () => {
  // Cleanup processes gracefully
  cleanupProcesses();
  
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    initialize();
  }
});

// Cleanup function
function cleanupProcesses() {
  if (backendProcess) {
    backendProcess.kill('SIGTERM');
    setTimeout(() => {
      if (!backendProcess.killed) backendProcess.kill('SIGKILL');
    }, 2000);
  }
  if (frontendProcess) {
    frontendProcess.kill('SIGTERM');
    setTimeout(() => {
      if (!frontendProcess.killed) frontendProcess.kill('SIGKILL');
    }, 2000);
  }
}

// Cleanup on quit
app.on('before-quit', cleanupProcesses);
app.on('will-quit', cleanupProcesses);

// Handle any uncaught errors
process.on('uncaughtException', (error) => {
  console.error('Uncaught Exception:', error);
  dialog.showErrorBox('Unexpected Error', error.message);
  app.quit();
});
