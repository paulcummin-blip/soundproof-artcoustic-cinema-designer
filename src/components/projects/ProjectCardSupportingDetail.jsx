import React, { useSyncExternalStore } from 'react';
import { formatProjectCardAge } from '@/components/utils/projectAge';

// All mounted card labels share one local clock. It stops when the grid unmounts.
const listeners = new Set();
let now = null;
let timer;
const getNow = () => now;
function subscribe(listener) {
  if (!listeners.size) {
    now = Date.now();
    timer = setInterval(() => {
      now = Date.now();
      listeners.forEach(notify => notify());
    }, 60_000);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) {
      clearInterval(timer);
      now = null;
    }
  };
}

export default function ProjectCardSupportingDetail({ createdDate, targetSpl, color }) {
  const clock = useSyncExternalStore(subscribe, getNow, getNow);
  const age = formatProjectCardAge(createdDate, clock ?? Date.now());
  const detail = [targetSpl == null ? null : `Target SPL ${targetSpl} dB`, age && `Age: ${age}`]
    .filter(Boolean).join(' · ');
  if (!detail) return null;
  return <div style={{ fontSize: 12, color, fontWeight: 400, lineHeight: 1.4 }}>{detail}</div>;
}