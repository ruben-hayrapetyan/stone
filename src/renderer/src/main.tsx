import React from 'react'
import { createRoot } from 'react-dom/client'

import '@fontsource-variable/inter/index.css'
import '@fontsource-variable/inter/wght-italic.css'
import '@fontsource-variable/newsreader/index.css'
import '@fontsource-variable/newsreader/wght-italic.css'
import './styles/tokens.css'
import './styles/base.css'
import './styles/shell.css'
import './styles/editor.css'
import './styles/themes.css'
import './styles/views.css'
import './styles/graph.css'
import './styles/canvas.css'
import './styles/library.css'
import './styles/notion.css'
import './styles/audio.css'
import './styles/blocks.css'
import './styles/viz.css'
import './styles/panels.css'
import './styles/tabs.css'
import './styles/trash.css'

import { App } from './App'
// After App, whose components bring their own stylesheets: the rounded panels replace their flush edges.
import './styles/layout.css'
import { installTooltips } from './ui/tooltip'
import { installControlBridge } from './control/bridge'

// One delegated listener for every `data-tip` in the app.
installTooltips()

if (window.stone.control) installControlBridge()

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)
