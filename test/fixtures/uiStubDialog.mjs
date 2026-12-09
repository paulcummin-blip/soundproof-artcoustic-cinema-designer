// Passthrough dialog so the dialog BODY renders inline in Node (no portal).
import React from 'react';
const pass = ({ children }) => React.createElement('div', null, children);
export const Dialog = ({ open, children }) => (open ? React.createElement('div', null, children) : null);
export const DialogContent = pass;
export const DialogHeader = pass;
export const DialogTitle = ({ children }) => React.createElement('h2', null, children);