import React from 'react';

/**
 * The one two-column arrangement shared by the LCR, Surround and Overhead panels.
 *
 *   left  — loudspeaker model, SPL @ RSP, amplifier power, Minimum / Recommended
 *           and the RP22 result.
 *   right — group configuration, acoustic centre height, individual loudspeaker
 *           controls, placement adjustments and reset controls.
 *
 * The columns follow the width of the panel itself (not the browser window), so
 * Split View stacks them exactly as a narrow window would. Presentation only.
 */
export default function LoudspeakerGroupLayout({ left, right }) {
  return (
    <div className="loudspeaker-group p-2">
      <div className="loudspeaker-group-grid">
        <div className="loudspeaker-group-col" data-column="performance">{left}</div>
        <div className="loudspeaker-group-col" data-column="configuration">{right}</div>
      </div>
    </div>
  );
}