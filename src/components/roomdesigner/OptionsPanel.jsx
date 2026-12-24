import React from "react";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useAppState } from "@/components/AppStateProvider";
import { useEngineeringMode } from "@/components/state/useEngineeringMode";
import { describeAbfuserInclusion, ABFUSER_STATUS } from "@/components/utils/adiAbfuserRecommendation";
import { isManualAbfuserOverride } from "@/components/utils/abfuserInclusionAuthority";
import ExpertViewDesignWeighting from "@/components/roomdesigner/ExpertViewDesignWeighting";
import { formatListPrice, taxWording } from "@/components/pricing/priceListInfo";


const emptyManualItem = () => ({
  id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
  description: '',
  quantity: 1,
  unitPriceExVat: '',
});

// Reusable report-style section card. Warm-neutral surface, subtle border,
// restrained uppercase group label. Optional action slot sits in the header.
const SectionCard = ({ title, children, action }) => (
  <div className="rounded-lg border border-[#DCDBD6] bg-white">
    <div className="flex items-center justify-between px-4 pt-3 pb-2 gap-3">
      <div className="text-[11px] font-semibold tracking-[0.08em] uppercase text-[#625143]">{title}</div>
      {action}
    </div>
    <div className="px-4 pb-3">{children}</div>
  </div>
);

// Reusable toggle row — label left, toggle right, consistent row height.
const ToggleRow = ({ id, label, checked, onChange }) => (
  <div className="flex items-center justify-between py-2">
    <Label htmlFor={id} className="text-sm text-[#1B1A1A]">{label}</Label>
    <Switch id={id} checked={checked} onCheckedChange={onChange} />
  </div>
);

export default function OptionsPanel({
  showPrices,
  setShowPrices,
  showAsdr,
  setShowAsdr,
  difficultyMultiplier,
  setDifficultyMultiplier,
  priceData,
  priceMode = 'incVat',
  setPriceMode = () => {},
  manualExtras = [],
  setManualExtras = () => {},
  soundbarSelections = {},
  setSoundbarSelections = () => {},
  acousticTreatmentEnabled = false,
  setAcousticTreatmentEnabled = () => {},
  selectedAbfuserQty = 0,
  setSelectedAbfuserQty = () => {},
  abfuserRecommendation = null,
  engineeringSummary = null,
  screen = null,
  briefText = '',
}) {
  const [showDifficultyRating, setShowDifficultyRating] = React.useState(false);
  const [showInactiveItems, setShowInactiveItems] = React.useState(false);

  // Expert View is a global toggle — reveals the technical evidence behind
  // ADI's recommendations across the app. Off by default.
  const { engineeringMode, setEngineeringMode } = useEngineeringMode();

  // Source authority from app state — distinguishes recommendation-applied
  // ("recommended") from designer-manually-set ("user"). The recommendation
  // is display-only; quantity only changes via explicit Apply or manual entry.
  const { abfuserQtySource, setAbfuserQtySource, legacyAbfuserAutoQty } = useAppState() || {};

  // ADI strategic reflection control is guidance only. The recommendation and
  // the included (selected) quantity are separate authorities, and only the
  // selected quantity is priced.
  const recommendation = abfuserRecommendation || null;
  const recommendedQuantity = recommendation?.recommendedQuantity ?? 0;
  const selectedQuantity = Number(selectedAbfuserQty) || 0;
  const inclusion = describeAbfuserInclusion({ recommendedQuantity, selectedQuantity, enabled: acousticTreatmentEnabled });
  const isNotCalculated = !recommendation || recommendation.status === ABFUSER_STATUS.NOT_CALCULATED;
  const fullDesignRequired = recommendation?.status === ABFUSER_STATUS.FULL_DESIGN_REQUIRED;
  const byZone = recommendation?.quantityByZone || {};
  const legacyAuto = Math.max(0, Math.floor(Number(legacyAbfuserAutoQty) || 0));

  // The ADI recommendation is the default included quantity, so the quantity only
  // needs re-accepting when a manual override differs from the recommendation.
  const isManualOverride = isManualAbfuserOverride(abfuserQtySource);
  const overrideDiffers = isManualOverride && selectedQuantity !== recommendedQuantity;

  // Switching treatment ON includes it in the system, the price and the
  // proposal: the dealer's own quantity is restored when one exists, otherwise
  // ADI's recommendation becomes the included quantity. Switching OFF includes
  // nothing and never discards the recommendation or a manual quantity.
  const handleAcousticTreatmentToggle = (nextEnabled) => {
    setAcousticTreatmentEnabled(nextEnabled);
    if (!nextEnabled) return;
    if (isManualOverride && selectedQuantity > 0) return;
    if (recommendedQuantity > 0) {
      setSelectedAbfuserQty(recommendedQuantity);
      setAbfuserQtySource("recommended");
    }
  };

  // The ONLY way the recommendation becomes a priced selection. It never
  // happens automatically, and it never overwrites a manual selection.
  const useAdiRecommendation = () => {
    if (recommendedQuantity > 0) {
      setSelectedAbfuserQty(recommendedQuantity);
    }
    setAbfuserQtySource("recommended");
  };

  // Pricing is calculated once in RoomDesigner and passed to every surface.
  // This panel only edits canonical pricing inputs; it never creates a second
  // calculation or publishes a competing partial snapshot.
  const activePriceData = priceData;
  const priceListAvailable = activePriceData?.priceListAvailable !== false;
  const internationalPricing = activePriceData?.internationalPricing || null;
  const taxStated = !internationalPricing || internationalPricing.tax_rate != null;
  const taxLabel = internationalPricing?.tax_label || 'VAT';
  const formatPrice = (value) => formatListPrice(value, activePriceData?.currency || 'GBP');

  const updateManualItem = (id, patch) => {
    setManualExtras((items) => items.map((item) => item.id === id ? { ...item, ...patch } : item));
  };

  const removeManualItem = (id) => {
    setManualExtras((items) => items.filter((item) => item.id !== id));
  };

  return (
    <div className="space-y-4 p-4">
      {/* 1. DISPLAY OPTIONS */}
      <SectionCard title="Display Options">
        <div className="divide-y divide-[#EEEDEA]">
          <ToggleRow id="show-prices" label="Show Prices" checked={showPrices} onChange={setShowPrices} />
          <ToggleRow id="show-asdr" label="Show Artcoustic System Design Rating" checked={showAsdr} onChange={setShowAsdr} />
        </div>
      </SectionCard>

      {/* 2. ACOUSTIC TREATMENT */}
      <SectionCard title="Acoustic Treatment">
        <div className="divide-y divide-[#EEEDEA]">
          <ToggleRow
            id="acoustic-treatment"
            label="Acoustic Treatment"
            checked={acousticTreatmentEnabled}
            onChange={handleAcousticTreatmentToggle}
          />
        </div>
        {/* The ADI recommendation is calculated and shown whether treatment is
            included or not, so the designer can always review the recommended
            quantity, the treatment area and the suggested locations before
            deciding whether to include it. */}
        {isNotCalculated ? (
          <div className="mt-3 text-xs text-[#8B7F76]">
            Enter room dimensions to calculate the ADI acoustic treatment recommendation.
          </div>
        ) : (
          <div className="mt-3 space-y-3">
            <div className="rounded-md bg-[#F8F8F7] border border-[#EEEDEA] p-3 space-y-1">
              <div className="text-xs font-semibold text-[#213428]">
                ADI recommends {recommendedQuantity} × Artcoustic Abfuser
              </div>
              <div className="text-xs text-[#625143]">
                Total treatment area: {(recommendation?.totalRecommendedAreaM2 ?? 0).toFixed(2)} m²
              </div>
              <div className="text-[11px] text-[#625143]">
                {byZone.left || 0} left first reflection · {byZone.right || 0} right first reflection · {byZone.rear || 0} rear wall
                {(byZone.ceilingAdvisory || 0) > 0 ? ` · ${byZone.ceilingAdvisory} optional ceiling` : ""}
              </div>
              {fullDesignRequired && (
                <div className="text-[11px] font-semibold text-amber-800 pt-1">
                  Full acoustic treatment design required — the quantity above the automatic limit is not added to the product selection or pricing.
                </div>
              )}
              <div className="text-[10px] text-[#8B7F76]">{recommendation?.estimatedEffect?.bassNote}</div>
            </div>

            {acousticTreatmentEnabled ? (
              <>
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="abfuser-qty" className="text-xs font-medium text-[#3E4349] whitespace-nowrap">Included quantity</Label>
                  <div className="flex items-center gap-2">
                    {overrideDiffers && (
                      <button
                        type="button"
                        onClick={useAdiRecommendation}
                        className="text-xs px-2 py-1 rounded border border-[#DCDBD6] bg-white text-[#213428] hover:bg-[#F8F8F7] whitespace-nowrap"
                        title="Return the included quantity to the ADI recommendation"
                      >
                        Use ADI recommendation
                      </button>
                    )}
                    <input
                      id="abfuser-qty"
                      type="number"
                      min="0"
                      step="1"
                      value={selectedAbfuserQty}
                      onChange={(e) => {
                        setSelectedAbfuserQty(parseInt(e.target.value, 10) || 0);
                        setAbfuserQtySource("user");
                      }}
                      className="w-20 px-2 py-1 border border-[#DCDBD6] rounded text-xs bg-white text-[#1B1A1A] focus:outline-none focus:ring-1 focus:ring-[#213428]"
                    />
                  </div>
                </div>

                <div
                  className="text-[11px]"
                  style={{ color: inclusion.state === "ABOVE_RECOMMENDATION" ? "#8A5A2B" : "#625143" }}
                >
                  {inclusion.message}
                </div>

                {isManualOverride && (
                  <div className="text-[10px] text-[#8B7F76]">
                    Manual quantity override
                  </div>
                )}

                {!isManualOverride && legacyAuto > 0 && (
                  <div className="text-[10px] text-[#8B7F76]">
                    Previous automatic quantity: {legacyAuto} × Abfuser (retired, no longer treated as a designer selection).
                  </div>
                )}
              </>
            ) : (
              <div className="text-[11px] text-[#625143]">{inclusion.message}</div>
            )}
          </div>
        )}
      </SectionCard>

      {showPrices && activePriceData && (
        <>
          {/* 3. PRICE SUMMARY */}
          <SectionCard
            title="Price Summary"
            action={taxStated && (
              <div className="flex items-center gap-2">
                <Label htmlFor="price-display" className="text-[11px] text-[#625143] whitespace-nowrap">Price display</Label>
                <select
                  id="price-display"
                  value={priceMode}
                  onChange={(e) => setPriceMode(e.target.value)}
                  className="text-xs px-2 py-1 border border-[#DCDBD6] rounded bg-white text-[#1B1A1A] focus:outline-none focus:ring-1 focus:ring-[#213428]"
                >
                  <option value="exVat">Ex {taxLabel}</option>
                  <option value="incVat">Inc {taxLabel}</option>
                </select>
              </div>
            )}
          >
            {priceListAvailable ? (
              <div>
                <div className="text-xs text-[#625143]">
                  System Price, {taxWording(priceMode, internationalPricing)}
                </div>
                <div className="text-2xl font-bold text-[#213428] mt-1">
                  {formatPrice(activePriceData.displayTotal ?? activePriceData.finalTotal)}
                </div>
                {activePriceData.difficultyMultiplier !== 1.0 && activePriceData.baseTotal !== null && (
                  <div className="text-xs text-[#625143] mt-1">
                    Base {formatPrice(activePriceData.baseTotal)} × {activePriceData.difficultyMultiplier.toFixed(2)}
                  </div>
                )}
                {priceMode === 'incVat' && taxStated && activePriceData.vatAmount !== null && (
                  <div className="text-xs text-[#625143] mt-1">
                    {taxLabel} {formatPrice(activePriceData.vatAmount)} included
                  </div>
                )}
              </div>
            ) : (
              <div className="text-sm text-[#625143] py-1">
                Price list not available for {activePriceData.territoryLabel}
              </div>
            )}
          </SectionCard>

          {/* 4. SELECTED PRODUCT BREAKDOWN */}
          <SectionCard title="Selected Product Breakdown">
            <div className="border border-[#EEEDEA] rounded-md overflow-hidden">
              <div className="grid grid-cols-[1fr_42px_76px_82px] gap-2 bg-[#F8F8F7] px-3 py-2 text-[10px] font-semibold tracking-[0.04em] uppercase text-[#625143]">
                <div>Description</div>
                <div className="text-right">Qty</div>
                <div className="text-right">Unit</div>
                <div className="text-right">Total</div>
              </div>
              {(activePriceData.breakdown || []).length === 0 ? (
                <div className="px-3 py-3 text-xs text-[#8B7F76]">No priced products selected.</div>
              ) : (
                (activePriceData.breakdown || []).map((line, index) => {
                  const soundbarOptions = (activePriceData?.soundbarOptions || {})[line.model] || null;
                  return (
                    <div key={`${line.model}-${line.sizeValue || 'fixed'}-${index}`} className="grid grid-cols-[1fr_42px_76px_82px] gap-2 px-3 py-2 border-t border-[#EEEDEA] text-xs items-start">
                      <div className="min-w-0">
                        <div className="font-medium text-[#213428] truncate">{line.description}</div>
                        {soundbarOptions && (
                          <select
                            value={soundbarSelections[line.model] || line.sizeValue || soundbarOptions[0]?.value}
                            onChange={(e) => setSoundbarSelections((prev) => ({ ...prev, [line.model]: e.target.value }))}
                            className="mt-1 w-full text-[11px] px-2 py-1 border border-[#DCDBD6] rounded bg-white text-[#1B1A1A] focus:outline-none focus:ring-1 focus:ring-[#213428]"
                          >
                            {soundbarOptions.map((option) => (
                              <option key={option.value} value={option.value}>{option.label}</option>
                            ))}
                          </select>
                        )}
                        {line.note && <div className="text-[11px] text-amber-700 mt-1">{line.note}</div>}
                      </div>
                      <div className="text-right text-[#3E4349]">{line.qty ?? line.count}</div>
                      <div className="text-right text-[#3E4349]">{priceListAvailable ? (line.displayUnitPrice != null ? formatPrice(line.displayUnitPrice) : '—') : '—'}</div>
                      <div className="text-right font-medium text-[#1B1A1A]">{priceListAvailable ? (line.displaySubtotal != null ? formatPrice(line.displaySubtotal) : '—') : '—'}</div>
                    </div>
                  );
                })
              )}
            </div>
          </SectionCard>

          {/* 4b. INACTIVE PRODUCTS (developer only) */}
          {(activePriceData.inactiveBreakdown || []).length > 0 && (
            <SectionCard
              title="Inactive Products"
              action={
                <button
                  type="button"
                  onClick={() => setShowInactiveItems((v) => !v)}
                  className="text-[10px] px-2 py-1 rounded border border-[#DCDBD6] bg-white text-[#625143] hover:bg-[#F8F8F7]"
                >
                  {showInactiveItems ? 'Hide' : 'Show inactive'}
                </button>
              }
            >
              {showInactiveItems ? (
                <div className="border border-[#EEEDEA] rounded-md overflow-hidden">
                  <div className="grid grid-cols-[1fr_42px_1fr] gap-2 bg-[#F8F8F7] px-3 py-2 text-[10px] font-semibold tracking-[0.04em] uppercase text-[#625143]">
                    <div>Description</div>
                    <div className="text-right">Qty</div>
                    <div>Reason</div>
                  </div>
                  {(activePriceData.inactiveBreakdown || []).map((line, index) => (
                    <div key={`${line.model}-${line.sizeValue || 'fixed'}-${index}`} className="grid grid-cols-[1fr_42px_1fr] gap-2 px-3 py-2 border-t border-[#EEEDEA] text-xs items-start opacity-60">
                      <div className="min-w-0">
                        <div className="font-medium text-[#213428] truncate">{line.description}</div>
                        <div className="text-[10px] text-[#8B7F76]">{line.roles}</div>
                      </div>
                      <div className="text-right text-[#3E4349]">{line.qty ?? line.count}</div>
                      <div className="text-[11px] text-amber-700">{line.inactiveReason || 'Product is inactive'}</div>
                    </div>
                  ))}
                  <div className="px-3 py-2 text-[10px] text-[#8B7F76] border-t border-[#EEEDEA]">
                    Inactive products do not contribute to totals or exports.
                  </div>
                </div>
              ) : (
                <div className="text-[11px] text-[#8B7F76]">
                  {(activePriceData.inactiveBreakdown || []).length} inactive product{(activePriceData.inactiveBreakdown || []).length > 1 ? 's' : ''} excluded from quotation. Click "Show inactive" to view.
                </div>
              )}
            </SectionCard>
          )}

          {/* 5. MANUAL EXTRAS */}
          {priceListAvailable && (
            <SectionCard
              title="Manual Extras"
              action={
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowDifficultyRating((value) => !value)}
                    className="text-[10px] px-2 py-1 rounded border border-[#DCDBD6] bg-white text-[#625143] hover:bg-[#F8F8F7]"
                  >
                    DR
                  </button>
                  <button
                    type="button"
                    onClick={() => setManualExtras((items) => [...items, emptyManualItem()])}
                    className="text-xs px-2 py-1 rounded border border-[#DCDBD6] bg-white text-[#213428] hover:bg-[#F8F8F7]"
                  >
                    Add manual item
                  </button>
                </div>
              }
            >
              {manualExtras.length > 0 ? (
                <div className="space-y-2">
                  {manualExtras.map((item) => (
                    <div key={item.id} className="grid grid-cols-[1fr_56px_92px_auto] gap-2 items-center">
                      <input
                        type="text"
                        placeholder="Category / item"
                        value={item.description}
                        onChange={(e) => updateManualItem(item.id, { description: e.target.value })}
                        className="px-2 py-1 border border-[#DCDBD6] rounded text-xs bg-white text-[#1B1A1A] focus:outline-none focus:ring-1 focus:ring-[#213428]"
                      />
                      <input
                        type="number"
                        min="0"
                        step="1"
                        value={item.quantity}
                        onChange={(e) => updateManualItem(item.id, { quantity: e.target.value })}
                        className="px-2 py-1 border border-[#DCDBD6] rounded text-xs bg-white text-[#1B1A1A] focus:outline-none focus:ring-1 focus:ring-[#213428]"
                      />
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        placeholder={internationalPricing ? `Unit ${activePriceData.currency}` : 'Unit £'}
                        value={item.unitPriceExVat}
                        onChange={(e) => updateManualItem(item.id, { unitPriceExVat: e.target.value })}
                        className="px-2 py-1 border border-[#DCDBD6] rounded text-xs bg-white text-[#1B1A1A] focus:outline-none focus:ring-1 focus:ring-[#213428]"
                      />
                      <button
                        type="button"
                        onClick={() => removeManualItem(item.id)}
                        className="text-xs px-2 py-1 rounded border border-red-200 text-red-700 bg-white hover:bg-red-50"
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-xs text-[#8B7F76]">No manual extras added.</div>
              )}
            </SectionCard>
          )}
        </>
      )}

      {/* Difficulty Rating — secondary, revealed by DR */}
      {showDifficultyRating && priceListAvailable && (
        <SectionCard title="Difficulty Rating">
          <div className="text-xs text-[#625143] mb-2">
            Multiplies hardware prices to reflect installation difficulty (1.00 = baseline)
          </div>
          <input
            id="difficulty"
            type="number"
            step="0.01"
            value={difficultyMultiplier.toFixed(2)}
            onChange={(e) => {
              const val = parseFloat(e.target.value);
              if (Number.isFinite(val) && val > 0) setDifficultyMultiplier(Math.round(val * 100) / 100);
            }}
            onBlur={(e) => {
              const val = parseFloat(e.target.value);
              if (!Number.isFinite(val) || val <= 0) setDifficultyMultiplier(1.0);
            }}
            className="w-full px-3 py-2 border border-[#DCDBD6] rounded-md text-sm bg-white text-[#1B1A1A] focus:outline-none focus:ring-1 focus:ring-[#213428]"
          />
        </SectionCard>
      )}

      {/* EXPERT VIEW — off by default. Opens the design weighting and performance
          ADI already calculates: importance weight, achieved result, contribution,
          brief relevance and the narrative class the three produce. Designer-facing
          only; never the default dealer workflow and never a client document. */}
      <SectionCard title="Expert View">
        <div className="divide-y divide-[#EEEDEA]">
          <ToggleRow
            id="expert-view"
            label="Design Weighting & Performance"
            checked={engineeringMode}
            onChange={setEngineeringMode}
          />
        </div>
        <div className="mt-2 text-xs text-[#8B7F76]">
          The design intelligence behind ADI's narrative: each parameter's ASDR importance weight, its achieved result, the contribution the two produce, how relevant the subject is to this brief, and whether the result is a lead story, worth mentioning, supporting evidence, technical only or excluded.
        </div>
        {engineeringMode && (
          <ExpertViewDesignWeighting
            engineeringSummary={engineeringSummary}
            screen={screen}
            briefText={briefText}
          />
        )}
      </SectionCard>
    </div>
  );
}