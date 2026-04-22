/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./src/**/*.{js,jsx,ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        gov: {
          // Dark Brown Sidebar Colors
          sidebar: {
            900: '#1a1410',  // Darkest brown
            800: '#251c17',  // Dark brown
            700: '#362a22',  // Medium dark brown
            600: '#4a3a30',  // Medium brown
            500: '#5e4a3e',  // Light brown
            400: '#7a6254',  // Lighter brown
            300: '#a89080',  // Muted brown
            200: '#d4c4b8',  // Light muted
            100: '#f0ebe6',  // Very light
          },
          // Clean White/Gray Primary
          white: '#ffffff',
          gray: {
            50: '#fafbfc',
            100: '#f6f7f9',
            200: '#eef0f4',
            300: '#e1e4e8',
            400: '#d1d5da',
            500: '#9ca3af',
            600: '#6b7280',
            700: '#4a5568',
            800: '#2d3748',
            900: '#1a202c',
          },
          // Professional Accent Colors (subtle)
          accent: {
            blue: '#2c5282',
            green: '#276749',
            red: '#c53030',
            amber: '#c05621',
          }
        }
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
      boxShadow: {
        'gov': '0 1px 3px 0 rgba(0, 0, 0, 0.08), 0 1px 2px 0 rgba(0, 0, 0, 0.04)',
        'gov-md': '0 4px 6px -1px rgba(0, 0, 0, 0.08), 0 2px 4px -1px rgba(0, 0, 0, 0.04)',
        'gov-lg': '0 10px 15px -3px rgba(0, 0, 0, 0.08), 0 4px 6px -2px rgba(0, 0, 0, 0.04)',
      }
    },
  },
  plugins: [],
}
