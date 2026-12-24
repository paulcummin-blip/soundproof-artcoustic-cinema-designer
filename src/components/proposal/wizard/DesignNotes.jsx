import React from 'react'
export default function DesignNotes({rationale,noteProblem,onChange}){
  return (<section className="mt-5 rounded-xl border border-[#deddd6] bg-white p-5 sm:p-6">
          <div className="flex items-baseline justify-between gap-3">
            <label htmlFor="design-rationale" className="text-xl font-bold text-[#213428]">Design notes</label>
            <span className="text-sm text-[#686863]">Optional</span>
          </div>
          <p id="design-hint" className="mt-1 text-sm text-[#545953]">Which design choices would you like ADI to explain?</p>
          <textarea id="design-rationale" rows={3} value={rationale}
            aria-describedby="design-hint design-use" aria-invalid={!!noteProblem}
            placeholder="We turned the room round to give the projector more throw and make better use of the space behind the seats."
            onChange={event => onChange(event.target.value)}
            className="mt-3 block w-full resize-y rounded-xl border border-[#dadbd6] bg-[#fafaf8] px-4 py-3 text-base leading-relaxed text-[#1b1a1a] placeholder:text-[#797a74] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#315340] [field-sizing:content] min-h-24 max-h-72"/>
          <p id="design-use" className="mt-2 text-xs leading-5 text-[#545953]">These notes apply to this proposal only. Leave out private details and pricing.</p>
        </section>)
}
