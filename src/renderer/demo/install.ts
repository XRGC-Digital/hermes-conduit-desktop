// Runs before the app's first module, which reads `window.conduit` as it loads.
import { createDemoBridge } from './bridge'
import { BOTS } from './data'
import { setSpeechOutput, speechOutput } from '../src/state/speechOutput'

window.conduit = createDemoBridge()

// A demo call's replies are read aloud by the browser's own voice: there's no Hermes to speak them.
try {
  for (const bot of BOTS) if (speechOutput(bot.name) === 'hermes') setSpeechOutput(bot.name, 'computer')
} catch {
  // No storage: the call shows the replies without reading them.
}

// Prototype: a generated picture stands in for the stored copy.
;(globalThis as { __demoWallpapers?: Record<number, string> }).__demoWallpapers = { 1: 'url("data:image/svg+xml;utf8,%3Csvg%20xmlns%3D%27http%3A//www.w3.org/2000/svg%27%20viewBox%3D%270%200%201600%20900%27%20preserveAspectRatio%3D%27xMidYMid%20slice%27%3E%3Cdefs%3E%3ClinearGradient%20id%3D%27s%27%20x1%3D%270%27%20y1%3D%270%27%20x2%3D%270%27%20y2%3D%271%27%3E%3Cstop%20offset%3D%270%27%20stop-color%3D%27%232b1b5e%27/%3E%3Cstop%20offset%3D%27.55%27%20stop-color%3D%27%23c2557a%27/%3E%3Cstop%20offset%3D%271%27%20stop-color%3D%27%23f6b26b%27/%3E%3C/linearGradient%3E%3CradialGradient%20id%3D%27o%27%20cx%3D%27.7%27%20cy%3D%27.55%27%20r%3D%27.25%27%3E%3Cstop%20offset%3D%270%27%20stop-color%3D%27%23fff3c4%27/%3E%3Cstop%20offset%3D%271%27%20stop-color%3D%27%23fff3c4%27%20stop-opacity%3D%270%27/%3E%3C/radialGradient%3E%3C/defs%3E%3Crect%20width%3D%271600%27%20height%3D%27900%27%20fill%3D%27url%28%23s%29%27/%3E%3Crect%20width%3D%271600%27%20height%3D%27900%27%20fill%3D%27url%28%23o%29%27/%3E%3Ccircle%20cx%3D%271120%27%20cy%3D%27500%27%20r%3D%2770%27%20fill%3D%27%23fff1c0%27/%3E%3Cpath%20d%3D%27M0%20620%20L220%20470%20L420%20600%20L650%20420%20L900%20610%20L1180%20480%20L1400%20600%20L1600%20520%20V900%20H0Z%27%20fill%3D%27%234a2f6e%27/%3E%3Cpath%20d%3D%27M0%20720%20Q300%20600%20620%20700%20T1250%20690%20T1600%20710%20V900%20H0Z%27%20fill%3D%27%232c1c4d%27/%3E%3Cpath%20d%3D%27M0%20820%20Q400%20740%20800%20810%20T1600%20800%20V900%20H0Z%27%20fill%3D%27%23160f2e%27/%3E%3C/svg%3E")'.slice(5, -2) }
