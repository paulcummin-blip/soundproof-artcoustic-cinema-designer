/**
 * TechnicalLevelBadge.jsx
 * ------------------------
 * The Technical Report parameter card's level badge.
 *
 * It is NOT a second pill: it delegates to the canonical RP22GradingPill and
 * takes the ONE printed pill presentation from rp22PillAuthority.js, so an
 * achieved level prints at exactly the same physical size here as it does in
 * the ADI Design Highlights, the RP22 Performance Overview, the per-seat
 * results and every other report consumer.
 *
 * The previous local sizes (38x28 px at 12 pt, and 26x18 px at 8 pt for the
 * seat grid, further overridden to 36x24 px at 11 pt by the print stylesheet)
 * were the reason the same level appeared at different sizes on different
 * pages. No local dimension remains: the authority states the box, the type and
 * the border, and the approved grade tokens state the colours.
 *
 * `size` is accepted for call-site compatibility and no longer selects a
 * geometry — there is one printed pill size. A dense seat grid that no longer
 * fits reflows through the existing pagination authority rather than shrinking
 * the pill.
 */

import React from "react";
import RP22GradingPill from "@/components/ui/RP22GradingPill";

export default function TechnicalLevelBadge({ level }) {
  return <RP22GradingPill level={level} variant="print" />;
}