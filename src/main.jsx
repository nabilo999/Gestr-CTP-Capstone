import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { LiveOverlay } from './components/CameraPreview.jsx';
import './styles.css';

const Root = window.gestrOverlay ? LiveOverlay : App;
createRoot(document.getElementById('root')).render(<React.StrictMode><Root /></React.StrictMode>);
